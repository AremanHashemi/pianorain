import { midiToPitchClass, pitchClassToName } from './notes';

export type ChordQuality =
  | 'maj'
  | 'min'
  | 'dim'
  | 'aug'
  | 'sus2'
  | 'sus4'
  | 'maj7'
  | 'min7'
  | '7'
  | 'dim7'
  | 'add9';

export interface ChordDefinition {
  quality: ChordQuality;
  symbol: string;
  name: string;
  intervals: number[];
  formula: string;
  character: string;
  rhFingerings: number[][]; // indexed by inversion
  lhFingerings: number[][];
}

export const CHORD_DEFINITIONS: Record<ChordQuality, ChordDefinition> = {
  maj: {
    quality: 'maj',
    symbol: '',
    name: 'Major',
    intervals: [0, 4, 7],
    formula: '1 – 3 – 5',
    character: 'Bright, stable, foundational triad',
    rhFingerings: [
      [1, 3, 5],
      [1, 2, 5],
      [1, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 1],
      [5, 3, 1],
      [5, 2, 1],
    ],
  },
  min: {
    quality: 'min',
    symbol: 'm',
    name: 'Minor',
    intervals: [0, 3, 7],
    formula: '1 – ♭3 – 5',
    character: 'Warm, melancholic, expressive triad',
    rhFingerings: [
      [1, 3, 5],
      [1, 2, 5],
      [1, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 1],
      [5, 3, 1],
      [5, 2, 1],
    ],
  },
  dim: {
    quality: 'dim',
    symbol: 'dim',
    name: 'Diminished',
    intervals: [0, 3, 6],
    formula: '1 – ♭3 – ♭5',
    character: 'Tense, dramatic passing harmony',
    rhFingerings: [
      [1, 3, 5],
      [1, 2, 5],
      [1, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 1],
      [5, 3, 1],
      [5, 2, 1],
    ],
  },
  aug: {
    quality: 'aug',
    symbol: 'aug',
    name: 'Augmented',
    intervals: [0, 4, 8],
    formula: '1 – 3 – ♯5',
    character: 'Dreamy, unresolved symmetrical lift',
    rhFingerings: [
      [1, 3, 5],
      [1, 2, 5],
      [1, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 1],
      [5, 3, 1],
      [5, 2, 1],
    ],
  },
  sus2: {
    quality: 'sus2',
    symbol: 'sus2',
    name: 'Suspended 2nd',
    intervals: [0, 2, 7],
    formula: '1 – 2 – 5',
    character: 'Open, modern pop/ambient sound',
    rhFingerings: [
      [1, 2, 5],
      [1, 3, 5],
      [1, 2, 5],
    ],
    lhFingerings: [
      [5, 4, 1],
      [5, 3, 1],
      [5, 2, 1],
    ],
  },
  sus4: {
    quality: 'sus4',
    symbol: 'sus4',
    name: 'Suspended 4th',
    intervals: [0, 5, 7],
    formula: '1 – 4 – 5',
    character: 'Anticipatory lift wanting to resolve to 3',
    rhFingerings: [
      [1, 4, 5],
      [1, 2, 5],
      [1, 3, 5],
    ],
    lhFingerings: [
      [5, 2, 1],
      [5, 3, 1],
      [5, 2, 1],
    ],
  },
  maj7: {
    quality: 'maj7',
    symbol: 'maj7',
    name: 'Major 7th',
    intervals: [0, 4, 7, 11],
    formula: '1 – 3 – 5 – 7',
    character: 'Lush, jazzy, nostalgic warmth',
    rhFingerings: [
      [1, 2, 3, 5],
      [1, 2, 4, 5],
      [1, 2, 3, 5],
      [1, 2, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 2, 1],
      [5, 3, 2, 1],
      [5, 4, 2, 1],
      [5, 3, 2, 1],
    ],
  },
  min7: {
    quality: 'min7',
    symbol: 'm7',
    name: 'Minor 7th',
    intervals: [0, 3, 7, 10],
    formula: '1 – ♭3 – 5 – ♭7',
    character: 'Smooth, soulful R&B and jazz staple',
    rhFingerings: [
      [1, 2, 3, 5],
      [1, 2, 4, 5],
      [1, 2, 3, 5],
      [1, 2, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 2, 1],
      [5, 3, 2, 1],
      [5, 4, 2, 1],
      [5, 3, 2, 1],
    ],
  },
  '7': {
    quality: '7',
    symbol: '7',
    name: 'Dominant 7th',
    intervals: [0, 4, 7, 10],
    formula: '1 – 3 – 5 – ♭7',
    character: 'Bluesy tension pulling strongly to the I chord',
    rhFingerings: [
      [1, 2, 3, 5],
      [1, 2, 4, 5],
      [1, 2, 3, 5],
      [1, 2, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 2, 1],
      [5, 3, 2, 1],
      [5, 4, 2, 1],
      [5, 3, 2, 1],
    ],
  },
  dim7: {
    quality: 'dim7',
    symbol: 'dim7',
    name: 'Diminished 7th',
    intervals: [0, 3, 6, 9],
    formula: '1 – ♭3 – ♭5 – ♭♭7',
    character: 'Cinematic tension with symmetrical minor thirds',
    rhFingerings: [
      [1, 2, 3, 5],
      [1, 2, 3, 5],
      [1, 2, 3, 5],
      [1, 2, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 2, 1],
      [5, 3, 2, 1],
      [5, 3, 2, 1],
      [5, 3, 2, 1],
    ],
  },
  add9: {
    quality: 'add9',
    symbol: 'add9',
    name: 'Major Add 9',
    intervals: [0, 4, 7, 14],
    formula: '1 – 3 – 5 – 9',
    character: 'Sparkling pop ballad voicing',
    rhFingerings: [
      [1, 2, 3, 5],
      [1, 2, 4, 5],
      [1, 2, 3, 5],
      [1, 2, 3, 5],
    ],
    lhFingerings: [
      [5, 3, 2, 1],
      [5, 3, 2, 1],
      [5, 3, 2, 1],
      [5, 3, 2, 1],
    ],
  },
};

export interface BuiltChord {
  rootPc: number;
  quality: ChordQuality;
  inversion: number;
  symbol: string;
  fullName: string;
  midiNotes: number[];
  rhFingers: number[];
  lhFingers: number[];
  definition: ChordDefinition;
}

export function buildChord(
  rootPc: number,
  quality: ChordQuality,
  octave = 4,
  inversion = 0,
  preferFlats = false
): BuiltChord {
  const def = CHORD_DEFINITIONS[quality];
  const baseMidi = (octave + 1) * 12 + (((rootPc % 12) + 12) % 12);
  const clampedInv = Math.max(0, Math.min(inversion, def.intervals.length - 1));

  const notes = def.intervals.map((iv) => baseMidi + iv);
  for (let i = 0; i < clampedInv; i++) {
    const lowest = notes.shift()!;
    notes.push(lowest + 12);
  }
  notes.sort((a, b) => a - b);

  const rootName = pitchClassToName(rootPc, preferFlats);
  const bassPc = midiToPitchClass(notes[0]);
  const bassName = pitchClassToName(bassPc, preferFlats);
  const baseSymbol = `${rootName}${def.symbol}`;
  const symbol = clampedInv > 0 && bassPc !== ((rootPc % 12) + 12) % 12 ? `${baseSymbol}/${bassName}` : baseSymbol;

  const invNames = ['Root Position', '1st Inversion', '2nd Inversion', '3rd Inversion'];
  const fullName = `${rootName} ${def.name}${clampedInv > 0 ? ` (${invNames[clampedInv]})` : ''}`;

  return {
    rootPc: ((rootPc % 12) + 12) % 12,
    quality,
    inversion: clampedInv,
    symbol,
    fullName,
    midiNotes: notes,
    rhFingers: def.rhFingerings[clampedInv] ?? def.rhFingerings[0],
    lhFingers: def.lhFingerings[clampedInv] ?? def.lhFingerings[0],
    definition: def,
  };
}

export interface ChordProgressionStep {
  roman: string;
  rootOffset: number; // semitones from tonic
  quality: ChordQuality;
}

export interface ChordProgression {
  id: string;
  name: string;
  style: string;
  steps: ChordProgressionStep[];
}

export const CHORD_PROGRESSIONS: ChordProgression[] = [
  {
    id: 'pop-4',
    name: 'Classic Pop (I – V – vi – IV)',
    style: 'Pop / Modern',
    steps: [
      { roman: 'I', rootOffset: 0, quality: 'maj' },
      { roman: 'V', rootOffset: 7, quality: 'maj' },
      { roman: 'vi', rootOffset: 9, quality: 'min' },
      { roman: 'IV', rootOffset: 5, quality: 'maj' },
    ],
  },
  {
    id: 'rodrigo-vampire',
    name: 'Dramatic Pop Ballad — vampire style (I – III7 – IV – iv)',
    style: 'Pop Ballad',
    steps: [
      { roman: 'I', rootOffset: 0, quality: 'maj' },
      { roman: 'III7', rootOffset: 4, quality: '7' },
      { roman: 'IV', rootOffset: 5, quality: 'maj' },
      { roman: 'iv', rootOffset: 5, quality: 'min' },
    ],
  },
  {
    id: 'rodrigo-drivers',
    name: 'Heartbreak Ballad — drivers license style (I – vi – IV – I)',
    style: 'Pop Ballad',
    steps: [
      { roman: 'I', rootOffset: 0, quality: 'maj' },
      { roman: 'vi', rootOffset: 9, quality: 'min' },
      { roman: 'IV', rootOffset: 5, quality: 'maj' },
      { roman: 'I', rootOffset: 0, quality: 'maj' },
    ],
  },
  {
    id: 'jazz-251',
    name: 'Jazz Cadence (ii7 – V7 – Imaj7)',
    style: 'Jazz',
    steps: [
      { roman: 'ii7', rootOffset: 2, quality: 'min7' },
      { roman: 'V7', rootOffset: 7, quality: '7' },
      { roman: 'Imaj7', rootOffset: 0, quality: 'maj7' },
    ],
  },
  {
    id: 'emotional',
    name: 'Ballad (vi – IV – I – V)',
    style: 'Ballad',
    steps: [
      { roman: 'vi', rootOffset: 9, quality: 'min' },
      { roman: 'IV', rootOffset: 5, quality: 'maj' },
      { roman: 'I', rootOffset: 0, quality: 'maj' },
      { roman: 'V', rootOffset: 7, quality: 'maj' },
    ],
  },
  {
    id: 'classic-cadence',
    name: 'Foundations (I – IV – V – I)',
    style: 'Beginner',
    steps: [
      { roman: 'I', rootOffset: 0, quality: 'maj' },
      { roman: 'IV', rootOffset: 5, quality: 'maj' },
      { roman: 'V', rootOffset: 7, quality: 'maj' },
      { roman: 'I', rootOffset: 0, quality: 'maj' },
    ],
  },
  {
    id: 'blues',
    name: 'Blues Turnaround (I7 – IV7 – I7 – V7)',
    style: 'Blues',
    steps: [
      { roman: 'I7', rootOffset: 0, quality: '7' },
      { roman: 'IV7', rootOffset: 5, quality: '7' },
      { roman: 'I7', rootOffset: 0, quality: '7' },
      { roman: 'V7', rootOffset: 7, quality: '7' },
    ],
  },
];

export interface DetectedChord {
  symbol: string;
  rootName: string;
  quality: ChordQuality | 'dyad';
  qualityName: string;
  bassName: string;
  isInversion: boolean;
  pitchClasses: number[];
  confidence: number;
}

const DETECTION_TEMPLATES: Array<{ quality: ChordQuality; pcs: number[]; priority: number }> = [
  { quality: 'maj', pcs: [0, 4, 7], priority: 10 },
  { quality: 'min', pcs: [0, 3, 7], priority: 10 },
  { quality: 'maj7', pcs: [0, 4, 7, 11], priority: 9 },
  { quality: 'min7', pcs: [0, 3, 7, 10], priority: 9 },
  { quality: '7', pcs: [0, 4, 7, 10], priority: 9 },
  { quality: 'dim', pcs: [0, 3, 6], priority: 8 },
  { quality: 'sus4', pcs: [0, 5, 7], priority: 7 },
  { quality: 'sus2', pcs: [0, 2, 7], priority: 7 },
  { quality: 'aug', pcs: [0, 4, 8], priority: 7 },
  { quality: 'dim7', pcs: [0, 3, 6, 9], priority: 8 },
  { quality: 'add9', pcs: [0, 2, 4, 7], priority: 8 },
];

export function detectChord(activeMidiNotes: number[], preferFlats = false): DetectedChord | null {
  if (activeMidiNotes.length < 2) return null;

  const sorted = [...activeMidiNotes].sort((a, b) => a - b);
  const bassPc = midiToPitchClass(sorted[0]);
  const uniquePcs = Array.from(new Set(sorted.map(midiToPitchClass)));

  if (uniquePcs.length < 2) return null;

  // Handle simple 2-note intervals cleanly (5th / 3rd dyads)
  if (uniquePcs.length === 2) {
    const interval = (uniquePcs[1] - uniquePcs[0] + 12) % 12;
    const bassName = pitchClassToName(bassPc, preferFlats);
    const otherPc = uniquePcs[0] === bassPc ? uniquePcs[1] : uniquePcs[0];
    const ivFromBass = (otherPc - bassPc + 12) % 12;
    if (ivFromBass === 7) {
      return {
        symbol: `${bassName}5`,
        rootName: bassName,
        quality: 'dyad',
        qualityName: 'Power Fifth',
        bassName,
        isInversion: false,
        pitchClasses: uniquePcs,
        confidence: 0.75,
      };
    }
    if (ivFromBass === 4 || ivFromBass === 3) {
      const q = ivFromBass === 4 ? 'maj' : 'min';
      const def = CHORD_DEFINITIONS[q];
      return {
        symbol: `${bassName}${def.symbol} (no5)`,
        rootName: bassName,
        quality: q,
        qualityName: `${def.name} Dyad`,
        bassName,
        isInversion: false,
        pitchClasses: uniquePcs,
        confidence: 0.65,
      };
    }
    if (interval === 5) {
      const rootName = pitchClassToName(otherPc, preferFlats);
      return {
        symbol: `${rootName}5/${bassName}`,
        rootName,
        quality: 'dyad',
        qualityName: 'Inverted Fifth',
        bassName,
        isInversion: true,
        pitchClasses: uniquePcs,
        confidence: 0.6,
      };
    }
    return null;
  }

  let bestMatch: { score: number; rootPc: number; quality: ChordQuality } | null = null;
  const pcSet = new Set(uniquePcs);

  for (const rootPc of uniquePcs) {
    for (const tpl of DETECTION_TEMPLATES) {
      const expected = tpl.pcs.map((iv) => (rootPc + iv) % 12);
      const matched = expected.filter((pc) => pcSet.has(pc)).length;
      const missing = expected.length - matched;
      const extra = uniquePcs.filter((pc) => !expected.includes(pc)).length;

      // Exact or near-exact match (e.g. 7th chord omitting 5th)
      if (missing > 1 || extra > 1) continue;
      if (tpl.pcs.length === 3 && missing > 0) continue;

      let score = matched * 25 - missing * 18 - extra * 20 + tpl.priority;
      if (rootPc === bassPc) score += 12; // strongly prefer root position when matching
      if (missing === 0 && extra === 0) score += 20;

      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { score, rootPc, quality: tpl.quality };
      }
    }
  }

  if (!bestMatch || bestMatch.score < 55) return null;

  const def = CHORD_DEFINITIONS[bestMatch.quality];
  const rootName = pitchClassToName(bestMatch.rootPc, preferFlats);
  const bassName = pitchClassToName(bassPc, preferFlats);
  const isInversion = bestMatch.rootPc !== bassPc;
  const symbol = isInversion ? `${rootName}${def.symbol}/${bassName}` : `${rootName}${def.symbol}`;

  return {
    symbol,
    rootName,
    quality: bestMatch.quality,
    qualityName: def.name,
    bassName,
    isInversion,
    pitchClasses: uniquePcs,
    confidence: Math.min(1, bestMatch.score / 115),
  };
}
