import {
  computeRmsDb,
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
  noiseGateDb: number;  // e.g., -48 dB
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
  private timeBuf: Float32Array<ArrayBuffer> | null = null;
  private freqBuf: Float32Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;
  private tracker = new PitchTracker(2, 5);
  private expectedMidis: number[] | undefined = undefined;
  private effectiveMode: 'mono' | 'poly' = 'poly';
  private suppressUntilMs = 0;
  private config: MicEngineConfig = {
    mode: 'auto',
    noiseGateDb: -48,
    sensitivity: 0.68,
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
  }

  public isRunning(): boolean {
    return this.rafId !== null;
  }

  public async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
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
    this.analyser = this.ctx.createAnalyser();
    // 16384 FFT gives ~2.93 Hz resolution at 48 kHz — ideal for low piano chords!
    this.analyser.fftSize = 16384;
    this.analyser.smoothingTimeConstant = 0.25;
    source.connect(this.analyser);

    this.timeBuf = new Float32Array(new ArrayBuffer(4096 * 4));
    this.freqBuf = new Float32Array(new ArrayBuffer(this.analyser.frequencyBinCount * 4));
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
    this.analyser = null;

    this.onTelemetry?.({
      rmsDb: -90,
      level: 0,
      detected: [],
      isRunning: false,
    });
  }

  /**
   * Samples ambient room noise over ~1.4 seconds to recommend a clean noise gate threshold.
   */
  public async measureNoiseFloor(durationMs = 1400): Promise<number> {
    if (!this.analyser || !this.timeBuf) {
      throw new Error('Microphone must be active before measuring noise floor.');
    }
    const samples: number[] = [];
    const endTime = performance.now() + durationMs;

    return new Promise((resolve) => {
      const tick = () => {
        if (!this.analyser || !this.timeBuf) {
          resolve(-48);
          return;
        }
        this.analyser.getFloatTimeDomainData(this.timeBuf);
        const { db } = computeRmsDb(this.timeBuf);
        samples.push(db);
        if (performance.now() < endTime) {
          setTimeout(tick, 45);
        } else {
          samples.sort((a, b) => a - b);
          const p85 = samples[Math.floor(samples.length * 0.85)] ?? -55;
          // Set gate ~7 dB above room ambient 85th percentile, clamped sensibly
          const recommended = Math.round(Math.max(-62, Math.min(-24, p85 + 7)));
          resolve(recommended);
        }
      };
      tick();
    });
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

    let detected: DetectedPitch[] = [];

    if (db >= this.config.noiseGateDb) {
      const modeToUse =
        this.config.mode === 'auto' ? this.effectiveMode : this.config.mode;

      if (modeToUse === 'mono') {
        const single = detectMonophonicPitch(this.timeBuf, this.ctx.sampleRate, {
          a4Hz: this.config.a4Hz,
          noiseGateDb: this.config.noiseGateDb,
          yinThreshold: 0.14 + (1 - this.config.sensitivity) * 0.08,
        });
        if (single) detected = [single];
      } else {
        this.analyser.getFloatFrequencyData(this.freqBuf);
        const linear = dbSpectrumToLinear(this.freqBuf);
        detected = detectPolyphonicPitches(
          linear,
          this.ctx.sampleRate,
          this.analyser.fftSize,
          {
            a4Hz: this.config.a4Hz,
            sensitivity: this.config.sensitivity,
            expectedMidis: this.expectedMidis,
          }
        );
      }
    }

    const events = this.tracker.update(detected);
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
