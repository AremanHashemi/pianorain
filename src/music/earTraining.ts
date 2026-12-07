import { buildChord, CHORD_DEFINITIONS, type ChordQuality } from './chords';
import { midiToNoteName, midiToPitchClass, pitchClassToName } from './notes';

export type EarDrillKind = 'interval' | 'chord-quality' | 'melodic-echo' | 'scale-degree';
export type EarTier = 1 | 2 | 3;

export interface IntervalSpec {
  semitones: number;
  shortName: string;
  name: string;
  tier: EarTier;
  mnemonicAsc: string;
  mnemonicDesc: string;
  character: string;
}

export const INTERVAL_SPECS: IntervalSpec[] = [
  {
    semitones: 1,
    shortName: 'm2',
    name: 'Minor 2nd',
    tier: 3,
    mnemonicAsc: 'Jaws Theme / Pink Panther',
    mnemonicDesc: 'Für Elise opening (E → D♯)',
    character: 'Tight half-step tension',
  },
  {
    semitones: 2,
    shortName: 'M2',
    name: 'Major 2nd',
    tier: 2,
    mnemonicAsc: 'Happy Birthday ("Hap-py")',
    mnemonicDesc: 'Mary Had a Little Lamb (E → D)',
    character: 'Clean whole-step motion',
  },
  {
    semitones: 3,
    shortName: 'm3',
    name: 'Minor 3rd',
    tier: 1,
    mnemonicAsc: 'Greensleeves / Brahms Lullaby',
    mnemonicDesc: 'Hey Jude ("Hey Jude")',
    character: 'Warm, wistful minor color',
  },
  {
    semitones: 4,
    shortName: 'M3',
    name: 'Major 3rd',
    tier: 1,
    mnemonicAsc: 'Oh When the Saints / Kumbaya',
    mnemonicDesc: 'Beethoven 5th ("Da-da-da-DUM")',
    character: 'Bright, joyful major interval',
  },
  {
    semitones: 5,
    shortName: 'P4',
    name: 'Perfect 4th',
    tier: 2,
    mnemonicAsc: 'Here Comes the Bride / Amazing Grace',
    mnemonicDesc: 'O Come All Ye Faithful',
    character: 'Open, noble upward lift',
  },
  {
    semitones: 6,
    shortName: 'TT',
    name: 'Tritone (♯4 / ♭5)',
    tier: 3,
    mnemonicAsc: 'The Simpsons / Maria (West Side Story)',
    mnemonicDesc: 'Blue note pull (♭5 → 1)',
    character: 'Restless, dramatic tension',
  },
  {
    semitones: 7,
    shortName: 'P5',
    name: 'Perfect 5th',
    tier: 1,
    mnemonicAsc: 'Star Wars / Twinkle Twinkle',
    mnemonicDesc: 'Flintstones Theme',
    character: 'Strong, resonant harmonic anchor',
  },
  {
    semitones: 8,
    shortName: 'm6',
    name: 'Minor 6th',
    tier: 3,
    mnemonicAsc: 'The Entertainer (E → C)',
    mnemonicDesc: 'Love Story Theme',
    character: 'Expressive, yearning leap',
  },
  {
    semitones: 9,
    shortName: 'M6',
    name: 'Major 6th',
    tier: 2,
    mnemonicAsc: 'My Bonnie Lies Over the Ocean / NBC Chime',
    mnemonicDesc: 'Nobody Knows the Trouble I’ve Seen',
    character: 'Sweet, soaring romantic leap',
  },
  {
    semitones: 10,
    shortName: 'm7',
    name: 'Minor 7th',
    tier: 2,
    mnemonicAsc: 'Somewhere (West Side Story) / Star Trek',
    mnemonicDesc: 'Watermelon Man',
    character: 'Bluesy, jazzy dominant pull',
  },
  {
    semitones: 11,
    shortName: 'M7',
    name: 'Major 7th',
    tier: 3,
    mnemonicAsc: 'Take On Me / Pure Imagination',
    mnemonicDesc: 'I Love You (Cole Porter)',
    character: 'Lush, shimmering leading-tone pull',
  },
  {
    semitones: 12,
    shortName: 'P8',
    name: 'Perfect Octave',
    tier: 1,
    mnemonicAsc: 'Somewhere Over the Rainbow',
    mnemonicDesc: 'Willow Weep for Me',
    character: 'Pure resonant doubling',
  },
];

export interface EarChoice {
  id: string;
  label: string;
  sublabel?: string;
}

export interface EarQuestion {
  id: string;
  kind: EarDrillKind;
  tier: EarTier;
  srsKey: string;
  promptMidis: number[];
  /** Optional tonic cadence chords played before the prompt (for melodic-echo & scale-degree) */
  contextChords?: number[][];
  /** Anchor MIDI shown to the learner for piano play-back */
  anchorMidi?: number;
  /** Expected MIDI sequence if playing back on piano */
  expectedPlayMidis: number[];
  /** For simultaneous chord play-back vs sequential note play-back */
  expectSimultaneous: boolean;
  /** Correct choice ID for multiple-choice mode */
  correctChoiceId: string;
  choices: EarChoice[];
  title: string;
  explanation: string;
  mnemonic?: string;
  direction?: 'asc' | 'desc';
}

const CHORD_TIERS: Record<EarTier, ChordQuality[]> = {
  1: ['maj', 'min'],
  2: ['maj', 'min', 'dim', 'aug', 'sus4'],
  3: ['maj', 'min', 'dim', 'aug', 'maj7', 'min7', '7', 'sus4'],
};

const SCALE_DEGREE_META: Array<{
  degree: number;
  semitones: number;
  solfege: string;
  tendency: string;
  tier: EarTier;
}> = [
  { degree: 1, semitones: 0, solfege: 'Do (1)', tendency: 'Home tonic — complete rest & stability', tier: 1 },
  { degree: 2, semitones: 2, solfege: 'Re (2)', tendency: 'Gentle upward step pulling back to Do (1)', tier: 2 },
  { degree: 3, semitones: 4, solfege: 'Mi (3)', tendency: 'Warm major-third pillar of the tonic triad', tier: 1 },
  { degree: 4, semitones: 5, solfege: 'Fa (4)', tendency: 'Half-step gravity pulling down to Mi (3)', tier: 2 },
  { degree: 5, semitones: 7, solfege: 'Sol (5)', tendency: 'Dominant pillar — strong open resonance', tier: 1 },
  { degree: 6, semitones: 9, solfege: 'La (6)', tendency: 'Relative minor color — bright lyrical lift', tier: 2 },
  { degree: 7, semitones: 11, solfege: 'Ti (7)', tendency: 'Leading tone — magnetic half-step pull up to Do (1)', tier: 3 },
];

const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function getIntervalsForTier(tier: EarTier): IntervalSpec[] {
  return INTERVAL_SPECS.filter((s) => s.tier <= tier);
}

export function getChordQualitiesForTier(tier: EarTier): ChordQuality[] {
  return CHORD_TIERS[tier];
}

export function generateEarQuestion(
  kind: EarDrillKind,
  tier: EarTier,
  options?: { direction?: 'asc' | 'desc' | 'mixed'; preferredRootPc?: number }
): EarQuestion {
  const uid = `ear-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (kind === 'interval') {
    const pool = getIntervalsForTier(tier);
    const spec = pickRandom(pool);
    const dirPref = options?.direction ?? 'asc';
    const direction: 'asc' | 'desc' =
      dirPref === 'mixed' ? (Math.random() < 0.65 ? 'asc' : 'desc') : dirPref;

    const minRoot = direction === 'asc' ? 57 : 60 + spec.semitones;
    const maxRoot = direction === 'asc' ? 72 - spec.semitones : 76;
    const rootMidi = minRoot + Math.floor(Math.random() * Math.max(1, maxRoot - minRoot + 1));
    const targetMidi = direction === 'asc' ? rootMidi + spec.semitones : rootMidi - spec.semitones;

    const choices: EarChoice[] = pool.map((item) => ({
      id: String(item.semitones),
      label: item.shortName,
      sublabel: item.name,
    }));

    return {
      id: uid,
      kind,
      tier,
      srsKey: `ear:interval:${spec.semitones}`,
      promptMidis: [rootMidi, targetMidi],
      anchorMidi: rootMidi,
      expectedPlayMidis: [targetMidi],
      expectSimultaneous: false,
      correctChoiceId: String(spec.semitones),
      choices,
      title: direction === 'asc' ? 'Ascending Interval' : 'Descending Interval',
      explanation: `${midiToNoteName(rootMidi)} → ${midiToNoteName(targetMidi)} is a ${spec.name} (${spec.semitones} semitones). ${spec.character}.`,
      mnemonic: direction === 'asc' ? spec.mnemonicAsc : spec.mnemonicDesc,
      direction,
    };
  }

  if (kind === 'chord-quality') {
    const pool = getChordQualitiesForTier(tier);
    const quality = pickRandom(pool);
    const rootPc = options?.preferredRootPc ?? Math.floor(Math.random() * 12);
    const built = buildChord(rootPc, quality, 4, 0);
    const def = CHORD_DEFINITIONS[quality];

    const choices: EarChoice[] = pool.map((q) => ({
      id: q,
      label: CHORD_DEFINITIONS[q].name,
      sublabel: CHORD_DEFINITIONS[q].formula,
    }));

    return {
      id: uid,
      kind,
      tier,
      srsKey: `ear:chord:${quality}`,
      promptMidis: built.midiNotes,
      anchorMidi: built.midiNotes[0],
      expectedPlayMidis: built.midiNotes,
      expectSimultaneous: true,
      correctChoiceId: quality,
      choices,
      title: 'Chord Quality Recognition',
      explanation: `${built.symbol} (${def.name}) uses formula ${def.formula} — ${def.character}.`,
    };
  }

  if (kind === 'scale-degree') {
    const pool = SCALE_DEGREE_META.filter((d) => d.tier <= tier);
    const chosen = pickRandom(pool);
    const keyRoots = tier === 1 ? [0] : tier === 2 ? [0, 5, 7] : [0, 2, 3, 5, 7, 9, 10];
    const rootPc = options?.preferredRootPc ?? pickRandom(keyRoots);
    const tonicMidi = 60 + rootPc;
    const targetMidi = tonicMidi + chosen.semitones;
    const tonicChord = [tonicMidi - 12, tonicMidi, tonicMidi + 4, tonicMidi + 7];
    const domChord = [tonicMidi - 5, tonicMidi + 2, tonicMidi + 7, tonicMidi + 11];

    const choices: EarChoice[] = pool.map((d) => ({
      id: String(d.degree),
      label: `${d.degree}`,
      sublabel: d.solfege.split(' ')[0],
    }));

    return {
      id: uid,
      kind,
      tier,
      srsKey: `ear:degree:${chosen.degree}`,
      promptMidis: [targetMidi],
      contextChords: [tonicChord, domChord, tonicChord],
      anchorMidi: tonicMidi,
      expectedPlayMidis: [targetMidi],
      expectSimultaneous: false,
      correctChoiceId: String(chosen.degree),
      choices,
      title: `Scale Degree in ${pitchClassToName(rootPc)} Major`,
      explanation: `${midiToNoteName(targetMidi)} is ${chosen.solfege} in ${pitchClassToName(rootPc)} Major — ${chosen.tendency}.`,
    };
  }

  // Melodic Echo (Call-and-Response)
  const keyRoots = tier === 1 ? [0] : tier === 2 ? [0, 5, 7] : [0, 2, 5, 7, 10];
  const rootPc = options?.preferredRootPc ?? pickRandom(keyRoots);
  const tonicMidi = 60 + rootPc;
  const maxDegreeIdx = tier === 1 ? 4 : 6; // Tier 1 stays in 5-finger position (Do..Sol)
  const phraseLen = tier === 1 ? 3 : tier === 2 ? 4 : 5;

  const scaleMidis = MAJOR_INTERVALS.slice(0, maxDegreeIdx + 1).map((s) => tonicMidi + s);
  if (tier >= 2) scaleMidis.push(tonicMidi + 12);

  const phrase: number[] = [];
  // Start on tonic triad degree (1, 3, or 5) to ground the ear
  let curIdx = pickRandom([0, 2, Math.min(4, scaleMidis.length - 1)]);
  phrase.push(scaleMidis[curIdx]);

  for (let i = 1; i < phraseLen; i++) {
    const maxJump = tier === 1 ? 2 : tier === 2 ? 3 : 4;
    const stepChoices: number[] = [];
    for (let next = 0; next < scaleMidis.length; next++) {
      const dist = Math.abs(next - curIdx);
      if (dist > 0 && dist <= maxJump) stepChoices.push(next);
    }
    curIdx = pickRandom(stepChoices.length > 0 ? stepChoices : [0]);
    phrase.push(scaleMidis[curIdx]);
  }

  const tonicChord = [tonicMidi - 12, tonicMidi, tonicMidi + 4, tonicMidi + 7];
  const phraseNames = phrase.map((m) => midiToNoteName(m)).join(' → ');

  return {
    id: uid,
    kind: 'melodic-echo',
    tier,
    srsKey: `ear:echo:tier${tier}`,
    promptMidis: phrase,
    contextChords: [tonicChord],
    anchorMidi: phrase[0],
    expectedPlayMidis: phrase,
    expectSimultaneous: false,
    correctChoiceId: phrase.join(','),
    choices: [],
    title: `${phraseLen}-Note Melodic Echo (${pitchClassToName(rootPc)} Major)`,
    explanation: `Phrase: ${phraseNames}. Listening for stepwise motion vs. leaps builds instant play-by-ear fluency.`,
  };
}

/**
 * Checks whether a played MIDI chord (unordered pitch classes) matches the expected chord.
 */
export function doesPlayedChordMatch(playedMidis: number[], expectedMidis: number[]): boolean {
  if (expectedMidis.length === 0) return false;
  const playedPcs = new Set(playedMidis.map(midiToPitchClass));
  const expectedPcs = new Set(expectedMidis.map(midiToPitchClass));
  if (playedPcs.size < expectedPcs.size) return false;
  for (const pc of expectedPcs) {
    if (!playedPcs.has(pc)) return false;
  }
  return true;
}
