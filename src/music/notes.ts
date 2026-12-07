export const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export const BLACK_KEY_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

export type KeyboardRangeId = '25' | '37' | '61' | '88';

export interface KeyboardRangeConfig {
  id: KeyboardRangeId;
  label: string;
  shortLabel: string;
  minMidi: number;
  maxMidi: number;
}

export interface FittedKeyRange {
  minMidi: number;
  maxMidi: number;
  whiteKeyCount: number;
  totalKeyCount: number;
  label: string;
}

export const KEYBOARD_RANGES: Record<KeyboardRangeId, KeyboardRangeConfig> = {
  '25': { id: '25', label: '25 Keys (C3–C5)', shortLabel: '25 Keys', minMidi: 48, maxMidi: 72 },
  '37': { id: '37', label: '37 Keys (C3–C6)', shortLabel: '37 Keys', minMidi: 48, maxMidi: 84 },
  '61': { id: '61', label: '61 Keys (C2–C7)', shortLabel: '61 Keys', minMidi: 36, maxMidi: 96 },
  '88': { id: '88', label: '88 Keys (A0–C8)', shortLabel: '88 Keys', minMidi: 21, maxMidi: 108 },
};

export function isBlackKey(midi: number): boolean {
  return BLACK_KEY_PITCH_CLASSES.has(((midi % 12) + 12) % 12);
}

export function midiToPitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function midiToOctave(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function midiToNoteName(midi: number, preferFlats = false): string {
  const pc = midiToPitchClass(midi);
  const oct = midiToOctave(midi);
  const names = preferFlats ? FLAT_NAMES : SHARP_NAMES;
  return `${names[pc]}${oct}`;
}

export function pitchClassToName(pc: number, preferFlats = false): string {
  const norm = ((pc % 12) + 12) % 12;
  return preferFlats ? FLAT_NAMES[norm] : SHARP_NAMES[norm];
}

export function noteNameToMidi(noteName: string): number {
  const match = noteName.trim().match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!match) {
    throw new Error(`Invalid note name: ${noteName}`);
  }
  const letterMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = match[1].toUpperCase();
  const accidental = match[2];
  const octave = parseInt(match[3], 10);
  let pc = letterMap[letter];
  if (accidental === '#') pc += 1;
  if (accidental === 'b') pc -= 1;
  return (octave + 1) * 12 + pc;
}

export function midiToFrequency(midi: number, a4Hz = 440): number {
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidiCents(
  freq: number,
  a4Hz = 440
): { midi: number; cents: number; exactMidi: number } {
  const exactMidi = 69 + 12 * Math.log2(freq / a4Hz);
  const midi = Math.round(exactMidi);
  const cents = Math.round((exactMidi - midi) * 100);
  return { midi, cents, exactMidi };
}

export interface KeyGeometry {
  midi: number;
  isBlack: boolean;
  x: number;      // normalized [0..1]
  width: number;  // normalized [0..1]
  name: string;
  pitchClass: number;
  octave: number;
}

// Slight realistic black-key offsets relative to the boundary between adjacent white keys
const BLACK_KEY_OFFSETS: Record<number, number> = {
  1: 0.62,  // C#
  3: 0.38,  // D#
  6: 0.64,  // F#
  8: 0.5,   // G#
  10: 0.36, // A#
};

export function getKeyLayout(minMidi: number, maxMidi: number): KeyGeometry[] {
  const whiteKeys: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    if (!isBlackKey(m)) whiteKeys.push(m);
  }
  const totalWhite = whiteKeys.length;
  const whiteWidth = 1 / totalWhite;
  const blackWidth = whiteWidth * 0.62;

  const keys: KeyGeometry[] = [];
  let whiteIndex = 0;

  for (let m = minMidi; m <= maxMidi; m++) {
    const black = isBlackKey(m);
    const pc = midiToPitchClass(m);
    const octave = midiToOctave(m);
    if (!black) {
      keys.push({
        midi: m,
        isBlack: false,
        x: whiteIndex * whiteWidth,
        width: whiteWidth,
        name: midiToNoteName(m),
        pitchClass: pc,
        octave,
      });
      whiteIndex++;
    } else {
      // Positioned around the boundary after the preceding white key
      const offsetRatio = BLACK_KEY_OFFSETS[pc] ?? 0.5;
      const center = whiteIndex * whiteWidth;
      const x = Math.max(0, Math.min(1 - blackWidth, center - blackWidth * offsetRatio));
      keys.push({
        midi: m,
        isBlack: true,
        x,
        width: blackWidth,
        name: midiToNoteName(m),
        pitchClass: pc,
        octave,
      });
    }
  }

  return keys;
}

function stepWhiteKeyDown(midi: number): number {
  let m = Math.max(21, midi - 1);
  while (m > 21 && isBlackKey(m)) m--;
  return m;
}

function stepWhiteKeyUp(midi: number): number {
  let m = Math.min(108, midi + 1);
  while (m < 108 && isBlackKey(m)) m++;
  return m;
}

/**
 * Computes the tightest playable white-key-bounded keyboard span covering all notes
 * played in a song (optionally filtered to one hand). Used by "Fit Keys" and mobile Rotate mode.
 */
export function computeSongKeyboardRange(
  notes: ReadonlyArray<{ midi: number; hand?: 'left' | 'right' }>,
  handFilter: 'both' | 'right' | 'left' = 'both',
  options?: { padWhiteKeys?: number; minSemitones?: number }
): FittedKeyRange | null {
  if (!notes || notes.length === 0) return null;

  const filtered =
    handFilter === 'both'
      ? notes
      : notes.filter((n) => (n.hand ?? 'right') === handFilter);
  const pool = filtered.length > 0 ? filtered : notes;

  let minMidi = 108;
  let maxMidi = 21;
  for (const n of pool) {
    const clamped = Math.max(21, Math.min(108, Math.round(n.midi)));
    if (clamped < minMidi) minMidi = clamped;
    if (clamped > maxMidi) maxMidi = clamped;
  }

  // Always snap boundaries outward to white keys so edge keys never clip
  while (minMidi > 21 && isBlackKey(minMidi)) minMidi--;
  while (maxMidi < 108 && isBlackKey(maxMidi)) maxMidi++;

  const padWhiteKeys = Math.max(0, options?.padWhiteKeys ?? 1);
  for (let i = 0; i < padWhiteKeys; i++) {
    minMidi = stepWhiteKeyDown(minMidi);
    maxMidi = stepWhiteKeyUp(maxMidi);
  }

  const minSemitones = Math.max(7, options?.minSemitones ?? 14);
  let expandLow = true;
  while (maxMidi - minMidi < minSemitones && (minMidi > 21 || maxMidi < 108)) {
    if (expandLow && minMidi > 21) {
      minMidi = stepWhiteKeyDown(minMidi);
    } else if (maxMidi < 108) {
      maxMidi = stepWhiteKeyUp(maxMidi);
    } else {
      minMidi = stepWhiteKeyDown(minMidi);
    }
    expandLow = !expandLow;
  }

  let whiteKeyCount = 0;
  for (let m = minMidi; m <= maxMidi; m++) {
    if (!isBlackKey(m)) whiteKeyCount++;
  }

  return {
    minMidi,
    maxMidi,
    whiteKeyCount,
    totalKeyCount: maxMidi - minMidi + 1,
    label: `${midiToNoteName(minMidi)}–${midiToNoteName(maxMidi)}`,
  };
}

export type KeySignatureId = 'C' | 'G' | 'D' | 'A' | 'F' | 'Bb' | 'Eb';

export interface KeySignatureInfo {
  id: KeySignatureId;
  label: string;
  preferFlats: boolean;
  accidentals: number; // positive = sharps, negative = flats
  alteredLetters: Record<string, 'sharp' | 'flat'>;
  scalePitchClasses: number[];
}

export const KEY_SIGNATURES: Record<KeySignatureId, KeySignatureInfo> = {
  C: {
    id: 'C',
    label: 'C Major (0 ♯/♭)',
    preferFlats: false,
    accidentals: 0,
    alteredLetters: {},
    scalePitchClasses: [0, 2, 4, 5, 7, 9, 11],
  },
  G: {
    id: 'G',
    label: 'G Major (1 ♯)',
    preferFlats: false,
    accidentals: 1,
    alteredLetters: { F: 'sharp' },
    scalePitchClasses: [7, 9, 11, 0, 2, 4, 6],
  },
  D: {
    id: 'D',
    label: 'D Major (2 ♯)',
    preferFlats: false,
    accidentals: 2,
    alteredLetters: { F: 'sharp', C: 'sharp' },
    scalePitchClasses: [2, 4, 6, 7, 9, 11, 1],
  },
  A: {
    id: 'A',
    label: 'A Major (3 ♯)',
    preferFlats: false,
    accidentals: 3,
    alteredLetters: { F: 'sharp', C: 'sharp', G: 'sharp' },
    scalePitchClasses: [9, 11, 1, 2, 4, 6, 8],
  },
  F: {
    id: 'F',
    label: 'F Major (1 ♭)',
    preferFlats: true,
    accidentals: -1,
    alteredLetters: { B: 'flat' },
    scalePitchClasses: [5, 7, 9, 10, 0, 2, 4],
  },
  Bb: {
    id: 'Bb',
    label: 'B♭ Major (2 ♭)',
    preferFlats: true,
    accidentals: -2,
    alteredLetters: { B: 'flat', E: 'flat' },
    scalePitchClasses: [10, 0, 2, 3, 5, 7, 9],
  },
  Eb: {
    id: 'Eb',
    label: 'E♭ Major (3 ♭)',
    preferFlats: true,
    accidentals: -3,
    alteredLetters: { B: 'flat', E: 'flat', A: 'flat' },
    scalePitchClasses: [3, 5, 7, 8, 10, 0, 2],
  },
};

export interface StaffNotePosition {
  diatonicStep: number; // steps above C0 (C4 = 28, E4 = 30, G2 = 18)
  letter: string;
  octave: number;
  displayedAccidental: 'sharp' | 'flat' | 'natural' | 'none';
  clefStep: number; // 0 = bottom staff line (E4 for treble, G2 for bass)
  ledgerLines: number[]; // clefStep values where ledger lines should be drawn
}

const DIATONIC_BY_PC_SHARP: Array<{ letter: string; stepOffset: number; acc: 'none' | 'sharp' }> = [
  { letter: 'C', stepOffset: 0, acc: 'none' },
  { letter: 'C', stepOffset: 0, acc: 'sharp' },
  { letter: 'D', stepOffset: 1, acc: 'none' },
  { letter: 'D', stepOffset: 1, acc: 'sharp' },
  { letter: 'E', stepOffset: 2, acc: 'none' },
  { letter: 'F', stepOffset: 3, acc: 'none' },
  { letter: 'F', stepOffset: 3, acc: 'sharp' },
  { letter: 'G', stepOffset: 4, acc: 'none' },
  { letter: 'G', stepOffset: 4, acc: 'sharp' },
  { letter: 'A', stepOffset: 5, acc: 'none' },
  { letter: 'A', stepOffset: 5, acc: 'sharp' },
  { letter: 'B', stepOffset: 6, acc: 'none' },
];

const DIATONIC_BY_PC_FLAT: Array<{ letter: string; stepOffset: number; acc: 'none' | 'flat' }> = [
  { letter: 'C', stepOffset: 0, acc: 'none' },
  { letter: 'D', stepOffset: 1, acc: 'flat' },
  { letter: 'D', stepOffset: 1, acc: 'none' },
  { letter: 'E', stepOffset: 2, acc: 'flat' },
  { letter: 'E', stepOffset: 2, acc: 'none' },
  { letter: 'F', stepOffset: 3, acc: 'none' },
  { letter: 'G', stepOffset: 4, acc: 'flat' },
  { letter: 'G', stepOffset: 4, acc: 'none' },
  { letter: 'A', stepOffset: 5, acc: 'flat' },
  { letter: 'A', stepOffset: 5, acc: 'none' },
  { letter: 'B', stepOffset: 6, acc: 'flat' },
  { letter: 'B', stepOffset: 6, acc: 'none' },
];

export function midiToStaffPosition(
  midi: number,
  clef: 'treble' | 'bass',
  keySigId: KeySignatureId = 'C'
): StaffNotePosition {
  const keySig = KEY_SIGNATURES[keySigId];
  const pc = midiToPitchClass(midi);
  const octave = midiToOctave(midi);
  const spelling = keySig.preferFlats ? DIATONIC_BY_PC_FLAT[pc] : DIATONIC_BY_PC_SHARP[pc];

  const diatonicStep = octave * 7 + spelling.stepOffset;
  // Treble bottom line = E4 (4*7 + 2 = 30), Bass bottom line = G2 (2*7 + 4 = 18)
  const bottomLineStep = clef === 'treble' ? 30 : 18;
  const clefStep = diatonicStep - bottomLineStep;

  const keySigAcc = keySig.alteredLetters[spelling.letter];
  let displayedAccidental: 'sharp' | 'flat' | 'natural' | 'none' = 'none';
  if (spelling.acc === 'none' && keySigAcc) {
    displayedAccidental = 'natural';
  } else if (spelling.acc !== 'none' && keySigAcc !== spelling.acc) {
    displayedAccidental = spelling.acc;
  }

  const ledgerLines: number[] = [];
  if (clefStep < 0) {
    for (let s = -2; s >= clefStep; s -= 2) {
      ledgerLines.push(s);
    }
  } else if (clefStep > 8) {
    for (let s = 10; s <= clefStep; s += 2) {
      ledgerLines.push(s);
    }
  }

  return {
    diatonicStep,
    letter: spelling.letter,
    octave,
    displayedAccidental,
    clefStep,
    ledgerLines,
  };
}
