import { midiToFrequency } from '../music/notes';

interface ActiveVoice {
  stop: (immediate?: boolean) => void;
}

/**
 * Pure Web Audio API velocity-sensitive acoustic/electric piano synthesizer.
 * Zero external samples needed — instant startup and 100% offline.
 */
export class PianoSynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voices = new Map<number, ActiveVoice>();
  private muted = false;
  private volume = 0.72;
  private a4Hz = 440;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      // Subtle studio limiter/compressor to prevent chord clipping
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;

      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  public setA4Hz(a4Hz: number): void {
    this.a4Hz = a4Hz;
  }

  public noteOn(midi: number, velocity = 0.75, forceAudible = false): void {
    if (this.muted && !forceAudible) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    // Retrigger cleanly if already sounding
    this.noteOff(midi);

    const now = ctx.currentTime;
    const freq = midiToFrequency(midi, this.a4Hz);
    const vel = Math.max(0.12, Math.min(1, velocity));

    const voiceGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    // Velocity-sensitive brightness + piano register tracking
    const brightFreq = Math.min(12000, freq * (3.2 + vel * 5.0));
    filter.frequency.setValueAtTime(brightFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.9), now + 0.55);
    filter.Q.value = 0.7;

    // Warm piano partials: fundamental triangle + 2nd sine + subtle detuned 3rd harmonic
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);
    osc2.detune.setValueAtTime(1.8, now);
    const g2 = ctx.createGain();
    g2.gain.value = 0.32 * vel;

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, now);
    osc3.detune.setValueAtTime(-2.2, now);
    const g3 = ctx.createGain();
    g3.gain.value = 0.14 * vel;

    // Natural piano decay envelope (longer for low notes, shorter for high notes)
    const decayTime = Math.max(0.6, Math.min(3.4, 2.8 - (midi - 36) * 0.032));
    const peakGain = 0.28 * vel;

    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    voiceGain.gain.exponentialRampToValueAtTime(peakGain * 0.45, now + 0.22);
    voiceGain.gain.exponentialRampToValueAtTime(0.0008, now + decayTime);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    osc3.connect(g3);
    g3.connect(filter);

    filter.connect(voiceGain);
    if (forceAudible && this.muted) {
      const bypass = ctx.createGain();
      bypass.gain.value = this.volume;
      voiceGain.connect(bypass);
      bypass.connect(ctx.destination);
    } else {
      voiceGain.connect(this.masterGain);
    }

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);

    let stopped = false;
    const stop = (immediate = false) => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      const release = immediate ? 0.04 : 0.22;
      try {
        voiceGain.gain.cancelScheduledValues(t);
        voiceGain.gain.setValueAtTime(Math.max(0.0001, voiceGain.gain.value), t);
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, t + release);
        osc1.stop(t + release + 0.02);
        osc2.stop(t + release + 0.02);
        osc3.stop(t + release + 0.02);
      } catch {
        // oscillator may have already stopped
      }
    };

    // Auto-cleanup after natural decay
    const autoStopTimer = window.setTimeout(() => {
      if (this.voices.get(midi)?.stop === stop) {
        this.voices.delete(midi);
      }
      stop(true);
    }, (decayTime + 0.15) * 1000);

    this.voices.set(midi, {
      stop: (imm) => {
        window.clearTimeout(autoStopTimer);
        stop(imm);
      },
    });
  }

  public noteOff(midi: number): void {
    const voice = this.voices.get(midi);
    if (voice) {
      voice.stop(false);
      this.voices.delete(midi);
    }
  }

  public playTimedNote(midi: number, durationSec: number, velocity = 0.72, forceAudible = false): void {
    this.noteOn(midi, velocity, forceAudible);
    window.setTimeout(() => this.noteOff(midi), Math.max(80, durationSec * 1000));
  }

  public playChord(midis: number[], arpeggiateMs = 55, durationSec = 1.1, forceAudible = true): void {
    midis.forEach((m, idx) => {
      window.setTimeout(() => {
        this.playTimedNote(m, durationSec, 0.72, forceAudible);
      }, idx * arpeggiateMs);
    });
  }

  public stopAll(): void {
    for (const voice of this.voices.values()) {
      voice.stop(true);
    }
    this.voices.clear();
  }
}

export const pianoSynth = new PianoSynthEngine();
