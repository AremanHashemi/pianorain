import { buildChord, type BuiltChord, type ChordProgressionStep, type ChordQuality } from './chords';
import { type KeySignatureId, midiToNoteName, midiToPitchClass, pitchClassToName } from './notes';

export interface CircleKeyInfo {
  index: number; // 0..11 clockwise starting from C (12 o'clock)
  rootPc: number;
  majorLabel: string;
  relativeMinorPc: number;
  relativeMinorLabel: string;
  accidentals: number; // positive = sharps, negative = flats
  accidentalLabel: string;
  accidentalNotes: string[];
  preferFlats: boolean;
  staffKeySigId?: KeySignatureId;
}

export const CIRCLE_OF_FIFTHS: CircleKeyInfo[] = [
  {
    index: 0,
    rootPc: 0,
    majorLabel: 'C',
    relativeMinorPc: 9,
    relativeMinorLabel: 'Am',
    accidentals: 0,
    accidentalLabel: '0 ♯/♭',
    accidentalNotes: [],
    preferFlats: false,
    staffKeySigId: 'C',
  },
  {
    index: 1,
    rootPc: 7,
    majorLabel: 'G',
    relativeMinorPc: 4,
    relativeMinorLabel: 'Em',
    accidentals: 1,
    accidentalLabel: '1 ♯',
    accidentalNotes: ['F♯'],
    preferFlats: false,
    staffKeySigId: 'G',
  },
  {
    index: 2,
    rootPc: 2,
    majorLabel: 'D',
    relativeMinorPc: 11,
    relativeMinorLabel: 'Bm',
    accidentals: 2,
    accidentalLabel: '2 ♯',
    accidentalNotes: ['F♯', 'C♯'],
    preferFlats: false,
    staffKeySigId: 'D',
  },
  {
    index: 3,
    rootPc: 9,
    majorLabel: 'A',
    relativeMinorPc: 6,
    relativeMinorLabel: 'F♯m',
    accidentals: 3,
    accidentalLabel: '3 ♯',
    accidentalNotes: ['F♯', 'C♯', 'G♯'],
    preferFlats: false,
    staffKeySigId: 'A',
  },
  {
    index: 4,
    rootPc: 4,
    majorLabel: 'E',
    relativeMinorPc: 1,
    relativeMinorLabel: 'C♯m',
    accidentals: 4,
    accidentalLabel: '4 ♯',
    accidentalNotes: ['F♯', 'C♯', 'G♯', 'D♯'],
    preferFlats: false,
  },
  {
    index: 5,
    rootPc: 11,
    majorLabel: 'B',
    relativeMinorPc: 8,
    relativeMinorLabel: 'G♯m',
    accidentals: 5,
    accidentalLabel: '5 ♯',
    accidentalNotes: ['F♯', 'C♯', 'G♯', 'D♯', 'A♯'],
    preferFlats: false,
  },
  {
    index: 6,
    rootPc: 6,
    majorLabel: 'F♯ / G♭',
    relativeMinorPc: 3,
    relativeMinorLabel: 'D♯m / E♭m',
    accidentals: 6,
    accidentalLabel: '6 ♯ / 6 ♭',
    accidentalNotes: ['F♯', 'C♯', 'G♯', 'D♯', 'A♯', 'E♯'],
    preferFlats: false,
  },
  {
    index: 7,
    rootPc: 1,
    majorLabel: 'D♭',
    relativeMinorPc: 10,
    relativeMinorLabel: 'B♭m',
    accidentals: -5,
    accidentalLabel: '5 ♭',
    accidentalNotes: ['B♭', 'E♭', 'A♭', 'D♭', 'G♭'],
    preferFlats: true,
  },
  {
    index: 8,
    rootPc: 8,
    majorLabel: 'A♭',
    relativeMinorPc: 5,
    relativeMinorLabel: 'Fm',
    accidentals: -4,
    accidentalLabel: '4 ♭',
    accidentalNotes: ['B♭', 'E♭', 'A♭', 'D♭'],
    preferFlats: true,
  },
  {
    index: 9,
    rootPc: 3,
    majorLabel: 'E♭',
    relativeMinorPc: 0,
    relativeMinorLabel: 'Cm',
    accidentals: -3,
    accidentalLabel: '3 ♭',
    accidentalNotes: ['B♭', 'E♭', 'A♭'],
    preferFlats: true,
    staffKeySigId: 'Eb',
  },
  {
    index: 10,
    rootPc: 10,
    majorLabel: 'B♭',
    relativeMinorPc: 7,
    relativeMinorLabel: 'Gm',
    accidentals: -2,
    accidentalLabel: '2 ♭',
    accidentalNotes: ['B♭', 'E♭'],
    preferFlats: true,
    staffKeySigId: 'Bb',
  },
  {
    index: 11,
    rootPc: 5,
    majorLabel: 'F',
    relativeMinorPc: 2,
    relativeMinorLabel: 'Dm',
    accidentals: -1,
    accidentalLabel: '1 ♭',
    accidentalNotes: ['B♭'],
    preferFlats: true,
    staffKeySigId: 'F',
  },
];

export type HarmonicFunction = 'tonic' | 'subdominant' | 'dominant';

export interface DiatonicChordInfo {
  degree: number; // 1..7
  roman: string;
  harmonicFunction: HarmonicFunction;
  chord: BuiltChord;
}

const MAJOR_DIATONIC_SPEC: Array<{
  offset: number;
  quality: ChordQuality;
  roman: string;
  fn: HarmonicFunction;
}> = [
  { offset: 0, quality: 'maj', roman: 'I', fn: 'tonic' },
  { offset: 2, quality: 'min', roman: 'ii', fn: 'subdominant' },
  { offset: 4, quality: 'min', roman: 'iii', fn: 'tonic' },
  { offset: 5, quality: 'maj', roman: 'IV', fn: 'subdominant' },
  { offset: 7, quality: 'maj', roman: 'V', fn: 'dominant' },
  { offset: 9, quality: 'min', roman: 'vi', fn: 'tonic' },
  { offset: 11, quality: 'dim', roman: 'vii°', fn: 'dominant' },
];

const MINOR_DIATONIC_SPEC: Array<{
  offset: number;
  quality: ChordQuality;
  roman: string;
  fn: HarmonicFunction;
}> = [
  { offset: 0, quality: 'min', roman: 'i', fn: 'tonic' },
  { offset: 2, quality: 'dim', roman: 'ii°', fn: 'subdominant' },
  { offset: 3, quality: 'maj', roman: 'III', fn: 'tonic' },
  { offset: 5, quality: 'min', roman: 'iv', fn: 'subdominant' },
  { offset: 7, quality: 'min', roman: 'v', fn: 'dominant' },
  { offset: 8, quality: 'maj', roman: 'VI', fn: 'subdominant' },
  { offset: 10, quality: 'maj', roman: 'VII', fn: 'dominant' },
];

/**
 * Returns all 7 diatonic triads for a major or natural minor key,
 * tagged with Roman numeral and functional harmony role.
 */
export function getDiatonicChords(
  rootPc: number,
  mode: 'major' | 'minor' = 'major',
  octave = 4
): DiatonicChordInfo[] {
  const specs = mode === 'major' ? MAJOR_DIATONIC_SPEC : MINOR_DIATONIC_SPEC;
  return specs.map((spec, idx) => ({
    degree: idx + 1,
    roman: spec.roman,
    harmonicFunction: spec.fn,
    chord: buildChord((rootPc + spec.offset) % 12, spec.quality, octave, 0),
  }));
}

export interface VoiceLedChordStep {
  roman: string;
  chord: BuiltChord;
  commonToneMidis: number[];
  semitoneMotion: number;
  inversionLabel: string;
}

const INVERSION_LABELS = ['Root', '1st inv', '2nd inv', '3rd inv'];

function computeVoiceDistance(prevMidis: number[], nextMidis: number[]): number {
  const sortedPrev = [...prevMidis].sort((a, b) => a - b);
  const sortedNext = [...nextMidis].sort((a, b) => a - b);
  const len = Math.max(sortedPrev.length, sortedNext.length);
  let total = 0;
  for (let i = 0; i < len; i++) {
    const a = sortedPrev[Math.min(i, sortedPrev.length - 1)];
    const b = sortedNext[Math.min(i, sortedNext.length - 1)];
    total += Math.abs(b - a);
  }
  return total;
}

/**
 * Optimizes chord inversions across a progression to minimize hand movement
 * around an ergonomic keyboard center (C4 for RH, C3 for LH), and identifies
 * shared common tones held between consecutive chords.
 */
export function optimizeVoiceLeading(
  steps: ChordProgressionStep[],
  rootPc: number,
  octave = 4
): {
  steps: VoiceLedChordStep[];
  totalSemitoneMotion: number;
  rootPositionMotion: number;
} {
  if (steps.length === 0) {
    return { steps: [], totalSemitoneMotion: 0, rootPositionMotion: 0 };
  }

  const centerMidi = octave * 12 + 12 + 4; // E4 for octave=4, E3 for octave=3
  const out: VoiceLedChordStep[] = [];
  let totalMotion = 0;

  // Baseline root-position motion for comparison
  let rootPositionMotion = 0;
  let prevRootMidis: number[] | null = null;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const stepRootPc = (rootPc + step.rootOffset) % 12;

    const rootPos = buildChord(stepRootPc, step.quality, octave, 0);
    if (prevRootMidis) {
      rootPositionMotion += computeVoiceDistance(prevRootMidis, rootPos.midiNotes);
    }
    prevRootMidis = rootPos.midiNotes;

    // Candidate voicings across inversions and adjacent octave shifts
    const maxInv = rootPos.midiNotes.length - 1;
    const candidates: BuiltChord[] = [];
    for (const oct of [octave - 1, octave, octave + 1]) {
      for (let inv = 0; inv <= maxInv; inv++) {
        const built = buildChord(stepRootPc, step.quality, oct, inv);
        const avg = built.midiNotes.reduce((s, m) => s + m, 0) / built.midiNotes.length;
        // Keep voicing comfortably near the hand center
        if (Math.abs(avg - centerMidi) <= 10) {
          candidates.push(built);
        }
      }
    }
    if (candidates.length === 0) candidates.push(rootPos);

    let best = candidates[0];
    let bestCost = Infinity;

    if (i === 0) {
      // Anchor first chord cleanly near center (prefer root position when close)
      for (const cand of candidates) {
        const avg = cand.midiNotes.reduce((s, m) => s + m, 0) / cand.midiNotes.length;
        const cost = Math.abs(avg - centerMidi) + cand.inversion * 1.5;
        if (cost < bestCost) {
          bestCost = cost;
          best = cand;
        }
      }
      out.push({
        roman: step.roman,
        chord: best,
        commonToneMidis: [],
        semitoneMotion: 0,
        inversionLabel: INVERSION_LABELS[best.inversion] ?? `Inv ${best.inversion}`,
      });
    } else {
      const prevMidis = out[i - 1].chord.midiNotes;
      const prevSet = new Set(prevMidis);

      for (const cand of candidates) {
        const dist = computeVoiceDistance(prevMidis, cand.midiNotes);
        const avg = cand.midiNotes.reduce((s, m) => s + m, 0) / cand.midiNotes.length;
        // Slight penalty for drifting far from center; bonus for shared exact MIDI notes
        const sharedCount = cand.midiNotes.filter((m) => prevSet.has(m)).length;
        const cost = dist + Math.abs(avg - centerMidi) * 0.25 - sharedCount * 0.5;
        if (cost < bestCost) {
          bestCost = cost;
          best = cand;
        }
      }

      const dist = computeVoiceDistance(prevMidis, best.midiNotes);
      const commonToneMidis = best.midiNotes.filter((m) => prevSet.has(m));
      totalMotion += dist;

      out.push({
        roman: step.roman,
        chord: best,
        commonToneMidis,
        semitoneMotion: dist,
        inversionLabel: INVERSION_LABELS[best.inversion] ?? `Inv ${best.inversion}`,
      });
    }
  }

  return {
    steps: out,
    totalSemitoneMotion: totalMotion,
    rootPositionMotion,
  };
}

/**
 * Formats a concise human-readable list of common tone note names between chords.
 */
export function formatCommonTones(midis: number[], preferFlats = false): string {
  return midis.map((m) => midiToNoteName(m, preferFlats)).join(', ');
}

/**
 * Finds the Circle of Fifths entry matching a pitch class (0..11).
 */
export function getCircleKeyByRootPc(rootPc: number): CircleKeyInfo {
  const norm = ((rootPc % 12) + 12) % 12;
  return CIRCLE_OF_FIFTHS.find((k) => k.rootPc === norm) ?? CIRCLE_OF_FIFTHS[0];
}

/**
 * Returns the relative minor/major label helper for a pitch class.
 */
export function getKeyRelationshipSummary(info: CircleKeyInfo): string {
  const dominant = pitchClassToName((info.rootPc + 7) % 12, info.preferFlats);
  const subdominant = pitchClassToName((info.rootPc + 5) % 12, info.preferFlats);
  return `Subdominant (IV): ${subdominant} · Dominant (V): ${dominant} · Relative Minor (vi): ${info.relativeMinorLabel}`;
}

export function getIntervalNameForSemitones(delta: number): string {
  const abs = Math.abs(delta);
  const dir = delta > 0 ? '+' : delta < 0 ? '−' : '';
  const names: Record<number, string> = {
    0: 'Unison',
    1: 'm2',
    2: '2nd',
    3: 'm3',
    4: 'M3',
    5: '4th',
    6: 'TT',
    7: '5th',
    8: 'm6',
    9: '6th',
    10: 'm7',
    11: '7th',
    12: '8ve',
  };
  return `${dir}${names[abs] ?? `${abs}st`}`;
}

export function getChordRootPitchClass(chord: BuiltChord): number {
  return midiToPitchClass(chord.midiNotes[0] ?? 60);
}
