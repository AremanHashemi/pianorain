import { detectIosEnvironment } from '../hooks/useMobileViewport';
import {
  computeMagnitudeSpectrum,
  computeRmsDb,
  computeSpectralFlux,
  dbSpectrumToLinear,
  detectMonophonicPitch,
  detectMultiResolutionPitches,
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

export interface CapturedTakeAudio {
  pcm: Float32Array;
  sampleRate: number;
  startedAtMs: number;
  durationSec: number;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
  };
}

const MAX_TAKE_DURATION_SEC = 600; // 10-minute safety cap on raw PCM take buffer

function getWorkletUrl(): string {
  const base =
    typeof import.meta !== 'undefined' &&
      typeof import.meta.env !== 'undefined' &&
      typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}worklets/micCaptureProcessor.js`;
}

export class MicInputEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentSink: GainNode | null = null;
  private hpf1: BiquadFilterNode | null = null;
  private hpf2: BiquadFilterNode | null = null;

  private timeBuf: Float32Array<ArrayBuffer> | null = null;
  private freqBuf: Float32Array<ArrayBuffer> | null = null;
  private prevLinearSpec: Float32Array | null = null;
  private shortEnergySpec: Float32Array | null = null;
  private shortFastSpec: Float32Array | null = null;
  private shortMidSpec: Float32Array | null = null;
  private cachedBass16k: Float32Array | null = null;
  private noiseProfile: Float32Array | null = null;
  private midNoiseProfile: Float32Array | null = null;
  private fastNoiseProfile: Float32Array | null = null;

  private prevDb = -90;
  private lastFrameTimeMs = 0;
  private fallbackTimerId: number | null = null;
  private watchdogTimerId: number | null = null;
  private usingWorklet = false;

  private tracker = new PitchTracker(3, 6);
  private expectedMidis: number[] | undefined = undefined;
  private effectiveMode: 'mono' | 'poly' = 'poly';
  // Physical piano detection range stays full-spectrum (independent of UI visual zoom!)
  private minMidi = 24; // C1 (covers full bass piano range while avoiding sub-32 Hz rumble)
  private maxMidi = 105; // A7
  private suppressUntilMs = 0;

  // Gapless raw mono PCM take recorder for Pass-2 Studio Refinement
  private recordingTake = false;
  private takeStartedAtMs = 0;
  private takeChunks: Float32Array[] = [];
  private takeTotalSamples = 0;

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
    this.minMidi = Math.max(21, Math.min(48, minMidi));
    this.maxMidi = Math.max(84, Math.min(108, maxMidi));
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
   * Temporarily pauses pitch note intake (e.g. while an Ear Training prompt or recorded take plays)
   * so microphone users can hear prompts without self-triggering pitch detection.
   */
  public pauseDetectionFor(durationMs: number): void {
    const until = performance.now() + Math.max(0, durationMs);
    this.suppressUntilMs = Math.max(this.suppressUntilMs, until);
    const releaseEvents = this.tracker.reset();
    for (const ev of releaseEvents) {
      this.onNoteEvent?.(ev);
    }
    this.prevLinearSpec = null;
    this.shortEnergySpec = null;
    this.shortFastSpec = null;
    this.shortMidSpec = null;
  }

  public isRunning(): boolean {
    return this.usingWorklet || this.fallbackTimerId !== null;
  }

  /**
   * Checks whether both the underlying MediaStream audio track AND AudioContext are still
   * alive after returning from iOS Safari backgrounding.
   */
  public hasHealthyStream(): boolean {
    if (!this.isRunning() || !this.ctx || !this.stream) return false;
    const st = this.ctx.state as string;
    if (st === 'closed' || st === 'interrupted') return false;
    const tracks = this.stream.getAudioTracks();
    return tracks.length > 0 && tracks.every((t) => t.readyState === 'live');
  }

  public startTakeCapture(): void {
    this.takeChunks = [];
    this.takeTotalSamples = 0;
    this.takeStartedAtMs = performance.now();
    this.recordingTake = true;
    this.workletNode?.port.postMessage({ type: 'set-recording', recording: true });
  }

  public stopTakeCapture(): CapturedTakeAudio | null {
    this.recordingTake = false;
    this.workletNode?.port.postMessage({ type: 'set-recording', recording: false });

    if (!this.ctx || this.takeTotalSamples === 0 || this.takeChunks.length === 0) {
      this.takeChunks = [];
      this.takeTotalSamples = 0;
      return null;
    }

    const sampleRate = this.ctx.sampleRate || 48000;
    const pcm = new Float32Array(this.takeTotalSamples);
    let offset = 0;
    for (const chunk of this.takeChunks) {
      pcm.set(chunk, offset);
      offset += chunk.length;
    }
    this.takeChunks = [];
    this.takeTotalSamples = 0;

    return {
      pcm,
      sampleRate,
      startedAtMs: this.takeStartedAtMs,
      durationSec: pcm.length / sampleRate,
    };
  }

  public async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  private computeHighPassCutoff(): number {
    // 32 Hz preserves C1..B1 bass notes while cutting sub-bass HVAC/footstep rumble;
    // 26 Hz preserves down to A0 (27.5 Hz) when full 88-key range is active.
    return this.minMidi <= 21 ? 26 : 32;
  }

  private formatMicPermissionError(err: unknown): Error {
    const ios = detectIosEnvironment();
    const errName = err instanceof Error ? err.name : '';
    const errMsg = err instanceof Error ? err.message : String(err ?? '');

    if (
      errName === 'NotAllowedError' ||
      errName === 'PermissionDeniedError' ||
      errName === 'SecurityError' ||
      /denied|not allowed|permission/i.test(errMsg)
    ) {
      if (ios.isIOS && ios.isStandalone) {
        return new Error(
          'iOS blocked microphone access in Home Screen mode. Check iOS Settings → Safari → Microphone (set to Ask or Allow), force-close and reopen PianoRain, or open PianoRain in Safari if iOS still blocks standalone mic prompts.'
        );
      }
      if (ios.isIOS) {
        return new Error(
          'Microphone permission was denied. Tap "aA" in Safari → Website Settings → Microphone → Allow, then try again.'
        );
      }
      return new Error(
        'Microphone permission was denied. Allow microphone access in your browser site settings and try again.'
      );
    }

    if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      return new Error('No microphone was found on this device.');
    }

    if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError') {
      return new Error(
        'Microphone is busy or unavailable (another app or call may be using it). Close other audio apps and try again.'
      );
    }

    return err instanceof Error ? err : new Error(errMsg || 'Unable to access microphone.');
  }

  private async acquireMediaStream(preferredDeviceId?: string): Promise<MediaStream> {
    const ios = detectIosEnvironment();
    // iOS 16.4+ Safari / Home Screen PWA: cycle audioSession cleanly ('auto' -> 'play-and-record')
    // synchronously inside the tap gesture BEFORE calling getUserMedia so WebKit does not reject
    // capture due to a stale 'playback' AVAudioSession lock.
    try {
      const nav = navigator as NavigatorWithAudioSession;
      if (nav.audioSession) {
        if (nav.audioSession.type !== 'play-and-record') {
          nav.audioSession.type = 'auto';
          nav.audioSession.type = 'play-and-record';
        }
      }
    } catch {
      // ignore on browsers without audioSession
    }

    const rawMusicConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };

    const isPermissionError = (err: unknown): boolean => {
      const name = err instanceof Error ? err.name : '';
      return (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError'
      );
    };

    // On iOS Safari & Home Screen PWAs, request minimal `{ audio: true }` FIRST directly inside
    // the user tap gesture (WebKit standalone can reject explicit boolean constraints with
    // NotAllowedError / hardware routing errors), then apply raw musical constraints best-effort
    // on the live track after permission is granted.
    if (ios.isIOS) {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
      } catch (err) {
        throw this.formatMicPermissionError(err);
      }
      const track = stream.getAudioTracks()[0];
      if (track && typeof track.applyConstraints === 'function') {
        void track.applyConstraints(rawMusicConstraints).catch(() => { });
      }
      return stream;
    }

    const targetId = preferredDeviceId || this.config.deviceId;
    if (targetId) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: { ...rawMusicConstraints, deviceId: { exact: targetId } },
          video: false,
        });
      } catch (err) {
        if (isPermissionError(err)) {
          throw this.formatMicPermissionError(err);
        }
        // Stale desktop deviceId -> fall through to default raw musical stream
      }
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: rawMusicConstraints,
        video: false,
      });
    } catch (err) {
      if (isPermissionError(err)) {
        throw this.formatMicPermissionError(err);
      }
      // Fallback for WebViews/devices that reject explicit boolean audio constraints
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
      } catch (fallbackErr) {
        throw this.formatMicPermissionError(fallbackErr);
      }
    }
  }

  private teardownSync(): AudioContext | null {
    this.usingWorklet = false;
    this.recordingTake = false;
    this.takeChunks = [];
    this.takeTotalSamples = 0;

    if (this.fallbackTimerId !== null) {
      window.clearInterval(this.fallbackTimerId);
      this.fallbackTimerId = null;
    }
    if (this.watchdogTimerId !== null) {
      window.clearInterval(this.watchdogTimerId);
      this.watchdogTimerId = null;
    }

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }
    if (this.silentSink) {
      try {
        this.silentSink.disconnect();
      } catch {
        // ignore
      }
      this.silentSink = null;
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

    const oldCtx = this.ctx;
    this.ctx = null;
    this.hpf1 = null;
    this.hpf2 = null;
    this.analyser = null;
    this.prevLinearSpec = null;
    this.shortEnergySpec = null;
    this.shortFastSpec = null;
    this.shortMidSpec = null;
    this.cachedBass16k = null;
    this.noiseProfile = null;
    this.midNoiseProfile = null;
    this.fastNoiseProfile = null;
    return oldCtx;
  }

  public async start(deviceId?: string): Promise<void> {
    // Stop any previous capture synchronously (never `await` before getUserMedia, or iOS
    // standalone PWAs lose the user gesture activation and fail with NotAllowedError).
    if (this.isRunning() || this.ctx || this.stream) {
      const oldCtx = this.teardownSync();
      if (oldCtx) {
        void oldCtx.close().catch(() => { });
      }
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      throw new Error(
        'Microphone access requires HTTPS. Open PianoRain over https:// before adding it to your Home Screen.'
      );
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      const ios = detectIosEnvironment();
      throw new Error(
        ios.isIOS && ios.isStandalone
          ? 'Microphone API is unavailable in this Home Screen session. Make sure PianoRain was added over HTTPS, or open it in Safari.'
          : 'Microphone access is not supported in this browser.'
      );
    }

    // Switch iOS 16.4+ audioSession to 'play-and-record' synchronously BEFORE calling getUserMedia
    // so WebKit does not reject capture under a 'playback' session.
    try {
      const nav = navigator as NavigatorWithAudioSession;
      if (nav.audioSession && nav.audioSession.type !== 'play-and-record') {
        nav.audioSession.type = 'auto';
        nav.audioSession.type = 'play-and-record';
      }
    } catch {
      // ignore on browsers without audioSession
    }

    // On iOS, acquire MediaStream BEFORE constructing the capture AudioContext so WebKit does
    // not spin up a conflicting CoreAudio output graph before the microphone prompt resolves.
    const ios = detectIosEnvironment();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    let nextCtx: AudioContext | null = null;
    let resumePromise: Promise<void> | null = null;

    if (!ios.isIOS) {
      nextCtx = new AudioCtx();
      resumePromise = nextCtx.state === 'suspended' ? nextCtx.resume().catch(() => { }) : null;
    }

    let acquiredStream: MediaStream;
    try {
      acquiredStream = await this.acquireMediaStream(deviceId);
    } catch (err) {
      if (nextCtx) void nextCtx.close().catch(() => { });
      throw err;
    }

    if (!nextCtx) {
      nextCtx = new AudioCtx();
      resumePromise = nextCtx.state === 'suspended' ? nextCtx.resume().catch(() => { }) : null;
    }

    this.stream = acquiredStream;
    this.ctx = nextCtx;
    if (resumePromise) {
      await resumePromise;
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => { });
    }

    const source = this.ctx.createMediaStreamSource(this.stream);

    // Cascaded 4th-order Butterworth-like high-pass filter (24 dB/oct)
    // strips desk vibration, pedal thuds, HVAC rumble, and sub-bass hum before RMS & STFT.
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
    this.analyser.fftSize = 16384;
    this.analyser.smoothingTimeConstant = 0.08;

    source.connect(this.hpf1);
    this.hpf1.connect(this.hpf2);
    this.hpf2.connect(this.analyser);

    this.timeBuf = new Float32Array(new ArrayBuffer(4096 * 4));
    this.freqBuf = new Float32Array(new ArrayBuffer(this.analyser.frequencyBinCount * 4));
    this.prevLinearSpec = null;
    this.shortEnergySpec = null;
    this.shortFastSpec = null;
    this.shortMidSpec = null;
    this.cachedBass16k = null;
    this.noiseProfile = null;
    this.midNoiseProfile = null;
    this.fastNoiseProfile = null;
    this.prevDb = -90;
    this.lastFrameTimeMs = performance.now();
    this.tracker.reset();

    // Primary path: dedicated real-time AudioWorkletProcessor (~21.3ms deterministic hops)
    let workletStarted = false;
    if (
      this.ctx.audioWorklet &&
      typeof this.ctx.audioWorklet.addModule === 'function' &&
      typeof AudioWorkletNode !== 'undefined'
    ) {
      try {
        await this.ctx.audioWorklet.addModule(getWorkletUrl());
        if (this.ctx) {
          this.workletNode = new AudioWorkletNode(this.ctx, 'pianorain-mic-capture');
          this.silentSink = this.ctx.createGain();
          this.silentSink.gain.value = 0;

          this.hpf2.connect(this.workletNode);
          this.workletNode.connect(this.silentSink);
          this.silentSink.connect(this.ctx.destination);

          this.workletNode.port.onmessage = (ev: MessageEvent) => {
            if (ev.data?.type === 'hop') {
              this.processWorkletHop(ev.data);
            }
          };
          if (this.recordingTake) {
            this.workletNode.port.postMessage({ type: 'set-recording', recording: true });
          }
          this.usingWorklet = true;
          workletStarted = true;
        }
      } catch {
        workletStarted = false;
      }
    }

    // Fallback path: deterministic 20ms interval timer (immune to 30Hz/120Hz display rate shifts)
    if (!workletStarted) {
      this.usingWorklet = false;
      this.fallbackTimerId = window.setInterval(() => this.processAnalyserFallbackFrame(), 20);
    }

    // iOS Safari suspended AudioContext recovery watchdog
    this.watchdogTimerId = window.setInterval(() => {
      if (!this.ctx) return;
      const st = this.ctx.state as string;
      if (st === 'suspended' || st === 'interrupted') {
        void this.ctx.resume().catch(() => undefined);
      }
    }, 1500);
  }

  public async stop(): Promise<void> {
    const oldCtx = this.teardownSync();
    if (oldCtx) {
      await oldCtx.close().catch(() => { });
    }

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
    const accumMidSpec = new Float32Array(2048);
    const accumFastSpec = new Float32Array(1024);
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

        const midSpec = computeMagnitudeSpectrum(this.timeBuf);
        const fastSpec = computeMagnitudeSpectrum(this.timeBuf.subarray(this.timeBuf.length - 2048));
        for (let i = 0; i < midSpec.length && i < accumMidSpec.length; i++) {
          accumMidSpec[i] += midSpec[i];
        }
        for (let i = 0; i < fastSpec.length && i < accumFastSpec.length; i++) {
          accumFastSpec[i] += fastSpec[i];
        }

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

            const avgMid = new Float32Array(accumMidSpec.length);
            for (let i = 0; i < accumMidSpec.length; i++) {
              avgMid[i] = accumMidSpec[i] / specFrames;
            }
            this.midNoiseProfile = avgMid;

            const avgFast = new Float32Array(accumFastSpec.length);
            for (let i = 0; i < accumFastSpec.length; i++) {
              avgFast[i] = accumFastSpec[i] / specFrames;
            }
            this.fastNoiseProfile = avgFast;
          }

          samples.sort((a, b) => a - b);
          const p85 = samples[Math.floor(samples.length * 0.85)] ?? -52;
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
    const alpha = 0.08;
    for (let i = 0; i < linear.length; i++) {
      this.noiseProfile[i] = this.noiseProfile[i] * (1 - alpha) + linear[i] * alpha;
    }
  }

  private appendTakeChunk(chunk: Float32Array, sampleRate: number): void {
    if (!this.recordingTake) return;
    const maxSamples = Math.floor(sampleRate * MAX_TAKE_DURATION_SEC);
    if (this.takeTotalSamples >= maxSamples) return;
    const remaining = maxSamples - this.takeTotalSamples;
    const slice = chunk.length <= remaining ? chunk : chunk.subarray(0, remaining);
    this.takeChunks.push(new Float32Array(slice));
    this.takeTotalSamples += slice.length;
  }

  private updateEma(
    prev: Float32Array | null,
    next: Float32Array,
    alpha = 0.28
  ): Float32Array {
    if (!prev || prev.length !== next.length) {
      return new Float32Array(next);
    }
    for (let i = 0; i < next.length; i++) {
      prev[i] = prev[i] * (1 - alpha) + next[i] * alpha;
    }
    return prev;
  }

  private processWorkletHop(hop: {
    hopSamples: number;
    audioTimeSec: number;
    samples2048: Float32Array | null;
    samples4096: Float32Array | null;
    samples16384: Float32Array | null;
    recordChunk: Float32Array | null;
  }): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate || 48000;
    const nowMs = performance.now();
    const dtMs = (hop.hopSamples / sampleRate) * 1000;

    if (hop.recordChunk) {
      this.appendTakeChunk(hop.recordChunk, sampleRate);
    }

    if (nowMs < this.suppressUntilMs) {
      this.onTelemetry?.({
        rmsDb: -90,
        level: 0,
        detected: [],
        isRunning: true,
      });
      return;
    }

    const activeSamples = hop.samples2048 ?? hop.samples4096;
    if (!activeSamples) return;

    if (hop.samples16384) {
      this.cachedBass16k = hop.samples16384;
    }

    const { db } = computeRmsDb(activeSamples);
    const level = Math.max(0, Math.min(1, (db + 65) / 55));
    const dbJump = db - this.prevDb;
    this.prevDb = db;

    // Learn stationary 3-band room noise spectra (hum, fan/coil whine) during quiet ambient frames
    if (db < this.config.noiseGateDb - 2) {
      if (hop.samples16384) {
        const quietBassSpec = computeMagnitudeSpectrum(hop.samples16384);
        this.updateAmbientNoiseProfile(quietBassSpec);
      }
      if (hop.samples4096) {
        this.midNoiseProfile = this.updateEma(
          this.midNoiseProfile,
          computeMagnitudeSpectrum(hop.samples4096),
          0.08
        );
      }
      if (hop.samples2048) {
        this.fastNoiseProfile = this.updateEma(
          this.fastNoiseProfile,
          computeMagnitudeSpectrum(hop.samples2048),
          0.08
        );
      }
    }

    let detected: DetectedPitch[] = [];
    let hasOnset = dbJump > 3.2;

    if (db >= this.config.noiseGateDb) {
      const modeToUse =
        this.config.mode === 'auto' ? this.effectiveMode : this.config.mode;

      if (modeToUse === 'mono') {
        const monoBuf = hop.samples4096 ?? activeSamples;
        const single = detectMonophonicPitch(monoBuf, sampleRate, {
          a4Hz: this.config.a4Hz,
          minMidi: this.minMidi,
          maxMidi: this.maxMidi,
          noiseGateDb: this.config.noiseGateDb,
          yinThreshold: 0.12 + (1 - this.config.sensitivity) * 0.07,
        });
        if (single) detected = [single];
      } else if (hop.samples2048 && hop.samples4096) {
        const bassPcm = this.cachedBass16k ?? hop.samples4096;
        const maxNotes =
          this.expectedMidis && this.expectedMidis.length > 0
            ? Math.min(6, Math.max(3, this.expectedMidis.length + 1))
            : 5;

        const multi = detectMultiResolutionPitches(
          {
            samples2048: hop.samples2048,
            samples4096: hop.samples4096,
            samples16384: bassPcm,
            sampleRate,
          },
          {
            a4Hz: this.config.a4Hz,
            minMidi: this.minMidi,
            maxMidi: this.maxMidi,
            maxNotes,
            sensitivity: this.config.sensitivity,
            expectedMidis: this.expectedMidis,
            spectralWhitening: true,
            bassNoiseProfile:
              this.noiseProfile && this.noiseProfile.length * 2 === bassPcm.length
                ? this.noiseProfile
                : null,
            midNoiseProfile:
              this.midNoiseProfile && this.midNoiseProfile.length * 2 === hop.samples4096.length
                ? this.midNoiseProfile
                : null,
            fastNoiseProfile:
              this.fastNoiseProfile && this.fastNoiseProfile.length * 2 === hop.samples2048.length
                ? this.fastNoiseProfile
                : null,
            prevFastSpec: this.shortFastSpec,
            prevMidSpec: this.shortMidSpec,
            prevBassSpec: this.shortEnergySpec,
          }
        );

        detected = multi.detected;
        if (multi.fastFlux > 0.15) hasOnset = true;

        this.shortFastSpec = this.updateEma(this.shortFastSpec, multi.fastSpec, 0.28);
        this.shortMidSpec = this.updateEma(this.shortMidSpec, multi.midSpec, 0.28);
        this.shortEnergySpec = this.updateEma(this.shortEnergySpec, multi.bassSpec, 0.25);
      }
    } else {
      // Decay short-term spectral baselines during sub-gate silence so subsequent re-strikes register high localOnsetRatio
      if (this.shortFastSpec) for (let i = 0; i < this.shortFastSpec.length; i++) this.shortFastSpec[i] *= 0.65;
      if (this.shortMidSpec) for (let i = 0; i < this.shortMidSpec.length; i++) this.shortMidSpec[i] *= 0.65;
      if (this.shortEnergySpec) for (let i = 0; i < this.shortEnergySpec.length; i++) this.shortEnergySpec[i] *= 0.65;
    }

    const events = this.tracker.update(detected, {
      hasOnset,
      expectedMidis: this.expectedMidis,
      timestampMs: nowMs,
      dtMs,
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

  private processAnalyserFallbackFrame(): void {
    if (!this.analyser || !this.ctx || !this.timeBuf || !this.freqBuf) return;

    const nowMs = performance.now();
    const dtMs = Math.max(8, Math.min(50, nowMs - this.lastFrameTimeMs));
    this.lastFrameTimeMs = nowMs;

    this.analyser.getFloatTimeDomainData(this.timeBuf);
    if (this.recordingTake) {
      const approxNewSamples = Math.min(
        this.timeBuf.length,
        Math.max(128, Math.round((dtMs / 1000) * this.ctx.sampleRate))
      );
      this.appendTakeChunk(
        this.timeBuf.subarray(this.timeBuf.length - approxNewSamples),
        this.ctx.sampleRate
      );
    }

    if (nowMs < this.suppressUntilMs) {
      this.onTelemetry?.({
        rmsDb: -90,
        level: 0,
        detected: [],
        isRunning: true,
      });
      return;
    }

    const { db } = computeRmsDb(this.timeBuf);
    const level = Math.max(0, Math.min(1, (db + 65) / 55));

    this.analyser.getFloatFrequencyData(this.freqBuf);
    const linear = dbSpectrumToLinear(this.freqBuf);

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
            prevMagnitudes: this.shortEnergySpec,
            spectralWhitening: true,
          }
        );
      }
    }

    this.shortEnergySpec = this.updateEma(this.shortEnergySpec, linear, 0.25);

    const events = this.tracker.update(detected, {
      hasOnset,
      expectedMidis: this.expectedMidis,
      timestampMs: nowMs,
      dtMs,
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
