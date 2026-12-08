import { midiToFrequency } from '../music/notes';
import { PIANO_PRESETS, type PianoPresetId, type PianoPresetSpec } from './pianoPresets';
import { createHallImpulseResponse } from './reverbImpulse';
import { PianoSampleBank, type SampleLoadStatus } from './sampleLoader';

interface ActiveVoice {
  id: number;
  midi: number;
  startedAt: number;
  released: boolean;
  release: (fast?: boolean) => void;
  forceStop: () => void;
}

const MAX_POLYPHONY = 48;
/** Acoustic grand pianos have no dampers above F#6 (MIDI 90) — upper treble rings naturally */
export const UNDAMPED_MIDI_THRESHOLD = 90;

/**
 * Pianist-perspective stereo pan position across the 88-key keyboard:
 * Low bass sits slightly left (-0.38), middle C centered (0), high treble slightly right (+0.38).
 */
export function computeStereoPan(midi: number): number {
  const normalized = (midi - 60) / 48;
  return Math.max(-0.38, Math.min(0.38, normalized * 0.38));
}

/**
 * Hybrid Web Audio API piano engine:
 * - Self-hosted multi-sampled Salamander Concert Grand (Yamaha C5) with progressive background loading
 * - Upgraded inharmonic procedural acoustic/electric piano synth for instant 0ms startup & synth presets
 * - Shared stereo soundboard EQ, procedural concert-hall convolution reverb, stereo panning, and sustain pedal
 */
export class PianoSynthEngine {
  private ctx: AudioContext | null = null;
  private playableBus: GainNode | null = null;
  private previewBus: GainNode | null = null;
  private eqLow: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqHigh: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private sampleBank = new PianoSampleBank();
  private activeVoices: ActiveVoice[] = [];
  private nextVoiceId = 1;
  private heldKeys = new Set<number>();
  private sustainedNotes = new Set<number>();
  private pendingTimers = new Set<number>();

  private muted = false;
  private micActive = false;
  private volume = 0.72;
  private a4Hz = 440;
  private presetId: PianoPresetId = 'concert-grand';
  private reverbMix = 0.28;
  private sustainPedal = false;
  private unlocked = false;
  private needsAudioSessionKick = false;
  private needsRebuildOnGesture = false;

  // Cached sample-rate-keyed buffers so rebuilding AudioContext after iOS backgrounding takes <0.3ms
  private cachedHallImpulse: { sampleRate: number; buffer: AudioBuffer } | null = null;
  private cachedNoiseBuf: { sampleRate: number; buffer: AudioBuffer } | null = null;

  // Zombie AudioContext clock detector (catches iOS WebKit bug where state === 'running' while currentTime is frozen)
  private initialCtxTime = 0;
  private hasObservedClockAdvance = false;
  private lastClockCheckWallMs = 0;
  private lastClockCheckCtxSec = 0;

  private isTouchOrIOSDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isIOS =
      /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return isIOS || navigator.maxTouchPoints > 0;
  }

  public setMicActive(active: boolean): void {
    const changed = this.micActive !== active;
    this.micActive = active;
    // On iOS/WebKit, suspend any running 'playback' AudioContext before entering 'play-and-record'
    // so AVAudioSession category renegotiation does not lock out getUserMedia in Home Screen PWAs.
    if (active && changed && this.ctx && this.isTouchOrIOSDevice()) {
      this.stopAll();
      try {
        if ((this.ctx.state as string) === 'running' && typeof this.ctx.suspend === 'function') {
          void this.ctx.suspend().catch(() => { });
        }
      } catch {
        // ignore
      }
    }
    this.configureMobileAudioSession(changed);
  }

  private configureMobileAudioSession(forceCycle = false): void {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (!nav.audioSession) return;
      const desired = this.micActive ? 'play-and-record' : 'playback';
      if (forceCycle || this.needsAudioSessionKick) {
        // Cycling through 'auto' forces iOS Safari to re-activate a background-deactivated AVAudioSession
        nav.audioSession.type = 'auto';
        this.needsAudioSessionKick = false;
      }
      if (nav.audioSession.type !== desired) {
        nav.audioSession.type = desired;
      }
    } catch {
      // ignore unsupported audioSession
    }
  }

  private playSilentUnlockPulse(ctx: AudioContext): void {
    if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
      if (ctx.state === 'running') this.unlocked = true;
      return;
    }
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
      if (ctx.state === 'running') {
        this.unlocked = true;
      }
    } catch {
      // will retry on next gesture
    }
  }

  /**
   * Tears down a dead, interrupted, or background-invalidated iOS AudioContext so the next
   * user tap constructs a fresh AudioContext (identical to a page refresh, while keeping all
   * 30 decoded piano AudioBuffers cached in memory).
   */
  public teardownContext(): void {
    this.stopAll();
    this.unlocked = false;
    this.needsAudioSessionKick = true;
    this.needsRebuildOnGesture = false;
    this.hasObservedClockAdvance = false;

    const oldCtx = this.ctx;
    this.ctx = null;
    this.playableBus = null;
    this.previewBus = null;
    this.eqLow = null;
    this.eqMid = null;
    this.eqHigh = null;
    this.dryGain = null;
    this.reverbSend = null;
    this.convolver = null;
    this.noiseBuffer = null;

    if (oldCtx) {
      try {
        oldCtx.onstatechange = null;
      } catch {
        // ignore
      }
      try {
        if ((oldCtx.state as string) !== 'closed' && typeof oldCtx.close === 'function') {
          void oldCtx.close().catch(() => { });
        }
      } catch {
        // ignore
      }
    }
  }

  private isContextDeadOrStalled(ctx: AudioContext): boolean {
    const state = ctx.state as string;
    if (state === 'interrupted' || state === 'closed') {
      return true;
    }

    const nowWall = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const curTime = ctx.currentTime;

    if (curTime > this.initialCtxTime + 0.001) {
      this.hasObservedClockAdvance = true;
    }

    if (curTime > this.lastClockCheckCtxSec) {
      this.lastClockCheckCtxSec = curTime;
      this.lastClockCheckWallMs = nowWall;
      return false;
    }

    // Only check for frozen hardware clock on real browser contexts whose clock previously advanced
    if (this.hasObservedClockAdvance && state === 'running') {
      if (nowWall - this.lastClockCheckWallMs > 250) {
        return true;
      }
    } else {
      this.lastClockCheckWallMs = nowWall;
      this.lastClockCheckCtxSec = curTime;
    }

    return false;
  }

  /**
   * Synchronously unlocks Web Audio inside a mobile touch/click gesture (iOS Safari & Android Chrome)
   * and rebuilds a fresh AudioContext whenever returning from iOS app-switch, tab-switch, or screen lock.
   */
  public unlock(): void {
    if (this.needsRebuildOnGesture || (this.ctx && this.isContextDeadOrStalled(this.ctx))) {
      this.teardownContext();
    }

    this.configureMobileAudioSession(this.needsAudioSessionKick);
    const ctx = this.ensureContext();
    if (!ctx) return;

    const state = ctx.state as string;
    if (state !== 'running') {
      this.unlocked = false;
      try {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') {
          void p
            .then(() => {
              if (this.ctx === ctx && ctx.state === 'running') {
                this.playSilentUnlockPulse(ctx);
              }
            })
            .catch(() => {
              // If WebKit refuses to resume a wedged context, mark for fresh rebuild on next tap
              this.needsRebuildOnGesture = true;
            });
        }
      } catch {
        this.needsRebuildOnGesture = true;
      }
    }

    if (!this.unlocked) {
      this.playSilentUnlockPulse(ctx);
    }
  }

  /**
   * Installs global capture listeners + iOS background/BFCache lifecycle hooks so leaving
   * and returning to the webpage recovers audio 100% reliably without refreshing.
   */
  public installUnlockListeners(): () => void {
    if (typeof window === 'undefined') return () => { };

    const onGesture = (ev: Event) => {
      // Do not force AVAudioSession into 'playback' on the exact tap that enables the microphone
      if (
        ev.target instanceof Element &&
        ev.target.closest('[data-mic-trigger="true"]')
      ) {
        return;
      }
      if (
        !this.ctx ||
        !this.unlocked ||
        this.needsRebuildOnGesture ||
        this.ctx.state !== 'running' ||
        this.isContextDeadOrStalled(this.ctx)
      ) {
        this.unlock();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        this.stopAll();
        this.unlocked = false;
        this.needsAudioSessionKick = true;
        // On iOS/iPadOS/touch browsers, Safari severs CoreAudio when backgrounded; tearing down
        // the old context ensures the first tap upon return creates a brand-new live AudioContext.
        if (this.isTouchOrIOSDevice() && this.ctx) {
          this.teardownContext();
        }
      } else if (document.visibilityState === 'visible') {
        this.unlocked = false;
        this.needsAudioSessionKick = true;
        // Do NOT call ctx.resume() outside a user gesture on iOS (it wedges WebKit's interrupted state!).
        // Instead, tear down any interrupted/stalled context so the next touch starts completely fresh.
        if (this.ctx) {
          const st = this.ctx.state as string;
          if (st === 'interrupted' || st === 'closed' || this.isTouchOrIOSDevice()) {
            this.teardownContext();
          }
        }
      }
    };

    const onPageHide = () => {
      if (this.ctx) {
        this.teardownContext();
      }
    };

    const onPageShow = (e: PageTransitionEvent) => {
      this.unlocked = false;
      this.needsAudioSessionKick = true;
      if (e.persisted && this.ctx) {
        this.teardownContext();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'touchstart',
      'touchend',
      'pointerdown',
      'mousedown',
      'click',
      'keydown',
    ];
    for (const ev of events) {
      window.addEventListener(ev, onGesture, { passive: true, capture: true });
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, onGesture, { capture: true });
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.configureMobileAudioSession(false);

    if (this.ctx && (this.needsRebuildOnGesture || this.isContextDeadOrStalled(this.ctx))) {
      this.teardownContext();
    }

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.initialCtxTime = ctx.currentTime || 0;
      this.hasObservedClockAdvance = false;
      this.lastClockCheckWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.lastClockCheckCtxSec = this.initialCtxTime;

      // Detect asynchronous Siri / Phone Call / Alarm hardware interruptions on iOS
      try {
        ctx.onstatechange = () => {
          if (this.ctx !== ctx) return;
          const st = ctx.state as string;
          if (st === 'interrupted' || st === 'closed') {
            this.unlocked = false;
            this.needsAudioSessionKick = true;
            this.needsRebuildOnGesture = true;
          } else if (st === 'running') {
            this.unlocked = true;
          }
        };
      } catch {
        // ignore on mock AudioContexts
      }

      this.playableBus = ctx.createGain();
      this.playableBus.gain.value = this.muted ? 0 : this.volume;

      this.previewBus = ctx.createGain();
      this.previewBus.gain.value = this.volume;

      // Soundboard / Cabinet Body EQ
      this.eqLow = ctx.createBiquadFilter();
      this.eqLow.type = 'peaking';
      this.eqLow.frequency.value = 140;
      this.eqLow.Q.value = 0.9;

      this.eqMid = ctx.createBiquadFilter();
      this.eqMid.type = 'peaking';
      this.eqMid.frequency.value = 340;
      this.eqMid.Q.value = 0.8;

      this.eqHigh = ctx.createBiquadFilter();
      this.eqHigh.type = 'highshelf';
      this.eqHigh.frequency.value = 5400;

      // Dry / Wet Concert Hall Reverb split
      const preset = PIANO_PRESETS[this.presetId];
      const wet = Math.max(0, Math.min(0.85, this.reverbMix * preset.reverbSendMultiplier));
      const dry = Math.max(0.55, 1 - wet * 0.3);

      this.dryGain = ctx.createGain();
      this.dryGain.gain.value = dry;
      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = wet * 0.65;

      // Transparent studio limiter/compressor to keep lush chords clean
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 20;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      this.playableBus.connect(this.eqLow);
      this.previewBus.connect(this.eqLow);
      this.eqLow.connect(this.eqMid);
      this.eqMid.connect(this.eqHigh);

      this.eqHigh.connect(this.dryGain);
      this.dryGain.connect(comp);

      if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
        try {
          const sr = ctx.sampleRate || 44100;
          if (!this.cachedHallImpulse || this.cachedHallImpulse.sampleRate !== sr) {
            this.cachedHallImpulse = {
              sampleRate: sr,
              buffer: createHallImpulseResponse(ctx),
            };
          }
          this.convolver = ctx.createConvolver();
          this.convolver.buffer = this.cachedHallImpulse.buffer;
          this.eqHigh.connect(this.reverbSend);
          this.reverbSend.connect(this.convolver);
          this.convolver.connect(comp);
        } catch {
          this.convolver = null;
        }
      }

      comp.connect(ctx.destination);

      const sr = ctx.sampleRate || 44100;
      if (!this.cachedNoiseBuf || this.cachedNoiseBuf.sampleRate !== sr) {
        const nb = this.createNoiseBuffer(ctx);
        this.cachedNoiseBuf = nb ? { sampleRate: sr, buffer: nb } : null;
      }
      this.noiseBuffer = this.cachedNoiseBuf?.buffer ?? null;
      this.applyMasterTone();

      // Kick off (or instantly re-bind already-cached) Salamander Grand Piano samples
      if (PIANO_PRESETS[this.presetId].usesSamples) {
        void this.sampleBank.preload(ctx);
      }
    }

    if (this.ctx.state !== 'running') {
      try {
        const p = this.ctx.resume();
        if (p && typeof p.catch === 'function') {
          void p.catch(() => {
            this.needsRebuildOnGesture = true;
          });
        }
      } catch {
        this.needsRebuildOnGesture = true;
      }
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (typeof ctx.createBuffer !== 'function') return null;
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1, Math.floor(sampleRate * 0.22));
      const buf = ctx.createBuffer(1, length, sampleRate);
      const data = buf.getChannelData(0);
      let seed = 0x9e3779b9;
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = (seed / 2147483648) - 1;
      }
      return buf;
    } catch {
      return null;
    }
  }

  private applyMasterTone(): void {
    const preset = PIANO_PRESETS[this.presetId];
    const now = this.ctx?.currentTime ?? 0;

    if (this.eqLow) {
      this.eqLow.gain.setTargetAtTime(preset.bodyEq.lowGainDb, now, 0.02);
    }
    if (this.eqMid) {
      this.eqMid.gain.setTargetAtTime(preset.bodyEq.midGainDb, now, 0.02);
    }
    if (this.eqHigh) {
      this.eqHigh.gain.setTargetAtTime(preset.bodyEq.highShelfDb, now, 0.02);
    }

    const wet = Math.max(0, Math.min(0.85, this.reverbMix * preset.reverbSendMultiplier));
    const dry = Math.max(0.55, 1 - wet * 0.3);
    if (this.dryGain) {
      this.dryGain.gain.setTargetAtTime(dry, now, 0.02);
    }
    if (this.reverbSend) {
      this.reverbSend.gain.setTargetAtTime(wet * 0.65, now, 0.02);
    }
  }

  public preloadSamples(): void {
    const ctx = this.ensureContext();
    if (ctx && PIANO_PRESETS[this.presetId].usesSamples) {
      void this.sampleBank.preload(ctx);
    }
  }

  /**
   * Synchronously unlocks Web Audio on iOS Safari during the user's first touch gesture
   * by resuming AudioContext and playing a 1-sample silent buffer.
   */
  public unlockAudio(): void {
    this.unlock();
  }

  public getSampleStatus(): { status: SampleLoadStatus; loadedCount: number; totalCount: number } {
    return this.sampleBank.getStatus();
  }

  public subscribeSampleStatus(
    listener: (status: SampleLoadStatus, loadedCount: number, totalCount: number) => void
  ): () => void {
    return this.sampleBank.subscribe(listener);
  }

  public getPreset(): PianoPresetId {
    return this.presetId;
  }

  public setPreset(preset: PianoPresetId): void {
    if (!PIANO_PRESETS[preset]) return;
    this.presetId = preset;
    if (this.ctx) {
      this.applyMasterTone();
      if (PIANO_PRESETS[preset].usesSamples) {
        void this.sampleBank.preload(this.ctx);
      }
    }
  }

  public setReverbMix(mix: number): void {
    this.reverbMix = Math.max(0, Math.min(1, mix));
    if (this.ctx) {
      this.applyMasterTone();
    }
  }

  public isSustainPedalDown(): boolean {
    return this.sustainPedal;
  }

  public setSustainPedal(down: boolean): void {
    const wasDown = this.sustainPedal;
    this.sustainPedal = down;
    if (wasDown && !down) {
      let dampedCount = 0;
      for (const midi of this.sustainedNotes) {
        if (!this.heldKeys.has(midi) && midi <= UNDAMPED_MIDI_THRESHOLD) {
          dampedCount += this.releaseVoicesForMidi(midi, false);
        }
      }
      this.sustainedNotes.clear();
      if (dampedCount > 0 && this.ctx && this.playableBus && !this.muted) {
        this.triggerDamperThump(this.ctx, this.playableBus, Math.min(0.45, 0.14 + dampedCount * 0.04));
      }
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.playableBus && this.ctx) {
      this.playableBus.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx) {
      if (this.previewBus) {
        this.previewBus.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
      }
      if (this.playableBus && !this.muted) {
        this.playableBus.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
      }
    }
  }

  public setA4Hz(a4Hz: number): void {
    this.a4Hz = a4Hz;
  }

  public noteOn(midi: number, velocity = 0.75, forceAudible = false): void {
    if (this.muted && !forceAudible) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.playableBus || !this.previewBus) return;

    const triggerVoice = () => {
      if (!this.ctx || !this.playableBus || !this.previewBus) return;
      if (this.muted && !forceAudible) return;

      const targetBus = forceAudible && this.muted ? this.previewBus : this.playableBus;
      const preset = PIANO_PRESETS[this.presetId];
      const vel = Math.max(0.08, Math.min(1, velocity));

      // Gently crossfade any currently ringing voice on the same MIDI key instead of click-cutting
      this.releaseVoicesForMidi(midi, true);
      this.enforcePolyphonyLimit();

      this.heldKeys.add(midi);
      this.sustainedNotes.delete(midi);

      // Try sampled grand/upright voice first when enabled and nearby sample is ready
      if (preset.usesSamples) {
        const sample = this.sampleBank.getNearestSample(midi, this.a4Hz);
        if (sample && typeof this.ctx.createBufferSource === 'function') {
          this.playSampledVoice(this.ctx, targetBus, preset, midi, vel, sample.buffer, sample.playbackRate);
          return;
        }
      }

      // Zero-latency procedural acoustic/electric piano synthesis
      this.playProceduralVoice(this.ctx, targetBus, preset, midi, vel);
    };

    // On mobile (iOS Safari / Android Chrome), wait for resume() if the context is still starting up,
    // with a 160ms timeout guard so a wedged WebKit resume promise can never swallow notes forever.
    if (ctx.state && ctx.state !== 'running') {
      let fired = false;
      const fireOnce = () => {
        if (fired) return;
        fired = true;
        triggerVoice();
      };
      const fallbackTimer = window.setTimeout(() => {
        if (!fired && this.ctx === ctx && ctx.state !== 'running') {
          this.needsRebuildOnGesture = true;
        }
        fireOnce();
      }, 160);

      try {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') {
          void p
            .then(() => {
              window.clearTimeout(fallbackTimer);
              this.playSilentUnlockPulse(ctx);
              fireOnce();
            })
            .catch(() => {
              window.clearTimeout(fallbackTimer);
              this.needsRebuildOnGesture = true;
              fireOnce();
            });
          return;
        }
      } catch {
        window.clearTimeout(fallbackTimer);
        this.needsRebuildOnGesture = true;
      }
    }

    triggerVoice();
  }

  public noteOff(midi: number): void {
    this.heldKeys.delete(midi);

    // Notes above F#6 (MIDI 90) have no dampers on real acoustic pianos
    if (midi > UNDAMPED_MIDI_THRESHOLD) {
      return;
    }

    if (this.sustainPedal) {
      this.sustainedNotes.add(midi);
      return;
    }

    const releasedCount = this.releaseVoicesForMidi(midi, false);
    if (releasedCount > 0 && midi < 74 && this.ctx && this.playableBus && !this.muted) {
      this.triggerDamperThump(this.ctx, this.playableBus, 0.08);
    }
  }

  public playTimedNote(
    midi: number,
    durationSec: number,
    velocity = 0.72,
    forceAudible = false
  ): void {
    this.noteOn(midi, velocity, forceAudible);
    const timer = window.setTimeout(() => {
      this.pendingTimers.delete(timer);
      this.noteOff(midi);
    }, Math.max(80, durationSec * 1000));
    this.pendingTimers.add(timer);
  }

  public playChord(
    midis: number[],
    arpeggiateMs = 55,
    durationSec = 1.1,
    forceAudible = true
  ): void {
    this.unlock();
    midis.forEach((m, idx) => {
      const timer = window.setTimeout(() => {
        this.pendingTimers.delete(timer);
        // Subtle velocity tapering across chord notes makes arpeggios feel played by hand
        const vel = Math.max(0.55, Math.min(0.84, 0.74 - idx * 0.02 + (idx === midis.length - 1 ? 0.05 : 0)));
        this.playTimedNote(m, durationSec, vel, forceAudible);
      }, idx * arpeggiateMs);
      this.pendingTimers.add(timer);
    });
  }

  public stopAll(): void {
    for (const timer of this.pendingTimers) {
      window.clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.heldKeys.clear();
    this.sustainedNotes.clear();

    const voicesCopy = [...this.activeVoices];
    this.activeVoices = [];
    for (const voice of voicesCopy) {
      voice.forceStop();
    }
  }

  private connectWithPan(
    ctx: AudioContext,
    source: AudioNode,
    destination: AudioNode,
    midi: number
  ): void {
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(computeStereoPan(midi), ctx.currentTime);
      source.connect(panner);
      panner.connect(destination);
    } else {
      source.connect(destination);
    }
  }

  private playSampledVoice(
    ctx: AudioContext,
    targetBus: AudioNode,
    preset: PianoPresetSpec,
    midi: number,
    vel: number,
    buffer: AudioBuffer,
    playbackRate: number
  ): void {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(playbackRate, now);

    // Velocity-sensitive tone filter: soft hits stay warm/felt-like, loud hits ring bright
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.65;
    const velCurve = Math.pow(vel, 1.35);
    const startCutoff = Math.min(
      17500,
      preset.sampleFilterBaseHz + velCurve * preset.sampleFilterVelRangeHz
    );
    const sustainCutoff = Math.max(650, startCutoff * 0.56);
    filter.frequency.setValueAtTime(startCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(sustainCutoff, now + 1.35);

    const voiceGain = ctx.createGain();
    const peakGain = (0.12 + 0.78 * Math.pow(vel, 1.45)) * 0.85;
    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(peakGain, now + 0.003);

    source.connect(filter);
    filter.connect(voiceGain);
    this.connectWithPan(ctx, voiceGain, targetBus, midi);

    source.start(now);

    const voiceId = this.nextVoiceId++;
    const sampleDurationSec = Math.max(1.2, (buffer.duration || 4.5) / Math.max(0.25, playbackRate));
    const registerReleaseSec = Math.max(0.18, Math.min(0.42, 0.39 - (midi - 36) * 0.0032));

    let stopped = false;
    let cleanupTimer: number | null = null;

    const unregister = () => {
      if (cleanupTimer !== null) {
        window.clearTimeout(cleanupTimer);
        cleanupTimer = null;
      }
      this.activeVoices = this.activeVoices.filter((v) => v.id !== voiceId);
    };

    const doStop = (releaseSec: number) => {
      if (stopped) return;
      stopped = true;
      voice.released = true;
      const t = ctx.currentTime;
      try {
        voiceGain.gain.cancelScheduledValues(t);
        voiceGain.gain.setValueAtTime(Math.max(0.0001, voiceGain.gain.value), t);
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec);
        source.stop(t + releaseSec + 0.025);
      } catch {
        // source may already have ended
      }
      cleanupTimer = window.setTimeout(unregister, (releaseSec + 0.08) * 1000);
    };

    const voice: ActiveVoice = {
      id: voiceId,
      midi,
      startedAt: now,
      released: false,
      release: (fast = false) => {
        if (voice.released) return;
        doStop(fast ? 0.055 : registerReleaseSec);
      },
      forceStop: () => {
        doStop(0.025);
      },
    };

    this.activeVoices.push(voice);

    // Auto-cleanup once the natural sample tail finishes
    cleanupTimer = window.setTimeout(() => {
      unregister();
      try {
        source.stop();
      } catch {
        // already ended
      }
    }, (sampleDurationSec + 0.25) * 1000);
  }

  private playProceduralVoice(
    ctx: AudioContext,
    targetBus: AudioNode,
    preset: PianoPresetSpec,
    midi: number,
    vel: number
  ): void {
    const now = ctx.currentTime;
    const freq = midiToFrequency(midi, this.a4Hz);
    const s = preset.synth;

    const voiceGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = s.electricTine ? 0.9 : 0.72;

    const brightFreq = Math.min(
      14500,
      freq * (2.6 + Math.pow(vel, 1.2) * 6.2) * s.brightnessMult
    );
    filter.frequency.setValueAtTime(brightFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(280, freq * 1.75), now + 0.65);

    const stoppables: AudioScheduledSourceNode[] = [];

    // Piano string inharmonicity coefficient B scales gently upward with pitch
    const inharmB = s.inharmonicity * Math.pow(2, (midi - 60) / 18);
    const partialFreq = (n: number) => freq * n * Math.sqrt(1 + inharmB * n * n);

    // Unison fundamental pair (gives warm acoustic string chorus / natural beating)
    const osc1a = ctx.createOscillator();
    osc1a.type = s.electricTine ? 'sine' : 'triangle';
    osc1a.frequency.setValueAtTime(freq, now);
    osc1a.detune.setValueAtTime(-s.unisonDetuneCents * 0.5, now);
    osc1a.connect(filter);
    stoppables.push(osc1a);

    const osc1b = ctx.createOscillator();
    osc1b.type = 'sine';
    osc1b.frequency.setValueAtTime(freq, now);
    osc1b.detune.setValueAtTime(s.unisonDetuneCents * 0.5, now);
    const g1b = ctx.createGain();
    g1b.gain.value = s.electricTine ? 0.55 : 0.48;
    osc1b.connect(g1b);
    g1b.connect(filter);
    stoppables.push(osc1b);

    // Bass notes have stronger 2nd & 3rd partials relative to fundamental (wound steel strings)
    const bassBoost = midi < 48 ? 1 + ((48 - midi) / 27) * 0.65 : 1;

    // 2nd partial
    const f2 = partialFreq(2);
    if (f2 < 16000) {
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(f2, now);
      const g2 = ctx.createGain();
      g2.gain.value = (s.electricTine ? 0.24 : 0.34) * vel * bassBoost;
      osc2.connect(g2);
      g2.connect(filter);
      stoppables.push(osc2);
    }

    // 3rd partial
    const f3 = partialFreq(3);
    if (f3 < 16000) {
      const osc3 = ctx.createOscillator();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(f3, now);
      const g3 = ctx.createGain();
      g3.gain.value = (s.electricTine ? 0.1 : 0.17) * vel * bassBoost;
      osc3.connect(g3);
      g3.connect(filter);
      stoppables.push(osc3);
    }

    // 4th & 5th fast-decaying bright upper partials (or bell tine for Electric Piano)
    if (s.electricTine) {
      const tineFreq = freq * 7;
      if (tineFreq < 15500) {
        const tineOsc = ctx.createOscillator();
        tineOsc.type = 'sine';
        tineOsc.frequency.setValueAtTime(tineFreq, now);
        const tineGain = ctx.createGain();
        const tinePeak = 0.22 * Math.pow(vel, 1.5);
        tineGain.gain.setValueAtTime(0.0001, now);
        tineGain.gain.linearRampToValueAtTime(tinePeak, now + 0.002);
        tineGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        tineOsc.connect(tineGain);
        tineGain.connect(voiceGain);
        stoppables.push(tineOsc);
      }
    } else {
      const f4 = partialFreq(4);
      if (f4 < 15000) {
        const osc4 = ctx.createOscillator();
        osc4.type = 'sine';
        osc4.frequency.setValueAtTime(f4, now);
        const g4 = ctx.createGain();
        const g4Peak = 0.11 * Math.pow(vel, 1.3) * bassBoost;
        g4.gain.setValueAtTime(g4Peak, now);
        g4.gain.exponentialRampToValueAtTime(0.0002, now + 0.45);
        osc4.connect(g4);
        g4.connect(filter);
        stoppables.push(osc4);
      }

      const f5 = partialFreq(5);
      if (f5 < 14500 && vel > 0.35) {
        const osc5 = ctx.createOscillator();
        osc5.type = 'sine';
        osc5.frequency.setValueAtTime(f5, now);
        const g5 = ctx.createGain();
        const g5Peak = 0.06 * Math.pow(vel, 1.6);
        g5.gain.setValueAtTime(g5Peak, now);
        g5.gain.exponentialRampToValueAtTime(0.0002, now + 0.24);
        osc5.connect(g5);
        g5.connect(filter);
        stoppables.push(osc5);
      }
    }

    // Velocity-sensitive felt hammer strike transient
    if (this.noiseBuffer && typeof ctx.createBufferSource === 'function' && s.hammerNoiseGain > 0) {
      const hammerSrc = ctx.createBufferSource();
      hammerSrc.buffer = this.noiseBuffer;
      const hammerFilter = ctx.createBiquadFilter();
      hammerFilter.type = 'bandpass';
      hammerFilter.Q.value = 1.4;
      hammerFilter.frequency.setValueAtTime(
        Math.min(6200, Math.max(420, freq * 2.1 + s.hammerFilterHz * vel * 0.55)),
        now
      );
      const hammerGain = ctx.createGain();
      const hPeak = s.hammerNoiseGain * Math.pow(vel, 1.4);
      hammerGain.gain.setValueAtTime(0.0001, now);
      hammerGain.gain.linearRampToValueAtTime(hPeak, now + 0.0018);
      hammerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);

      hammerSrc.connect(hammerFilter);
      hammerFilter.connect(hammerGain);
      hammerGain.connect(voiceGain);
      stoppables.push(hammerSrc);
    }

    // Two-stage acoustic string decay (prompt sound -> singing aftersound)
    const decayTime = Math.max(0.85, Math.min(5.0, (4.2 - (midi - 28) * 0.042) * s.decayScale));
    const peakGain = (0.1 + 0.28 * Math.pow(vel, 1.35)) * (s.electricTine ? 0.95 : 1);

    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(peakGain, now + 0.005);
    voiceGain.gain.exponentialRampToValueAtTime(peakGain * 0.42, now + 0.24);
    voiceGain.gain.exponentialRampToValueAtTime(0.0006, now + decayTime);

    filter.connect(voiceGain);
    this.connectWithPan(ctx, voiceGain, targetBus, midi);

    for (const node of stoppables) {
      node.start(now);
    }

    const voiceId = this.nextVoiceId++;
    const registerReleaseSec = Math.max(0.18, Math.min(0.4, 0.36 - (midi - 36) * 0.003));
    let stopped = false;
    let cleanupTimer: number | null = null;

    const unregister = () => {
      if (cleanupTimer !== null) {
        window.clearTimeout(cleanupTimer);
        cleanupTimer = null;
      }
      this.activeVoices = this.activeVoices.filter((v) => v.id !== voiceId);
    };

    const doStop = (releaseSec: number) => {
      if (stopped) return;
      stopped = true;
      voice.released = true;
      const t = ctx.currentTime;
      try {
        voiceGain.gain.cancelScheduledValues(t);
        voiceGain.gain.setValueAtTime(Math.max(0.0001, voiceGain.gain.value), t);
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec);
        for (const node of stoppables) {
          try {
            node.stop(t + releaseSec + 0.02);
          } catch {
            // node may already have stopped
          }
        }
      } catch {
        // ignore
      }
      cleanupTimer = window.setTimeout(unregister, (releaseSec + 0.08) * 1000);
    };

    const voice: ActiveVoice = {
      id: voiceId,
      midi,
      startedAt: now,
      released: false,
      release: (fast = false) => {
        if (voice.released) return;
        doStop(fast ? 0.05 : registerReleaseSec);
      },
      forceStop: () => {
        doStop(0.025);
      },
    };

    this.activeVoices.push(voice);

    cleanupTimer = window.setTimeout(() => {
      unregister();
      doStop(0.04);
    }, (decayTime + 0.2) * 1000);
  }

  private triggerDamperThump(ctx: AudioContext, targetBus: AudioNode, level: number): void {
    if (!this.noiseBuffer || typeof ctx.createBufferSource !== 'function') return;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, now);

      const gain = ctx.createGain();
      const peak = Math.max(0.0005, Math.min(0.045, level * 0.05));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

      src.connect(lp);
      lp.connect(gain);
      gain.connect(targetBus);

      src.start(now);
      src.stop(now + 0.05);
    } catch {
      // ignore if AudioContext is mocked without noise playback support
    }
  }

  private releaseVoicesForMidi(midi: number, fast: boolean): number {
    let count = 0;
    for (const voice of this.activeVoices) {
      if (voice.midi === midi && !voice.released) {
        voice.release(fast);
        count++;
      }
    }
    return count;
  }

  private enforcePolyphonyLimit(): void {
    while (this.activeVoices.length >= MAX_POLYPHONY) {
      // Prefer stealing an already-released voice first, otherwise the oldest voice
      const victimIdx = this.activeVoices.findIndex((v) => v.released);
      const victim = this.activeVoices[victimIdx >= 0 ? victimIdx : 0];
      if (!victim) break;
      this.activeVoices = this.activeVoices.filter((v) => v.id !== victim.id);
      victim.forceStop();
    }
  }
}

export const pianoSynth = new PianoSynthEngine();
