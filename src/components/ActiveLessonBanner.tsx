import React from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Sparkles, X } from 'lucide-react';
import { DAILY_CURRICULUM, getStreakMultiplier } from '../music/curriculum';
import { usePiano } from '../store/PianoContext';

export const ActiveLessonBanner: React.FC = () => {
  const {
    mode,
    setMode,
    activeLessonSession,
    clearActiveLesson,
    dailyProgress,
    completeLessonStep,
    launchLessonStep,
    xpToast,
    zenMode,
  } = usePiano();

  const lesson = activeLessonSession
    ? DAILY_CURRICULUM.find((l) => l.id === activeLessonSession.lessonId)
    : null;
  const step =
    lesson && activeLessonSession
      ? lesson.steps.find((s) => s.id === activeLessonSession.stepId)
      : null;

  const isDone = step ? dailyProgress.completedStepIds.includes(step.id) : false;
  const nextStep =
    lesson && step
      ? lesson.steps[lesson.steps.findIndex((s) => s.id === step.id) + 1] ?? null
      : null;
  const mult = getStreakMultiplier(Math.max(1, dailyProgress.currentStreak));

  return (
    <>
      {/* Celebratory Floating XP Toast */}
      {xpToast && (
        <div
          key={xpToast.id}
          className="pointer-events-none fixed top-16 right-4 z-50 flex items-center gap-2.5 rounded-xl border border-amber-400/50 bg-[#141b29]/95 px-4 py-2.5 text-xs shadow-2xl backdrop-blur"
        >
          <Sparkles className="h-4 w-4 text-amber-300" />
          <span className="font-semibold text-white">{xpToast.message}</span>
          <span className="rounded-md bg-amber-400 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-950">
            +{xpToast.xp} XP
          </span>
        </div>
      )}

      {/* Active Daily Lesson Step Banner when inside a practice mode (hidden in Zen Mode) */}
      {!zenMode && mode !== 'daily-guide' && lesson && step && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-400/20 bg-gradient-to-r from-emerald-950/60 via-[#101522] to-amber-950/35 px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              <Compass className="h-3 w-3" />
              DAY {lesson.day}
            </span>
            {activeLessonSession?.preset.sectionLabel && mode === 'falling-notes' && (
              <span className="rounded-md bg-fuchsia-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-fuchsia-200">
                {activeLessonSession.preset.sectionLabel}
                {activeLessonSession.preset.sectionStartBar !== undefined &&
                activeLessonSession.preset.sectionEndBar !== undefined
                  ? ` · Bars ${activeLessonSession.preset.sectionStartBar}–${activeLessonSession.preset.sectionEndBar}`
                  : ''}
              </span>
            )}
            <div className="min-w-0">
              <span className="font-semibold text-white">{step.title}</span>
              <span className="ml-2 hidden text-[11px] text-slate-300 md:inline">
                — {step.instruction}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isDone ? (
              <span className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Completed
              </span>
            ) : (
              <button
                onClick={() => completeLessonStep(lesson.id, step.id)}
                className="flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Complete Step (+{Math.round(step.xp * mult)} XP)
              </button>
            )}

            {isDone && nextStep && (
              <button
                onClick={() => launchLessonStep(lesson.id, nextStep.id)}
                className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
              >
                {nextStep.preset.spotlight ? 'Next: Play Song Section' : 'Next Step'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              onClick={() => setMode('daily-guide')}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
            >
              <ArrowLeft className="h-3 w-3" />
              Daily Guide
            </button>

            <button
              onClick={clearActiveLesson}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="Dismiss lesson banner"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
