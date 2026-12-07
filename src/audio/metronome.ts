export type TimeSignatureOption = '2/4' | '3/4' | '4/4' | '6/8';

export class MetronomeEngine {
  private ctx: AudioContext | null = null;
  private isRunning = false;
  private bpm = 96;
  private beatsPerBar = 4;
  private volume = 0.65;
  private currentBeat = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;
  private onBeat?: (beatIndex: number, isAccent: boolean) => void;

  public setOnBeat(cb: (beatIndex: number, isAccent: boolean) => void): void {
    this.onBeat = cb;
  }

  public setBpm(bpm: number): void {
    this.bpm = Math.max(30, Math.min(240, Math.round(bpm)));
  }

  public setTimeSignature(sig: TimeSignatureOption): void {
    const map: Record<TimeSignatureOption, number> = {
      '2/4': 2,
      '3/4': 3,
      '4/4': 4,
      '6/8': 6,
    };
    this.beatsPerBar = map[sig];
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  public teardownContext(): void {
    const oldCtx = this.ctx;
    this.ctx = null;
    if (oldCtx) {
      try {
        if ((oldCtx.state as string) !== 'closed' && typeof oldCtx.close === 'function') {
          void oldCtx.close().catch(() => {});
        }
      } catch {
        // ignore
      }
    }
  }

  public start(): void {
    if (this.isRunning) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    // If iOS Safari interrupted or closed the previous AudioContext while backgrounded, rebuild fresh
    if (this.ctx) {
      const st = this.ctx.state as string;
      if (st === 'interrupted' || st === 'closed') {
        this.teardownContext();
      }
    }

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {
        this.teardownContext();
      });
    }

    this.isRunning = true;
    this.currentBeat = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;

    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  public stop(): void {
    this.isRunning = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduler(): void {
    if (!this.ctx || !this.isRunning) return;
    const st = this.ctx.state as string;
    if (st === 'interrupted' || st === 'closed') {
      this.stop();
      this.teardownContext();
      return;
    }

    const lookaheadSec = 0.1;

    while (this.nextNoteTime < this.ctx.currentTime + lookaheadSec) {
      const beatIdx = this.currentBeat;
      const isAccent = beatIdx === 0;
      this.scheduleClick(this.nextNoteTime, isAccent);

      const delayMs = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000);
      window.setTimeout(() => {
        if (this.isRunning) {
          this.onBeat?.(beatIdx, isAccent);
        }
      }, delayMs);

      const secPerBeat = 60 / this.bpm;
      this.nextNoteTime += secPerBeat;
      this.currentBeat = (this.currentBeat + 1) % this.beatsPerBar;
    }
  }

  private scheduleClick(time: number, isAccent: boolean): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1280 : 880, time);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 620 : 440, time + 0.035);

    const amp = this.volume * (isAccent ? 0.55 : 0.34);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(amp, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.045);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + 0.05);
  }
}

export const metronomeEngine = new MetronomeEngine();
