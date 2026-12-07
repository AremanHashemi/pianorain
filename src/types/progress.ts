import type { MicEngineConfig } from '../audio/micInput';
import type { PianoPresetId } from '../audio/pianoPresets';
import type { SongData } from '../music/midiParser';
import type { KeyboardRangeId } from '../music/notes';
import type { ScaleType } from '../music/scales';

export type PracticeSessionMode =
  | 'daily-guide'
  | 'falling-notes'
  | 'scales-chords'
  | 'sight-reading'
  | 'ear-training'
  | 'free-play';

export interface SongScoreRecord {
  bestAccuracy: number;
  bestScore: number;
  plays: number;
  lastPlayedAt: number;
}

export interface SightReadingNoteStat {
  hits: number;
  misses: number;
}

export interface EarTrainingStatRecord {
  hits: number;
  misses: number;
  lastPracticedAt: number;
}

export interface SrsCard {
  id: string;
  kind: 'sight-reading' | 'ear-training' | 'scale' | 'progression';
  label: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  dueAt: number;
  avgReactionMs?: number;
  lastQuality: number;
}

export interface DailyProgressState {
  totalXp: number;
  currentStreak: number;
  bestStreak: number;
  lastPracticeDate: string | null;
  practiceDates: string[];
  completedStepIds: string[];
  completedLessonIds: string[];
  claimedBonusIds: string[];
  dailyStepsCompleted: Record<string, string[]>;
  dailyLessonsCompleted: Record<string, string[]>;
  unlockAllLessons: boolean;
}

export interface ScaleMasteryRecord {
  key: string; // e.g. "0:major:right"
  rootPc: number;
  scaleType: ScaleType;
  hand: 'right' | 'left';
  completions: number;
  cleanRuns: number;
  bestAccuracy: number;
  lastPracticedAt: number;
}

export interface ChordProgMasteryRecord {
  key: string; // e.g. "0:pop-4:right"
  rootPc: number;
  progressionId: string;
  hand: 'right' | 'left';
  completedLoops: number;
  lastPracticedAt: number;
}

export interface ScalesChordsStats {
  scales: Record<string, ScaleMasteryRecord>;
  progressions: Record<string, ChordProgMasteryRecord>;
}

export interface PracticeSessionRecord {
  id: string;
  mode: PracticeSessionMode;
  dateKey: string; // YYYY-MM-DD local date
  startedAt: number; // epoch ms
  durationSec: number;
  label: string;
  itemId?: string;
  accuracy?: number;
  xpEarned?: number;
}

export interface DeviceSettings {
  keyboardRange: KeyboardRangeId;
  showNoteLabels: boolean;
  showFingerNumbers: boolean;
  echoGuard: boolean;
  synthVolume: number;
  pianoPreset: PianoPresetId;
  reverbMix: number;
  midiEnabled: boolean;
  micConfig: MicEngineConfig;
}

export interface AccountProgressState {
  schemaVersion: 1;
  dailyProgress: DailyProgressState;
  songScores: Record<string, SongScoreRecord>;
  sightReadingStats: Record<number, SightReadingNoteStat>;
  scalesChordsStats: ScalesChordsStats;
  earTrainingStats: Record<string, EarTrainingStatRecord>;
  srsCards: Record<string, SrsCard>;
  practiceSessions: PracticeSessionRecord[];
  customSongs: SongData[];
  deletedCustomSongIds: string[];
  updatedAt: number;
}

export interface LocalProfileMeta {
  id: string;
  displayName: string;
  avatarColor: string;
  createdAt: number;
}

export type AuthProviderKind = 'guest' | 'local' | 'firebase';

export interface AuthUserSummary {
  uid: string;
  displayName: string;
  email: string | null;
  photoURL: string | null;
  avatarColor?: string;
  isGuest: boolean;
  provider: AuthProviderKind;
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export interface ProgressBackupPayload {
  app: 'pianorain';
  schemaVersion: 1;
  exportedAt: string;
  exportedBy?: string;
  progress: AccountProgressState;
}
