import { describe, expect, it } from 'vitest';
import { CHORD_PROGRESSIONS } from '../chords';
import {
  ALL_UNITS,
  computeUpdatedStreak,
  DAILY_CURRICULUM,
  evaluateAchievements,
  getDailyBonusesForDate,
  getLessonsForTrack,
  getRankForXp,
  getStreakMultiplier,
  isLessonUnlockedInTrack,
  LEARNING_TRACKS,
} from '../curriculum';
import { KEY_SIGNATURES } from '../notes';
import { SCALE_DEFINITIONS } from '../scales';
import { BUILTIN_SONGS } from '../songLibrary';

describe('music/curriculum', () => {
  it('defines a complete 34-day progressive curriculum across 7 units with valid presets', () => {
    expect(DAILY_CURRICULUM.length).toBe(34);
    const validSongIds = new Set(BUILTIN_SONGS.map((s) => s.id));
    const validProgIds = new Set(CHORD_PROGRESSIONS.map((p) => p.id));
    const validScaleTypes = new Set(Object.keys(SCALE_DEFINITIONS));
    const validKeySigs = new Set(Object.keys(KEY_SIGNATURES));

    const usedSongIds = new Set<string>();
    const usedScaleTypes = new Set<string>();
    const usedUnits = new Set<number>();
    const seenStepIds = new Set<string>();
    let flowModeStepCount = 0;

    for (let i = 0; i < DAILY_CURRICULUM.length; i++) {
      const lesson = DAILY_CURRICULUM[i];
      expect(lesson.day).toBe(i + 1);
      expect(lesson.id).toBe(`day-${i + 1}`);
      expect(lesson.tracks.length).toBeGreaterThanOrEqual(1);
      expect(lesson.steps.length).toBeGreaterThanOrEqual(2);
      usedUnits.add(lesson.unit);

      for (const step of lesson.steps) {
        expect(seenStepIds.has(step.id)).toBe(false);
        seenStepIds.add(step.id);

        if (step.preset.songId) {
          expect(validSongIds.has(step.preset.songId)).toBe(true);
          usedSongIds.add(step.preset.songId);
        }
        if (step.preset.scaleType) {
          expect(validScaleTypes.has(step.preset.scaleType)).toBe(true);
          usedScaleTypes.add(step.preset.scaleType);
        }
        if (step.preset.progressionId) {
          expect(validProgIds.has(step.preset.progressionId)).toBe(true);
        }
        if (step.preset.sightReadingKeySig) {
          expect(validKeySigs.has(step.preset.sightReadingKeySig)).toBe(true);
        }
        if (step.preset.practiceStyle === 'flow') {
          flowModeStepCount++;
        }
      }
    }

    // All 7 units, all 9 scale families, all core curriculum songs, and Flow Mode steps are integrated
    const coreCurriculumSongIds = new Set(
      BUILTIN_SONGS.filter((s) => s.genre !== 'cinematic').map((s) => s.id)
    );
    expect(usedUnits.size).toBe(ALL_UNITS.length);
    expect(usedScaleTypes.size).toBe(validScaleTypes.size);
    expect(usedSongIds.size).toBe(coreCurriculumSongIds.size);
    expect(flowModeStepCount).toBeGreaterThanOrEqual(6);
  });

  it('filters elective learning tracks and unlocks lessons sequentially within each track', () => {
    expect(LEARNING_TRACKS.map((t) => t.id)).toEqual(['all', 'pop', 'classical', 'jazz']);
    expect(getLessonsForTrack('all').length).toBe(34);

    const popLessons = getLessonsForTrack('pop');
    const classicalLessons = getLessonsForTrack('classical');
    const jazzLessons = getLessonsForTrack('jazz');

    expect(popLessons.length).toBeGreaterThan(10);
    expect(classicalLessons.length).toBeGreaterThan(10);
    expect(jazzLessons.length).toBeGreaterThan(10);

    // Core Days 1–10 are shared across all elective tracks
    for (let d = 1; d <= 10; d++) {
      expect(popLessons.some((l) => l.day === d)).toBe(true);
      expect(classicalLessons.some((l) => l.day === d)).toBe(true);
      expect(jazzLessons.some((l) => l.day === d)).toBe(true);
    }

    // Completing Core Units 1–2 (Days 1–10) unlocks the next elective lesson in Jazz (Day 14)
    const coreCompleted = new Set(Array.from({ length: 10 }, (_, idx) => `day-${idx + 1}`));
    const firstPostCoreJazz = jazzLessons.find((l) => l.day > 10)!;
    expect(
      isLessonUnlockedInTrack(firstPostCoreJazz, jazzLessons, coreCompleted, false)
    ).toBe(true);

    // Later jazz lessons stay locked until prior track lessons complete (unless unlockAll = true)
    const lastJazz = jazzLessons[jazzLessons.length - 1];
    expect(isLessonUnlockedInTrack(lastJazz, jazzLessons, coreCompleted, false)).toBe(false);
    expect(isLessonUnlockedInTrack(lastJazz, jazzLessons, coreCompleted, true)).toBe(true);
  });

  it('computes daily streak increments, same-day idempotence, and resets accurately', () => {
    // First ever day
    const d1 = computeUpdatedStreak(0, 0, null, '2026-12-07');
    expect(d1.currentStreak).toBe(1);
    expect(d1.bestStreak).toBe(1);

    // Same day again
    const sameDay = computeUpdatedStreak(1, 1, '2026-12-07', '2026-12-07');
    expect(sameDay.currentStreak).toBe(1);

    // Consecutive next day
    const d2 = computeUpdatedStreak(1, 1, '2026-12-07', '2026-12-08');
    expect(d2.currentStreak).toBe(2);
    expect(d2.bestStreak).toBe(2);

    // Missed a day -> resets to 1 while preserving bestStreak
    const gap = computeUpdatedStreak(4, 5, '2026-12-07', '2026-12-10');
    expect(gap.currentStreak).toBe(1);
    expect(gap.bestStreak).toBe(5);
  });

  it('scales XP multipliers with streak length and computes pianist ranks', () => {
    expect(getStreakMultiplier(1)).toBe(1.0);
    expect(getStreakMultiplier(3)).toBe(1.25);
    expect(getStreakMultiplier(5)).toBe(1.5);
    expect(getStreakMultiplier(7)).toBe(2.0);

    const lv1 = getRankForXp(0);
    expect(lv1.current.level).toBe(1);
    expect(lv1.next?.level).toBe(2);

    const lv5 = getRankForXp(1500);
    expect(lv5.current.title).toBe('Pop Balladeer');
    expect(lv5.progressPct).toBeGreaterThan(0);

    const maxRank = getRankForXp(5000);
    expect(maxRank.next).toBeNull();
    expect(maxRank.progressPct).toBe(100);
  });

  it('generates date-scoped daily bonus quests and evaluates achievements', () => {
    const bonuses = getDailyBonusesForDate('2026-12-07');
    expect(bonuses.length).toBe(3);
    expect(bonuses[0].id).toContain('2026-12-07');

    const badges = evaluateAchievements({
      completedLessonIds: ['day-1', 'day-2', 'day-3', 'day-4', 'day-5'],
      completedStepIds: ['day-1-s1'],
      bestStreak: 3,
      totalXp: 700,
    });
    expect(badges.find((b) => b.id === 'first-step')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'streak-3')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'pop-balladeer')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'unit-1')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'studio-graduate')?.unlocked).toBe(false);
    expect(badges.find((b) => b.id === 'groove-keeper')?.unlocked).toBe(false);
    expect(badges.find((b) => b.id === 'concert-virtuoso')?.unlocked).toBe(false);
  });
});
