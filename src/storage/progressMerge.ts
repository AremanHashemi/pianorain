import { getTodayDateKey } from '../music/curriculum';
import type { SongData } from '../music/midiParser';
import type {
  AccountProgressState,
  ChordProgMasteryRecord,
  DailyProgressState,
  DeviceSettings,
  PracticeSessionRecord,
  ProgressBackupPayload,
  ScaleMasteryRecord,
  ScalesChordsStats,
  SightReadingNoteStat,
  SongScoreRecord,
} from '../types/progress';

export const LEGACY_STORAGE_KEY = 'pianorain_studio_v1';
export const DEVICE_SETTINGS_KEY = 'pianorain_device_v1';
export const GUEST_PROGRESS_KEY = 'pianorain_progress_guest';
export const LOCAL_PROFILES_KEY = 'pianorain_local_profiles_v1';
export const ACTIVE_LOCAL_PROFILE_KEY = 'pianorain_active_local_profile_v1';

export const MAX_PRACTICE_SESSIONS = 300;
export const MAX_PRACTICE_DATES = 90;

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  keyboardRange: '61',
  showNoteLabels: true,
  showFingerNumbers: true,
  echoGuard: true,
  synthVolume: 0.72,
  micConfig: {
    mode: 'auto',
    noiseGateDb: -48,
    sensitivity: 0.68,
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
  const range = obj.keyboardRange === '37' || obj.keyboardRange === '61' || obj.keyboardRange === '88'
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
    for (const [k, v] of Object.entries(rawDp.dailyStepsCompleted)) {
      if (Array.isArray(v)) dailyStepsCompleted[k] = uniqueStrings(v);
    }
  }

  const dailyLessonsCompleted: Record<string, string[]> = {};
  if (rawDp.dailyLessonsCompleted && typeof rawDp.dailyLessonsCompleted === 'object') {
    for (const [k, v] of Object.entries(rawDp.dailyLessonsCompleted)) {
      if (Array.isArray(v)) dailyLessonsCompleted[k] = uniqueStrings(v);
    }
  }

  const songScores: Record<string, SongScoreRecord> = {};
  if (obj.songScores && typeof obj.songScores === 'object') {
    for (const [songId, rec] of Object.entries(obj.songScores)) {
      if (rec && typeof rec === 'object') {
        songScores[songId] = {
          bestAccuracy: Number(rec.bestAccuracy) || 0,
          bestScore: Number(rec.bestScore) || 0,
          plays: Number(rec.plays) || 0,
          lastPlayedAt: Number(rec.lastPlayedAt) || 0,
        };
      }
    }
  }

  const sightReadingStats: Record<number, SightReadingNoteStat> = {};
  if (obj.sightReadingStats && typeof obj.sightReadingStats === 'object') {
    for (const [midiKey, stat] of Object.entries(obj.sightReadingStats)) {
      const midi = Number(midiKey);
      if (Number.isInteger(midi) && stat && typeof stat === 'object') {
        sightReadingStats[midi] = {
          hits: Math.max(0, Number(stat.hits) || 0),
          misses: Math.max(0, Number(stat.misses) || 0),
        };
      }
    }
  }

  const scales: Record<string, ScaleMasteryRecord> = {};
  const progressions: Record<string, ChordProgMasteryRecord> = {};
  if (obj.scalesChordsStats && typeof obj.scalesChordsStats === 'object') {
    if (obj.scalesChordsStats.scales && typeof obj.scalesChordsStats.scales === 'object') {
      for (const [k, rec] of Object.entries(obj.scalesChordsStats.scales)) {
        if (rec && typeof rec === 'object') {
          scales[k] = {
            key: rec.key || k,
            rootPc: Number(rec.rootPc) || 0,
            scaleType: rec.scaleType || 'major',
            hand: rec.hand === 'left' ? 'left' : 'right',
            completions: Math.max(0, Number(rec.completions) || 0),
            cleanRuns: Math.max(0, Number(rec.cleanRuns) || 0),
            bestAccuracy: Math.max(0, Math.min(100, Number(rec.bestAccuracy) || 0)),
            lastPracticedAt: Number(rec.lastPracticedAt) || 0,
          };
        }
      }
    }
    if (obj.scalesChordsStats.progressions && typeof obj.scalesChordsStats.progressions === 'object') {
      for (const [k, rec] of Object.entries(obj.scalesChordsStats.progressions)) {
        if (rec && typeof rec === 'object') {
          progressions[k] = {
            key: rec.key || k,
            rootPc: Number(rec.rootPc) || 0,
            progressionId: String(rec.progressionId || ''),
            hand: rec.hand === 'left' ? 'left' : 'right',
            completedLoops: Math.max(0, Number(rec.completedLoops) || 0),
            lastPracticedAt: Number(rec.lastPracticedAt) || 0,
          };
        }
      }
    }
  }

  const practiceSessions: PracticeSessionRecord[] = Array.isArray(obj.practiceSessions)
    ? obj.practiceSessions
        .filter((s): s is PracticeSessionRecord => Boolean(s && typeof s === 'object' && typeof s.id === 'string'))
        .map((s) => ({
          id: s.id,
          mode: s.mode,
          dateKey: typeof s.dateKey === 'string' ? s.dateKey : getTodayDateKey(),
          startedAt: Number(s.startedAt) || 0,
          durationSec: Math.max(1, Math.round(Number(s.durationSec) || 1)),
          label: String(s.label || 'Practice Session'),
          ...(s.itemId ? { itemId: String(s.itemId) } : {}),
          ...(typeof s.accuracy === 'number' ? { accuracy: Math.max(0, Math.min(100, Math.round(s.accuracy))) } : {}),
          ...(typeof s.xpEarned === 'number' ? { xpEarned: Math.max(0, Math.round(s.xpEarned)) } : {}),
        }))
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, MAX_PRACTICE_SESSIONS)
    : [];

  const customSongs: SongData[] = Array.isArray(obj.customSongs)
    ? obj.customSongs.filter((s): s is SongData => Boolean(s && typeof s === 'object' && typeof s.id === 'string' && Array.isArray(s.notes)))
    : [];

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
    practiceSessions,
    customSongs,
    deletedCustomSongIds: Array.isArray(obj.deletedCustomSongIds) ? uniqueStrings(obj.deletedCustomSongIds) : [],
    updatedAt: Number(obj.updatedAt) || 0,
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
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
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
