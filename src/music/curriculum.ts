import type { ChordQuality } from './chords';
import type { SongDifficulty, SongSectionKind } from './midiParser';
import type { KeySignatureId } from './notes';
import type { ScaleType } from './scales';
import type { SongSpotlightSpec } from './songSpotlightMatcher';

export type LessonStepTargetMode =
  | 'falling-notes'
  | 'scales-chords'
  | 'sight-reading'
  | 'free-play';

export interface LessonLaunchPreset {
  mode: LessonStepTargetMode;
  // Falling Notes presets
  songId?: string;
  handFilter?: 'both' | 'right' | 'left';
  tempoScale?: number;
  practiceStyle?: 'wait' | 'flow' | 'listen';
  // Song Spotlight (chord/progression-matched section at learner's skill level)
  spotlight?: SongSpotlightSpec;
  sectionStartSec?: number;
  sectionEndSec?: number;
  sectionLabel?: string;
  sectionKind?: SongSectionKind;
  sectionStartBar?: number;
  sectionEndBar?: number;
  skillLevel?: SongDifficulty;
  matchedChordsLabel?: string;
  spotlightConceptLabel?: string;
  // Scales & Chords presets
  scalesChordsTab?: 'scales' | 'chords';
  rootPc?: number;
  scaleType?: ScaleType;
  scaleHand?: 'right' | 'left';
  chordQuality?: ChordQuality;
  progressionId?: string;
  autoStartDrill?: boolean;
  // Sight-Reading presets
  sightReadingTier?: 'tier1' | 'tier2' | 'tier3' | 'tier4';
  sightReadingKeySig?: KeySignatureId;
  sightReadingTargetNotes?: number;
}

export interface LessonStep {
  id: string;
  title: string;
  instruction: string;
  durationMin: number;
  xp: number;
  preset: LessonLaunchPreset;
}

export type UnitNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type ElectiveTrackId = 'pop' | 'classical' | 'jazz';
export type LearningTrackId = 'all' | ElectiveTrackId;

export interface LearningTrackMeta {
  id: LearningTrackId;
  title: string;
  shortTitle: string;
  tagline: string;
  accent: 'emerald' | 'fuchsia' | 'amber' | 'sky';
}

export const LEARNING_TRACKS: LearningTrackMeta[] = [
  {
    id: 'all',
    title: 'Complete 34-Day Path',
    shortTitle: 'All 34 Days',
    tagline: 'Every unit from Middle C foundations to pop grooves, jazz improv & Romantic classics',
    accent: 'emerald',
  },
  {
    id: 'pop',
    title: 'Pop & Grooves Track',
    shortTitle: 'Pop & Grooves',
    tagline: 'Modern chords, inversions, 3-3-2 syncopation, Flow Mode & iconic piano ballads',
    accent: 'fuchsia',
  },
  {
    id: 'classical',
    title: 'Classical Mastery Track',
    shortTitle: 'Classical',
    tagline: 'Grand Staff fluency, Baroque counterpoint, harmonic/melodic minor & concert repertoire',
    accent: 'amber',
  },
  {
    id: 'jazz',
    title: 'Blues, Jazz & Improv Track',
    shortTitle: 'Blues & Jazz',
    tagline: 'Pentatonics, blues scale, Dorian/Mixolydian modes, ii7–V7–Imaj7 & creative soloing',
    accent: 'sky',
  },
];

export interface DailyLesson {
  id: string;
  day: number;
  unit: UnitNumber;
  unitTitle: string;
  tracks: ElectiveTrackId[];
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  completionBonusXp: number;
  skills: string[];
  coachTip: string;
  steps: LessonStep[];
}

export interface PianistRank {
  level: number;
  title: string;
  minXp: number;
  badgeColor: string;
}

export const PIANIST_RANKS: PianistRank[] = [
  { level: 1, title: 'Key Explorer', minXp: 0, badgeColor: 'text-slate-300' },
  { level: 2, title: 'Melody Maker', minXp: 200, badgeColor: 'text-emerald-300' },
  { level: 3, title: 'Chord Builder', minXp: 500, badgeColor: 'text-sky-300' },
  { level: 4, title: 'Rhythm Keeper', minXp: 900, badgeColor: 'text-indigo-300' },
  { level: 5, title: 'Pop Balladeer', minXp: 1400, badgeColor: 'text-fuchsia-300' },
  { level: 6, title: 'Two-Hand Virtuoso', minXp: 2100, badgeColor: 'text-amber-300' },
  { level: 7, title: 'Studio Concert Pianist', minXp: 3000, badgeColor: 'text-yellow-300' },
  { level: 8, title: 'Grand Concert Master', minXp: 4500, badgeColor: 'text-rose-300' },
];

export const ALL_UNITS: UnitNumber[] = [1, 2, 3, 4, 5, 6, 7];

export const UNIT_METADATA: Record<UnitNumber, { title: string; subtitle: string; accent: string }> = {
  1: {
    title: 'Unit 1 · Foundations & First Pop Songs',
    subtitle: 'Middle C posture, right-hand melodies, triads & your first Olivia Rodrigo ballad',
    accent: 'emerald',
  },
  2: {
    title: 'Unit 2 · Two-Hand Independence & Pop Grooves',
    subtitle: 'Treble & Bass clefs, chromatic pop harmonies, and full left+right hand grooves',
    accent: 'indigo',
  },
  3: {
    title: 'Unit 3 · Expressive Artistry & Classics',
    subtitle: '6/8 ballads, Baroque counterpoint, Grand Staff reading, and recital recording',
    accent: 'amber',
  },
  4: {
    title: 'Unit 4 · Rhythm, Grooves & Flow Mode',
    subtitle: 'Graduate from Wait Mode into steady tempo, 3-3-2 syncopation, waltz bass & rock anthems',
    accent: 'fuchsia',
  },
  5: {
    title: 'Unit 5 · Minor Keys, Arpeggios & Emotional Voicing',
    subtitle: 'Natural minor keys, rolling wrist rotation, Bach broken chords & 4-flat soul ballads',
    accent: 'violet',
  },
  6: {
    title: 'Unit 6 · Blues, Jazz & Improvisation Lab',
    subtitle: 'Pentatonic soloing, 12-bar blues, ragtime stride, Dorian modes & ii7–V7–Imaj7 jazz harmony',
    accent: 'sky',
  },
  7: {
    title: 'Unit 7 · Romantic Artistry & Concert Mastery',
    subtitle: 'Slash-chord voice leading, harmonic & melodic minor, Debussy rubato & Chopin Nocturne',
    accent: 'rose',
  },
};

export const DAILY_CURRICULUM: DailyLesson[] = [
  // ================= UNIT 1 =================
  {
    id: 'day-1',
    day: 1,
    unit: 1,
    unitTitle: UNIT_METADATA[1].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Middle C & 5-Finger Control',
    subtitle: 'Locate Middle C, keep curved fingers, and play your first melody.',
    estimatedMinutes: 8,
    completionBonusXp: 60,
    skills: ['Middle C Anchor', '5-Finger RH Position', 'Treble C4–G4 Reading'],
    coachTip:
      'Rest your right thumb (1) gently on Middle C (C4) and keep one finger over each white key up to G4. Let Wait Mode move at your pace!',
    steps: [
      {
        id: 'day-1-s1',
        title: 'Warm-Up: Read 8 Middle C Notes',
        instruction: 'Practice reading C4–G4 on the Treble staff with fast monophonic pitch detection.',
        durationMin: 3,
        xp: 35,
        preset: { mode: 'sight-reading', sightReadingTier: 'tier1', sightReadingTargetNotes: 8 },
      },
      {
        id: 'day-1-s2',
        title: 'Song: Mary Had a Little Lamb (RH)',
        instruction: 'Play through in Wait Mode at 80% tempo following finger numbers 1–5.',
        durationMin: 5,
        xp: 55,
        preset: {
          mode: 'falling-notes',
          songId: 'mary-lamb',
          handFilter: 'right',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-2',
    day: 2,
    unit: 1,
    unitTitle: UNIT_METADATA[1].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'C Major Scale & Ode to Joy',
    subtitle: 'Learn the thumb-under crossover and play Beethoven’s timeless anthem.',
    estimatedMinutes: 10,
    completionBonusXp: 70,
    skills: ['C Major Scale (RH)', 'Thumb-Under 3→1', 'Stepping Melodies'],
    coachTip:
      'On the C Major scale, tuck your thumb (1) smoothly underneath finger 3 (E4) to land on F4 without twisting your wrist.',
    steps: [
      {
        id: 'day-2-s1',
        title: 'Drill: C Major Scale (Right Hand)',
        instruction: 'Complete 1 octave up & down using fingers 1-2-3-1-2-3-4-5.',
        durationMin: 4,
        xp: 45,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 0,
          scaleType: 'major',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-2-s2',
        title: 'Song: Ode to Joy (Right Hand)',
        instruction: 'Play the melody smoothly in Wait Mode at 85% speed.',
        durationMin: 6,
        xp: 60,
        preset: {
          mode: 'falling-notes',
          songId: 'ode-to-joy',
          handFilter: 'right',
          tempoScale: 0.85,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-3',
    day: 3,
    unit: 1,
    unitTitle: UNIT_METADATA[1].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Gentle Leaps & First Left-Hand Notes',
    subtitle: 'Reach a 6th interval and introduce simple left-hand bass anchors.',
    estimatedMinutes: 10,
    completionBonusXp: 75,
    skills: ['6th Interval Reach', 'Intro Two-Hand Play', 'Treble Speed'],
    coachTip:
      'Try Ode to Joy or Twinkle Twinkle with Both Hands today — your left hand only plays slow whole/half bass roots!',
    steps: [
      {
        id: 'day-3-s1',
        title: 'Sight-Reading: Middle C Accuracy',
        instruction: 'Hit 10 notes on Tier 1 trying to keep a streak without Key Hints.',
        durationMin: 3,
        xp: 40,
        preset: { mode: 'sight-reading', sightReadingTier: 'tier1', sightReadingTargetNotes: 10 },
      },
      {
        id: 'day-3-s2',
        title: 'Song: Twinkle Twinkle (Both Hands)',
        instruction: 'Coordinate right-hand melody with steady C3/F3/G3 left-hand anchors.',
        durationMin: 7,
        xp: 65,
        preset: {
          mode: 'falling-notes',
          songId: 'twinkle-twinkle',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-4',
    day: 4,
    unit: 1,
    unitTitle: UNIT_METADATA[1].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Foundational Piano Chords (I – IV – V)',
    subtitle: 'Unlock the 3-note triads that power thousands of pop and classical songs.',
    estimatedMinutes: 11,
    completionBonusXp: 80,
    skills: ['Major Triads (1-3-5)', 'Chord Voicing', 'Two-Hand Chord Rhythm'],
    coachTip:
      'Press all three keys of a triad at the exact same instant so your microphone detects a crisp, full chord.',
    steps: [
      {
        id: 'day-4-s1',
        title: 'Chord Drill: I – IV – V – I in C Major',
        instruction: 'Cycle through C, F, and G triads using fingers 1-3-5.',
        durationMin: 5,
        xp: 50,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 0,
          progressionId: 'classic-cadence',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-4-s2',
        title: 'Song Spotlight: Play I – IV – V in a Real Song',
        instruction: 'Jump straight to a matched Chorus or Intro using I – IV – V at your skill level.',
        durationMin: 4,
        xp: 65,
        preset: {
          mode: 'falling-notes',
          songId: 'jingle-bells',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'I – IV – V in C Major (C – F – G)',
            progressionId: 'classic-cadence',
            rootPc: 0,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'pop-what-was-i-made-for',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-5',
    day: 5,
    unit: 1,
    unitTitle: UNIT_METADATA[1].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Unit 1 Milestone: drivers license Ballad',
    subtitle: 'Put your triad skills to work on Olivia Rodrigo’s iconic Bb Major piano ballad.',
    estimatedMinutes: 12,
    completionBonusXp: 120,
    skills: ['Bb Major Chords', 'Pulsing Ballad Rhythm', 'I – vi – IV – I Progression'],
    coachTip:
      'Notice how Bb (D-F-Bb), Gm (D-G-Bb), and Eb (Eb-G-Bb) share top notes—you barely have to move your hand!',
    steps: [
      {
        id: 'day-5-s1',
        title: 'Chord Drill: Heartbreak Ballad (Bb Major)',
        instruction: 'Master the Bb – Gm – Eb – Bb progression before playing the full track.',
        durationMin: 5,
        xp: 55,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 10, // Bb
          progressionId: 'rodrigo-drivers',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-5-s2',
        title: 'Song Spotlight: Heartbreak Ballad Section',
        instruction: 'Jump directly into the matched Chorus or Verse using Bb – Gm – Eb – Bb at your skill level.',
        durationMin: 4,
        xp: 80,
        preset: {
          mode: 'falling-notes',
          songId: 'rodrigo-drivers-license',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'I – vi – IV – I Heartbreak Ballad',
            progressionId: 'rodrigo-drivers',
            rootPc: 10,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'pop-sign-of-the-times',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },

  // ================= UNIT 2 =================
  {
    id: 'day-6',
    day: 6,
    unit: 2,
    unitTitle: UNIT_METADATA[2].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Full Treble Staff & First Sharp (G Major)',
    subtitle: 'Expand beyond Middle C into the full Treble staff and introduce F#.',
    estimatedMinutes: 11,
    completionBonusXp: 85,
    skills: ['Full Treble Staff', 'G Major Scale (1♯)', 'Black Key Ergonomics'],
    coachTip:
      'When playing F# with finger 4 in G Major, slide your hand slightly forward toward the black keys so you don’t reach awkwardly.',
    steps: [
      {
        id: 'day-6-s1',
        title: 'Drill: G Major Scale (Right Hand)',
        instruction: 'Play G Major up & down remembering F# on the 7th degree.',
        durationMin: 5,
        xp: 50,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 7,
          scaleType: 'major',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-6-s2',
        title: 'Sight-Reading: Full Treble Staff',
        instruction: 'Read 12 notes across C4–A5 in C Major.',
        durationMin: 6,
        xp: 55,
        preset: { mode: 'sight-reading', sightReadingTier: 'tier2', sightReadingTargetNotes: 12 },
      },
    ],
  },
  {
    id: 'day-7',
    day: 7,
    unit: 2,
    unitTitle: UNIT_METADATA[2].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Left-Hand Power & Bass Clef',
    subtitle: 'Build left-hand agility and learn to read notes below Middle C.',
    estimatedMinutes: 12,
    completionBonusXp: 90,
    skills: ['Left-Hand Scale Fingering', 'Bass Clef Reading', 'Steady Bass Pulse'],
    coachTip:
      'Left-hand C Major mirrors the right hand: start on pinky (5) and cross finger 3 over your thumb onto A3!',
    steps: [
      {
        id: 'day-7-s1',
        title: 'Drill: C Major Scale (Left Hand)',
        instruction: 'Play C3–C4 up & down focusing on clean 5-4-3-2-1-3-2-1 fingering.',
        durationMin: 5,
        xp: 55,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 0,
          scaleType: 'major',
          scaleHand: 'left',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-7-s2',
        title: 'Sight-Reading: Bass Clef Essentials',
        instruction: 'Read 12 bass-clef notes (F2–C4). Use the red ghost feedback to self-correct.',
        durationMin: 7,
        xp: 60,
        preset: { mode: 'sight-reading', sightReadingTier: 'tier3', sightReadingTargetNotes: 12 },
      },
    ],
  },
  {
    id: 'day-8',
    day: 8,
    unit: 2,
    unitTitle: UNIT_METADATA[2].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Shimmering Pop Grooves (deja vu)',
    subtitle: 'Learn A Major’s three sharps and play a bright upper-register pop groove.',
    estimatedMinutes: 12,
    completionBonusXp: 95,
    skills: ['A Major (3♯)', 'Syncopated Pop Patterns', 'Upper-Register Control'],
    coachTip:
      'In deja vu, keep your right hand light and bouncy on the A and E broken chords so the chorus block chords feel bigger!',
    steps: [
      {
        id: 'day-8-s1',
        title: 'Drill: A Major Scale (Right Hand)',
        instruction: 'Get comfortable with C#, F#, and G# before diving into the song.',
        durationMin: 5,
        xp: 55,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 9,
          scaleType: 'major',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-8-s2',
        title: 'Song Spotlight: A Major Pop Hook',
        instruction: 'Jump straight into a bright A Major Chorus or Intro adapted to your skill level.',
        durationMin: 4,
        xp: 75,
        preset: {
          mode: 'falling-notes',
          songId: 'rodrigo-deja-vu',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'A Major Pop Harmony (A – E – D – F#m)',
            rootPc: 9,
            targetChords: [
              { rootPc: 9, quality: 'maj' },
              { rootPc: 4, quality: 'maj' },
              { rootPc: 2, quality: 'maj' },
              { rootPc: 6, quality: 'min' },
            ],
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'pop-someone-like-you',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-9',
    day: 9,
    unit: 2,
    unitTitle: UNIT_METADATA[2].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Pop 4-Chord Mastery & Canon in C',
    subtitle: 'Master the universal I–V–vi–IV progression and smooth two-hand coordination.',
    estimatedMinutes: 12,
    completionBonusXp: 95,
    skills: ['I – V – vi – IV Mastery', 'Two-Hand Flow', 'A-B Section Looping'],
    coachTip:
      'If any measure of Canon in C trips you up, tap A and B in the toolbar to loop just those 2 bars until effortless.',
    steps: [
      {
        id: 'day-9-s1',
        title: 'Chord Drill: Classic Pop (I – V – vi – IV)',
        instruction: 'Loop through C – G – Am – F cleanly with steady transitions.',
        durationMin: 5,
        xp: 55,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 0,
          progressionId: 'pop-4',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-9-s2',
        title: 'Song Spotlight: I – V – vi – IV Pop Chorus',
        instruction: 'Hear and play the 4-chord pop progression inside a real song section at your skill level.',
        durationMin: 4,
        xp: 75,
        preset: {
          mode: 'falling-notes',
          songId: 'canon-in-c',
          handFilter: 'both',
          tempoScale: 0.9,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Classic Pop (I – V – vi – IV)',
            progressionId: 'pop-4',
            rootPc: 0,
            preferredSectionKinds: ['chorus', 'intro', 'verse'],
            preferredSongId: 'pop-where-is-my-mind',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-10',
    day: 10,
    unit: 2,
    unitTitle: UNIT_METADATA[2].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Unit 2 Milestone: vampire Chromatic Ballad',
    subtitle: 'Unlock secondary dominants and borrowed minor chords with Olivia Rodrigo’s vampire.',
    estimatedMinutes: 14,
    completionBonusXp: 140,
    skills: ['F – A7 – Bb – Bbm', 'Chromatic Voice Leading', 'Dynamic Eighth-Note Pulse'],
    coachTip:
      'Listen to the hidden chromatic line inside your thumb: C → C# → D → Db → C. That single moving finger creates all the drama!',
    steps: [
      {
        id: 'day-10-s1',
        title: 'Chord Drill: vampire Chromatic Progression (Key F)',
        instruction: 'Practice F → A7 → Bb → Bbm in Scales & Chords until smooth.',
        durationMin: 6,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 5, // F
          progressionId: 'rodrigo-vampire',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-10-s2',
        title: 'Song Spotlight: Chromatic Ballad Hook',
        instruction: 'Jump directly to the F – A7 – Bb – Bbm Intro or Chorus adapted to your skill level.',
        durationMin: 5,
        xp: 90,
        preset: {
          mode: 'falling-notes',
          songId: 'rodrigo-vampire',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Chromatic Ballad (F – A7 – Bb – Bbm)',
            progressionId: 'rodrigo-vampire',
            rootPc: 5,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'rodrigo-vampire',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },

  // ================= UNIT 3 =================
  {
    id: 'day-11',
    day: 11,
    unit: 3,
    unitTitle: UNIT_METADATA[3].title,
    tracks: ['classical'],
    title: 'Baroque Counterpoint: Minuet in G',
    subtitle: 'Train true hand independence with Bach/Petzold’s crisp 3/4 waltz phrasing.',
    estimatedMinutes: 13,
    completionBonusXp: 105,
    skills: ['3/4 Waltz Feel', 'Independent Counterpoint', 'Key of G Sight-Reading'],
    coachTip:
      'Practice Right Hand alone first at 80% speed, then switch to Both Hands—notice how the left hand creates a flowing dialogue.',
    steps: [
      {
        id: 'day-11-s1',
        title: 'Sight-Reading: Key of G Major (1♯)',
        instruction: 'Read 12 Treble notes in G Major—remember every F is played as F#!',
        durationMin: 5,
        xp: 60,
        preset: {
          mode: 'sight-reading',
          sightReadingTier: 'tier2',
          sightReadingKeySig: 'G',
          sightReadingTargetNotes: 12,
        },
      },
      {
        id: 'day-11-s2',
        title: 'Song: Minuet in G Major (Both Hands)',
        instruction: 'Play the Baroque theme cleanly in Wait or Flow Mode.',
        durationMin: 8,
        xp: 85,
        preset: {
          mode: 'falling-notes',
          songId: 'minuet-in-g',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-12',
    day: 12,
    unit: 3,
    unitTitle: UNIT_METADATA[3].title,
    tracks: ['pop', 'classical'],
    title: 'Expressive 6/8 Arpeggios (traitor)',
    subtitle: 'Master rolling compound 6/8 broken chords in Eb Major.',
    estimatedMinutes: 13,
    completionBonusXp: 110,
    skills: ['6/8 Compound Meter', 'Rolling Arpeggios', 'Eb Major Key (3♭)'],
    coachTip:
      'Count "ONE-two-three, FOUR-five-six" as your right hand gently rolls up and back down each chord.',
    steps: [
      {
        id: 'day-12-s1',
        title: 'Drill: Eb Major Scale (Right Hand)',
        instruction: 'Feel the 3-flat shape (Bb, Eb, Ab) under your fingers.',
        durationMin: 5,
        xp: 60,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 3, // Eb
          scaleType: 'major',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-12-s2',
        title: 'Song Spotlight: 6/8 Eb Major Chorus',
        instruction: 'Jump right into the rolling Eb – Gm/G7 – Cm – Ab chorus section at your skill level.',
        durationMin: 5,
        xp: 90,
        preset: {
          mode: 'falling-notes',
          songId: 'rodrigo-traitor',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: '6/8 Flat-Key Ballad (Eb – Abmaj7 – Cm – Bbm7)',
            rootPc: 3,
            targetChords: [
              { rootPc: 3, quality: '7' },
              { rootPc: 8, quality: 'maj7' },
              { rootPc: 0, quality: 'min' },
              { rootPc: 10, quality: 'min7' },
            ],
            preferredSectionKinds: ['intro', 'verse', 'chorus'],
            preferredSongId: 'pop-glimpse-of-us',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-13',
    day: 13,
    unit: 3,
    unitTitle: UNIT_METADATA[3].title,
    tracks: ['classical'],
    title: 'Grand Staff & Für Elise',
    subtitle: 'Combine Treble & Bass reading and conquer Beethoven’s iconic handoffs.',
    estimatedMinutes: 15,
    completionBonusXp: 125,
    skills: ['Grand Staff Reading', 'A Harmonic Minor', 'LH-to-RH Arpeggio Handoffs'],
    coachTip:
      'In Für Elise, treat the Left Hand arpeggio (A2–E3–A3) and Right Hand reply (C4–E4–A4) as one single continuous wave!',
    steps: [
      {
        id: 'day-13-s1',
        title: 'Sight-Reading: Tier 4 Grand Staff',
        instruction: 'Read 14 notes alternating between Treble and Bass clefs.',
        durationMin: 6,
        xp: 70,
        preset: { mode: 'sight-reading', sightReadingTier: 'tier4', sightReadingTargetNotes: 14 },
      },
      {
        id: 'day-13-s2',
        title: 'Song: Für Elise (Main Theme)',
        instruction: 'Master the opening theme at 80% speed in Wait Mode.',
        durationMin: 9,
        xp: 95,
        preset: {
          mode: 'falling-notes',
          songId: 'fur-elise',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-14',
    day: 14,
    unit: 3,
    unitTitle: UNIT_METADATA[3].title,
    tracks: ['classical', 'jazz'],
    title: 'Grand Finale: Studio Recital & Recording',
    subtitle: 'Perform an atmospheric masterpiece and record your own MIDI take!',
    estimatedMinutes: 15,
    completionBonusXp: 200,
    skills: ['Expressive Phrasing', 'Metronome Timing', 'MIDI Performance Recording'],
    coachTip:
      'Play Satie’s Gymnopédie No. 1 with soft, even chords—then open Free Play Studio, hit Record, and capture your own performance!',
    steps: [
      {
        id: 'day-14-s1',
        title: 'Song: Gymnopédie No. 1 (Opening)',
        instruction: 'Perform the warm 3/4 waltz chords and lyrical melody.',
        durationMin: 8,
        xp: 100,
        preset: {
          mode: 'falling-notes',
          songId: 'gymnopedie-1',
          handFilter: 'both',
          tempoScale: 0.9,
          practiceStyle: 'wait',
        },
      },
      {
        id: 'day-14-s2',
        title: 'Studio Recital: Record a Take in Free Play',
        instruction: 'Improvise a chord progression or play your favorite piece and hit Record!',
        durationMin: 7,
        xp: 100,
        preset: { mode: 'free-play' },
      },
    ],
  },

  // ================= UNIT 4: RHYTHM, GROOVES & FLOW MODE =================
  {
    id: 'day-15',
    day: 15,
    unit: 4,
    unitTitle: UNIT_METADATA[4].title,
    tracks: ['pop', 'jazz'],
    title: 'Rocking Ballad Pulse & Flow Mode Intro',
    subtitle: 'Graduate from Wait Mode to steady, unbroken timing with John Lennon’s Imagine.',
    estimatedMinutes: 12,
    completionBonusXp: 115,
    skills: ['Flow Mode Timing', 'Rocking Triad Pattern', 'C – Cmaj7 – F Pulse'],
    coachTip:
      'In Flow Mode, never stop for a tiny slip—keep your steady quarter-note heartbeat moving forward just like playing with a band!',
    steps: [
      {
        id: 'day-15-s1',
        title: 'Song Spotlight: Iconic Rocking Intro (Wait Mode)',
        instruction: 'Lock in the C – Cmaj7 – F intro hook at your skill level before stepping up to Flow Mode.',
        durationMin: 4,
        xp: 65,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-imagine',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Rocking Triad Pulse (C – Cmaj7 – F)',
            rootPc: 0,
            targetChords: [
              { rootPc: 0, quality: 'maj' },
              { rootPc: 0, quality: 'maj7' },
              { rootPc: 5, quality: 'maj' },
            ],
            preferredSectionKinds: ['intro', 'verse'],
            preferredSongId: 'pop-what-was-i-made-for',
            practiceStyle: 'wait',
          },
        },
      },
      {
        id: 'day-15-s2',
        title: 'Song Spotlight: Chorus Flow Challenge',
        instruction: 'Jump directly into the Chorus and keep an unbroken pulse through the progression.',
        durationMin: 4,
        xp: 80,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-imagine',
          handFilter: 'both',
          tempoScale: 0.75,
          practiceStyle: 'flow',
          spotlight: {
            conceptLabel: 'Ballad Chorus Flow (F – G – C – E)',
            rootPc: 0,
            targetChords: [
              { rootPc: 5, quality: 'maj' },
              { rootPc: 7, quality: 'maj' },
              { rootPc: 0, quality: 'maj' },
              { rootPc: 4, quality: 'maj' },
            ],
            preferredSectionKinds: ['chorus', 'intro'],
            preferredSongId: 'pop-what-was-i-made-for',
            practiceStyle: 'flow',
          },
        },
      },
    ],
  },
  {
    id: 'day-16',
    day: 16,
    unit: 4,
    unitTitle: UNIT_METADATA[4].title,
    tracks: ['pop'],
    title: 'Gospel Pop & Smooth Chord Transitions',
    subtitle: 'Connect C – G – Am – F effortlessly and nail the iconic Let It Be walkdown.',
    estimatedMinutes: 12,
    completionBonusXp: 115,
    skills: ['Gospel Ballad Feel', 'Descending Bass Walkdown', 'Minimal Hand Jump'],
    coachTip:
      'Listen for the stepwise bass descent (F → E → D → C) at the end of the chorus—keep your fingers close to the keys so each chord lands softly.',
    steps: [
      {
        id: 'day-16-s1',
        title: 'Chord Warm-Up: Pop 4-Chord Transitions (C)',
        instruction: 'Cycle C – G – Am – F cleanly, aiming for zero hesitation between chords.',
        durationMin: 4,
        xp: 55,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 0,
          progressionId: 'pop-4',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-16-s2',
        title: 'Song Spotlight: Gospel Pop Chorus (Flow)',
        instruction: 'Jump straight into the matched C – G – Am – F Intro or Chorus at your skill level.',
        durationMin: 4,
        xp: 85,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-let-it-be',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'flow',
          spotlight: {
            conceptLabel: 'Gospel Pop (I – V – vi – IV in C)',
            progressionId: 'pop-4',
            rootPc: 0,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'classic-piano-man',
            practiceStyle: 'flow',
          },
        },
      },
    ],
  },
  {
    id: 'day-17',
    day: 17,
    unit: 4,
    unitTitle: UNIT_METADATA[4].title,
    tracks: ['pop', 'jazz'],
    title: 'Syncopated 3-3-2 Arpeggios & Mixolydian',
    subtitle: 'Master Coldplay’s hypnotic 3-3-2 groove and discover the bright ♭7 Mixolydian color.',
    estimatedMinutes: 13,
    completionBonusXp: 120,
    skills: ['3-3-2 Syncopation', 'Eb Mixolydian Mode', 'Even Eighth-Note Drive'],
    coachTip:
      'Count "ONE-two-three, ONE-two-three, ONE-two" on every bar of Clocks—accenting the top note of each group brings the riff to life!',
    steps: [
      {
        id: 'day-17-s1',
        title: 'Scale Drill: Eb Mixolydian Mode',
        instruction: 'Play Eb Mixolydian up & down—notice how the lowered 7th (Db) creates a rock/pop shimmer.',
        durationMin: 5,
        xp: 60,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 3, // Eb
          scaleType: 'mixolydian',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-17-s2',
        title: 'Song Spotlight: 3-3-2 Mixolydian Intro',
        instruction: 'Jump right into the Eb – Bbm – Fm intro riff adapted to your skill level.',
        durationMin: 5,
        xp: 90,
        preset: {
          mode: 'falling-notes',
          songId: 'pop-clocks',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Eb Mixolydian Groove (Eb – Bbm – Fm)',
            rootPc: 3,
            targetChords: [
              { rootPc: 3, quality: 'maj' },
              { rootPc: 10, quality: 'min' },
              { rootPc: 5, quality: 'min' },
            ],
            preferredSectionKinds: ['intro', 'chorus'],
            preferredSongId: 'pop-clocks',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-18',
    day: 18,
    unit: 4,
    unitTitle: UNIT_METADATA[4].title,
    tracks: ['pop', 'classical'],
    title: '3/4 Waltz Bass & Walking Slash Chords',
    subtitle: 'Develop left-hand bass-to-chord agility with Billy Joel’s timeless Piano Man waltz.',
    estimatedMinutes: 13,
    completionBonusXp: 125,
    skills: ['3/4 Oom-Pah-Pah', 'Walking Bassline', 'Left-Hand G Major'],
    coachTip:
      'Give beat 1 a warm, grounded bass note and keep beats 2 and 3 light and bouncy—like a relaxed piano-bar sway.',
    steps: [
      {
        id: 'day-18-s1',
        title: 'Left-Hand Drill: G Major Scale (LH)',
        instruction: 'Build left-hand independence and comfort around F# across 1 octave.',
        durationMin: 5,
        xp: 60,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 7, // G
          scaleType: 'major',
          scaleHand: 'left',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-18-s2',
        title: 'Song Spotlight: 3/4 Waltz Chorus',
        instruction: 'Jump directly into the iconic C – G/B – F/A – C/G waltz passage at your skill level.',
        durationMin: 5,
        xp: 90,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-piano-man',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: '3/4 Waltz Walking Bass (C – G/B – F/A – G)',
            rootPc: 0,
            targetChords: [
              { rootPc: 0, quality: 'maj' },
              { rootPc: 7, quality: 'maj' },
              { rootPc: 5, quality: 'maj' },
              { rootPc: 2, quality: 'min' },
            ],
            preferredSectionKinds: ['chorus', 'intro', 'verse'],
            preferredSongId: 'classic-piano-man',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-19',
    day: 19,
    unit: 4,
    unitTitle: UNIT_METADATA[4].title,
    tracks: ['pop'],
    title: 'Unit 4 Milestone: Rock Anthem Independence',
    subtitle: 'Pair driving eighth-note chords with a legendary left-hand bass walk-up in E Major.',
    estimatedMinutes: 14,
    completionBonusXp: 150,
    skills: ['E Major (4♯)', 'LH Bass Walk-Ups', 'Flow Mode Stamina'],
    coachTip:
      'Let your right hand keep a steady, crisp eighth-note engine while your left hand steps confidently up the E Major scale between chords.',
    steps: [
      {
        id: 'day-19-s1',
        title: 'Scale Drill: E Major (4 Sharps)',
        instruction: 'Warm up on F#, G#, C#, and D# so your hand glides across the black keys.',
        durationMin: 5,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 4, // E
          scaleType: 'major',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-19-s2',
        title: 'Song Spotlight: E Major Rock Anthem Intro',
        instruction: 'Jump right into the E – B – C#m – A rock piano hook adapted to your skill level.',
        durationMin: 5,
        xp: 95,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-dont-stop-believin',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'flow',
          spotlight: {
            conceptLabel: 'E Major Anthem (E – B – C#m – A)',
            progressionId: 'pop-4',
            rootPc: 4,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'classic-dont-stop-believin',
            practiceStyle: 'flow',
          },
        },
      },
    ],
  },

  // ================= UNIT 5: MINOR KEYS, ARPEGGIOS & EMOTIONAL VOICING =================
  {
    id: 'day-20',
    day: 20,
    unit: 5,
    unitTitle: UNIT_METADATA[5].title,
    tracks: ['pop', 'classical', 'jazz'],
    title: 'Relative Minor & Emotional Ballad Harmony',
    subtitle: 'Unlock the expressive Natural Minor scale and the vi–IV–I–V ballad engine.',
    estimatedMinutes: 14,
    completionBonusXp: 130,
    skills: ['D Natural Minor', 'vi – IV – I – V Loop', 'Sustained Ballad Touch'],
    coachTip:
      'D Natural Minor shares the exact same key signature (1♭: Bb) as F Major—notice how starting on the 6th degree transforms the mood instantly.',
    steps: [
      {
        id: 'day-20-s1',
        title: 'Scale Drill: D Natural Minor (Right Hand)',
        instruction: 'Feel the melancholic W–H–W–W–H–W–W interval pattern with Bb.',
        durationMin: 4,
        xp: 60,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 2, // D
          scaleType: 'natural_minor',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-20-s2',
        title: 'Chord Drill: Emotional Ballad (vi – IV – I – V in F)',
        instruction: 'Cycle Dm – Bb – F – C smoothly before playing the song.',
        durationMin: 4,
        xp: 60,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 5, // F
          progressionId: 'emotional',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-20-s3',
        title: 'Song Spotlight: vi – IV – I – V Ballad Hook',
        instruction: 'Jump directly into a popular song Intro or Chorus built on Dm – Bb – F – C at your skill level.',
        durationMin: 4,
        xp: 85,
        preset: {
          mode: 'falling-notes',
          songId: 'pop-the-scientist',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'flow',
          spotlight: {
            conceptLabel: 'Emotional Ballad (Dm – Bb – F – C)',
            progressionId: 'emotional',
            rootPc: 5,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'pop-the-scientist',
            practiceStyle: 'flow',
          },
        },
      },
    ],
  },
  {
    id: 'day-21',
    day: 21,
    unit: 5,
    unitTitle: UNIT_METADATA[5].title,
    tracks: ['pop'],
    title: 'Silky Wrist Rotation & Rolling Arpeggios',
    subtitle: 'Build fluid broken-chord stamina without tension in Adele’s Someone Like You.',
    estimatedMinutes: 13,
    completionBonusXp: 130,
    skills: ['F# Natural Minor', 'Rolling 16th Arpeggios', 'Relaxed Wrist Circles'],
    coachTip:
      'Don’t poke each broken-chord note with stiff fingers—let your wrist draw tiny, effortless clockwise circles from thumb to pinky.',
    steps: [
      {
        id: 'day-21-s1',
        title: 'Scale Drill: F# Natural Minor (Right Hand)',
        instruction: 'Explore the 3-sharp relative minor of A Major (F#, C#, G#).',
        durationMin: 5,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 6, // F#
          scaleType: 'natural_minor',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-21-s2',
        title: 'Song Spotlight: Rolling Ballad Chorus',
        instruction: 'Jump right into the A – E/G# – F#m – D rolling arpeggio section at your skill level.',
        durationMin: 5,
        xp: 90,
        preset: {
          mode: 'falling-notes',
          songId: 'pop-someone-like-you',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'A Major Rolling Ballad (A – E/G# – F#m – D)',
            progressionId: 'pop-4',
            rootPc: 9,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'pop-someone-like-you',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-22',
    day: 22,
    unit: 5,
    unitTitle: UNIT_METADATA[5].title,
    tracks: ['classical', 'jazz'],
    title: 'Baroque Broken-Chord Architecture (Bach)',
    subtitle: 'Discover how Bach weaves pure chord progressions into timeless arpeggio waves.',
    estimatedMinutes: 14,
    completionBonusXp: 135,
    skills: ['Grand Staff Speed', 'LH-to-RH Arpeggio Seam', 'Harmonic Listening'],
    coachTip:
      'Every bar of Bach’s Prelude in C is a single chord rolled upward twice—hold the left-hand bass notes slightly so the harmony blooms underneath.',
    steps: [
      {
        id: 'day-22-s1',
        title: 'Sight-Reading: Grand Staff Fluency (C Major)',
        instruction: 'Read 14 notes fluidly across both Treble and Bass clefs.',
        durationMin: 5,
        xp: 70,
        preset: {
          mode: 'sight-reading',
          sightReadingTier: 'tier4',
          sightReadingKeySig: 'C',
          sightReadingTargetNotes: 14,
        },
      },
      {
        id: 'day-22-s2',
        title: 'Song: Prelude in C Major, BWV 846 (Flow Mode)',
        instruction: 'Play the meditative broken chords evenly in Flow Mode at 85% speed.',
        durationMin: 9,
        xp: 95,
        preset: {
          mode: 'falling-notes',
          songId: 'classical-bach-prelude-c',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'flow',
        },
      },
    ],
  },
  {
    id: 'day-23',
    day: 23,
    unit: 5,
    unitTitle: UNIT_METADATA[5].title,
    tracks: ['pop'],
    title: '6/8 Gospel Sway & Pedal-Bass Ballads',
    subtitle: 'Pair rolling 6/8 arpeggios with Elton John’s signature stationary pedal-bass lift.',
    estimatedMinutes: 14,
    completionBonusXp: 135,
    skills: ['6/8 Flowing Sway', 'Pedal-Point Bass (F/C)', 'Pop Dynamic Shaping'],
    coachTip:
      'In Tiny Dancer, keeping C in the bass while the right hand shifts to F (F/C) creates that unmistakable warm, floating chorus lift.',
    steps: [
      {
        id: 'day-23-s1',
        title: 'Song Spotlight: 6/8 Gospel Chorus',
        instruction: 'Jump straight into the soaring 6/8 F – Am – F – C – G chorus at your skill level.',
        durationMin: 4,
        xp: 85,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-hallelujah',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'flow',
          spotlight: {
            conceptLabel: 'Gospel & Pop Ballad (G – Em – Am – C – D)',
            rootPc: 7,
            targetChords: [
              { rootPc: 7, quality: 'maj' },
              { rootPc: 4, quality: 'min' },
              { rootPc: 9, quality: 'min' },
              { rootPc: 0, quality: 'maj' },
            ],
            preferredSectionKinds: ['chorus', 'intro', 'verse'],
            preferredSongId: 'pop-homecoming',
            practiceStyle: 'flow',
          },
        },
      },
      {
        id: 'day-23-s2',
        title: 'Song Spotlight: Pedal-Bass Intro & Lift',
        instruction: 'Jump directly into the iconic C – F/C pedal-bass intro at your skill level.',
        durationMin: 4,
        xp: 85,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-tiny-dancer',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Pedal-Bass Lift (F/C – Dm7/C – G7 – C)',
            rootPc: 0,
            targetChords: [
              { rootPc: 5, quality: 'maj' },
              { rootPc: 2, quality: 'min7' },
              { rootPc: 7, quality: '7' },
              { rootPc: 0, quality: 'maj' },
            ],
            preferredSectionKinds: ['intro', 'chorus'],
            preferredSongId: 'pop-married-life-up',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-24',
    day: 24,
    unit: 5,
    unitTitle: UNIT_METADATA[5].title,
    tracks: ['pop'],
    title: 'Unit 5 Milestone: 4-Flat Soul Ballad (All of Me)',
    subtitle: 'Conquer rich 4-flat voicings (Ab Major / F Minor) with John Legend’s All of Me.',
    estimatedMinutes: 15,
    completionBonusXp: 160,
    skills: ['F Natural Minor (4♭)', 'Ab Major Ballad Voicings', 'Soulful Flow'],
    coachTip:
      'Flat keys feel wonderful on piano once you position your hand slightly forward—let your longer fingers (2, 3, 4) sit comfortably on Bb, Eb, Ab, and Db.',
    steps: [
      {
        id: 'day-24-s1',
        title: 'Scale Drill: F Natural Minor (4 Flats)',
        instruction: 'Map out Bb, Eb, Ab, and Db cleanly across 1 octave.',
        durationMin: 4,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 5, // F
          scaleType: 'natural_minor',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-24-s2',
        title: 'Chord Drill: Fm – Db – Ab – Eb Progression',
        instruction: 'Drill the vi – IV – I – V progression in Ab Major until effortless.',
        durationMin: 4,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 8, // Ab
          progressionId: 'emotional',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-24-s3',
        title: 'Song Spotlight: 4-Flat Soul Ballad Chorus',
        instruction: 'Jump directly into the Ab – Fm – Db – Eb chorus or intro adapted to your skill level.',
        durationMin: 5,
        xp: 95,
        preset: {
          mode: 'falling-notes',
          songId: 'pop-all-of-me',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'flow',
          spotlight: {
            conceptLabel: '4-Flat Soul Ballad (Fm – Bbm7 – Eb7 – Abmaj7)',
            progressionId: 'emotional',
            rootPc: 8,
            targetChords: [
              { rootPc: 5, quality: 'min' },
              { rootPc: 10, quality: 'min7' },
              { rootPc: 3, quality: '7' },
              { rootPc: 8, quality: 'maj7' },
            ],
            preferredSectionKinds: ['intro', 'verse', 'chorus'],
            preferredSongId: 'pop-glimpse-of-us',
            practiceStyle: 'flow',
          },
        },
      },
    ],
  },

  // ================= UNIT 6: BLUES, JAZZ & IMPROVISATION LAB =================
  {
    id: 'day-25',
    day: 25,
    unit: 6,
    unitTitle: UNIT_METADATA[6].title,
    tracks: ['jazz', 'pop'],
    title: 'Pentatonic Melodies & First Improvisation',
    subtitle: 'Learn the 5-note Major Pentatonic scale and create your own melodies on the spot.',
    estimatedMinutes: 12,
    completionBonusXp: 130,
    skills: ['C Major Pentatonic', 'Call-and-Response Phrasing', 'Creative Improv'],
    coachTip:
      'Great improvisation is mostly rhythm and space! Play a short 3-note idea, pause for two beats, then answer it with a slight variation.',
    steps: [
      {
        id: 'day-25-s1',
        title: 'Scale Drill: C Major Pentatonic (Right Hand)',
        instruction: 'Master the 5 mistake-proof melody notes (C – D – E – G – A) up & down.',
        durationMin: 5,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 0,
          scaleType: 'major_pentatonic',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-25-s2',
        title: 'Improv Lab: Pentatonic Storytelling in Free Play',
        instruction: 'Hold slow C, Am, F, or G bass roots in LH while improvising short C–D–E–G–A phrases in RH.',
        durationMin: 7,
        xp: 85,
        preset: { mode: 'free-play' },
      },
    ],
  },
  {
    id: 'day-26',
    day: 26,
    unit: 6,
    unitTitle: UNIT_METADATA[6].title,
    tracks: ['jazz'],
    title: '12-Bar Blues & The Expressive Blue Note',
    subtitle: 'Add gritty blues phrasing with the chromatic ♭5 blue note and dominant 7th chords.',
    estimatedMinutes: 14,
    completionBonusXp: 140,
    skills: ['C Blues Scale (♭5)', 'Dominant 7th Turnaround', 'Blues Comping & Soloing'],
    coachTip:
      'Slide your finger quickly off the black key F# (the blue note) onto G or F for an authentic blues piano grace-note crush!',
    steps: [
      {
        id: 'day-26-s1',
        title: 'Scale Drill: C Blues Scale (Right Hand)',
        instruction: 'Practice C – Eb – F – F# – G – Bb – C with smooth fingerings.',
        durationMin: 4,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 0,
          scaleType: 'blues',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-26-s2',
        title: 'Chord Drill: Blues Turnaround (C7 – F7 – C7 – G7)',
        instruction: 'Feel the bluesy pull of dominant 7th chords across the turnaround.',
        durationMin: 5,
        xp: 70,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 0,
          progressionId: 'blues',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-26-s3',
        title: 'Blues Jam: 12-Bar Improvisation in Free Play',
        instruction: 'Comp C7, F7, and G7 in the left hand while soloing with the C Blues scale in the right hand.',
        durationMin: 5,
        xp: 80,
        preset: { mode: 'free-play' },
      },
    ],
  },
  {
    id: 'day-27',
    day: 27,
    unit: 6,
    unitTitle: UNIT_METADATA[6].title,
    tracks: ['jazz', 'classical'],
    title: 'Ragtime Syncopation & Stride Left Hand',
    subtitle: 'Sharpen crisp off-beat syncopation and classic stride bass with Scott Joplin.',
    estimatedMinutes: 14,
    completionBonusXp: 145,
    skills: ['C Minor Pentatonic (LH)', 'Ragtime Syncopation', 'Stride Bass-Chord Leaps'],
    coachTip:
      'Scott Joplin famously wrote “Never play ragtime fast.” Keep The Entertainer playful, steady, and crisp rather than rushed!',
    steps: [
      {
        id: 'day-27-s1',
        title: 'Left-Hand Drill: C Minor Pentatonic (LH)',
        instruction: 'Build nimble left-hand bass-register control across C – Eb – F – G – Bb.',
        durationMin: 5,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 0,
          scaleType: 'minor_pentatonic',
          scaleHand: 'left',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-27-s2',
        title: 'Song: The Entertainer (Ragtime Opening)',
        instruction: 'Coordinate the buoyant right-hand syncopations over the steady stride left hand.',
        durationMin: 9,
        xp: 95,
        preset: {
          mode: 'falling-notes',
          songId: 'classical-entertainer',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-28',
    day: 28,
    unit: 6,
    unitTitle: UNIT_METADATA[6].title,
    tracks: ['jazz'],
    title: 'Jazz Harmony: ii7 – V7 – Imaj7 & Dorian Mode',
    subtitle: 'Unlock the cornerstone progression of jazz standards and transpose it across two keys.',
    estimatedMinutes: 15,
    completionBonusXp: 150,
    skills: ['D Dorian Mode', 'ii7 – V7 – Imaj7 Cadence', 'Transposition (C & F)'],
    coachTip:
      'Notice how only two guide-tone notes (the 3rd and 7th) need to move by a half-step to transform Dm7 → G7 → Cmaj7!',
    steps: [
      {
        id: 'day-28-s1',
        title: 'Scale Drill: D Dorian Mode (Right Hand)',
        instruction: 'Hear how the bright natural 6th (B) gives Dorian its unmistakable jazz & neo-soul lift.',
        durationMin: 5,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 2, // D
          scaleType: 'dorian',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-28-s2',
        title: 'Jazz Drill: ii7 – V7 – Imaj7 in C Major',
        instruction: 'Loop Dm7 – G7 – Cmaj7 cleanly with relaxed 4-note voicings.',
        durationMin: 5,
        xp: 75,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 0, // C
          progressionId: 'jazz-251',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-28-s3',
        title: 'Transposition: ii7 – V7 – Imaj7 in F Major',
        instruction: 'Apply the exact same jazz harmony in F Major (Gm7 – C7 – Fmaj7).',
        durationMin: 5,
        xp: 80,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'chords',
          rootPc: 5, // F
          progressionId: 'jazz-251',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-28-s4',
        title: 'Song Spotlight: Jazz ii7 – V7 – Imaj7 Standard',
        instruction: 'Jump straight into a classic jazz standard passage using Dm7 – G7 – Cmaj7 at your skill level.',
        durationMin: 4,
        xp: 90,
        preset: {
          mode: 'falling-notes',
          songId: 'pop-fly-me-to-the-moon',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Jazz Cadence (ii7 – V7 – Imaj7)',
            progressionId: 'jazz-251',
            rootPc: 0,
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'pop-fly-me-to-the-moon',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-29',
    day: 29,
    unit: 6,
    unitTitle: UNIT_METADATA[6].title,
    tracks: ['jazz', 'pop'],
    title: 'Unit 6 Milestone: Dorian Space Groove & B Major Energy',
    subtitle: 'Blend hypnotic Gm7–C9 Dorian grooves with bright octave pop agility.',
    estimatedMinutes: 16,
    completionBonusXp: 170,
    skills: ['G Dorian (Gm7–C9)', 'Syncopated Verse-to-Chorus', 'B Major (5♯) Agility'],
    coachTip:
      'In Rocket Man, the natural E inside G Dorian is what makes the Gm7 → C9 verse feel weightless and cosmic.',
    steps: [
      {
        id: 'day-29-s1',
        title: 'Scale Drill: G Dorian Mode (Right Hand)',
        instruction: 'Practice G Dorian (Bb and E natural) to hear the Rocket Man harmony under your fingers.',
        durationMin: 4,
        xp: 65,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 7, // G
          scaleType: 'dorian',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-29-s2',
        title: 'Song Spotlight: Dorian Space Groove Section',
        instruction: 'Jump right into the Gm7 – C9 verse or Bb – Eb chorus adapted to your skill level.',
        durationMin: 4,
        xp: 90,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-rocket-man',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'flow',
          spotlight: {
            conceptLabel: 'Minor Chromatic Groove (Am – Am7/G – F – G – E)',
            rootPc: 9,
            targetChords: [
              { rootPc: 9, quality: 'min' },
              { rootPc: 2, quality: 'min' },
              { rootPc: 7, quality: 'maj' },
              { rootPc: 4, quality: 'maj' },
            ],
            preferredSectionKinds: ['intro', 'verse', 'chorus'],
            preferredSongId: 'pop-while-my-guitar-gently-weeps',
            practiceStyle: 'flow',
          },
        },
      },
      {
        id: 'day-29-s3',
        title: 'Song Spotlight: B Major Pop Piano Intro',
        instruction: 'Jump straight into the sparkling B Major piano intro riff at your skill level.',
        durationMin: 4,
        xp: 95,
        preset: {
          mode: 'falling-notes',
          songId: 'pop-thousand-miles',
          handFilter: 'both',
          tempoScale: 0.75,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Sharp-Key Pop Hook (E – B – C#m – A)',
            rootPc: 4,
            targetChords: [
              { rootPc: 4, quality: 'maj' },
              { rootPc: 11, quality: 'maj' },
              { rootPc: 1, quality: 'min' },
              { rootPc: 9, quality: 'maj' },
            ],
            preferredSectionKinds: ['intro', 'verse', 'chorus'],
            preferredSongId: 'rodrigo-honeybee',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },

  // ================= UNIT 7: ROMANTIC ARTISTRY & CONCERT MASTERY =================
  {
    id: 'day-30',
    day: 30,
    unit: 7,
    unitTitle: UNIT_METADATA[7].title,
    tracks: ['pop', 'classical'],
    title: 'Lyrical Slash Chords & Eb Grand Staff',
    subtitle: 'Read 3-flat Grand Staff fluently and craft warm singer-songwriter inversions.',
    estimatedMinutes: 14,
    completionBonusXp: 145,
    skills: ['Eb Major Grand Staff', 'Abmaj7 & Bb/D Inversions', 'Rolling Ballad Phrasing'],
    coachTip:
      'Let the top melody note of Your Song sing slightly louder than the inner chord tones by leaning subtle arm weight toward fingers 4 and 5.',
    steps: [
      {
        id: 'day-30-s1',
        title: 'Sight-Reading: Grand Staff in Eb Major (3♭)',
        instruction: 'Read 14 Treble & Bass notes remembering Bb, Eb, and Ab.',
        durationMin: 6,
        xp: 75,
        preset: {
          mode: 'sight-reading',
          sightReadingTier: 'tier4',
          sightReadingKeySig: 'Eb',
          sightReadingTargetNotes: 14,
        },
      },
      {
        id: 'day-30-s2',
        title: 'Song Spotlight: Eb Slash-Chord Intro & Chorus',
        instruction: 'Jump right into the tender Eb – Abmaj7 – Bb/D passage adapted to your skill level.',
        durationMin: 5,
        xp: 95,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-your-song',
          handFilter: 'both',
          tempoScale: 0.85,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Eb Lyrical Slash Chords (Eb – Abmaj7 – Bb/D)',
            rootPc: 3,
            targetChords: [
              { rootPc: 3, quality: 'maj' },
              { rootPc: 8, quality: 'maj7' },
              { rootPc: 10, quality: 'maj' },
              { rootPc: 0, quality: 'min' },
            ],
            preferredSectionKinds: ['intro', 'chorus', 'verse'],
            preferredSongId: 'classic-your-song',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-31',
    day: 31,
    unit: 7,
    unitTitle: UNIT_METADATA[7].title,
    tracks: ['pop', 'classical'],
    title: 'Theatrical Ballad Arpeggios (Bohemian Rhapsody)',
    subtitle: 'Master sweeping cross-bar arpeggios and dramatic Bb Major voice leading.',
    estimatedMinutes: 15,
    completionBonusXp: 150,
    skills: ['Bb Major Grand Staff', 'Expressive Arpeggio Waves', 'Dynamic Swells'],
    coachTip:
      'Think of Freddie Mercury’s accompaniment as a cello and choir together: anchor each left-hand bass octave warmly, then let the right hand ripple smoothly.',
    steps: [
      {
        id: 'day-31-s1',
        title: 'Sight-Reading: Grand Staff in Bb Major (2♭)',
        instruction: 'Read 14 alternating Treble & Bass notes with Bb and Eb.',
        durationMin: 6,
        xp: 75,
        preset: {
          mode: 'sight-reading',
          sightReadingTier: 'tier4',
          sightReadingKeySig: 'Bb',
          sightReadingTargetNotes: 14,
        },
      },
      {
        id: 'day-31-s2',
        title: 'Song Spotlight: Theatrical Bb Ballad Chorus',
        instruction: 'Jump directly into the dramatic Bb – Gm – Cm – F7 – Eb ballad section at your skill level.',
        durationMin: 5,
        xp: 100,
        preset: {
          mode: 'falling-notes',
          songId: 'classic-bohemian-rhapsody',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
          spotlight: {
            conceptLabel: 'Theatrical Ballad (G – Em – Am – D7)',
            rootPc: 7,
            targetChords: [
              { rootPc: 7, quality: 'maj' },
              { rootPc: 4, quality: 'min' },
              { rootPc: 9, quality: 'min' },
              { rootPc: 2, quality: '7' },
            ],
            preferredSectionKinds: ['chorus', 'intro', 'verse'],
            preferredSongId: 'pop-the-winner-takes-all',
            practiceStyle: 'wait',
          },
        },
      },
    ],
  },
  {
    id: 'day-32',
    day: 32,
    unit: 7,
    unitTitle: UNIT_METADATA[7].title,
    tracks: ['classical'],
    title: 'Harmonic Minor & Triplet Voicing (Moonlight Sonata)',
    subtitle: 'Balance whisper-soft right-hand triplets beneath Beethoven’s haunting top melody.',
    estimatedMinutes: 16,
    completionBonusXp: 165,
    skills: ['C# Harmonic Minor', 'Right-Hand Dual Voicing', 'Whisper-Soft Triplets'],
    coachTip:
      'In Moonlight Sonata, your right hand plays two instruments at once: keep fingers 1–2–3 feather-light on the triplets while fingers 4–5 project the dotted melody.',
    steps: [
      {
        id: 'day-32-s1',
        title: 'Scale Drill: C# Harmonic Minor (Right Hand)',
        instruction: 'Feel the dramatic augmented-second pull of the raised 7th leading back to C#.',
        durationMin: 5,
        xp: 75,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 1, // C# / Db
          scaleType: 'harmonic_minor',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-32-s2',
        title: 'Song: Moonlight Sonata (1st Mvt Opening)',
        instruction: 'Shape the atmospheric triplets and bass octaves with patient control.',
        durationMin: 11,
        xp: 110,
        preset: {
          mode: 'falling-notes',
          songId: 'moonlight-sonata',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-33',
    day: 33,
    unit: 7,
    unitTitle: UNIT_METADATA[7].title,
    tracks: ['classical'],
    title: 'Impressionist Color & Black-Key Ergonomics (Clair de Lune)',
    subtitle: 'Discover why Chopin and Debussy loved 5-flat keys with luminous parallel thirds.',
    estimatedMinutes: 15,
    completionBonusXp: 165,
    skills: ['Db Major (5♭)', 'Parallel Thirds Legato', 'Impressionist Rubato'],
    coachTip:
      'Db Major looks intimidating on paper, yet it’s one of the most natural hand shapes on the keyboard—your thumbs land on C and F while long fingers drape over the black keys!',
    steps: [
      {
        id: 'day-33-s1',
        title: 'Scale Drill: Db Major (5 Flats)',
        instruction: 'Feel the ergonomic 2-3-1-2-3-4-1-2 fingering across all five black keys.',
        durationMin: 5,
        xp: 75,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 1, // Db
          scaleType: 'major',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-33-s2',
        title: 'Song: Clair de Lune (Opening Theme)',
        instruction: 'Play Debussy’s shimmering thirds softly, letting every phrase breathe.',
        durationMin: 10,
        xp: 110,
        preset: {
          mode: 'falling-notes',
          songId: 'classical-clair-de-lune',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
    ],
  },
  {
    id: 'day-34',
    day: 34,
    unit: 7,
    unitTitle: UNIT_METADATA[7].title,
    tracks: ['classical'],
    title: 'Grand Concert Capstone: Chopin Nocturne & Recital',
    subtitle: 'Complete all 9 studio scale families, perform Chopin’s Op. 9 No. 2, and record your masterpiece.',
    estimatedMinutes: 18,
    completionBonusXp: 250,
    skills: ['Eb Melodic Minor', 'Bel Canto Melody Voicing', 'Concert Performance Recording'],
    coachTip:
      'Think of your right hand in Chopin’s Nocturne as an opera singer breathing between phrases, while your left hand stays calm, warm, and unhurried beneath.',
    steps: [
      {
        id: 'day-34-s1',
        title: 'Scale Drill: Eb Melodic Minor (Right Hand)',
        instruction: 'Complete your mastery of all 9 scale families with smooth raised-6th/7th voicing.',
        durationMin: 4,
        xp: 75,
        preset: {
          mode: 'scales-chords',
          scalesChordsTab: 'scales',
          rootPc: 3, // Eb
          scaleType: 'melodic_minor',
          scaleHand: 'right',
          autoStartDrill: true,
        },
      },
      {
        id: 'day-34-s2',
        title: 'Song: Nocturne in Eb Major, Op. 9 No. 2',
        instruction: 'Perform the Romantic bel-canto melody over Chopin’s wide left-hand accompaniment.',
        durationMin: 9,
        xp: 120,
        preset: {
          mode: 'falling-notes',
          songId: 'classical-chopin-nocturne',
          handFilter: 'both',
          tempoScale: 0.8,
          practiceStyle: 'wait',
        },
      },
      {
        id: 'day-34-s3',
        title: 'Concert Finale: Record Your Masterpiece Take',
        instruction: 'Open Free Play Studio, hit Record, and capture a full performance or original piece!',
        durationMin: 5,
        xp: 120,
        preset: { mode: 'free-play' },
      },
    ],
  },
];

export function getLessonsForTrack(trackId: LearningTrackId): DailyLesson[] {
  if (trackId === 'all') return DAILY_CURRICULUM;
  return DAILY_CURRICULUM.filter((lesson) => lesson.tracks.includes(trackId));
}

export function isLessonUnlockedInTrack(
  lesson: DailyLesson,
  trackLessons: DailyLesson[],
  completedLessonsSet: Set<string>,
  unlockAll: boolean
): boolean {
  if (unlockAll) return true;
  if (lesson.day <= 1) return true;
  const idx = trackLessons.findIndex((l) => l.id === lesson.id);
  if (idx <= 0) return true;
  const prevInTrack = trackLessons[idx - 1];
  if (prevInTrack && completedLessonsSet.has(prevInTrack.id)) return true;
  const prevGlobal = DAILY_CURRICULUM.find((l) => l.day === lesson.day - 1);
  return prevGlobal ? completedLessonsSet.has(prevGlobal.id) : false;
}

export interface DailyBonusQuest {
  id: string; // includes date so it resets daily
  kind: 'checkin' | 'steps' | 'mastery';
  title: string;
  description: string;
  xpReward: number;
  targetCount: number;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRecentDateKeys(days = 7, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(now);
    dt.setDate(dt.getDate() - i);
    out.push(getTodayDateKey(dt));
  }
  return out;
}

export function getDailyBonusesForDate(dateKey: string): DailyBonusQuest[] {
  return [
    {
      id: `${dateKey}-checkin`,
      kind: 'checkin',
      title: 'Daily Practice Chest',
      description: 'Complete at least 1 lesson step or practice activity today.',
      xpReward: 50,
      targetCount: 1,
    },
    {
      id: `${dateKey}-steps`,
      kind: 'steps',
      title: 'Daily Lesson Finisher',
      description: 'Complete 2 lesson steps today to lock in muscle memory.',
      xpReward: 85,
      targetCount: 2,
    },
    {
      id: `${dateKey}-mastery`,
      kind: 'mastery',
      title: 'Accuracy & Focus Bonus',
      description: 'Finish a full daily lesson (all steps) today for a bonus XP burst!',
      xpReward: 120,
      targetCount: 1,
    },
  ];
}

export function getStreakMultiplier(streak: number): number {
  if (streak >= 7) return 2.0;
  if (streak >= 5) return 1.5;
  if (streak >= 3) return 1.25;
  return 1.0;
}

export function computeUpdatedStreak(
  prevStreak: number,
  bestStreak: number,
  lastPracticeDate: string | null,
  todayKey: string
): { currentStreak: number; bestStreak: number; lastPracticeDate: string } {
  if (lastPracticeDate === todayKey) {
    return {
      currentStreak: Math.max(1, prevStreak),
      bestStreak: Math.max(bestStreak, Math.max(1, prevStreak)),
      lastPracticeDate: todayKey,
    };
  }

  let isConsecutive = false;
  if (lastPracticeDate) {
    const prevDate = new Date(`${lastPracticeDate}T00:00:00`);
    const todayDate = new Date(`${todayKey}T00:00:00`);
    const diffDays = Math.round((todayDate.getTime() - prevDate.getTime()) / 86400000);
    isConsecutive = diffDays === 1;
  }

  const nextStreak = isConsecutive ? prevStreak + 1 : 1;
  return {
    currentStreak: nextStreak,
    bestStreak: Math.max(bestStreak, nextStreak),
    lastPracticeDate: todayKey,
  };
}

export function getRankForXp(xp: number): {
  current: PianistRank;
  next: PianistRank | null;
  progressPct: number;
  xpToNext: number;
} {
  let current = PIANIST_RANKS[0];
  let next: PianistRank | null = null;

  for (let i = 0; i < PIANIST_RANKS.length; i++) {
    if (xp >= PIANIST_RANKS[i].minXp) {
      current = PIANIST_RANKS[i];
      next = PIANIST_RANKS[i + 1] ?? null;
    }
  }

  if (!next) {
    return { current, next: null, progressPct: 100, xpToNext: 0 };
  }

  const span = Math.max(1, next.minXp - current.minXp);
  const gained = Math.max(0, xp - current.minXp);
  return {
    current,
    next,
    progressPct: Math.min(100, Math.round((gained / span) * 100)),
    xpToNext: Math.max(0, next.minXp - xp),
  };
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
}

export function evaluateAchievements(params: {
  completedLessonIds: string[];
  completedStepIds: string[];
  bestStreak: number;
  totalXp: number;
}): AchievementBadge[] {
  const completedLessons = new Set(params.completedLessonIds);
  const isUnitDone = (unit: UnitNumber) =>
    DAILY_CURRICULUM.filter((l) => l.unit === unit).every((l) => completedLessons.has(l.id));

  const unit1Done = isUnitDone(1);
  const unit2Done = isUnitDone(2);
  const unit3Done = isUnitDone(3);
  const unit4Done = isUnitDone(4);
  const unit5Done = isUnitDone(5);
  const unit6Done = isUnitDone(6);
  const unit7Done = isUnitDone(7);
  const allComplete = DAILY_CURRICULUM.every((l) => completedLessons.has(l.id));

  return [
    {
      id: 'first-step',
      title: 'First Notes',
      description: 'Complete your first daily lesson step',
      unlocked: params.completedStepIds.length >= 1,
    },
    {
      id: 'streak-3',
      title: '3-Day Flame',
      description: 'Practice 3 consecutive days (1.25x XP)',
      unlocked: params.bestStreak >= 3,
    },
    {
      id: 'pop-balladeer',
      title: 'Pop Balladeer',
      description: 'Complete Day 5 (drivers license)',
      unlocked: completedLessons.has('day-5'),
    },
    {
      id: 'unit-1',
      title: 'Unit 1 Graduate',
      description: 'Finish all 5 Foundation lessons',
      unlocked: unit1Done,
    },
    {
      id: 'chromatic-master',
      title: 'Chromatic Master',
      description: 'Complete Day 10 (vampire) & Unit 2',
      unlocked: unit2Done,
    },
    {
      id: 'studio-graduate',
      title: 'Core Path Virtuoso',
      description: 'Complete Core Units 1–3 (Days 1–14)',
      unlocked: unit1Done && unit2Done && unit3Done,
    },
    {
      id: 'groove-keeper',
      title: 'Flow & Groove Keeper',
      description: 'Complete Unit 4 (Flow Mode & Rhythms)',
      unlocked: unit4Done,
    },
    {
      id: 'minor-poet',
      title: 'Minor Key Poet',
      description: 'Complete Unit 5 (Minor Keys & Arpeggios)',
      unlocked: unit5Done,
    },
    {
      id: 'jazz-improviser',
      title: 'Blues & Jazz Improviser',
      description: 'Complete Unit 6 (Blues, Modes & ii–V–I)',
      unlocked: unit6Done,
    },
    {
      id: 'concert-virtuoso',
      title: 'Grand Concert Master',
      description: 'Complete Unit 7 & Chopin’s Nocturne',
      unlocked: unit7Done || allComplete,
    },
  ];
}
