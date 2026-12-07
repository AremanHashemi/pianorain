import type { SongData, SongDifficulty, SongGenre } from '../midiParser';

export type ScoreSourceFormat = 'mxl' | 'musicxml' | 'mscz' | 'mscx' | 'midi';

export type ScorePartRole = 'piano' | 'vocal' | 'melody' | 'bass' | 'other';

export interface RawScoreNote {
  midi: number;
  startSec: number;
  durationSec: number;
  velocity: number;
  /** 1-indexed staff within the part (e.g. 1 = Treble / RH, 2 = Bass / LH) */
  staff: number;
  /** Polyphonic voice index within the measure/part */
  voice: number;
  finger?: 1 | 2 | 3 | 4 | 5;
}

export interface ParsedPart {
  id: string;
  name: string;
  instrumentName?: string;
  midiProgram?: number;
  role: ScorePartRole;
  staves: number;
  isPercussion: boolean;
  medianMidi: number;
  minMidi: number;
  maxMidi: number;
  notes: RawScoreNote[];
}

export interface ParsedScore {
  sourceFormat: ScoreSourceFormat;
  fileName: string;
  title: string;
  composer: string;
  initialBpm: number;
  weightedBpm: number;
  hasTempoChanges: boolean;
  timeSignature: [number, number];
  keyFifths: number;
  parts: ParsedPart[];
  warnings: string[];
}

export type HandAssignmentMode = 'right' | 'left' | 'auto' | 'exclude';

export interface ArrangeOptions {
  /** Map of `${partId}:${staffNumber}` -> hand assignment ('right' | 'left' | 'auto' | 'exclude') */
  staffAssignments: Record<string, HandAssignmentMode>;
  /** Part IDs of vocal / lead melody parts to weave into Right Hand (with <=1 oct playable chord reduction) */
  mergeVocalPartIds: string[];
  /** Generate ergonomic 1–5 fingerings for notes lacking explicit score fingerings */
  autoFingering: boolean;
  /** Expand score repeat barlines & 1st/2nd endings (used during XML/MSCZ parse) */
  expandRepeats: boolean;
  /** Semitone shift (-24..+24) */
  transposeSemitones: number;
  /** Shift earliest note onset to t = 0s */
  trimLeadingSilence: boolean;

  // Metadata overrides
  id?: string;
  title?: string;
  composer?: string;
  genre?: SongGenre;
  difficulty?: SongDifficulty;
  bpmOverride?: number;
  description?: string;
}

export interface SongValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    totalNotes: number;
    rightHandNotes: number;
    leftHandNotes: number;
    fingeredNotes: number;
    durationSec: number;
    minMidi: number;
    maxMidi: number;
    notesPerSec: number;
  };
}

export interface WishlistEntry {
  rawLine: string;
  artist: string;
  title: string;
  genre?: SongGenre;
  /** Optional explicit SongData.id target (e.g. `@classic-piano-man`) for in-place library upgrades */
  targetId?: string;
  searchQuery: string;
}

export interface StagedBatchItem {
  stagingId: string;
  sourcePath: string;
  fileName: string;
  addedAt: number;
  selected: boolean;
  parsed: ParsedScore;
  options: ArrangeOptions;
  song: SongData;
  validation: SongValidationReport;
  matchedWishlist?: WishlistEntry;
  duplicateExistingId: boolean;
}
