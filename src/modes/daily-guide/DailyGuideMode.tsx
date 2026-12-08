import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Ear,
  Flame,
  Gift,
  Lightbulb,
  Lock,
  Music2,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Trophy,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { getDueSrsCards } from '../../learning/srsEngine';
import {
  ALL_UNITS,
  DAILY_CURRICULUM,
  evaluateAchievements,
  getDailyBonusesForDate,
  getLessonsForTrack,
  getRankForXp,
  getRecentDateKeys,
  getStreakMultiplier,
  getTodayDateKey,
  isLessonUnlockedInTrack,
  LEARNING_TRACKS,
  type LearningTrackId,
  UNIT_METADATA,
} from '../../music/curriculum';
import {
  getSkillPresetForSection,
  SKILL_LEVEL_META,
  SKILL_LEVEL_ORDER,
  type SkillLevelPreference,
} from '../../music/skillAdapter';
import {
  findSongSectionMatches,
  type MatchedSongSection,
} from '../../music/songSpotlightMatcher';
import { usePiano } from '../../store/PianoContext';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TRACK_STORAGE_KEY = 'pianorain:selected-track';

const UNIT_TITLE_COLORS: Record<string, string> = {
  emerald: 'text-emerald-300',
  indigo: 'text-indigo-300',
  amber: 'text-amber-300',
  fuchsia: 'text-fuchsia-300',
  violet: 'text-violet-300',
  sky: 'text-sky-300',
  rose: 'text-rose-300',
};

const TRACK_PILL_STYLES: Record<
  string,
  { active: string; badge: string; dot: string }
> = {
  emerald: {
    active: 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200 shadow-sm shadow-emerald-500/10',
    badge: 'bg-emerald-500/20 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  fuchsia: {
    active: 'border-fuchsia-400/70 bg-fuchsia-500/15 text-fuchsia-200 shadow-sm shadow-fuchsia-500/10',
    badge: 'bg-fuchsia-500/20 text-fuchsia-300',
    dot: 'bg-fuchsia-400',
  },
  amber: {
    active: 'border-amber-400/70 bg-amber-500/15 text-amber-200 shadow-sm shadow-amber-500/10',
    badge: 'bg-amber-500/20 text-amber-300',
    dot: 'bg-amber-400',
  },
  sky: {
    active: 'border-sky-400/70 bg-sky-500/15 text-sky-200 shadow-sm shadow-sky-500/10',
    badge: 'bg-sky-500/20 text-sky-300',
    dot: 'bg-sky-400',
  },
};

function readInitialTrack(): LearningTrackId {
  try {
    const raw = window.localStorage.getItem(TRACK_STORAGE_KEY);
    if (raw === 'all' || raw === 'pop' || raw === 'classical' || raw === 'jazz') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'all';
}

export const DailyGuideMode: React.FC = () => {
  const {
    allSongs,
    dailyProgress,
    skillLevelPreference,
    setSkillLevelPreference,
    inferredSkillLevel,
    effectiveSkillLevel,
    srsCards,
    setMode,
    launchLessonStep,
    completeLessonStep,
    claimDailyBonus,
    setUnlockAllLessons,
    resetDailyProgress,
    setKeyHints,
    setPitchContextHint,
    isMobile,
  } = usePiano();

  const [mobileLessonSheetOpen, setMobileLessonSheetOpen] = useState(false);
  const [spotlightPickIdxByStep, setSpotlightPickIdxByStep] = useState<Record<string, number>>({});

  const dueSrsItems = useMemo(() => getDueSrsCards(srsCards, Date.now(), 6), [srsCards]);
  const dueSightCount = useMemo(
    () => dueSrsItems.filter((c) => c.kind === 'sight-reading').length,
    [dueSrsItems]
  );
  const dueEarCount = useMemo(
    () => dueSrsItems.filter((c) => c.kind === 'ear-training').length,
    [dueSrsItems]
  );

  useEffect(() => {
    setKeyHints(new Map());
    setPitchContextHint({ preferredMode: 'poly' });
  }, [setKeyHints, setPitchContextHint]);

  const completedLessonsSet = useMemo(
    () => new Set(dailyProgress.completedLessonIds),
    [dailyProgress.completedLessonIds]
  );
  const completedStepsSet = useMemo(
    () => new Set(dailyProgress.completedStepIds),
    [dailyProgress.completedStepIds]
  );
  const claimedBonusesSet = useMemo(
    () => new Set(dailyProgress.claimedBonusIds),
    [dailyProgress.claimedBonusIds]
  );

  const [selectedTrack, setSelectedTrack] = useState<LearningTrackId>(() => readInitialTrack());

  const handleSelectTrack = (trackId: LearningTrackId) => {
    setSelectedTrack(trackId);
    try {
      window.localStorage.setItem(TRACK_STORAGE_KEY, trackId);
    } catch {
      // ignore storage errors
    }
  };

  const trackMeta = useMemo(
    () => LEARNING_TRACKS.find((t) => t.id === selectedTrack) ?? LEARNING_TRACKS[0],
    [selectedTrack]
  );

  const trackLessons = useMemo(() => getLessonsForTrack(selectedTrack), [selectedTrack]);

  // Determine the user's current active lesson in the selected track (first incomplete day, or last)
  const currentActiveLesson = useMemo(() => {
    return (
      trackLessons.find((l) => !completedLessonsSet.has(l.id)) ??
      trackLessons[trackLessons.length - 1] ??
      DAILY_CURRICULUM[0]
    );
  }, [trackLessons, completedLessonsSet]);

  const [selectedLessonId, setSelectedLessonId] = useState<string>(currentActiveLesson.id);

  // Keep selected lesson synced if user switches tracks or resets progress
  useEffect(() => {
    if (!trackLessons.some((l) => l.id === selectedLessonId)) {
      setSelectedLessonId(currentActiveLesson.id);
    }
  }, [selectedLessonId, trackLessons, currentActiveLesson.id]);

  const selectedLesson = useMemo(
    () => trackLessons.find((l) => l.id === selectedLessonId) ?? currentActiveLesson,
    [selectedLessonId, trackLessons, currentActiveLesson]
  );

  // Precompute matched popular song sections for every Song Spotlight step in the selected lesson
  const spotlightMatchesByStep = useMemo(() => {
    const map = new Map<string, MatchedSongSection[]>();
    for (const step of selectedLesson.steps) {
      if (step.preset.spotlight) {
        map.set(
          step.id,
          findSongSectionMatches(allSongs, step.preset.spotlight, effectiveSkillLevel, 5)
        );
      }
    }
    return map;
  }, [selectedLesson, allSongs, effectiveSkillLevel]);

  const todayKey = getTodayDateKey();
  const recentDates = useMemo(() => getRecentDateKeys(7), []);
  const practicedDatesSet = useMemo(
    () => new Set(dailyProgress.practiceDates),
    [dailyProgress.practiceDates]
  );

  const rankInfo = useMemo(() => getRankForXp(dailyProgress.totalXp), [dailyProgress.totalXp]);
  const streakMult = getStreakMultiplier(Math.max(1, dailyProgress.currentStreak));
  const dailyBonuses = useMemo(() => getDailyBonusesForDate(todayKey), [todayKey]);

  const todayStepsCount = (dailyProgress.dailyStepsCompleted[todayKey] ?? []).length;
  const todayLessonsCount = (dailyProgress.dailyLessonsCompleted[todayKey] ?? []).length;

  const achievements = useMemo(
    () =>
      evaluateAchievements({
        completedLessonIds: dailyProgress.completedLessonIds,
        completedStepIds: dailyProgress.completedStepIds,
        bestStreak: dailyProgress.bestStreak,
        totalXp: dailyProgress.totalXp,
      }),
    [dailyProgress]
  );

  const isLessonUnlocked = (lessonId: string): boolean => {
    const lesson = trackLessons.find((l) => l.id === lessonId);
    if (!lesson) return false;
    return isLessonUnlockedInTrack(
      lesson,
      trackLessons,
      completedLessonsSet,
      dailyProgress.unlockAllLessons
    );
  };

  const handleContinueToday = () => {
    const nextStep =
      currentActiveLesson.steps.find((s) => !completedStepsSet.has(s.id)) ??
      currentActiveLesson.steps[0];
    if (nextStep) {
      launchLessonStep(currentActiveLesson.id, nextStep.id);
    }
  };

  const trackCompletedCount = useMemo(
    () => trackLessons.filter((l) => completedLessonsSet.has(l.id)).length,
    [trackLessons, completedLessonsSet]
  );

  const overallPct = Math.round(
    (trackCompletedCount / Math.max(1, trackLessons.length)) * 100
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#080a0f] p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Hero Progression Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Pianist Rank & Curriculum Progress */}
          <div className="obsidian-hero flex flex-col justify-between rounded-2xl border border-white/[0.1] p-5 shadow-xl sm:p-6 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    <Trophy className="h-3 w-3" />
                    Level {rankInfo.current.level}
                  </span>
                  <span className={`text-sm font-bold ${rankInfo.current.badgeColor}`}>
                    {rankInfo.current.title}
                  </span>
                </div>
                <h1 className="mt-2 text-xl font-bold text-white">
                  Daily Piano Path · Day {currentActiveLesson.day}
                </h1>
                <p className="mt-0.5 text-xs text-slate-400">
                  {trackMeta.tagline}.
                </p>
              </div>

              <button
                onClick={handleContinueToday}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-400/20 transition-all hover:bg-emerald-300"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Continue Day {currentActiveLesson.day}
              </button>
            </div>

            {/* XP & Overall Progress Bars */}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.08] bg-[#080a0f]/75 p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1 font-semibold text-amber-300">
                    <Zap className="h-3.5 w-3.5" />
                    {dailyProgress.totalXp.toLocaleString()} XP
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {rankInfo.next
                      ? `${rankInfo.xpToNext} XP to ${rankInfo.next.title}`
                      : 'Max Rank Reached!'}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${rankInfo.progressPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#080a0f]/75 p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1 font-semibold text-emerald-300">
                    <Compass className="h-3.5 w-3.5" />
                    {selectedTrack === 'all' ? 'Path Mastery' : trackMeta.shortTitle}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {trackCompletedCount}/{trackLessons.length} Days ({overallPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-indigo-400 transition-all duration-300"
                    style={{ width: `${overallPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Daily Streak & 7-Day Activity Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#121622] p-5 lg:col-span-5">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                    dailyProgress.currentStreak > 0
                      ? 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/40'
                      : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  <Flame className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-white">
                      {dailyProgress.currentStreak}
                    </span>
                    <span className="text-xs font-semibold text-slate-300">Day Streak</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Best: {dailyProgress.bestStreak} day{dailyProgress.bestStreak === 1 ? '' : 's'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-right">
                <div className="font-mono text-xs font-bold text-amber-300">{streakMult}x XP</div>
                <div className="text-[10px] text-amber-200/70">Streak Boost</div>
              </div>
            </div>

            {/* 7-Day Activity Dots */}
            <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#080a0f]/80 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <CalendarDays className="h-3.5 w-3.5 text-emerald-400" />
                  Last 7 Days
                </span>
                <span>3+ days = 1.25x · 7+ days = 2x XP</span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {recentDates.map((dateKey) => {
                  const dt = new Date(`${dateKey}T12:00:00`);
                  const dayLabel = WEEKDAY_SHORT[dt.getDay()];
                  const practiced = practicedDatesSet.has(dateKey);
                  const isToday = dateKey === todayKey;
                  return (
                    <div key={dateKey} className="flex flex-col items-center gap-1">
                      <div
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-bold transition-colors ${
                          practiced
                            ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/30'
                            : isToday
                              ? 'border border-dashed border-amber-400/70 bg-amber-500/10 text-amber-300'
                              : 'bg-slate-800/70 text-slate-500'
                        }`}
                      >
                        {practiced ? '✓' : dt.getDate()}
                      </div>
                      <span
                        className={`text-[9px] font-medium ${
                          isToday ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      >
                        {dayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Smart Spaced-Repetition Review Warm-Up Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-400/20 bg-gradient-to-r from-[#121728] via-[#131929] to-[#111827] px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <span>Smart Daily Warm-Up (Spaced Repetition)</span>
                {dueSrsItems.length > 0 && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                    {dueSrsItems.length} due
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                {dueSrsItems.length > 0
                  ? `Focus on: ${dueSrsItems.slice(0, 3).map((c) => c.label).join(' · ')}`
                  : 'Sharpen both eye and ear with a quick 2-minute Adaptive Sight-Reading or Ear Training warm-up.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('sight-reading')}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
            >
              <BookOpen className="h-3.5 w-3.5" />
              {dueSightCount > 0 ? `Review ${dueSightCount} Sight Note${dueSightCount === 1 ? '' : 's'}` : 'Adaptive Sight-Read'}
            </button>
            <button
              type="button"
              onClick={() => setMode('ear-training')}
              className="flex items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
            >
              <Ear className="h-3.5 w-3.5" />
              {dueEarCount > 0 ? `Review ${dueEarCount} Ear Prompt${dueEarCount === 1 ? '' : 's'}` : 'Ear Warm-Up'}
            </button>
          </div>
        </div>

        {/* Daily Lesson Bonuses Strip */}
        <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Gift className="h-4 w-4" />
              Today&apos;s Daily Lesson Bonuses
            </h2>
            <span className="text-[11px] text-slate-400">
              Resets daily · Streak multiplier ({streakMult}x) applies on claim!
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {dailyBonuses.map((quest) => {
              const progress =
                quest.kind === 'checkin'
                  ? Math.min(quest.targetCount, todayStepsCount)
                  : quest.kind === 'steps'
                    ? Math.min(quest.targetCount, todayStepsCount)
                    : Math.min(quest.targetCount, todayLessonsCount);
              const ready = progress >= quest.targetCount;
              const claimed = claimedBonusesSet.has(quest.id);
              const boostedXp = Math.round(quest.xpReward * streakMult);

              return (
                <div
                  key={quest.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-all ${
                    claimed
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : ready
                        ? 'border-amber-400/60 bg-amber-500/10 shadow-md shadow-amber-500/10'
                        : 'border-slate-800 bg-[#0b0e14]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-white">{quest.title}</div>
                      <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        +{boostedXp} XP
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{quest.description}</p>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all ${
                            claimed || ready ? 'bg-emerald-400' : 'bg-amber-400/70'
                          }`}
                          style={{
                            width: `${Math.round((progress / quest.targetCount) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-slate-500">
                        {progress}/{quest.targetCount} complete
                      </div>
                    </div>

                    {claimed ? (
                      <span className="flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Claimed
                      </span>
                    ) : ready ? (
                      <button
                        onClick={() => claimDailyBonus(quest.id)}
                        className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow hover:bg-amber-300"
                      >
                        Claim Bonus
                      </button>
                    ) : (
                      <span className="rounded-lg border border-slate-800 px-2.5 py-1 text-[10px] font-medium text-slate-500">
                        In Progress
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Elective Learning Track Selector */}
        <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Compass className="h-4 w-4 text-emerald-400" />
              Choose Your Learning Track
            </h2>
            <span className="text-[11px] text-slate-400">
              Core Units 1–2 are shared · Switch tracks anytime without losing progress
            </span>
          </div>

          <div className="no-scrollbar flex flex-nowrap gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-4">
            {LEARNING_TRACKS.map((track) => {
              const active = selectedTrack === track.id;
              const lessonsInTrack = getLessonsForTrack(track.id);
              const doneInTrack = lessonsInTrack.filter((l) =>
                completedLessonsSet.has(l.id)
              ).length;
              const style = TRACK_PILL_STYLES[track.accent] ?? TRACK_PILL_STYLES.emerald;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => handleSelectTrack(track.id)}
                  className={`flex min-w-[210px] shrink-0 flex-col justify-between rounded-xl border p-3 text-left transition-all sm:min-w-0 ${
                    active
                      ? style.active
                      : 'border-slate-800 bg-[#0b0e14] text-slate-300 hover:border-slate-700 hover:bg-[#111622]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                      {track.shortTitle}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        active ? style.badge : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {doneInTrack}/{lessonsInTrack.length}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">
                    {track.tagline}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Skill-Level Adaptation Bar for Song Spotlights */}
          <div
            data-testid="daily-skill-selector"
            className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800/90 pt-3"
          >
            <div className="flex items-center gap-2 text-[11px] text-slate-300">
              <Sliders className="h-3.5 w-3.5 text-fuchsia-300" />
              <span className="font-semibold text-white">Song Spotlight Skill Level</span>
              <span className="hidden text-slate-400 sm:inline">
                — adapts matched Chorus &amp; Intro falling notes to your hands
              </span>
            </div>
            <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-800 bg-[#0b0e14] p-1">
              {(
                [
                  {
                    id: 'auto' as SkillLevelPreference,
                    label: `Auto (${SKILL_LEVEL_META[inferredSkillLevel].shortLabel})`,
                  },
                  ...SKILL_LEVEL_ORDER.map((lvl) => ({
                    id: lvl as SkillLevelPreference,
                    label: SKILL_LEVEL_META[lvl].shortLabel,
                  })),
                ] as Array<{ id: SkillLevelPreference; label: string }>
              ).map((opt) => {
                const active = skillLevelPreference === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSkillLevelPreference(opt.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/45'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Main 2-Column Progressive Curriculum Roadmap + Selected Lesson Detail */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Progressive Roadmap */}
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4 lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                {trackMeta.title}
              </h2>
              <button
                onClick={() => setUnlockAllLessons(!dailyProgress.unlockAllLessons)}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${
                  dailyProgress.unlockAllLessons
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200'
                }`}
                title="Allow jumping ahead to any day"
              >
                {dailyProgress.unlockAllLessons ? (
                  <Unlock className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3" />
                )}
                {dailyProgress.unlockAllLessons ? 'All Unlocked' : 'Unlock All'}
              </button>
            </div>

            <div className={isMobile ? 'space-y-4' : 'max-h-[480px] space-y-4 overflow-y-auto pr-1'}>
              {ALL_UNITS.map((unitNum) => {
                const unitMeta = UNIT_METADATA[unitNum];
                const unitLessons = trackLessons.filter((l) => l.unit === unitNum);
                if (unitLessons.length === 0) return null;
                const unitTitleColor = UNIT_TITLE_COLORS[unitMeta.accent] ?? 'text-emerald-300';
                return (
                  <div key={unitNum}>
                    <div className="mb-2 px-1">
                      <div className={`text-[11px] font-bold ${unitTitleColor}`}>
                        {unitMeta.title}
                      </div>
                      <div className="text-[10px] text-slate-500">{unitMeta.subtitle}</div>
                    </div>

                    <div className="space-y-1.5">
                      {unitLessons.map((lesson) => {
                        const unlocked = isLessonUnlocked(lesson.id);
                        const done = completedLessonsSet.has(lesson.id);
                        const isSelected = selectedLesson.id === lesson.id;
                        const isCurrent = currentActiveLesson.id === lesson.id;
                        const stepsDone = lesson.steps.filter((s) =>
                          completedStepsSet.has(s.id)
                        ).length;

                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => {
                              setSelectedLessonId(lesson.id);
                              if (isMobile) setMobileLessonSheetOpen(true);
                            }}
                            className={`flex min-h-12 w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                              isSelected
                                ? 'border-emerald-500/60 bg-emerald-500/12 shadow-sm'
                                : unlocked
                                  ? 'border-slate-800/80 bg-[#0d111a] hover:border-slate-700 hover:bg-[#141a27]'
                                  : 'cursor-not-allowed border-slate-800/40 bg-[#0b0e14]/50 opacity-55'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                                  done
                                    ? 'bg-emerald-500 text-slate-950'
                                    : isCurrent
                                      ? 'bg-amber-400 text-slate-950'
                                      : unlocked
                                        ? 'bg-slate-800 text-slate-200'
                                        : 'bg-slate-900 text-slate-600'
                                }`}
                              >
                                {done ? '✓' : unlocked ? lesson.day : <Lock className="h-3 w-3" />}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-semibold text-white">
                                    Day {lesson.day}: {lesson.title}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {stepsDone}/{lesson.steps.length} steps · {lesson.estimatedMinutes} min
                                </div>
                              </div>
                            </div>
                            <ChevronRight
                              className={`h-4 w-4 shrink-0 ${
                                isSelected ? 'text-emerald-400' : 'text-slate-600'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Selected Day Lesson Card (inline on desktop; slide-up bottom sheet on mobile) */}
          {(!isMobile || mobileLessonSheetOpen) && (
            <div
              className={
                isMobile
                  ? 'safe-top fixed inset-0 z-50 flex flex-col justify-end bg-black/65 backdrop-blur-sm'
                  : 'contents'
              }
            >
              {isMobile && (
                <div className="flex-1" onClick={() => setMobileLessonSheetOpen(false)} />
              )}
              <div
                data-testid="daily-lesson-detail"
                className={
                  isMobile
                    ? 'safe-bottom flex max-h-[84dvh] w-full flex-col justify-between overflow-y-auto rounded-t-3xl border-t border-white/[0.12] bg-[#131823] p-5 shadow-2xl'
                    : 'flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-7'
                }
              >
                <div>
                  {isMobile && (
                    <div className="mb-3 flex items-center justify-between">
                      <div className="h-1 w-10 rounded-full bg-white/25 mx-auto" />
                      <button
                        type="button"
                        aria-label="Close lesson details"
                        onClick={() => setMobileLessonSheetOpen(false)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-slate-300"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                      DAY {selectedLesson.day}
                    </span>
                    <span className="text-[11px] text-slate-400">{selectedLesson.unitTitle}</span>
                  </div>
                  <h2 className="mt-1.5 text-lg font-bold text-white">{selectedLesson.title}</h2>
                  <p className="mt-0.5 text-xs text-slate-400">{selectedLesson.subtitle}</p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {selectedLesson.skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-slate-700 bg-[#0b0e14] px-2.5 py-0.5 text-[10px] font-medium text-slate-300"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 text-right">
                  <span className="flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" />+
                    {Math.round(selectedLesson.completionBonusXp * streakMult)} XP Bonus
                  </span>
                  <span className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" /> ~{selectedLesson.estimatedMinutes} min
                  </span>
                </div>
              </div>

              {/* Coach Tip */}
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs text-indigo-100">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
                <div>
                  <span className="font-semibold text-indigo-200">Coach Tip: </span>
                  {selectedLesson.coachTip}
                </div>
              </div>

              {/* Guided Lesson Steps */}
              <div className="mt-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Today&apos;s Guided Practice Steps
                </h3>

                {selectedLesson.steps.map((step, idx) => {
                  const done = completedStepsSet.has(step.id);
                  const stepXp = Math.round(step.xp * streakMult);
                  const spotlightMatches = step.preset.spotlight
                    ? spotlightMatchesByStep.get(step.id) ?? []
                    : [];
                  const pickIdx = spotlightMatches.length > 0
                    ? (spotlightPickIdxByStep[step.id] ?? 0) % spotlightMatches.length
                    : 0;
                  const activeMatch = spotlightMatches[pickIdx] ?? null;

                  if (step.preset.spotlight && activeMatch) {
                    const sectionDurSec = Math.max(
                      1,
                      Math.round(activeMatch.section.endTime - activeMatch.section.startTime)
                    );
                    const skillPreset = getSkillPresetForSection(
                      effectiveSkillLevel,
                      step.preset.spotlight.practiceStyle ??
                        (step.preset.practiceStyle === 'flow' ? 'flow' : 'wait')
                    );
                    const shortSectionCta =
                      activeMatch.section.kind === 'intro'
                        ? 'Intro'
                        : activeMatch.section.kind === 'chorus'
                          ? 'Chorus'
                          : activeMatch.section.kind === 'verse'
                            ? 'Verse'
                            : activeMatch.section.kind === 'bridge'
                              ? 'Bridge'
                              : 'Section';

                    return (
                      <div
                        key={step.id}
                        data-testid={`spotlight-step-${step.id}`}
                        className={`flex flex-col gap-3 rounded-xl border p-4 transition-all ${
                          done
                            ? 'border-emerald-500/45 bg-emerald-500/8'
                            : 'border-fuchsia-500/35 bg-gradient-to-br from-[#161426] via-[#101524] to-[#0b0e14]'
                        }`}
                      >
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => completeLessonStep(selectedLesson.id, step.id)}
                              title={done ? 'Step Completed' : 'Mark step complete'}
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${
                                done
                                  ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                                  : 'border-fuchsia-400/60 text-fuchsia-300 hover:border-emerald-400 hover:text-emerald-300'
                              }`}
                            >
                              {done ? '✓' : idx + 1}
                            </button>

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-md bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-fuchsia-200 ring-1 ring-fuchsia-400/30">
                                  <Music2 className="h-2.5 w-2.5" />
                                  Song Spotlight
                                </span>
                                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                                  {activeMatch.section.label} · Bars {activeMatch.section.startBar}–{activeMatch.section.endBar}
                                </span>
                                {activeMatch.isExactScore && (
                                  <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">
                                    Exact Score
                                  </span>
                                )}
                              </div>

                              <div className="mt-1.5 text-xs font-bold text-white">
                                {activeMatch.song.title}
                                <span className="ml-1.5 font-normal text-slate-400">
                                  — {activeMatch.song.composer}
                                </span>
                              </div>

                              <p className="mt-0.5 text-[11px] text-slate-300">
                                {activeMatch.matchReason}
                              </p>

                              {activeMatch.matchedChords.length > 0 && (
                                <div className="mt-2 flex flex-wrap items-center gap-1">
                                  {activeMatch.matchedChords.map((ch, ci) => (
                                    <span
                                      key={`${ch}-${ci}`}
                                      className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-200"
                                    >
                                      {ch}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 font-semibold ${SKILL_LEVEL_META[effectiveSkillLevel].accentClasses}`}
                                >
                                  {skillPreset.summaryBadge}
                                </span>
                                <span>~{sectionDurSec}s excerpt</span>
                                <span className="font-mono font-semibold text-amber-300">
                                  +{stepXp} XP
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                            <button
                              type="button"
                              onClick={() => {
                                setMobileLessonSheetOpen(false);
                                launchLessonStep(selectedLesson.id, step.id, activeMatch);
                              }}
                              className="flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm shadow-emerald-500/20 hover:bg-emerald-400"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                              {done ? `Replay ${shortSectionCta}` : `Jump to ${shortSectionCta}`}
                            </button>

                            <div className="flex items-center gap-1.5">
                              {spotlightMatches.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSpotlightPickIdxByStep((prev) => ({
                                      ...prev,
                                      [step.id]: ((prev[step.id] ?? 0) + 1) % spotlightMatches.length,
                                    }))
                                  }
                                  className="flex items-center gap-1 rounded-lg border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/20"
                                  title="Switch to another popular song that uses this chord progression"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Try Another Song ({pickIdx + 1}/{spotlightMatches.length})
                                </button>
                              )}
                              {!done && (
                                <button
                                  type="button"
                                  onClick={() => completeLessonStep(selectedLesson.id, step.id)}
                                  className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[10px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                                >
                                  Mark Done
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={step.id}
                      className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-500/8'
                          : 'border-slate-800 bg-[#0b0e14]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => completeLessonStep(selectedLesson.id, step.id)}
                          title={done ? 'Step Completed' : 'Mark step complete'}
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${
                            done
                              ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                              : 'border-slate-600 text-slate-400 hover:border-emerald-400 hover:text-emerald-300'
                          }`}
                        >
                          {done ? '✓' : idx + 1}
                        </button>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-white">{step.title}</span>
                            {step.preset.practiceStyle === 'flow' && (
                              <span className="rounded bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-fuchsia-300">
                                Flow Mode
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">{step.instruction}</p>
                          <div className="mt-1.5 flex items-center gap-3 text-[10px] text-slate-500">
                            <span>{step.durationMin} min</span>
                            <span className="font-mono font-semibold text-amber-300">
                              +{stepXp} XP
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {!done && (
                          <button
                            onClick={() => completeLessonStep(selectedLesson.id, step.id)}
                            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                          >
                            Mark Done
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setMobileLessonSheetOpen(false);
                            launchLessonStep(selectedLesson.id, step.id);
                          }}
                          className="flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          {done ? 'Replay' : 'Practice Now'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer Status / Reset */}
            <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-3 text-[11px] text-slate-400">
              <span>
                {completedLessonsSet.has(selectedLesson.id)
                  ? `Day ${selectedLesson.day} completed! Next day is unlocked.`
                  : 'Complete all steps above to earn the Day Completion Bonus & unlock the next day.'}
              </span>
              {dailyProgress.totalXp > 0 && (
                <button
                  onClick={resetDailyProgress}
                  className="flex items-center gap-1 text-slate-500 hover:text-rose-300"
                  title="Reset daily curriculum progress"
                >
                  <RotateCcw className="h-3 w-3" /> Reset Progress
                </button>
              )}
            </div>
          </div>
            </div>
          )}
        </div>

        {/* Achievement Badges Strip */}
        <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
          <h2 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Award className="h-4 w-4 text-emerald-400" />
            Milestone Badges
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {achievements.map((badge) => (
              <div
                key={badge.id}
                className={`rounded-xl border p-3 text-center transition-all ${
                  badge.unlocked
                    ? 'border-amber-400/50 bg-amber-500/10'
                    : 'border-slate-800/80 bg-[#0b0e14] opacity-55'
                }`}
              >
                <Trophy
                  className={`mx-auto mb-1.5 h-5 w-5 ${
                    badge.unlocked ? 'text-amber-300' : 'text-slate-600'
                  }`}
                />
                <div className="text-[11px] font-bold text-white">{badge.title}</div>
                <div className="mt-0.5 text-[10px] text-slate-400">{badge.description}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
