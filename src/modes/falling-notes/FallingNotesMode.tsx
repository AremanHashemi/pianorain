import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  Gauge,
  Hand,
  Headphones,
  ListMusic,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { pianoSynth } from '../../audio/pianoSynth';
import type { SongDifficulty, SongNote } from '../../music/midiParser';
import { midiToNoteName } from '../../music/notes';
import { usePiano, type KeyboardKeyHint } from '../../store/PianoContext';
import { WaterfallCanvas } from './WaterfallCanvas';

type PracticeStyle = 'wait' | 'flow' | 'listen';
type HandFilter = 'both' | 'right' | 'left';

const DIFFICULTY_BADGE: Record<SongDifficulty, { label: string; classes: string }> = {
  beginner: { label: 'Level 1 · Beginner', classes: 'bg-emerald-500/15 text-emerald-300' },
  early: { label: 'Level 2 · Early', classes: 'bg-sky-500/15 text-sky-300' },
  intermediate: { label: 'Level 3 · Interm.', classes: 'bg-indigo-500/15 text-indigo-300' },
  advanced: { label: 'Level 4 · Adv.', classes: 'bg-amber-500/15 text-amber-300' },
};

function formatTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const FallingNotesMode: React.FC = () => {
  const {
    allSongs,
    selectedSongId,
    setSelectedSongId,
    removeCustomSong,
    songScores,
    recordSongScore,
    recordPracticeSession,
    minMidi,
    maxMidi,
    showNoteLabels,
    showFingerNumbers,
    activeNotes,
    subscribeNoteEvents,
    setKeyHints,
    setPitchContextHint,
    micRunning,
    setCalibrationOpen,
    activeLessonSession,
    completeLessonStep,
  } = usePiano();

  const song = useMemo(
    () => allSongs.find((s) => s.id === selectedSongId) ?? allSongs[0],
    [allSongs, selectedSongId]
  );

  const [libraryOpen, setLibraryOpen] = useState(true);
  const [zenMode, setZenMode] = useState(false);
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [practiceStyle, setPracticeStyle] = useState<PracticeStyle>('wait');
  const [handFilter, setHandFilter] = useState<HandFilter>('both');
  const [tempoScale, setTempoScale] = useState(0.85);
  const [isPlaying, setIsPlaying] = useState(false);
  const [displayTime, setDisplayTime] = useState(-1.2);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [isWaiting, setIsWaiting] = useState(false);
  const [completedSummary, setCompletedSummary] = useState<{
    accuracy: number;
    hits: number;
    total: number;
  } | null>(null);
  const [liveStats, setLiveStats] = useState({ hits: 0, total: 0, streak: 0 });

  // Refs for 60fps simulation without React lag
  const currentTimeRef = useRef(-1.2);
  const isPlayingRef = useRef(false);
  const tempoScaleRef = useRef(tempoScale);
  const practiceStyleRef = useRef(practiceStyle);
  const handFilterRef = useRef(handFilter);
  const loopRangeRef = useRef<[number, number] | null>(null);

  const activeNotesRef = useRef(activeNotes);
  activeNotesRef.current = activeNotes;
  tempoScaleRef.current = tempoScale;
  practiceStyleRef.current = practiceStyle;
  handFilterRef.current = handFilter;

  const loopRange: [number, number] | null =
    loopA !== null && loopB !== null && loopB > loopA + 0.5 ? [loopA, loopB] : null;
  loopRangeRef.current = loopRange;

  // Tracking played/waiting notes
  const hitNoteIdsRef = useRef<Set<string>>(new Set());
  const missedNoteIdsRef = useRef<Set<string>>(new Set());
  const synthTriggeredIdsRef = useRef<Set<string>>(new Set());
  const waitingNoteIdsRef = useRef<Set<string>>(new Set());
  const waitingGroupNotesRef = useRef<SongNote[]>([]);
  const satisfiedWaitIdsRef = useRef<Set<string>>(new Set());
  const streakRef = useRef(0);
  const runStartMsRef = useRef<number | null>(null);

  const practicedNotes = useMemo(
    () =>
      song.notes.filter((n) => handFilter === 'both' || n.hand === handFilter),
    [song.notes, handFilter]
  );

  const clearWaitingState = useCallback(() => {
    waitingGroupNotesRef.current = [];
    waitingNoteIdsRef.current.clear();
    satisfiedWaitIdsRef.current.clear();
    setIsWaiting(false);
  }, []);

  // Helper to update keyboard highlights for awaited / upcoming notes
  const syncKeyboardHints = useCallback(
    (waitingNotes: SongNote[], upcomingNotes: SongNote[]) => {
      const hints = new Map<number, KeyboardKeyHint>();
      for (const n of upcomingNotes) {
        if (!hints.has(n.midi)) {
          hints.set(n.midi, {
            targetHand: n.hand,
            finger: n.finger,
            waiting: false,
          });
        }
      }
      for (const n of waitingNotes) {
        hints.set(n.midi, {
          targetHand: n.hand,
          finger: n.finger,
          waiting: true,
        });
      }
      setKeyHints(hints);

      // Update pitch detection context hint for digital piano accuracy!
      if (waitingNotes.length > 0) {
        const midis = Array.from(new Set(waitingNotes.map((n) => n.midi)));
        setPitchContextHint({
          preferredMode: midis.length > 1 ? 'poly' : 'mono',
          expectedMidis: midis,
        });
      } else {
        setPitchContextHint({
          preferredMode: 'poly',
          expectedMidis: upcomingNotes.slice(0, 4).map((n) => n.midi),
        });
      }
    },
    [setKeyHints, setPitchContextHint]
  );

  const syncHintsForCurrentTime = useCallback(() => {
    const t = currentTimeRef.current;
    const activeHand = handFilterRef.current;
    const upcoming = song.notes.filter(
      (n) =>
        (activeHand === 'both' || n.hand === activeHand) &&
        n.startTime >= t - 0.05 &&
        n.startTime <= t + 0.45
    );
    const activeWaiting =
      practiceStyleRef.current === 'wait'
        ? waitingGroupNotesRef.current.filter(
          (n) => !satisfiedWaitIdsRef.current.has(n.id)
        )
        : [];
    syncKeyboardHints(activeWaiting, upcoming);
  }, [song.notes, syncKeyboardHints]);

  const resetSongState = useCallback(
    (startTime = -1.2, autoPlay = false) => {
      currentTimeRef.current = startTime;
      setDisplayTime(startTime);
      hitNoteIdsRef.current.clear();
      missedNoteIdsRef.current.clear();
      synthTriggeredIdsRef.current.clear();
      clearWaitingState();
      streakRef.current = 0;
      runStartMsRef.current = autoPlay ? Date.now() : null;
      setCompletedSummary(null);
      setLiveStats({ hits: 0, total: practicedNotes.length, streak: 0 });
      isPlayingRef.current = autoPlay;
      setIsPlaying(autoPlay);
      pianoSynth.stopAll();
      syncHintsForCurrentTime();
    },
    [practicedNotes.length, clearWaitingState, syncHintsForCurrentTime]
  );

  // Track practice run start timestamp whenever playback resumes
  useEffect(() => {
    if (isPlaying && runStartMsRef.current === null) {
      runStartMsRef.current = Date.now();
    }
  }, [isPlaying]);

  // Apply Daily Lesson preset when launched from Daily Guide
  useEffect(() => {
    if (!activeLessonSession || activeLessonSession.preset.mode !== 'falling-notes') return;
    const p = activeLessonSession.preset;
    if (p.songId) setSelectedSongId(p.songId);
    if (p.handFilter) setHandFilter(p.handFilter);
    if (p.tempoScale) setTempoScale(p.tempoScale);
    if (p.practiceStyle) setPracticeStyle(p.practiceStyle);
  }, [activeLessonSession, setSelectedSongId]);

  // Clear Wait Mode lock & hints whenever switching out of Wait Mode (including via lesson presets)
  useEffect(() => {
    if (practiceStyle !== 'wait') {
      clearWaitingState();
      syncHintsForCurrentTime();
    }
  }, [practiceStyle, clearWaitingState, syncHintsForCurrentTime]);

  // Reset when song or hand filter changes
  useEffect(() => {
    setLoopA(null);
    setLoopB(null);
    resetSongState(-1.2, false);
  }, [song.id, handFilter, resetSongState]);

  // Clear keyboard hints on unmount
  useEffect(() => {
    return () => {
      setKeyHints(new Map());
      pianoSynth.stopAll();
    };
  }, [setKeyHints]);

  // Listen to unified note-on events (from digital piano mic, MIDI, keyboard, pointer)
  useEffect(() => {
    return subscribeNoteEvents((ev) => {
      if (ev.type !== 'noteon') return;
      if (!isPlayingRef.current) return;

      const style = practiceStyleRef.current;
      const curTime = currentTimeRef.current;

      if (style === 'wait' && waitingGroupNotesRef.current.length > 0) {
        const match = waitingGroupNotesRef.current.find(
          (n) => n.midi === ev.midi && !satisfiedWaitIdsRef.current.has(n.id)
        );
        if (match) {
          satisfiedWaitIdsRef.current.add(match.id);
          waitingNoteIdsRef.current.delete(match.id);
          hitNoteIdsRef.current.add(match.id);
          streakRef.current += 1;

          // Check if all required notes in this wait group are now satisfied
          const allSatisfied = waitingGroupNotesRef.current.every((n) =>
            satisfiedWaitIdsRef.current.has(n.id)
          );
          if (allSatisfied) {
            clearWaitingState();
          }

          setLiveStats({
            hits: hitNoteIdsRef.current.size,
            total: practicedNotes.length,
            streak: streakRef.current,
          });
        }
      } else if (style === 'flow') {
        const hitWindowSec = 0.28;
        const candidate = song.notes.find(
          (n) =>
            (handFilterRef.current === 'both' || n.hand === handFilterRef.current) &&
            n.midi === ev.midi &&
            !hitNoteIdsRef.current.has(n.id) &&
            Math.abs(n.startTime - curTime) <= hitWindowSec
        );
        if (candidate) {
          hitNoteIdsRef.current.add(candidate.id);
          streakRef.current += 1;
          setLiveStats({
            hits: hitNoteIdsRef.current.size,
            total: practicedNotes.length,
            streak: streakRef.current,
          });
        }
      }
    });
  }, [subscribeNoteEvents, song.notes, practicedNotes.length, clearWaitingState]);

  // Main Playback Loop
  useEffect(() => {
    let rafId = 0;
    let lastFrameMs = performance.now();
    let lastUiSyncMs = 0;

    const tick = (nowMs: number) => {
      const dtSec = Math.min(0.05, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;

      if (isPlayingRef.current) {
        const style = practiceStyleRef.current;
        const activeHand = handFilterRef.current;
        let curTime = currentTimeRef.current;

        // If Wait Mode currently holds notes, also allow already-held keys to satisfy newly arrived notes
        if (style === 'wait' && waitingGroupNotesRef.current.length > 0) {
          const heldMidis = activeNotesRef.current;
          let newlySatisfied = false;
          for (const wn of waitingGroupNotesRef.current) {
            if (!satisfiedWaitIdsRef.current.has(wn.id) && heldMidis.has(wn.midi)) {
              satisfiedWaitIdsRef.current.add(wn.id);
              waitingNoteIdsRef.current.delete(wn.id);
              hitNoteIdsRef.current.add(wn.id);
              streakRef.current += 1;
              newlySatisfied = true;
            }
          }
          const allDone = waitingGroupNotesRef.current.every((wn) =>
            satisfiedWaitIdsRef.current.has(wn.id)
          );
          if (allDone) {
            clearWaitingState();
          }
          if (newlySatisfied) {
            setLiveStats({
              hits: hitNoteIdsRef.current.size,
              total: practicedNotes.length,
              streak: streakRef.current,
            });
          }
        }

        // Advance time if not paused on a Wait Mode group
        if (!(style === 'wait' && waitingGroupNotesRef.current.length > 0)) {
          const nextTime = curTime + dtSec * tempoScaleRef.current;

          if (style === 'wait') {
            // Find the earliest unhit practiced note arriving at or before nextTime
            const nextUnhit = song.notes.find(
              (n) =>
                (activeHand === 'both' || n.hand === activeHand) &&
                !hitNoteIdsRef.current.has(n.id) &&
                n.startTime <= nextTime &&
                n.startTime >= curTime - 0.12
            );

            if (nextUnhit) {
              // Group simultaneous notes within 45ms
              const group = song.notes.filter(
                (n) =>
                  (activeHand === 'both' || n.hand === activeHand) &&
                  !hitNoteIdsRef.current.has(n.id) &&
                  Math.abs(n.startTime - nextUnhit.startTime) <= 0.045
              );

              // Check if player is ALREADY pressing them right on time
              const allHeld = group.every((n) => activeNotesRef.current.has(n.midi));
              if (allHeld) {
                for (const n of group) {
                  hitNoteIdsRef.current.add(n.id);
                  streakRef.current += 1;
                }
                curTime = nextTime;
                setLiveStats({
                  hits: hitNoteIdsRef.current.size,
                  total: practicedNotes.length,
                  streak: streakRef.current,
                });
              } else {
                // Freeze precisely at the hit line and wait!
                curTime = nextUnhit.startTime;
                waitingGroupNotesRef.current = group;
                waitingNoteIdsRef.current = new Set(group.map((n) => n.id));
                satisfiedWaitIdsRef.current.clear();
                setIsWaiting(true);
              }
            } else {
              curTime = nextTime;
            }
          } else {
            curTime = nextTime;
          }

          // Trigger synth playback for Listen mode OR non-practiced accompaniment hand
          for (const n of song.notes) {
            if (synthTriggeredIdsRef.current.has(n.id)) continue;
            if (n.startTime > curTime) break;
            if (n.startTime < curTime - 0.15) {
              synthTriggeredIdsRef.current.add(n.id);
              continue;
            }
            const isAccompaniment = activeHand !== 'both' && n.hand !== activeHand;
            if (style === 'listen' || isAccompaniment) {
              synthTriggeredIdsRef.current.add(n.id);
              pianoSynth.playTimedNote(
                n.midi,
                n.duration / tempoScaleRef.current,
                n.velocity,
                style === 'listen'
              );
            }
          }

          // Track missed notes in Flow mode
          if (style === 'flow') {
            for (const n of song.notes) {
              if (activeHand !== 'both' && n.hand !== activeHand) continue;
              if (
                n.startTime < curTime - 0.3 &&
                !hitNoteIdsRef.current.has(n.id) &&
                !missedNoteIdsRef.current.has(n.id)
              ) {
                missedNoteIdsRef.current.add(n.id);
                streakRef.current = 0;
              }
            }
          }

          // Handle A-B loop
          const loop = loopRangeRef.current;
          if (loop && curTime >= loop[1]) {
            curTime = loop[0];
            clearWaitingState();
            for (const n of song.notes) {
              if (n.startTime >= loop[0] - 0.05) {
                hitNoteIdsRef.current.delete(n.id);
                missedNoteIdsRef.current.delete(n.id);
                synthTriggeredIdsRef.current.delete(n.id);
              }
            }
          }

          currentTimeRef.current = curTime;

          // Check Song End
          if (curTime > song.duration + 0.8) {
            isPlayingRef.current = false;
            setIsPlaying(false);
            if (style !== 'listen' && practicedNotes.length > 0) {
              const hits = hitNoteIdsRef.current.size;
              const acc = Math.round((hits / practicedNotes.length) * 100);
              const elapsedSec = runStartMsRef.current
                ? Math.max(5, Math.round((Date.now() - runStartMsRef.current) / 1000))
                : Math.max(5, Math.round(song.duration / tempoScaleRef.current));
              runStartMsRef.current = null;
              recordSongScore(song.id, acc, hits * 100);
              recordPracticeSession({
                mode: 'falling-notes',
                itemId: song.id,
                label: song.title,
                durationSec: elapsedSec,
                accuracy: acc,
              });
              setCompletedSummary({ accuracy: acc, hits, total: practicedNotes.length });
              if (
                activeLessonSession &&
                activeLessonSession.preset.mode === 'falling-notes' &&
                (!activeLessonSession.preset.songId ||
                  activeLessonSession.preset.songId === song.id)
              ) {
                completeLessonStep(activeLessonSession.lessonId, activeLessonSession.stepId);
              }
            }
          }
        }
      }

      // Throttled UI + keyboard hint sync (~15fps)
      if (nowMs - lastUiSyncMs > 65) {
        lastUiSyncMs = nowMs;
        const t = currentTimeRef.current;
        setDisplayTime(t);
        syncHintsForCurrentTime();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    song,
    practicedNotes.length,
    recordSongScore,
    recordPracticeSession,
    clearWaitingState,
    syncHintsForCurrentTime,
    activeLessonSession,
    completeLessonStep,
  ]);

  const handlePracticeStyleChange = useCallback(
    (nextStyle: PracticeStyle) => {
      if (practiceStyleRef.current === 'listen' && nextStyle !== 'listen') {
        pianoSynth.stopAll();
      }
      practiceStyleRef.current = nextStyle;
      if (nextStyle !== 'wait') {
        clearWaitingState();
        syncHintsForCurrentTime();
      }
      setPracticeStyle(nextStyle);
    },
    [clearWaitingState, syncHintsForCurrentTime]
  );

  const togglePlay = () => {
    if (completedSummary) {
      setLibraryOpen(false);
      resetSongState(-1.2, true);
      return;
    }
    const next = !isPlaying;
    if (next) setLibraryOpen(false);
    isPlayingRef.current = next;
    setIsPlaying(next);
    if (!next) pianoSynth.stopAll();
  };

  const handleSeek = (newTime: number) => {
    currentTimeRef.current = newTime;
    setDisplayTime(newTime);
    clearWaitingState();
    // Reset note tracking after seek point
    for (const n of song.notes) {
      if (n.startTime >= newTime - 0.05) {
        hitNoteIdsRef.current.delete(n.id);
        missedNoteIdsRef.current.delete(n.id);
        synthTriggeredIdsRef.current.delete(n.id);
      } else {
        synthTriggeredIdsRef.current.add(n.id);
      }
    }
    syncHintsForCurrentTime();
  };

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSongs.filter((s) => {
      if (difficultyFilter === 'classic-rock' && s.genre !== 'classic-rock') return false;
      if (difficultyFilter === 'pop' && s.genre !== 'pop') return false;
      if (difficultyFilter === 'classical' && s.genre !== 'classical') return false;
      if (difficultyFilter === 'custom' && !s.isCustom) return false;
      if (
        ['beginner', 'early', 'intermediate', 'advanced'].includes(difficultyFilter) &&
        s.difficulty !== difficultyFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${s.title} ${s.composer} ${s.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allSongs, difficultyFilter, searchQuery]);

  const effectiveBpm = Math.round(song.bpm * tempoScale);
  const waitingLabel =
    practiceStyle === 'wait'
      ? waitingGroupNotesRef.current
        .filter((n) => !satisfiedWaitIdsRef.current.has(n.id))
        .map((n) => midiToNoteName(n.midi))
        .join(' + ')
      : '';

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Main Full-Width Trainer Stage (matches PianoKeyboard 100% horizontally!) */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Practice Transport Bar */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0c0f17]/95 px-3.5 py-2 backdrop-blur-md transition-opacity ${
            zenMode ? 'opacity-70 hover:opacity-100' : ''
          }`}
        >
          <div className="flex items-center gap-2">
            {!zenMode && (
              <button
                onClick={() => setLibraryOpen((o) => !o)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  libraryOpen
                    ? 'border-emerald-400/35 bg-emerald-400/15 text-emerald-200'
                    : 'border-white/[0.1] bg-white/[0.04] text-slate-300 hover:text-white'
                }`}
                title="Toggle Song Library"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Songs</span>
              </button>
            )}

            <button
              onClick={togglePlay}
              className="flex items-center gap-1.5 rounded-full bg-emerald-400 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-sm shadow-emerald-400/20 transition-colors hover:bg-emerald-300"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>

            <button
              onClick={() => resetSongState(-1.2, false)}
              className="rounded-full border border-white/[0.1] bg-white/[0.04] p-1.5 text-slate-300 transition-colors hover:bg-white/[0.09] hover:text-white"
              title="Restart Song"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <div className="hidden pl-1 md:block">
              <div className="text-xs font-semibold text-white">{song.title}</div>
              <div className="text-[10px] text-slate-400">
                {song.composer} · {liveStats.hits}/{liveStats.total} notes
              </div>
            </div>
          </div>

          {/* Practice Style + Hand + Speed + Loop + Zen */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Style Switcher */}
            <div className="flex items-center rounded-full border border-white/[0.08] bg-[#080a0f] p-0.5 text-[11px]">
              {(
                [
                  { id: 'wait', label: 'Wait Mode' },
                  { id: 'flow', label: 'Flow' },
                  { id: 'listen', label: 'Listen' },
                ] as Array<{ id: PracticeStyle; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => handlePracticeStyleChange(opt.id)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors ${
                    practiceStyle === opt.id
                      ? 'bg-emerald-400/18 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.id === 'listen' && <Headphones className="h-3 w-3" />}
                  {opt.label}
                </button>
              ))}
            </div>

            {!zenMode && (
              <>
                {/* Hand Isolation */}
                <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#080a0f] p-0.5 text-[11px]">
                  <Hand className="ml-1.5 h-3 w-3 text-slate-500" />
                  {(['both', 'right', 'left'] as HandFilter[]).map((h) => (
                    <button
                      key={h}
                      onClick={() => setHandFilter(h)}
                      className={`rounded-full px-2 py-1 font-medium capitalize transition-colors ${
                        handFilter === h
                          ? h === 'left'
                            ? 'bg-indigo-400/22 text-indigo-200'
                            : 'bg-emerald-400/18 text-emerald-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {h}
                    </button>
                  ))}
                </div>

                {/* Speed Control */}
                <div className="flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#080a0f] px-3 py-1 text-[11px]">
                  <Gauge className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="range"
                    min={0.25}
                    max={1.5}
                    step={0.05}
                    value={tempoScale}
                    onChange={(e) => setTempoScale(parseFloat(e.target.value))}
                    className="w-16"
                    title="Playback Speed"
                  />
                  <span className="w-16 font-mono text-[10px] text-slate-300">
                    {Math.round(tempoScale * 100)}% ({effectiveBpm})
                  </span>
                </div>

                {/* A-B Loop Controls */}
                <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#080a0f] px-2 py-0.5 text-[10px]">
                  <Repeat className={`h-3 w-3 ${loopRange ? 'text-amber-300' : 'text-slate-500'}`} />
                  <button
                    onClick={() => setLoopA(Math.max(0, currentTimeRef.current))}
                    className={`rounded-full px-1.5 py-0.5 font-mono font-semibold ${
                      loopA !== null ? 'bg-amber-400/20 text-amber-200' : 'text-slate-400 hover:text-white'
                    }`}
                    title="Set Loop Start (A)"
                  >
                    A
                  </button>
                  <button
                    onClick={() => setLoopB(Math.max((loopA ?? 0) + 1, currentTimeRef.current))}
                    className={`rounded-full px-1.5 py-0.5 font-mono font-semibold ${
                      loopB !== null ? 'bg-amber-400/20 text-amber-200' : 'text-slate-400 hover:text-white'
                    }`}
                    title="Set Loop End (B)"
                  >
                    B
                  </button>
                  {(loopA !== null || loopB !== null) && (
                    <button
                      onClick={() => {
                        setLoopA(null);
                        setLoopB(null);
                      }}
                      className="rounded px-1 text-slate-500 hover:text-rose-300"
                      title="Clear A-B Loop"
                    >
                      ×
                    </button>
                  )}
                </div>
              </>
            )}

            {/* Zen Practice Toggle */}
            <button
              type="button"
              onClick={() => {
                setZenMode((prev) => {
                  const next = !prev;
                  if (next) setLibraryOpen(false);
                  return next;
                });
              }}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                zenMode
                  ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                  : 'border-white/[0.1] bg-white/[0.04] text-slate-300 hover:text-white'
              }`}
              title={zenMode ? 'Exit Zen Mode' : 'Distraction-free Zen Practice Mode'}
            >
              {zenMode ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              <span className="hidden sm:inline">{zenMode ? 'Exit Zen' : 'Zen'}</span>
            </button>
          </div>
        </div>

        {/* Timeline Scrubber (hidden in Zen Mode for maximum vertical stage) */}
        {!zenMode && (
          <div className="flex items-center gap-3 border-b border-white/[0.06] bg-[#090c13] px-4 py-1.5 text-[11px]">
            <span className="w-9 font-mono text-slate-400">{formatTime(displayTime)}</span>
            <div className="relative flex flex-1 items-center">
              <input
                type="range"
                min={-1.2}
                max={Math.max(1, song.duration + 0.5)}
                step={0.05}
                value={displayTime}
                onChange={(e) => handleSeek(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>
            <span className="w-9 text-right font-mono text-slate-400">
              {formatTime(song.duration)}
            </span>
          </div>
        )}

        {/* Waterfall Stage (always 100% width so notes align pixel-for-pixel with PianoKeyboard) */}
        <div className="relative min-h-0 flex-1">
          <WaterfallCanvas
            song={song}
            currentTimeRef={currentTimeRef}
            minMidi={minMidi}
            maxMidi={maxMidi}
            handFilter={handFilter}
            showNoteLabels={showNoteLabels}
            showFingerNumbers={showFingerNumbers}
            waitingNoteIdsRef={waitingNoteIdsRef}
            hitNoteIdsRef={hitNoteIdsRef}
            activeNotesRef={activeNotesRef}
            loopRange={loopRange}
          />

          {/* Slide-Over Song Library Drawer (overlays left edge without shifting note alignment!) */}
          {libraryOpen && (
            <aside className="absolute inset-y-0 left-0 z-20 flex w-72 flex-col border-r border-white/[0.09] bg-[#0d111c]/95 shadow-2xl backdrop-blur-xl">
              <div className="border-b border-slate-800 p-3">
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <ListMusic className="h-3.5 w-3.5 text-emerald-400" />
                    Song Library
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setLibraryOpen(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      title="Close Song Library"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Search Input */}
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Search ${allSongs.length} songs or artists...`}
                  className="mb-2 w-full rounded-lg border border-slate-800 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-slate-200 placeholder-slate-500 outline-none focus:border-emerald-500/60"
                />

                {/* Filter Pills */}
                <div className="flex flex-wrap gap-1">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'classic-rock', label: 'Classics' },
                    { id: 'pop', label: 'Pop' },
                    { id: 'classical', label: 'Classical' },
                    { id: 'beginner', label: 'Lvl 1' },
                    { id: 'early', label: 'Lvl 2' },
                    { id: 'intermediate', label: 'Lvl 3' },
                    { id: 'advanced', label: 'Lvl 4' },
                    { id: 'custom', label: 'My Takes' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setDifficultyFilter(f.id)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors ${difficultyFilter === f.id
                          ? f.id === 'pop'
                            ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-500/40'
                            : f.id === 'classic-rock'
                              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                              : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                          : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
                {filteredSongs.map((s) => {
                  const selected = s.id === song.id;
                  const best = songScores[s.id];
                  const badge = DIFFICULTY_BADGE[s.difficulty];
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedSongId(s.id)}
                      className={`group cursor-pointer rounded-xl border p-2.5 transition-all ${selected
                          ? 'border-emerald-500/50 bg-emerald-500/10 shadow-sm'
                          : 'border-slate-800/80 bg-[#141a27]/70 hover:border-slate-700 hover:bg-[#171f2e]'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">{s.title}</div>
                          <div className="truncate text-[11px] text-slate-400">{s.composer}</div>
                        </div>
                        {s.isCustom && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              removeCustomSong(s.id);
                            }}
                            className="rounded p-1 text-slate-500 opacity-0 hover:bg-rose-500/20 hover:text-rose-300 group-hover:opacity-100"
                            title="Delete recorded take"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {s.genre === 'pop' && (
                            <span className="rounded bg-fuchsia-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-300">
                              Pop
                            </span>
                          )}
                          {s.genre === 'classic-rock' && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              Classic
                            </span>
                          )}
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.classes}`}>
                            {s.isCustom ? 'Studio Take' : badge.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span className="font-mono">{s.bpm} BPM</span>
                          {best && (
                            <span className="flex items-center gap-0.5 font-mono font-semibold text-amber-300">
                              <Trophy className="h-2.5 w-2.5" />
                              {best.bestAccuracy}%
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {filteredSongs.length === 0 && (
                  <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                    No songs match this filter yet.
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* Floating Legend & Mic Hint */}
          <div className="pointer-events-none absolute top-3 right-3 flex flex-wrap items-center justify-end gap-2">
            <span className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#0b0e14]/85 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Right Hand
            </span>
            <span className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#0b0e14]/85 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-indigo-400" /> Left Hand
            </span>
            {!micRunning && (
              <button
                onClick={() => setCalibrationOpen(true)}
                className="pointer-events-auto rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-medium text-amber-200 backdrop-blur hover:bg-amber-500/25"
              >
                Tip: Enable Mic to play with your digital piano
              </button>
            )}
          </div>

          {/* Wait Mode Prompt Pill */}
          {practiceStyle === 'wait' && isWaiting && waitingLabel && (
            <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full border border-amber-400/60 bg-[#0b0e14]/90 px-4 py-1.5 text-xs font-semibold text-amber-300 shadow-lg backdrop-blur">
              Waiting for: <span className="ml-1 font-mono text-white">{waitingLabel}</span>
            </div>
          )}

          {/* Song Complete Modal Overlay */}
          {completedSummary && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-xs">
              <div className="w-80 rounded-2xl border border-emerald-500/40 bg-[#131926] p-6 text-center shadow-2xl">
                <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-400" />
                <h3 className="text-lg font-bold text-white">Song Complete!</h3>
                <p className="text-xs text-slate-400">{song.title}</p>
                <div className="my-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#0b0e14] p-3">
                    <div className="font-mono text-2xl font-bold text-emerald-400">
                      {completedSummary.accuracy}%
                    </div>
                    <div className="text-[11px] text-slate-400">Accuracy</div>
                  </div>
                  <div className="rounded-xl bg-[#0b0e14] p-3">
                    <div className="font-mono text-2xl font-bold text-amber-300">
                      {completedSummary.hits}/{completedSummary.total}
                    </div>
                    <div className="text-[11px] text-slate-400">Notes Hit</div>
                  </div>
                </div>
                <button
                  onClick={() => resetSongState(-1.2, true)}
                  className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Practice Again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
