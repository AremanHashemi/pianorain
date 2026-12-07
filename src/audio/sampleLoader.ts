export type SampleLoadStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export interface SampleDefinition {
  midi: number;
  noteName: string;
  file: string;
  priority: 1 | 2 | 3;
}

export interface SampleMatch {
  sampleMidi: number;
  buffer: AudioBuffer;
  playbackRate: number;
  semitoneShift: number;
}

/**
 * Salamander Grand Piano (Yamaha C5) minor-third sample map covering the full 88-key range.
 * Priority 1 (C3–C6) loads first so central playable octaves switch to real samples in <500ms.
 */
export const SALAMANDER_SAMPLE_MAP: SampleDefinition[] = [
  { midi: 21, noteName: 'A0', file: 'A0.mp3', priority: 3 },
  { midi: 24, noteName: 'C1', file: 'C1.mp3', priority: 3 },
  { midi: 27, noteName: 'Ds1', file: 'Ds1.mp3', priority: 3 },
  { midi: 30, noteName: 'Fs1', file: 'Fs1.mp3', priority: 3 },
  { midi: 33, noteName: 'A1', file: 'A1.mp3', priority: 3 },
  { midi: 36, noteName: 'C2', file: 'C2.mp3', priority: 2 },
  { midi: 39, noteName: 'Ds2', file: 'Ds2.mp3', priority: 2 },
  { midi: 42, noteName: 'Fs2', file: 'Fs2.mp3', priority: 2 },
  { midi: 45, noteName: 'A2', file: 'A2.mp3', priority: 2 },
  { midi: 48, noteName: 'C3', file: 'C3.mp3', priority: 1 },
  { midi: 51, noteName: 'Ds3', file: 'Ds3.mp3', priority: 1 },
  { midi: 54, noteName: 'Fs3', file: 'Fs3.mp3', priority: 1 },
  { midi: 57, noteName: 'A3', file: 'A3.mp3', priority: 1 },
  { midi: 60, noteName: 'C4', file: 'C4.mp3', priority: 1 },
  { midi: 63, noteName: 'Ds4', file: 'Ds4.mp3', priority: 1 },
  { midi: 66, noteName: 'Fs4', file: 'Fs4.mp3', priority: 1 },
  { midi: 69, noteName: 'A4', file: 'A4.mp3', priority: 1 },
  { midi: 72, noteName: 'C5', file: 'C5.mp3', priority: 1 },
  { midi: 75, noteName: 'Ds5', file: 'Ds5.mp3', priority: 1 },
  { midi: 78, noteName: 'Fs5', file: 'Fs5.mp3', priority: 1 },
  { midi: 81, noteName: 'A5', file: 'A5.mp3', priority: 1 },
  { midi: 84, noteName: 'C6', file: 'C6.mp3', priority: 1 },
  { midi: 87, noteName: 'Ds6', file: 'Ds6.mp3', priority: 2 },
  { midi: 90, noteName: 'Fs6', file: 'Fs6.mp3', priority: 2 },
  { midi: 93, noteName: 'A6', file: 'A6.mp3', priority: 2 },
  { midi: 96, noteName: 'C7', file: 'C7.mp3', priority: 2 },
  { midi: 99, noteName: 'Ds7', file: 'Ds7.mp3', priority: 3 },
  { midi: 102, noteName: 'Fs7', file: 'Fs7.mp3', priority: 3 },
  { midi: 105, noteName: 'A7', file: 'A7.mp3', priority: 3 },
  { midi: 108, noteName: 'C8', file: 'C8.mp3', priority: 3 },
];

const MAX_ACCEPTABLE_SHIFT_SEMITONES = 5;

function getSampleBaseUrl(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined' &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}samples/salamander/`;
}

/**
 * Finds the closest loaded sample for a target MIDI note and computes exact
 * playbackRate including custom A4 calibration tuning.
 */
export function findNearestLoadedSample(
  targetMidi: number,
  buffers: ReadonlyMap<number, AudioBuffer>,
  a4Hz = 440,
  maxShiftSemitones = MAX_ACCEPTABLE_SHIFT_SEMITONES
): SampleMatch | null {
  if (buffers.size === 0) return null;

  let bestMidi = -1;
  let bestDist = Infinity;
  for (const sampleMidi of buffers.keys()) {
    const dist = Math.abs(targetMidi - sampleMidi);
    if (dist < bestDist) {
      bestDist = dist;
      bestMidi = sampleMidi;
    }
  }

  if (bestMidi < 0 || bestDist > maxShiftSemitones) {
    return null;
  }

  const buffer = buffers.get(bestMidi);
  if (!buffer) return null;

  const semitoneShift = targetMidi - bestMidi;
  const tuningRatio = Number.isFinite(a4Hz) && a4Hz > 200 && a4Hz < 880 ? a4Hz / 440 : 1;
  const playbackRate = Math.pow(2, semitoneShift / 12) * tuningRatio;

  return {
    sampleMidi: bestMidi,
    buffer,
    playbackRate,
    semitoneShift,
  };
}

type StatusListener = (status: SampleLoadStatus, loadedCount: number, totalCount: number) => void;

export class PianoSampleBank {
  private buffers = new Map<number, AudioBuffer>();
  private status: SampleLoadStatus = 'idle';
  private loadingPromise: Promise<void> | null = null;
  private listeners = new Set<StatusListener>();
  private ctxRef: AudioContext | null = null;

  public getStatus(): { status: SampleLoadStatus; loadedCount: number; totalCount: number } {
    return {
      status: this.status,
      loadedCount: this.buffers.size,
      totalCount: SALAMANDER_SAMPLE_MAP.length,
    };
  }

  public subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.status, this.buffers.size, SALAMANDER_SAMPLE_MAP.length);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const count = this.buffers.size;
    const total = SALAMANDER_SAMPLE_MAP.length;
    this.listeners.forEach((fn) => fn(this.status, count, total));
  }

  public getNearestSample(midi: number, a4Hz: number): SampleMatch | null {
    return findNearestLoadedSample(midi, this.buffers, a4Hz);
  }

  public preload(ctx: AudioContext): Promise<void> {
    // Decoded AudioBuffers are sample-rate independent in Web Audio and reusable across rebuilt AudioContexts
    if (this.buffers.size >= SALAMANDER_SAMPLE_MAP.length) {
      this.ctxRef = ctx;
      if (this.status !== 'ready') {
        this.status = 'ready';
        this.emit();
      }
      return Promise.resolve();
    }
    if (this.status === 'ready' && this.ctxRef === ctx) {
      return Promise.resolve();
    }
    if (this.loadingPromise && this.ctxRef === ctx) {
      return this.loadingPromise;
    }
    if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') {
      this.status = 'fallback';
      this.emit();
      return Promise.resolve();
    }

    this.ctxRef = ctx;
    this.loadingPromise = null;
    if (this.buffers.size < 8) {
      this.status = 'loading';
      this.emit();
    }

    const baseUrl = getSampleBaseUrl();
    const groups: SampleDefinition[][] = [
      SALAMANDER_SAMPLE_MAP.filter((s) => s.priority === 1),
      SALAMANDER_SAMPLE_MAP.filter((s) => s.priority === 2),
      SALAMANDER_SAMPLE_MAP.filter((s) => s.priority === 3),
    ];

    const decodeAudioSafe = (arrayBuf: ArrayBuffer): Promise<AudioBuffer> => {
      return new Promise((resolve, reject) => {
        try {
          const maybePromise = ctx.decodeAudioData(
            arrayBuf.slice(0),
            (decoded) => resolve(decoded),
            (err) => reject(err)
          );
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve, reject);
          }
        } catch (err) {
          reject(err);
        }
      });
    };

    const loadOne = async (def: SampleDefinition): Promise<void> => {
      if (this.buffers.has(def.midi) || this.ctxRef !== ctx) return;
      try {
        const res = await fetch(`${baseUrl}${def.file}`, { credentials: 'same-origin' });
        if (!res.ok || this.ctxRef !== ctx) return;
        const arrayBuf = await res.arrayBuffer();
        if (arrayBuf.byteLength < 1024 || this.ctxRef !== ctx) return;
        const decoded = await decodeAudioSafe(arrayBuf);
        this.buffers.set(def.midi, decoded);
        this.emit();
      } catch {
        // Ignore individual network/decode failures — procedural engine covers missing notes
      }
    };

    const run = async () => {
      for (const group of groups) {
        if (this.ctxRef !== ctx) return;
        // Load up to 4 samples concurrently per priority wave to keep main-thread decode smooth
        for (let i = 0; i < group.length; i += 4) {
          if (this.ctxRef !== ctx) return;
          const batch = group.slice(i, i + 4);
          await Promise.all(batch.map(loadOne));
        }
      }

      if (this.ctxRef !== ctx) return;
      if (this.buffers.size >= 8) {
        this.status = 'ready';
      } else {
        this.status = 'fallback';
      }
      this.emit();
      this.loadingPromise = null;
    };

    this.loadingPromise = run();
    return this.loadingPromise;
  }

  public reset(): void {
    this.buffers.clear();
    this.status = 'idle';
    this.loadingPromise = null;
    this.ctxRef = null;
    this.emit();
  }
}
