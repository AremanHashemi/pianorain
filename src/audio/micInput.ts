import {
  computeRmsDb,
  computeSpectralFlux,
  dbSpectrumToLinear,
  detectMonophonicPitch,
  detectPolyphonicPitches,
  PitchTracker,
  type DetectedPitch,
  type TrackedNoteEvent,
} from './pitchDetection';

export type PitchDetectionMode = 'auto' | 'mono' | 'poly';

export interface MicEngineConfig {
  mode: PitchDetectionMode;
  noiseGateDb: number;  // e.g., -44 dB
  sensitivity: number;  // 0.1..1.0
  a4Hz: number;         // default 440
  deviceId?: string;
}

export interface MicTelemetry {
  rmsDb: number;
  level: number; // 0..1 normalized meter
  detected: DetectedPitch[];
  isRunning: boolean;
}

export class MicInputEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private hpf1: BiquadFilterNode | null = null;
  private hpf2: BiquadFilterNode | null = null;
  private timeBuf: Float32Array<ArrayBuffer> | null = null;
  private freqBuf: Float32Array<ArrayBuffer> | null = null;
  private prevLinearSpec: Float32Array | null = null;
  private noiseProfile: Float32Array | null = null;
  private prevDb = -90;
  private rafId: number | null = null;
  private tracker = new PitchTracker(3, 6);
  private expectedMidis: number[] | undefined = undefined;
  private effectiveMode: 'mono' | 'poly' = 'poly';
  private minMidi = 36; // C2 (matches 61-key default; avoids E1/F#1/B1 60Hz hum)
  private maxMidi = 96; // C7
  private suppressUntilMs = 0;
  private config: MicEngineConfig = {
    mode: 'auto',
    noiseGateDb: -44,
    sensitivity: 0.55,
    a4Hz: 440,
  };

  private onNoteEvent?: (ev: TrackedNoteEvent) => void;
  private onTelemetry?: (t: MicTelemetry) => void;

  public setCallbacks(
    onNoteEvent: (ev: TrackedNoteEvent) => void,
    onTelemetry: (t: MicTelemetry) => void
  ): void {
    this.onNoteEvent = onNoteEvent;
    this.onTelemetry = onTelemetry;
  }

  public updateConfig(partial: Partial<MicEngineConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  public setKeyboardRange(minMidi: number, maxMidi: number): void {
    this.minMidi = minMidi;
    this.maxMidi = maxMidi;
    const cutoff = this.computeHighPassCutoff();
    if (this.hpf1 && this.hpf2 && this.ctx) {
      this.hpf1.frequency.setValueAtTime(cutoff, this.ctx.currentTime);
      this.hpf2.frequency.setValueAtTime(cutoff, this.ctx.currentTime);
    }
  }

  public setContextHint(hint: { preferredMode?: 'mono' | 'poly'; expectedMidis?: number[] }): void {
    if (hint.preferredMode) this.effectiveMode = hint.preferredMode;
    this.expectedMidis = hint.expectedMidis;
  }

  /**
   * Temporarily pauses pitch note intake (e.g. while an Ear Training audio prompt plays)
   * so microphone users can hear prompts without self-triggering pitch detection.
   */
  public pauseDetectionFor(durationMs: number): void {
    const until = performance.now() + Math.max(0, durationMs);
    this.suppressUntilMs = Math.max(this.suppressUntilMs, until);
    this.tracker.reset();
    this.prevLinearSpec = null;
  }

  public isRunning(): boolean {
    return this.rafId !== null;
  }

  public async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  private computeHighPassCutoff(): number {
    // 58 Hz cuts E1/F#1/desk rumble & strongly attenuates 60 Hz hum for 37/61-key setups;
    // 26 Hz preserves A0..B1 if user explicitly selects 88-key range.
    return this.minMidi >= 36 ? 58 : 26;
  }

  public async start(deviceId?: string): Promise<void> {
    if (this.isRunning()) {
      await this.stop();
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser.');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(deviceId || this.config.deviceId
        ? { deviceId: { exact: deviceId || this.config.deviceId } }
        : {}),
    };

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });

    this.ctx = new AudioContext();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const source = this.ctx.createMediaStreamSource(this.stream);

    // Cascaded 4th-order Butterworth-like high-pass filter (24 dB/oct)
    // strips desk vibration, pedal thuds, HVAC rumble, and sub-bass hum before RMS & FFT.
    const cutoff = this.computeHighPassCutoff();
    this.hpf1 = this.ctx.createBiquadFilter();
    this.hpf1.type = 'highpass';
    this.hpf1.frequency.value = cutoff;
    this.hpf1.Q.value = 0.707;

    this.hpf2 = this.ctx.createBiquadFilter();
    this.hpf2.type = 'highpass';
    this.hpf2.frequency.value = cutoff;
    this.hpf2.Q.value = 0.707;

    this.analyser = this.ctx.createAnalyser();
    // 16384 FFT gives ~2.93 Hz resolution at 48 kHz; lower smoothing avoids note smearing
    this.analyser.fftSize = 16384;
    this.analyser.smoothingTimeConstant = 0.15;

    source.connect(this.hpf1);
    this.hpf1.connect(this.hpf2);
    this.hpf2.connect(this.analyser);

    this.timeBuf = new Float32Array(new ArrayBuffer(4096 * 4));
    this.freqBuf = new Float32Array(new ArrayBuffer(this.analyser.frequencyBinCount * 4));
    this.prevLinearSpec = null;
    this.noiseProfile = null;
    this.prevDb = -90;
    this.tracker.reset();

    const loop = () => {
      this.processFrame();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public async stop(): Promise<void> {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const releaseEvents = this.tracker.reset();
    for (const ev of releaseEvents) {
      this.onNoteEvent?.(ev);
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.ctx) {
      await this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.hpf1 = null;
    this.hpf2 = null;
    this.analyser = null;
    this.prevLinearSpec = null;
    this.noiseProfile = null;

    this.onTelemetry?.({
      rmsDb: -90,
      level: 0,
      detected: [],
      isRunning: false,
    });
  }

  /**
   * Samples ambient room noise over ~1.4 seconds to recommend a clean noise gate threshold
   * AND capture a per-bin stationary room-noise spectrum profile (hum/fan cancellation).
   */
  public async measureNoiseFloor(durationMs = 1400): Promise<number> {
    if (!this.analyser || !this.timeBuf || !this.freqBuf) {
      throw new Error('Microphone must be active before measuring noise floor.');
    }
    const samples: number[] = [];
    const accumSpec = new Float32Array(this.freqBuf.length);
    let specFrames = 0;
    const endTime = performance.now() + durationMs;

    return new Promise((resolve) => {
      const tick = () => {
        if (!this.analyser || !this.timeBuf || !this.freqBuf) {
          resolve(-44);
          return;
        }
        this.analyser.getFloatTimeDomainData(this.timeBuf);
        const { db } = computeRmsDb(this.timeBuf);
        samples.push(db);

        this.analyser.getFloatFrequencyData(this.freqBuf);
        const linear = dbSpectrumToLinear(this.freqBuf);
        for (let i = 0; i < linear.length; i++) {
          accumSpec[i] += linear[i];
        }
        specFrames++;

        if (performance.now() < endTime) {
          setTimeout(tick, 45);
        } else {
          if (specFrames > 0) {
            const avgProfile = new Float32Array(accumSpec.length);
            for (let i = 0; i < accumSpec.length; i++) {
              avgProfile[i] = accumSpec[i] / specFrames;
            }
            this.noiseProfile = avgProfile;
          }

          samples.sort((a, b) => a - b);
          const p85 = samples[Math.floor(samples.length * 0.85)] ?? -52;
          // Set gate ~8 dB above room ambient 85th percentile, clamped sensibly
          const recommended = Math.round(Math.max(-58, Math.min(-24, p85 + 8)));
          resolve(recommended);
        }
      };
      tick();
    });
  }

  private updateAmbientNoiseProfile(linear: Float32Array): void {
    if (!this.noiseProfile || this.noiseProfile.length !== linear.length) {
      this.noiseProfile = new Float32Array(linear);
      return;
    }
    // Slow exponential moving average during quiet room frames
    const alpha = 0.08;
    for (let i = 0; i < linear.length; i++) {
      this.noiseProfile[i] = this.noiseProfile[i] * (1 - alpha) + linear[i] * alpha;
    }
  }

  private processFrame(): void {
    if (!this.analyser || !this.ctx || !this.timeBuf || !this.freqBuf) return;

    if (performance.now() < this.suppressUntilMs) {
      this.onTelemetry?.({
        rmsDb: -90,
        level: 0,
        detected: [],
        isRunning: true,
      });
      return;
    }

    this.analyser.getFloatTimeDomainData(this.timeBuf);
    const { db } = computeRmsDb(this.timeBuf);
    const level = Math.max(0, Math.min(1, (db + 65) / 55));

    this.analyser.getFloatFrequencyData(this.freqBuf);
    const linear = dbSpectrumToLinear(this.freqBuf);

    // Continuously learn stationary room hum/fan spectrum during silent frames
    if (db < this.config.noiseGateDb - 2) {
      this.updateAmbientNoiseProfile(linear);
    }

    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    const fluxMaxBin = Math.min(linear.length, Math.ceil(5000 / binHz));
    const flux = computeSpectralFlux(linear, this.prevLinearSpec, fluxMaxBin);
    const dbJump = db - this.prevDb;
    const hasOnset = flux > 0.14 || dbJump > 3.5;

    this.prevLinearSpec = linear;
    this.prevDb = db;

    let detected: DetectedPitch[] = [];

    if (db >= this.config.noiseGateDb) {
      const modeToUse =
        this.config.mode === 'auto' ? this.effectiveMode : this.config.mode;

      if (modeToUse === 'mono') {
        const single = detectMonophonicPitch(this.timeBuf, this.ctx.sampleRate, {
          a4Hz: this.config.a4Hz,
          minMidi: this.minMidi,
          maxMidi: this.maxMidi,
          noiseGateDb: this.config.noiseGateDb,
          yinThreshold: 0.12 + (1 - this.config.sensitivity) * 0.07,
        });
        if (single) detected = [single];
      } else {
        const maxNotes =
          this.expectedMidis && this.expectedMidis.length > 0
            ? Math.min(5, Math.max(3, this.expectedMidis.length + 1))
            : 5;

        detected = detectPolyphonicPitches(
          linear,
          this.ctx.sampleRate,
          this.analyser.fftSize,
          {
            a4Hz: this.config.a4Hz,
            minMidi: this.minMidi,
            maxMidi: this.maxMidi,
            maxNotes,
            sensitivity: this.config.sensitivity,
            expectedMidis: this.expectedMidis,
            noiseProfile: this.noiseProfile,
          }
        );
      }
    }

    const events = this.tracker.update(detected, {
      hasOnset,
      expectedMidis: this.expectedMidis,
    });
    for (const ev of events) {
      this.onNoteEvent?.(ev);
    }

    this.onTelemetry?.({
      rmsDb: Math.round(db),
      level,
      detected,
      isRunning: true,
    });
  }
}

export const micInputEngine = new MicInputEngine();
