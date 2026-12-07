import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildProgressBackupPayload,
  computeStreakFromDates,
  createEmptyAccountProgress,
  DEVICE_SETTINGS_KEY,
  GUEST_PROGRESS_KEY,
  isValidCustomSongId,
  LEGACY_STORAGE_KEY,
  loadAccountProgress,
  loadDeviceSettings,
  MAX_BACKUP_JSON_BYTES,
  mergeAccountProgress,
  migrateLegacyStorageIfNeeded,
  parseProgressBackupJson,
  sanitizeAccountProgress,
} from '../progressMerge';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage());
});

describe('progressMerge & migration', () => {
  it('migrates legacy pianorain_studio_v1 into separate device settings and guest progress', () => {
    const legacy = {
      keyboardRange: '88',
      showNoteLabels: false,
      echoGuard: false,
      synthVolume: 0.45,
      micConfig: { mode: 'mono', noiseGateDb: -40, sensitivity: 0.8, a4Hz: 442 },
      songScores: {
        'drivers-license': { bestAccuracy: 94, bestScore: 12000, plays: 3, lastPlayedAt: 1000 },
      },
      sightReadingStats: { 60: { hits: 10, misses: 2 } },
      dailyProgress: {
        totalXp: 350,
        currentStreak: 4,
        bestStreak: 6,
        lastPracticeDate: '2026-12-06',
        practiceDates: ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'],
        completedStepIds: ['day-1-step-1'],
        completedLessonIds: ['day-1'],
        claimedBonusIds: ['bonus-1'],
        dailyStepsCompleted: { '2026-12-06': ['day-1-step-1'] },
        dailyLessonsCompleted: { '2026-12-06': ['day-1'] },
        unlockAllLessons: true,
      },
      customSongs: [],
    };
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(legacy));

    migrateLegacyStorageIfNeeded();

    const device = loadDeviceSettings();
    expect(device.keyboardRange).toBe('88');
    expect(device.showNoteLabels).toBe(false);
    expect(device.micConfig.a4Hz).toBe(442);

    const guest = loadAccountProgress(GUEST_PROGRESS_KEY);
    expect(guest.dailyProgress.totalXp).toBe(350);
    expect(guest.dailyProgress.completedLessonIds).toEqual(['day-1']);
    expect(guest.songScores['drivers-license']?.bestAccuracy).toBe(94);
    expect(guest.sightReadingStats[60]).toEqual({ hits: 10, misses: 2 });
    expect(localStorage.getItem(DEVICE_SETTINGS_KEY)).toBeTruthy();
  });

  it('computes active and best streaks accurately across consecutive and gapped dates', () => {
    const res = computeStreakFromDates(
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-06', '2026-12-07'],
      '2026-12-07'
    );
    expect(res.bestStreak).toBe(4);
    expect(res.currentStreak).toBe(2);
    expect(res.lastPracticeDate).toBe('2026-12-07');

    const broken = computeStreakFromDates(['2026-12-01', '2026-12-02'], '2026-12-07');
    expect(broken.bestStreak).toBe(2);
    expect(broken.currentStreak).toBe(0);
  });

  it('deterministically merges local and remote progress without losing work or duplicating on re-merge', () => {
    const local = createEmptyAccountProgress(200);
    local.dailyProgress.totalXp = 420;
    local.dailyProgress.completedStepIds = ['s1', 's2'];
    local.dailyProgress.practiceDates = ['2026-12-06', '2026-12-07'];
    local.dailyProgress.lastPracticeDate = '2026-12-07';
    local.songScores['song-a'] = { bestAccuracy: 88, bestScore: 5000, plays: 2, lastPlayedAt: 200 };
    local.sightReadingStats[60] = { hits: 12, misses: 1 };
    local.scalesChordsStats.scales['0:major:right'] = {
      key: '0:major:right',
      rootPc: 0,
      scaleType: 'major',
      hand: 'right',
      completions: 3,
      cleanRuns: 2,
      bestAccuracy: 100,
      lastPracticedAt: 200,
    };
    local.practiceSessions = [
      {
        id: 'sess-1',
        mode: 'falling-notes',
        dateKey: '2026-12-07',
        startedAt: 200,
        durationSec: 120,
        label: 'Song A',
        accuracy: 88,
      },
    ];

    const remote = createEmptyAccountProgress(180);
    remote.dailyProgress.totalXp = 300;
    remote.dailyProgress.completedStepIds = ['s1', 's3'];
    remote.dailyProgress.practiceDates = ['2026-12-05', '2026-12-06'];
    remote.dailyProgress.lastPracticeDate = '2026-12-06';
    remote.songScores['song-a'] = { bestAccuracy: 95, bestScore: 4800, plays: 4, lastPlayedAt: 150 };
    remote.sightReadingStats[60] = { hits: 8, misses: 3 };
    remote.practiceSessions = [
      {
        id: 'sess-2',
        mode: 'sight-reading',
        dateKey: '2026-12-05',
        startedAt: 150,
        durationSec: 90,
        label: 'Tier 1',
        accuracy: 92,
      },
    ];

    const mergedOnce = mergeAccountProgress(local, remote, '2026-12-07');
    expect(mergedOnce.dailyProgress.totalXp).toBe(420);
    expect(mergedOnce.dailyProgress.completedStepIds).toEqual(['s1', 's2', 's3']);
    expect(mergedOnce.dailyProgress.currentStreak).toBe(3);
    expect(mergedOnce.dailyProgress.bestStreak).toBe(3);
    expect(mergedOnce.songScores['song-a']).toEqual({
      bestAccuracy: 95,
      bestScore: 5000,
      plays: 4,
      lastPlayedAt: 200,
    });
    expect(mergedOnce.sightReadingStats[60]).toEqual({ hits: 12, misses: 3 });
    expect(mergedOnce.scalesChordsStats.scales['0:major:right']?.cleanRuns).toBe(2);
    expect(mergedOnce.practiceSessions.map((s) => s.id)).toEqual(['sess-1', 'sess-2']);

    // Idempotency check
    const mergedTwice = mergeAccountProgress(mergedOnce, remote, '2026-12-07');
    expect(mergedTwice.sightReadingStats[60]).toEqual(mergedOnce.sightReadingStats[60]);
    expect(mergedTwice.practiceSessions.length).toBe(2);
  });

  it('exports and parses portable backup JSON cleanly', () => {
    const state = createEmptyAccountProgress(500);
    state.dailyProgress.totalXp = 777;
    state.practiceSessions = [
      {
        id: 's-backup',
        mode: 'scales-chords',
        dateKey: '2026-12-07',
        startedAt: 500,
        durationSec: 75,
        label: 'C Major (RH)',
        accuracy: 100,
      },
    ];

    const payload = buildProgressBackupPayload(state, 'Maya');
    const restored = parseProgressBackupJson(JSON.stringify(payload));
    expect(restored.dailyProgress.totalXp).toBe(777);
    expect(restored.practiceSessions[0]?.label).toBe('C Major (RH)');

    expect(() => parseProgressBackupJson('{"unrelated": true}')).toThrow();
  });

  it('rejects path-traversal custom song IDs, prototype-polluting keys, and oversized backups', () => {
    expect(isValidCustomSongId('custom-song_123')).toBe(true);
    expect(isValidCustomSongId('../otherUser/doc')).toBe(false);
    expect(isValidCustomSongId('a/b')).toBe(false);
    expect(isValidCustomSongId('__proto__')).toBe(false);

    const craftedJson = JSON.stringify({
      dailyProgress: {
        totalXp: 50,
        dailyStepsCompleted: JSON.parse('{"__proto__":["bad"],"2026-12-07":["day-1-s1"]}'),
      },
      songScores: JSON.parse(
        '{"constructor":{"bestAccuracy":99},"valid-song":{"bestAccuracy":150,"bestScore":100,"plays":2,"lastPlayedAt":1}}'
      ),
      customSongs: [
        {
          id: 'nested/path/attack',
          title: 'Bad Path',
          composer: 'X',
          difficulty: 'beginner',
          bpm: 120,
          timeSignature: [4, 4],
          duration: 1,
          notes: [{ id: 'n1', midi: 60, startTime: 0, duration: 0.5, velocity: 0.8, hand: 'right' }],
        },
        {
          id: 'safe-song-1',
          title: 'A'.repeat(250),
          composer: 'Tester',
          difficulty: 'unknown-diff',
          bpm: 999,
          timeSignature: [4, 4],
          duration: 1,
          notes: [
            { id: 'ok', midi: 60, startTime: 0, duration: 0.5, velocity: 0.8, hand: 'right' },
            { id: 'oob', midi: 999, startTime: 1, duration: 0.5, velocity: 0.8, hand: 'right' },
          ],
        },
      ],
      deletedCustomSongIds: ['../escape', 'safe-deleted_1'],
    });

    const sanitized = sanitizeAccountProgress(JSON.parse(craftedJson));
    expect(Object.prototype.hasOwnProperty.call(sanitized.dailyProgress.dailyStepsCompleted, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(sanitized.songScores, 'constructor')).toBe(false);
    expect(sanitized.songScores['valid-song']?.bestAccuracy).toBe(100);
    expect(sanitized.customSongs.map((s) => s.id)).toEqual(['safe-song-1']);
    expect(sanitized.customSongs[0].title.length).toBe(160);
    expect(sanitized.customSongs[0].bpm).toBe(300);
    expect(sanitized.customSongs[0].difficulty).toBe('intermediate');
    expect(sanitized.customSongs[0].notes.length).toBe(1);
    expect(sanitized.deletedCustomSongIds).toEqual(['safe-deleted_1']);

    const hugePayload = ' '.repeat(MAX_BACKUP_JSON_BYTES + 1);
    expect(() => parseProgressBackupJson(hugePayload)).toThrow(/size limit/i);
  });

  it('sanitizes and deterministically merges earTrainingStats and srsCards without prototype pollution', () => {
    const local = createEmptyAccountProgress(1000);
    local.earTrainingStats['ear:interval:7'] = {
      hits: 8,
      misses: 2,
      lastPracticedAt: 1000,
    };
    local.srsCards['sr:treble:60'] = {
      id: 'sr:treble:60',
      kind: 'sight-reading',
      label: 'C4 (Treble)',
      easeFactor: 2.5,
      intervalDays: 3,
      repetitions: 2,
      dueAt: 5000,
      avgReactionMs: 780,
      lastQuality: 5,
    };

    const remote = createEmptyAccountProgress(1200);
    remote.earTrainingStats['ear:interval:7'] = {
      hits: 11,
      misses: 1,
      lastPracticedAt: 900,
    };
    remote.earTrainingStats['ear:chord:min'] = {
      hits: 5,
      misses: 3,
      lastPracticedAt: 1200,
    };
    remote.srsCards['sr:treble:60'] = {
      id: 'sr:treble:60',
      kind: 'sight-reading',
      label: 'C4 (Treble)',
      easeFactor: 2.6,
      intervalDays: 7,
      repetitions: 3,
      dueAt: 9000,
      avgReactionMs: 650,
      lastQuality: 5,
    };

    const merged = mergeAccountProgress(local, remote, '2026-12-07');
    expect(merged.earTrainingStats['ear:interval:7']).toEqual({
      hits: 11,
      misses: 2,
      lastPracticedAt: 1000,
    });
    expect(merged.earTrainingStats['ear:chord:min']?.hits).toBe(5);
    expect(merged.srsCards['sr:treble:60']?.repetitions).toBe(3);
    expect(merged.srsCards['sr:treble:60']?.dueAt).toBe(9000);

    // Idempotent re-merge
    const mergedAgain = mergeAccountProgress(merged, remote, '2026-12-07');
    expect(mergedAgain.earTrainingStats).toEqual(merged.earTrainingStats);
    expect(mergedAgain.srsCards).toEqual(merged.srsCards);

    // Rejects prototype-polluting keys and clamps out-of-range fields
    const dirty = JSON.parse(
      JSON.stringify({
        earTrainingStats: JSON.parse(
          '{"__proto__":{"hits":5},"ear:interval:4":{"hits":9999999,"misses":-3,"lastPracticedAt":100}}'
        ),
        srsCards: JSON.parse(
          '{"constructor":{"id":"bad"},"sr:treble:64":{"id":"sr:treble:64","kind":"sight-reading","label":"E4","easeFactor":99,"intervalDays":999,"repetitions":5,"dueAt":100,"lastQuality":9}}'
        ),
      })
    );
    const clean = sanitizeAccountProgress(dirty);
    expect(Object.prototype.hasOwnProperty.call(clean.earTrainingStats, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean.srsCards, 'constructor')).toBe(false);
    expect(clean.earTrainingStats['ear:interval:4']?.hits).toBe(1_000_000);
    expect(clean.earTrainingStats['ear:interval:4']?.misses).toBe(0);
    expect(clean.srsCards['sr:treble:64']?.easeFactor).toBe(2.8);
    expect(clean.srsCards['sr:treble:64']?.intervalDays).toBe(365);
    expect(clean.srsCards['sr:treble:64']?.lastQuality).toBe(5);
  });
});
