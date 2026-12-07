import { isValidPianoPreset } from '../audio/pianoPresets';
import { getTodayDateKey } from '../music/curriculum';
import type { SongData, SongDifficulty, SongGenre, SongNote } from '../music/midiParser';
import type {
  AccountProgressState,
  ChordProgMasteryRecord,
  DailyProgressState,
  DeviceSettings,
  EarTrainingStatRecord,
  PracticeSessionRecord,
  ProgressBackupPayload,
  ScaleMasteryRecord,
  ScalesChordsStats,
  SightReadingNoteStat,
  SongScoreRecord,
  SrsCard,
} from '../types/progress';

export const LEGACY_STORAGE_KEY = 'pianorain_studio_v1';
export const DEVICE_SETTINGS_KEY = 'pianorain_device_v1';
export const GUEST_PROGRESS_KEY = 'pianorain_progress_guest';
export const LOCAL_PROFILES_KEY = 'pianorain_local_profiles_v1';
export const ACTIVE_LOCAL_PROFILE_KEY = 'pianorain_active_local_profile_v1';

export const MAX_PRACTICE_SESSIONS = 300;
export const MAX_PRACTICE_DATES = 90;
export const MAX_CUSTOM_SONGS = 50;
export const MAX_CUSTOM_SONG_NOTES = 10000;
export const MAX_DELETED_SONG_IDS = 200;
export const MAX_BACKUP_JSON_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_MAP_ENTRIES = 500;

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_CUSTOM_SONG_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const VALID_DIFFICULTIES = new Set<SongDifficulty>(['beginner', 'early', 'intermediate', 'advanced']);
const VALID_GENRES = new Set<SongGenre>(['classic-rock', 'cinematic', 'video-game', 'pop', 'classical', 'traditional', 'custom']);
const VALID_SESSION_MODES = new Set([
  'daily-guide',
  'falling-notes',
  'scales-chords',
  'sight-reading',
  'ear-training',
  'free-play',
]);
const VALID_SRS_KINDS = new Set<SrsCard['kind']>([
  'sight-reading',
  'ear-training',
  'scale',
  'progression',
]);
const MAX_EAR_STATS = 200;
const MAX_SRS_CARDS = 300;

export function isSafeObjectKey(key: string): boolean {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= 128 &&
    !UNSAFE_OBJECT_KEYS.has(key)
  );
}

export function isValidCustomSongId(id: unknown): id is string {
  return typeof id === 'string' && SAFE_CUSTOM_SONG_ID_RE.test(id) && !UNSAFE_OBJECT_KEYS.has(id);
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeCustomSong(raw: unknown): SongData | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<SongData>;
  if (!isValidCustomSongId(s.id)) return null;
  if (!Array.isArray(s.notes)) return null;

  const notes: SongNote[] = [];
  const limit = Math.min(s.notes.length, MAX_CUSTOM_SONG_NOTES);
  for (let i = 0; i < limit; i++) {
    const rawNote = s.notes[i];
    if (!rawNote || typeof rawNote !== 'object') continue;
    const midi = Math.round(Number(rawNote.midi));
    const startTime = Number(rawNote.startTime);
    const duration = Number(rawNote.duration);
    if (!Number.isInteger(midi) || midi < 21 || midi > 108) continue;
    if (!Number.isFinite(startTime) || startTime < 0 || startTime > 3600) continue;
    if (!Number.isFinite(duration) || duration <= 0) continue;

    const fingerVal = Number(rawNote.finger);
    const finger =
      Number.isInteger(fingerVal) && fingerVal >= 1 && fingerVal <= 5
        ? (fingerVal as 1 | 2 | 3 | 4 | 5)
        : undefined;

    notes.push({
      id:
        typeof rawNote.id === 'string' && rawNote.id.length > 0 && rawNote.id.length <= 80
          ? rawNote.id
          : `${s.id}-n-${i}`,
      midi,
      startTime: Number(startTime.toFixed(4)),
      duration: Number(Math.max(0.02, Math.min(30, duration)).toFixed(4)),
      velocity: Number(clampFinite(rawNote.velocity, 0.05, 1, 0.75).toFixed(3)),
      hand: rawNote.hand === 'left' ? 'left' : 'right',
      ...(finger !== undefined ? { finger } : {}),
    });
  }

  notes.sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);
  const duration = notes.reduce((max, n) => Math.max(max, n.startTime + n.duration), 0);

  const rawTs = Array.isArray(s.timeSignature) ? s.timeSignature : [4, 4];
  const tsNum = Math.round(clampFinite(rawTs[0], 1, 16, 4));
  const tsDen = Math.round(clampFinite(rawTs[1], 1, 16, 4));

  const title =
    typeof s.title === 'string' && s.title.trim().length > 0
      ? s.title.trim().slice(0, 160)
      : 'Studio Take';
  const composer =
    typeof s.composer === 'string' && s.composer.trim().length > 0
      ? s.composer.trim().slice(0, 120)
      : 'Recorded in Studio';
  const difficulty: SongDifficulty = VALID_DIFFICULTIES.has(s.difficulty as SongDifficulty)
    ? (s.difficulty as SongDifficulty)
    : 'intermediate';
  const genre: SongGenre | undefined = VALID_GENRES.has(s.genre as SongGenre)
    ? (s.genre as SongGenre)
    : undefined;
  const description =
    typeof s.description === 'string' && s.description.trim().length > 0
      ? s.description.trim().slice(0, 300)
      : undefined;

  return {
    id: s.id,
    title,
    composer,
    difficulty,
    ...(genre ? { genre } : {}),
    bpm: Math.round(clampFinite(s.bpm, 20, 300, 110)),
    timeSignature: [tsNum, tsDen],
    duration: Number(duration.toFixed(4)),
    notes,
    ...(description ? { description } : {}),
    isCustom: true,
  };
}

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  keyboardRange: '61',
  showNoteLabels: true,
  showFingerNumbers: true,
  echoGuard: true,
  synthVolume: 0.72,
  pianoPreset: 'concert-grand',
  reverbMix: 0.28,
  midiEnabled: false,
  micConfig: {
    mode: 'auto',
    noiseGateDb: -44,
    sensitivity: 0.55,
    a4Hz: 440,
  },
};

export const DEFAULT_DAILY_PROGRESS: DailyProgressState = {
  totalXp: 0,
  currentStreak: 0,
  bestStreak: 0,
  lastPracticeDate: null,
  practiceDates: [],
  completedStepIds: [],
  completedLessonIds: [],
  claimedBonusIds: [],
  dailyStepsCompleted: {},
  dailyLessonsCompleted: {},
  unlockAllLessons: false,
};

export const DEFAULT_SCALES_CHORDS_STATS: ScalesChordsStats = {
  scales: {},
  progressions: {},
};

export function createEmptyAccountProgress(updatedAt = 0): AccountProgressState {
  return {
    schemaVersion: 1,
    dailyProgress: {
      ...DEFAULT_DAILY_PROGRESS,
      practiceDates: [],
      completedStepIds: [],
      completedLessonIds: [],
      claimedBonusIds: [],
      dailyStepsCompleted: {},
      dailyLessonsCompleted: {},
    },
    songScores: {},
    sightReadingStats: {},
    scalesChordsStats: {
      scales: {},
      progressions: {},
    },
    earTrainingStats: {},
    srsCards: {},
    practiceSessions: [],
    customSongs: [],
    deletedCustomSongIds: [],
    updatedAt,
  };
}

export function getProgressStorageKey(scope: { provider: 'guest' | 'local' | 'firebase'; uid: string }): string {
  if (scope.provider === 'guest') return GUEST_PROGRESS_KEY;
  if (scope.provider === 'local') return `pianorain_progress_local_${scope.uid}`;
  return `pianorain_progress_uid_${scope.uid}`;
}

export function hasMeaningfulProgress(state: AccountProgressState): boolean {
  const dp = state.dailyProgress;
  return (
    dp.totalXp > 0 ||
    dp.completedStepIds.length > 0 ||
    dp.completedLessonIds.length > 0 ||
    dp.practiceDates.length > 0 ||
    Object.keys(state.songScores).length > 0 ||
    Object.keys(state.sightReadingStats).length > 0 ||
    Object.keys(state.scalesChordsStats.scales).length > 0 ||
    Object.keys(state.scalesChordsStats.progressions).length > 0 ||
    Object.keys(state.earTrainingStats).length > 0 ||
    Object.keys(state.srsCards).length > 0 ||
    state.practiceSessions.length > 0 ||
    state.customSongs.length > 0
  );
}

function uniqueStrings(a: string[] = [], b: string[] = []): string[] {
  return Array.from(new Set([...a, ...b].filter((s) => typeof s === 'string' && s.length > 0)));
}

function diffDaysBetween(earlierKey: string, laterKey: string): number {
  const d1 = new Date(`${earlierKey}T00:00:00`);
  const d2 = new Date(`${laterKey}T00:00:00`);
  return Math.round((d2.getTime() - d1.getTime()) / 86400000);
}

export function computeStreakFromDates(
  practiceDates: string[],
  todayKey = getTodayDateKey()
): { currentStreak: number; bestStreak: number; lastPracticeDate: string | null } {
  const validDates = Array.from(
    new Set(practiceDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  ).sort();

  if (validDates.length === 0) {
    return { currentStreak: 0, bestStreak: 0, lastPracticeDate: null };
  }

  let bestStreak = 1;
  let running = 1;
  for (let i = 1; i < validDates.length; i++) {
    const gap = diffDaysBetween(validDates[i - 1], validDates[i]);
    if (gap === 1) {
      running += 1;
      bestStreak = Math.max(bestStreak, running);
    } else if (gap > 1) {
      running = 1;
    }
  }

  const lastPracticeDate = validDates[validDates.length - 1];
  const daysSinceLast = diffDaysBetween(lastPracticeDate, todayKey);

  // Active streak remains alive if last practice was today (0) or yesterday (1)
  let currentStreak = 0;
  if (daysSinceLast <= 1) {
    currentStreak = 1;
    for (let i = validDates.length - 1; i > 0; i--) {
      if (diffDaysBetween(validDates[i - 1], validDates[i]) === 1) {
        currentStreak += 1;
      } else {
        break;
      }
    }
  }

  return { currentStreak, bestStreak, lastPracticeDate };
}

export function sanitizeDeviceSettings(raw: unknown): DeviceSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_DEVICE_SETTINGS };
  const obj = raw as Partial<DeviceSettings>;
  const range =
    obj.keyboardRange === '25' ||
    obj.keyboardRange === '37' ||
    obj.keyboardRange === '61' ||
    obj.keyboardRange === '88'
      ? obj.keyboardRange
      : DEFAULT_DEVICE_SETTINGS.keyboardRange;

  return {
    keyboardRange: range,
    showNoteLabels: typeof obj.showNoteLabels === 'boolean' ? obj.showNoteLabels : DEFAULT_DEVICE_SETTINGS.showNoteLabels,
    showFingerNumbers:
      typeof obj.showFingerNumbers === 'boolean' ? obj.showFingerNumbers : DEFAULT_DEVICE_SETTINGS.showFingerNumbers,
    echoGuard: typeof obj.echoGuard === 'boolean' ? obj.echoGuard : DEFAULT_DEVICE_SETTINGS.echoGuard,
    synthVolume:
      typeof obj.synthVolume === 'number' && Number.isFinite(obj.synthVolume)
        ? Math.max(0, Math.min(1, obj.synthVolume))
        : DEFAULT_DEVICE_SETTINGS.synthVolume,
    pianoPreset: isValidPianoPreset(obj.pianoPreset)
      ? obj.pianoPreset
      : DEFAULT_DEVICE_SETTINGS.pianoPreset,
    reverbMix:
      typeof obj.reverbMix === 'number' && Number.isFinite(obj.reverbMix)
        ? Math.max(0, Math.min(1, obj.reverbMix))
        : DEFAULT_DEVICE_SETTINGS.reverbMix,
    midiEnabled: typeof obj.midiEnabled === 'boolean' ? obj.midiEnabled : DEFAULT_DEVICE_SETTINGS.midiEnabled,
    micConfig: {
      ...DEFAULT_DEVICE_SETTINGS.micConfig,
      ...(obj.micConfig && typeof obj.micConfig === 'object' ? obj.micConfig : {}),
    },
  };
}

export function sanitizeAccountProgress(raw: unknown): AccountProgressState {
  const base = createEmptyAccountProgress(0);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<AccountProgressState>;

  const rawDp = (obj.dailyProgress && typeof obj.dailyProgress === 'object'
    ? obj.dailyProgress
    : {}) as Partial<DailyProgressState>;

  const dailyStepsCompleted: Record<string, string[]> = {};
  if (rawDp.dailyStepsCompleted && typeof rawDp.dailyStepsCompleted === 'object') {
    for (const [k, v] of Object.entries(rawDp.dailyStepsCompleted).slice(0, MAX_MAP_ENTRIES)) {
      if (isSafeObjectKey(k) && Array.isArray(v)) {
        dailyStepsCompleted[k] = uniqueStrings(v).slice(0, 100);
      }
    }
  }

  const dailyLessonsCompleted: Record<string, string[]> = {};
  if (rawDp.dailyLessonsCompleted && typeof rawDp.dailyLessonsCompleted === 'object') {
    for (const [k, v] of Object.entries(rawDp.dailyLessonsCompleted).slice(0, MAX_MAP_ENTRIES)) {
      if (isSafeObjectKey(k) && Array.isArray(v)) {
        dailyLessonsCompleted[k] = uniqueStrings(v).slice(0, 100);
      }
    }
  }

  const songScores: Record<string, SongScoreRecord> = {};
  if (obj.songScores && typeof obj.songScores === 'object') {
    for (const [songId, rec] of Object.entries(obj.songScores).slice(0, MAX_MAP_ENTRIES)) {
      if (isSafeObjectKey(songId) && rec && typeof rec === 'object') {
        songScores[songId] = {
          bestAccuracy: clampFinite(rec.bestAccuracy, 0, 100, 0),
          bestScore: Math.max(0, Number(rec.bestScore) || 0),
          plays: Math.max(0, Math.round(Number(rec.plays) || 0)),
          lastPlayedAt: Math.max(0, Number(rec.lastPlayedAt) || 0),
        };
      }
    }
  }

  const sightReadingStats: Record<number, SightReadingNoteStat> = {};
  if (obj.sightReadingStats && typeof obj.sightReadingStats === 'object') {
    for (const [midiKey, stat] of Object.entries(obj.sightReadingStats).slice(0, 128)) {
      const midi = Number(midiKey);
      if (Number.isInteger(midi) && midi >= 21 && midi <= 108 && stat && typeof stat === 'object') {
        sightReadingStats[midi] = {
          hits: Math.max(0, Math.round(Number(stat.hits) || 0)),
          misses: Math.max(0, Math.round(Number(stat.misses) || 0)),
        };
      }
    }
  }

  const scales: Record<string, ScaleMasteryRecord> = {};
  const progressions: Record<string, ChordProgMasteryRecord> = {};
  if (obj.scalesChordsStats && typeof obj.scalesChordsStats === 'object') {
    if (obj.scalesChordsStats.scales && typeof obj.scalesChordsStats.scales === 'object') {
      for (const [k, rec] of Object.entries(obj.scalesChordsStats.scales).slice(0, MAX_MAP_ENTRIES)) {
        if (isSafeObjectKey(k) && rec && typeof rec === 'object') {
          scales[k] = {
            key: typeof rec.key === 'string' && rec.key.length <= 128 ? rec.key : k,
            rootPc: Math.round(clampFinite(rec.rootPc, 0, 11, 0)),
            scaleType: rec.scaleType || 'major',
            hand: rec.hand === 'left' ? 'left' : 'right',
            completions: Math.max(0, Math.round(Number(rec.completions) || 0)),
            cleanRuns: Math.max(0, Math.round(Number(rec.cleanRuns) || 0)),
            bestAccuracy: clampFinite(rec.bestAccuracy, 0, 100, 0),
            lastPracticedAt: Math.max(0, Number(rec.lastPracticedAt) || 0),
          };
        }
      }
    }
    if (obj.scalesChordsStats.progressions && typeof obj.scalesChordsStats.progressions === 'object') {
      for (const [k, rec] of Object.entries(obj.scalesChordsStats.progressions).slice(0, MAX_MAP_ENTRIES)) {
        if (isSafeObjectKey(k) && rec && typeof rec === 'object') {
          progressions[k] = {
            key: typeof rec.key === 'string' && rec.key.length <= 128 ? rec.key : k,
            rootPc: Math.round(clampFinite(rec.rootPc, 0, 11, 0)),
            progressionId: String(rec.progressionId || '').slice(0, 80),
            hand: rec.hand === 'left' ? 'left' : 'right',
            completedLoops: Math.max(0, Math.round(Number(rec.completedLoops) || 0)),
            lastPracticedAt: Math.max(0, Number(rec.lastPracticedAt) || 0),
          };
        }
      }
    }
  }

  const practiceSessions: PracticeSessionRecord[] = Array.isArray(obj.practiceSessions)
    ? obj.practiceSessions
        .filter((s): s is PracticeSessionRecord =>
          Boolean(
            s &&
              typeof s === 'object' &&
              typeof s.id === 'string' &&
              s.id.length > 0 &&
              s.id.length <= 80 &&
              VALID_SESSION_MODES.has(s.mode)
          )
        )
        .map((s) => ({
          id: s.id,
          mode: s.mode,
          dateKey: typeof s.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.dateKey) ? s.dateKey : getTodayDateKey(),
          startedAt: Math.max(0, Number(s.startedAt) || 0),
          durationSec: Math.max(1, Math.min(7200, Math.round(Number(s.durationSec) || 1))),
          label: String(s.label || 'Practice Session').slice(0, 160),
          ...(s.itemId ? { itemId: String(s.itemId).slice(0, 80) } : {}),
          ...(typeof s.accuracy === 'number' ? { accuracy: Math.max(0, Math.min(100, Math.round(s.accuracy))) } : {}),
          ...(typeof s.xpEarned === 'number' ? { xpEarned: Math.max(0, Math.round(s.xpEarned)) } : {}),
        }))
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, MAX_PRACTICE_SESSIONS)
    : [];

  const customSongs: SongData[] = [];
  if (Array.isArray(obj.customSongs)) {
    const seenSongIds = new Set<string>();
    for (const rawSong of obj.customSongs) {
      if (customSongs.length >= MAX_CUSTOM_SONGS) break;
      const sanitized = sanitizeCustomSong(rawSong);
      if (sanitized && !seenSongIds.has(sanitized.id)) {
        seenSongIds.add(sanitized.id);
        customSongs.push(sanitized);
      }
    }
  }

  const deletedCustomSongIds = Array.isArray(obj.deletedCustomSongIds)
    ? Array.from(new Set(obj.deletedCustomSongIds.filter(isValidCustomSongId))).slice(0, MAX_DELETED_SONG_IDS)
    : [];

  const earTrainingStats: Record<string, EarTrainingStatRecord> = {};
  if (obj.earTrainingStats && typeof obj.earTrainingStats === 'object') {
    for (const [k, rec] of Object.entries(obj.earTrainingStats).slice(0, MAX_EAR_STATS)) {
      if (isSafeObjectKey(k) && rec && typeof rec === 'object') {
        earTrainingStats[k] = {
          hits: Math.min(1_000_000, Math.max(0, Math.round(Number(rec.hits) || 0))),
          misses: Math.min(1_000_000, Math.max(0, Math.round(Number(rec.misses) || 0))),
          lastPracticedAt: Math.max(0, Number(rec.lastPracticedAt) || 0),
        };
      }
    }
  }

  const srsCards: Record<string, SrsCard> = {};
  if (obj.srsCards && typeof obj.srsCards === 'object') {
    for (const [k, card] of Object.entries(obj.srsCards).slice(0, MAX_SRS_CARDS)) {
      if (
        isSafeObjectKey(k) &&
        card &&
        typeof card === 'object' &&
        VALID_SRS_KINDS.has(card.kind as SrsCard['kind'])
      ) {
        const avgRx = Number(card.avgReactionMs);
        srsCards[k] = {
          id: typeof card.id === 'string' && card.id.length > 0 && card.id.length <= 128 ? card.id : k,
          kind: card.kind as SrsCard['kind'],
          label: String(card.label || k).slice(0, 120),
          easeFactor: Number(clampFinite(card.easeFactor, 1.3, 2.8, 2.5).toFixed(2)),
          intervalDays: Math.round(clampFinite(card.intervalDays, 0, 365, 0)),
          repetitions: Math.round(clampFinite(card.repetitions, 0, 1000, 0)),
          dueAt: Math.max(0, Number(card.dueAt) || 0),
          ...(Number.isFinite(avgRx) && avgRx > 0
            ? { avgReactionMs: Math.round(clampFinite(avgRx, 100, 15000, 1000)) }
            : {}),
          lastQuality: Math.round(clampFinite(card.lastQuality, 0, 5, 0)),
        };
      }
    }
  }

  return {
    schemaVersion: 1,
    dailyProgress: {
      totalXp: Math.max(0, Number(rawDp.totalXp) || 0),
      currentStreak: Math.max(0, Number(rawDp.currentStreak) || 0),
      bestStreak: Math.max(0, Number(rawDp.bestStreak) || 0),
      lastPracticeDate: typeof rawDp.lastPracticeDate === 'string' ? rawDp.lastPracticeDate : null,
      practiceDates: Array.isArray(rawDp.practiceDates)
        ? uniqueStrings(rawDp.practiceDates).sort().slice(-MAX_PRACTICE_DATES)
        : [],
      completedStepIds: Array.isArray(rawDp.completedStepIds) ? uniqueStrings(rawDp.completedStepIds) : [],
      completedLessonIds: Array.isArray(rawDp.completedLessonIds) ? uniqueStrings(rawDp.completedLessonIds) : [],
      claimedBonusIds: Array.isArray(rawDp.claimedBonusIds) ? uniqueStrings(rawDp.claimedBonusIds) : [],
      dailyStepsCompleted,
      dailyLessonsCompleted,
      unlockAllLessons: Boolean(rawDp.unlockAllLessons),
    },
    songScores,
    sightReadingStats,
    scalesChordsStats: { scales, progressions },
    earTrainingStats,
    srsCards,
    practiceSessions,
    customSongs,
    deletedCustomSongIds,
    updatedAt: Math.max(0, Number(obj.updatedAt) || 0),
  };
}

export function mergeAccountProgress(
  local: AccountProgressState,
  remote: AccountProgressState,
  todayKey = getTodayDateKey()
): AccountProgressState {
  const ldp = local.dailyProgress;
  const rdp = remote.dailyProgress;

  const mergedPracticeDates = uniqueStrings(ldp.practiceDates, rdp.practiceDates)
    .sort()
    .slice(-MAX_PRACTICE_DATES);

  const computedStreak = computeStreakFromDates(mergedPracticeDates, todayKey);
  const latestLastDate =
    ldp.lastPracticeDate && rdp.lastPracticeDate
      ? ldp.lastPracticeDate >= rdp.lastPracticeDate
        ? ldp.lastPracticeDate
        : rdp.lastPracticeDate
      : ldp.lastPracticeDate ?? rdp.lastPracticeDate ?? computedStreak.lastPracticeDate;

  const dailyStepsCompleted: Record<string, string[]> = {};
  for (const dateKey of uniqueStrings(Object.keys(ldp.dailyStepsCompleted), Object.keys(rdp.dailyStepsCompleted))) {
    dailyStepsCompleted[dateKey] = uniqueStrings(
      ldp.dailyStepsCompleted[dateKey] ?? [],
      rdp.dailyStepsCompleted[dateKey] ?? []
    );
  }

  const dailyLessonsCompleted: Record<string, string[]> = {};
  for (const dateKey of uniqueStrings(Object.keys(ldp.dailyLessonsCompleted), Object.keys(rdp.dailyLessonsCompleted))) {
    dailyLessonsCompleted[dateKey] = uniqueStrings(
      ldp.dailyLessonsCompleted[dateKey] ?? [],
      rdp.dailyLessonsCompleted[dateKey] ?? []
    );
  }

  // Song scores: deterministic Math.max per song
  const songScores: Record<string, SongScoreRecord> = {};
  for (const songId of uniqueStrings(Object.keys(local.songScores), Object.keys(remote.songScores))) {
    const a = local.songScores[songId];
    const b = remote.songScores[songId];
    if (a && b) {
      songScores[songId] = {
        bestAccuracy: Math.max(a.bestAccuracy, b.bestAccuracy),
        bestScore: Math.max(a.bestScore, b.bestScore),
        plays: Math.max(a.plays, b.plays),
        lastPlayedAt: Math.max(a.lastPlayedAt, b.lastPlayedAt),
      };
    } else if (a || b) {
      songScores[songId] = { ...(a ?? b) };
    }
  }

  // Sight-reading stats: deterministic Math.max per MIDI note (idempotent across repeated syncs)
  const sightReadingStats: Record<number, SightReadingNoteStat> = {};
  const allMidis = new Set<number>([
    ...Object.keys(local.sightReadingStats).map(Number),
    ...Object.keys(remote.sightReadingStats).map(Number),
  ]);
  for (const midi of allMidis) {
    const a = local.sightReadingStats[midi];
    const b = remote.sightReadingStats[midi];
    if (a && b) {
      sightReadingStats[midi] = {
        hits: Math.max(a.hits, b.hits),
        misses: Math.max(a.misses, b.misses),
      };
    } else if (a || b) {
      sightReadingStats[midi] = { ...(a ?? b) };
    }
  }

  // Scales & chords mastery
  const scales: Record<string, ScaleMasteryRecord> = {};
  for (const key of uniqueStrings(
    Object.keys(local.scalesChordsStats.scales),
    Object.keys(remote.scalesChordsStats.scales)
  )) {
    const a = local.scalesChordsStats.scales[key];
    const b = remote.scalesChordsStats.scales[key];
    if (a && b) {
      scales[key] = {
        ...a,
        completions: Math.max(a.completions, b.completions),
        cleanRuns: Math.max(a.cleanRuns, b.cleanRuns),
        bestAccuracy: Math.max(a.bestAccuracy, b.bestAccuracy),
        lastPracticedAt: Math.max(a.lastPracticedAt, b.lastPracticedAt),
      };
    } else if (a || b) {
      scales[key] = { ...(a ?? b) };
    }
  }

  const progressions: Record<string, ChordProgMasteryRecord> = {};
  for (const key of uniqueStrings(
    Object.keys(local.scalesChordsStats.progressions),
    Object.keys(remote.scalesChordsStats.progressions)
  )) {
    const a = local.scalesChordsStats.progressions[key];
    const b = remote.scalesChordsStats.progressions[key];
    if (a && b) {
      progressions[key] = {
        ...a,
        completedLoops: Math.max(a.completedLoops, b.completedLoops),
        lastPracticedAt: Math.max(a.lastPracticedAt, b.lastPracticedAt),
      };
    } else if (a || b) {
      progressions[key] = { ...(a ?? b) };
    }
  }

  // Ear training stats: deterministic Math.max per item
  const earTrainingStats: Record<string, EarTrainingStatRecord> = {};
  for (const key of uniqueStrings(
    Object.keys(local.earTrainingStats ?? {}),
    Object.keys(remote.earTrainingStats ?? {})
  ).slice(0, MAX_EAR_STATS)) {
    const a = local.earTrainingStats?.[key];
    const b = remote.earTrainingStats?.[key];
    if (a && b) {
      earTrainingStats[key] = {
        hits: Math.max(a.hits, b.hits),
        misses: Math.max(a.misses, b.misses),
        lastPracticedAt: Math.max(a.lastPracticedAt, b.lastPracticedAt),
      };
    } else if (a || b) {
      earTrainingStats[key] = { ...(a ?? b) };
    }
  }

  // SRS cards: prefer higher repetitions / later dueAt
  const srsCards: Record<string, SrsCard> = {};
  for (const key of uniqueStrings(
    Object.keys(local.srsCards ?? {}),
    Object.keys(remote.srsCards ?? {})
  ).slice(0, MAX_SRS_CARDS)) {
    const a = local.srsCards?.[key];
    const b = remote.srsCards?.[key];
    if (a && b) {
      srsCards[key] =
        a.dueAt > b.dueAt || (a.dueAt === b.dueAt && a.repetitions >= b.repetitions)
          ? { ...a }
          : { ...b };
    } else if (a || b) {
      srsCards[key] = { ...(a ?? b) };
    }
  }

  // Practice sessions: union by unique ID, sorted newest-first
  const sessionMap = new Map<string, PracticeSessionRecord>();
  for (const s of [...remote.practiceSessions, ...local.practiceSessions]) {
    const prev = sessionMap.get(s.id);
    if (!prev || s.durationSec > prev.durationSec) {
      sessionMap.set(s.id, s);
    }
  }
  const practiceSessions = Array.from(sessionMap.values())
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_PRACTICE_SESSIONS);

  // Custom songs: union by ID, respecting deletions
  const deletedSet = new Set(uniqueStrings(local.deletedCustomSongIds, remote.deletedCustomSongIds));
  const songMap = new Map<string, SongData>();
  for (const song of [...remote.customSongs, ...local.customSongs]) {
    if (!deletedSet.has(song.id) && !songMap.has(song.id)) {
      songMap.set(song.id, song);
    }
  }

  const mergedCurrentStreak =
    mergedPracticeDates.length > 0
      ? Math.max(computedStreak.currentStreak, ldp.lastPracticeDate === todayKey ? ldp.currentStreak : 0, rdp.lastPracticeDate === todayKey ? rdp.currentStreak : 0)
      : Math.max(ldp.currentStreak, rdp.currentStreak);

  return {
    schemaVersion: 1,
    dailyProgress: {
      totalXp: Math.max(ldp.totalXp, rdp.totalXp),
      currentStreak: mergedCurrentStreak,
      bestStreak: Math.max(ldp.bestStreak, rdp.bestStreak, computedStreak.bestStreak, mergedCurrentStreak),
      lastPracticeDate: latestLastDate,
      practiceDates: mergedPracticeDates,
      completedStepIds: uniqueStrings(ldp.completedStepIds, rdp.completedStepIds),
      completedLessonIds: uniqueStrings(ldp.completedLessonIds, rdp.completedLessonIds),
      claimedBonusIds: uniqueStrings(ldp.claimedBonusIds, rdp.claimedBonusIds),
      dailyStepsCompleted,
      dailyLessonsCompleted,
      unlockAllLessons: ldp.unlockAllLessons || rdp.unlockAllLessons,
    },
    songScores,
    sightReadingStats,
    scalesChordsStats: { scales, progressions },
    earTrainingStats,
    srsCards,
    practiceSessions,
    customSongs: Array.from(songMap.values()),
    deletedCustomSongIds: Array.from(deletedSet),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt, Date.now()),
  };
}

export function migrateLegacyStorageIfNeeded(): void {
  try {
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return;
    const hasDevice = localStorage.getItem(DEVICE_SETTINGS_KEY) !== null;
    const hasGuest = localStorage.getItem(GUEST_PROGRESS_KEY) !== null;
    if (hasDevice && hasGuest) return;

    const parsed = JSON.parse(legacyRaw) as Record<string, unknown>;
    if (!hasDevice) {
      const deviceSettings = sanitizeDeviceSettings(parsed);
      localStorage.setItem(DEVICE_SETTINGS_KEY, JSON.stringify(deviceSettings));
    }
    if (!hasGuest) {
      const accountProgress = sanitizeAccountProgress({
        dailyProgress: parsed.dailyProgress,
        songScores: parsed.songScores,
        sightReadingStats: parsed.sightReadingStats,
        customSongs: parsed.customSongs,
        updatedAt: Date.now(),
      });
      localStorage.setItem(GUEST_PROGRESS_KEY, JSON.stringify(accountProgress));
    }
  } catch {
    // Ignore corrupt legacy storage
  }
}

export function loadDeviceSettings(): DeviceSettings {
  migrateLegacyStorageIfNeeded();
  try {
    const raw = localStorage.getItem(DEVICE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_DEVICE_SETTINGS };
    return sanitizeDeviceSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DEVICE_SETTINGS };
  }
}

export function saveDeviceSettings(settings: DeviceSettings): void {
  try {
    localStorage.setItem(DEVICE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function loadAccountProgress(storageKey: string): AccountProgressState {
  migrateLegacyStorageIfNeeded();
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return createEmptyAccountProgress(0);
    return sanitizeAccountProgress(JSON.parse(raw));
  } catch {
    return createEmptyAccountProgress(0);
  }
}

export function saveAccountProgress(storageKey: string, state: AccountProgressState): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function buildProgressBackupPayload(
  progress: AccountProgressState,
  exportedBy?: string
): ProgressBackupPayload {
  return {
    app: 'pianorain',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    exportedBy,
    progress,
  };
}

export function parseProgressBackupJson(rawText: string): AccountProgressState {
  if (typeof rawText !== 'string' || rawText.length > MAX_BACKUP_JSON_BYTES) {
    throw new Error('Backup file exceeds the 2 MB size limit.');
  }
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup file format.');
  }
  if ('progress' in parsed && parsed.progress && typeof parsed.progress === 'object') {
    return sanitizeAccountProgress(parsed.progress);
  }
  if ('dailyProgress' in parsed || 'songScores' in parsed || 'practiceSessions' in parsed) {
    return sanitizeAccountProgress(parsed);
  }
  throw new Error('This file does not contain PianoRain progress data.');
}
