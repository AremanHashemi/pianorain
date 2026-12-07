import { midiToNoteName, pitchClassToName } from './notes';

export type ScaleType =
  | 'major'
  | 'natural_minor'
  | 'harmonic_minor'
  | 'melodic_minor'
  | 'major_pentatonic'
  | 'minor_pentatonic'
  | 'blues'
  | 'dorian'
  | 'mixolydian';

export interface ScaleDefinition {
  type: ScaleType;
  name: string;
  intervals: number[]; // semitones within 1 octave (excluding octave repeat)
  formula: string;
  description: string;
  defaultRhFingering1Oct: number[];
  defaultLhFingering1Oct: number[];
}

export const SCALE_DEFINITIONS: Record<ScaleType, ScaleDefinition> = {
  major: {
    type: 'major',
    name: 'Major (Ionian)',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    formula: 'W – W – H – W – W – W – H',
    description: 'The foundation of Western harmony — bright and balanced.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3, 4, 5],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  natural_minor: {
    type: 'natural_minor',
    name: 'Natural Minor (Aeolian)',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    formula: 'W – H – W – W – H – W – W',
    description: 'Classic expressive minor sound used in pop, rock, and film.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3, 4, 5],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  harmonic_minor: {
    type: 'harmonic_minor',
    name: 'Harmonic Minor',
    intervals: [0, 2, 3, 5, 7, 8, 11],
    formula: 'W – H – W – W – H – 1½ – H',
    description: 'Raised 7th creates a strong classical pull back to the tonic.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3, 4, 5],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  melodic_minor: {
    type: 'melodic_minor',
    name: 'Melodic Minor (Asc.)',
    intervals: [0, 2, 3, 5, 7, 9, 11],
    formula: 'W – H – W – W – W – W – H',
    description: 'Smooth jazz & classical minor with raised 6th and 7th.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3, 4, 5],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  major_pentatonic: {
    type: 'major_pentatonic',
    name: 'Major Pentatonic',
    intervals: [0, 2, 4, 7, 9],
    formula: '1 – 2 – 3 – 5 – 6',
    description: 'Five-note melodic scale — nearly impossible to hit a wrong note.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3],
  },
  minor_pentatonic: {
    type: 'minor_pentatonic',
    name: 'Minor Pentatonic',
    intervals: [0, 3, 5, 7, 10],
    formula: '1 – ♭3 – 4 – 5 – ♭7',
    description: 'Essential improvisation scale for blues, soul, and rock.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3],
  },
  blues: {
    type: 'blues',
    name: 'Blues Scale',
    intervals: [0, 3, 5, 6, 7, 10],
    formula: '1 – ♭3 – 4 – ♭5 – 5 – ♭7',
    description: 'Minor pentatonic plus the expressive chromatic blue note (♭5).',
    defaultRhFingering1Oct: [1, 2, 3, 4, 1, 2, 3],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3, 1],
  },
  dorian: {
    type: 'dorian',
    name: 'Dorian Mode',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    formula: 'W – H – W – W – W – H – W',
    description: 'Uplifting minor mode with a bright natural 6th — jazz & funk favorite.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3, 4, 5],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  mixolydian: {
    type: 'mixolydian',
    name: 'Mixolydian Mode',
    intervals: [0, 2, 4, 5, 7, 9, 10],
    formula: 'W – W – H – W – W – H – W',
    description: 'Major scale with a bluesy ♭7 — iconic for rock and dominant grooves.',
    defaultRhFingering1Oct: [1, 2, 3, 1, 2, 3, 4, 5],
    defaultLhFingering1Oct: [5, 4, 3, 2, 1, 3, 2, 1],
  },
};

// Authentic major-scale fingering exceptions (key-specific piano pedagogy)
const MAJOR_RH_EXCEPTIONS: Record<number, number[]> = {
  5: [1, 2, 3, 4, 1, 2, 3, 4],  // F Major (thumb avoids Bb)
  10: [4, 1, 2, 3, 1, 2, 3, 4], // Bb Major
  3: [3, 1, 2, 3, 4, 1, 2, 3],  // Eb Major
  8: [3, 4, 1, 2, 3, 1, 2, 3],  // Ab Major
  1: [2, 3, 1, 2, 3, 4, 1, 2],  // Db Major
  6: [2, 3, 4, 1, 2, 3, 1, 2],  // F# / Gb Major
};

const MAJOR_LH_EXCEPTIONS: Record<number, number[]> = {
  11: [4, 3, 2, 1, 4, 3, 2, 1], // B Major
  6: [4, 3, 2, 1, 3, 2, 1, 4],  // F# / Gb Major
  1: [3, 2, 1, 4, 3, 2, 1, 3],  // Db Major
  8: [3, 2, 1, 4, 3, 2, 1, 3],  // Ab Major
  3: [3, 2, 1, 4, 3, 2, 1, 3],  // Eb Major
  10: [3, 2, 1, 4, 3, 2, 1, 3], // Bb Major
};

export interface ScaleStep {
  midi: number;
  noteName: string;
  degree: number; // 1-based scale degree
  rhFinger: number;
  lhFinger: number;
  direction: 'up' | 'down';
}

export function getScaleFingering(
  rootPc: number,
  scaleType: ScaleType,
  hand: 'right' | 'left',
  octaves = 1
): number[] {
  const def = SCALE_DEFINITIONS[scaleType];
  const pc = ((rootPc % 12) + 12) % 12;

  let base = hand === 'right' ? [...def.defaultRhFingering1Oct] : [...def.defaultLhFingering1Oct];
  if (scaleType === 'major') {
    if (hand === 'right' && MAJOR_RH_EXCEPTIONS[pc]) base = [...MAJOR_RH_EXCEPTIONS[pc]];
    if (hand === 'left' && MAJOR_LH_EXCEPTIONS[pc]) base = [...MAJOR_LH_EXCEPTIONS[pc]];
  }

  if (octaves <= 1) return base;

  // Extend cleanly across multiple octaves by replacing turnaround pinky with thumb cross-under
  const result: number[] = [];
  const stepCount = def.intervals.length;
  for (let oct = 0; oct < octaves; oct++) {
    for (let i = 0; i < stepCount; i++) {
      let finger = base[i] ?? 1;
      if (hand === 'right' && oct > 0 && i === 0 && finger === 5) finger = 1;
      if (hand === 'left' && oct > 0 && i === 0 && finger === 5) finger = 4;
      result.push(finger);
    }
  }
  result.push(base[stepCount] ?? (hand === 'right' ? 5 : 1));
  return result;
}

export function buildScaleSequence(
  rootPc: number,
  scaleType: ScaleType,
  startOctave = 4,
  octaves = 1,
  includeDescending = true
): ScaleStep[] {
  const def = SCALE_DEFINITIONS[scaleType];
  const normRoot = ((rootPc % 12) + 12) % 12;
  const preferFlats = [5, 10, 3, 8, 1].includes(normRoot);
  const baseMidi = (startOctave + 1) * 12 + normRoot;

  const rhFingers = getScaleFingering(normRoot, scaleType, 'right', octaves);
  const lhFingers = getScaleFingering(normRoot, scaleType, 'left', octaves);

  const ascending: ScaleStep[] = [];
  let idx = 0;
  for (let oct = 0; oct < octaves; oct++) {
    for (let i = 0; i < def.intervals.length; i++) {
      const midi = baseMidi + oct * 12 + def.intervals[i];
      ascending.push({
        midi,
        noteName: midiToNoteName(midi, preferFlats),
        degree: i + 1,
        rhFinger: rhFingers[idx] ?? 1,
        lhFinger: lhFingers[idx] ?? 1,
        direction: 'up',
      });
      idx++;
    }
  }
  // Top tonic
  const topMidi = baseMidi + octaves * 12;
  ascending.push({
    midi: topMidi,
    noteName: midiToNoteName(topMidi, preferFlats),
    degree: 1,
    rhFinger: rhFingers[idx] ?? 5,
    lhFinger: lhFingers[idx] ?? 1,
    direction: 'up',
  });

  if (!includeDescending) return ascending;

  const descending: ScaleStep[] = [];
  for (let i = ascending.length - 2; i >= 0; i--) {
    descending.push({
      ...ascending[i],
      direction: 'down',
    });
  }

  return [...ascending, ...descending];
}

export function getScaleTitle(rootPc: number, scaleType: ScaleType): string {
  const normRoot = ((rootPc % 12) + 12) % 12;
  const preferFlats = [5, 10, 3, 8, 1].includes(normRoot);
  return `${pitchClassToName(normRoot, preferFlats)} ${SCALE_DEFINITIONS[scaleType].name}`;
}
