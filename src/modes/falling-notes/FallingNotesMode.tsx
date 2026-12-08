import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  FolderOpen,
  Gauge,
  Hand,
  Headphones,
  ListMusic,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Shrink,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { pianoSynth } from '../../audio/pianoSynth';
import type { SongDifficulty, SongNote, SongSection } from '../../music/midiParser';
import { computeSongKeyboardRange, midiToNoteName } from '../../music/notes';
import {
  analyzeSongChords,
  computeNextLadderTempo,
  detectTroubleSpots,
  evaluateNoteTiming,
  type PracticeFrictionEvent,
  type TimingEvaluation,
  type TroubleSpot,
} from '../../music/practiceAnalytics';
import {
  adaptSongSectionForSkill,
  getNextSkillLevel,
  getSkillPresetForSection,
  SKILL_LEVEL_META,
  SKILL_LEVEL_ORDER,
} from '../../music/skillAdapter';
import { usePiano, type KeyboardKeyHint } from '../../store/PianoContext';
import { isIosBrowserNotStandalone } from '../../utils/fullscreen';
import { WaterfallCanvas } from './WaterfallCanvas';

type PracticeStyle = 'wait' | 'flow' | 'listen';
type HandFilter = 'both' | 'right' | 'left';

interface ActiveSectionSpotlight {
  songId: string;
  section: SongSection;
  skillLevel: SongDifficulty;
  preferredStyle: 'wait' | 'flow';
  conceptLabel?: string;
  matchedChordsLabel?: string;
}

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
    effectiveSkillLevel,
    setMode,
    zenMode,
    setZenMode,
    fitToSong,
    setFitToSong,
    setSongKeyRangeOverride,
    isMobile,
    isCompactLandscape,
    rotatedStage,
    setRotatedStage,
  } = usePiano();

  const rawSong = useMemo(
    () => allSongs.find((s) => s.id === selectedSongId) ?? allSongs[0],
    [allSongs, selectedSongId]
  );

  const [activeSpotlight, setActiveSpotlight] = useState<ActiveSectionSpotlight | null>(null);

  const spotlightForRawSong =
    activeSpotlight && activeSpotlight.songId === rawSong.id ? activeSpotlight : null;

  const adaptedExcerpt = useMemo(
    () =>
      spotlightForRawSong
        ? adaptSongSectionForSkill(
            rawSong,
            spotlightForRawSong.section,
            spotlightForRawSong.skillLevel,
            spotlightForRawSong.preferredStyle
          )
        : null,
    [rawSong, spotlightForRawSong]
  );

  const song = adaptedExcerpt ? adaptedExcerpt.excerptSong : rawSong;
  const defaultStartTime = spotlightForRawSong
    ? Math.max(-1.2, Number((spotlightForRawSong.section.startTime - 1.2).toFixed(3)))
    : -1.2;
  const effectiveEndTime = spotlightForRawSong
    ? spotlightForRawSong.section.endTime
    : song.duration;

  const [libraryOpen, setLibraryOpen] = useState(() => !isMobile);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [practiceStyle, setPracticeStyle] = useState<PracticeStyle>('wait');
  const [handFilter, setHandFilter] = useState<HandFilter>('both');
  const [tempoScale, setTempoScale] = useState(0.85);
  const [isPlaying, setIsPlaying] = useState(false);
  const [displayTime, setDisplayTime] = useState(-1.2);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [tempoLadder, setTempoLadder] = useState(false);
  const [ladderNotice, setLadderNotice] = useState<string | null>(null);
  const [showChordsOverlay, setShowChordsOverlay] = useState(true);
  const [timingFeedback, setTimingFeedback] = useState<TimingEvaluation | null>(null);
  const [frictionPoints, setFrictionPoints] = useState<number[]>([]);
  const [isWaiting, setIsWaiting] = useState(false);
  const [completedSummary, setCompletedSummary] = useState<{
    accuracy: number;
    hits: number;
    total: number;
    perfectPct?: number;
    avgDeltaMs?: number;
    troubleSpots: TroubleSpot[];
  } | null>(null);
  const [liveStats, setLiveStats] = useState({ hits: 0, total: 0, streak: 0 });
  const [iosZenTipDismissed, setIosZenTipDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem('pianorain_ios_zen_tip_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [micTipDismissed, setMicTipDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem('pianorain_mic_tip_dismissed') === '1';
    } catch {
      return false;
    }
  });

  // Refs for 60fps simulation without React lag
  const currentTimeRef = useRef(-1.2);
  const isPlayingRef = useRef(false);
  const tempoScaleRef = useRef(tempoScale);
  const tempoLadderRef = useRef(tempoLadder);
  const practiceStyleRef = useRef(practiceStyle);
  const handFilterRef = useRef(handFilter);
  const loopRangeRef = useRef<[number, number] | null>(null);

  const activeNotesRef = useRef(activeNotes);
  activeNotesRef.current = activeNotes;
  tempoScaleRef.current = tempoScale;

  // Compute exact played-key span for "Fit Keys" and mobile Rotate Play Mode
  const fittedSongRange = useMemo(
    () => computeSongKeyboardRange(song.notes, handFilter, { padWhiteKeys: 1, minSemitones: 14 }),
    [song.notes, handFilter]
  );

  useEffect(() => {
    setSongKeyRangeOverride(fittedSongRange);
    return () => {
      setSongKeyRangeOverride(null);
    };
  }, [fittedSongRange, setSongKeyRangeOverride]);

  // Auto-enable Fit-to-Song when phone physically rotates sideways (restoring prior choice on exit)
  const prevFitBeforeLandscapeRef = useRef<boolean | null>(null);
  const fitToSongRef = useRef(fitToSong);
  fitToSongRef.current = fitToSong;

  useEffect(() => {
    if (isCompactLandscape) {
      if (prevFitBeforeLandscapeRef.current === null) {
        prevFitBeforeLandscapeRef.current = fitToSongRef.current;
      }
      setFitToSong(true);
      setLibraryOpen(false);
    } else if (prevFitBeforeLandscapeRef.current !== null) {
      setFitToSong(prevFitBeforeLandscapeRef.current);
      prevFitBeforeLandscapeRef.current = null;
    }
  }, [isCompactLandscape, setFitToSong]);

  const prevFitBeforeRotateRef = useRef<boolean | null>(null);
  const toggleRotatedStage = useCallback(() => {
    const next = !rotatedStage;
    if (next) {
      prevFitBeforeRotateRef.current = fitToSongRef.current;
      setFitToSong(true);
      setLibraryOpen(false);
      // Try native landscape orientation lock when supported (Android Chrome / PWA);
      // on iOS Safari the CSS 90-degree stage handles rotation immediately even with Portrait Lock ON.
      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (o: string) => Promise<void>;
        };
        void orientation?.lock?.('landscape')?.catch(() => undefined);
      } catch {
        // iOS Safari fallback is automatic via rotatedStage CSS
      }
    } else {
      if (prevFitBeforeRotateRef.current !== null) {
        setFitToSong(prevFitBeforeRotateRef.current);
        prevFitBeforeRotateRef.current = null;
      }
      try {
        screen.orientation?.unlock?.();
      } catch {
        // ignore
      }
    }
    setRotatedStage(next);
  }, [rotatedStage, setFitToSong, setRotatedStage]);
  tempoLadderRef.current = tempoLadder;
  practiceStyleRef.current = practiceStyle;
  handFilterRef.current = handFilter;

  const loopRange = useMemo<[number, number] | null>(
    () => (loopA !== null && loopB !== null && loopB > loopA + 0.5 ? [loopA, loopB] : null),
    [loopA, loopB]
  );
  loopRangeRef.current = loopRange;

  // Tracking played/waiting notes & deliberate practice telemetry
  const hitNoteIdsRef = useRef<Set<string>>(new Set());
  const missedNoteIdsRef = useRef<Set<string>>(new Set());
  const synthTriggeredIdsRef = useRef<Set<string>>(new Set());
  const waitingNoteIdsRef = useRef<Set<string>>(new Set());
  const waitingGroupNotesRef = useRef<SongNote[]>([]);
  const waitingSinceMsRef = useRef<number | null>(null);
  const satisfiedWaitIdsRef = useRef<Set<string>>(new Set());
  const frictionEventsRef = useRef<PracticeFrictionEvent[]>([]);
  const timingDeltasRef = useRef<number[]>([]);
  const perfectHitsRef = useRef(0);
  const timingTimerRef = useRef<number | null>(null);
  const ladderTimerRef = useRef<number | null>(null);
  const streakRef = useRef(0);
  const runStartMsRef = useRef<number | null>(null);

  const songChords = useMemo(() => analyzeSongChords(song), [song]);

  const practicedNotes = useMemo(
    () =>
      song.notes.filter((n) => handFilter === 'both' || n.hand === handFilter),
    [song.notes, handFilter]
  );

  const recordFriction = useCallback((timeSec: number, weight: number, kind: PracticeFrictionEvent['kind']) => {
    frictionEventsRef.current.push({ timeSec, weight, kind });
    setFrictionPoints((prev) => (prev.length >= 120 ? prev : [...prev, timeSec]));
  }, []);

  const flashTiming = useCallback((ev: TimingEvaluation) => {
    setTimingFeedback(ev);
    if (timingTimerRef.current !== null) window.clearTimeout(timingTimerRef.current);
    timingTimerRef.current = window.setTimeout(() => {
      setTimingFeedback(null);
      timingTimerRef.current = null;
    }, 950);
  }, []);

  const flashLadderNotice = useCallback((msg: string) => {
    setLadderNotice(msg);
    if (ladderTimerRef.current !== null) window.clearTimeout(ladderTimerRef.current);
    ladderTimerRef.current = window.setTimeout(() => {
      setLadderNotice(null);
      ladderTimerRef.current = null;
    }, 3200);
  }, []);

  const clearWaitingState = useCallback(() => {
    waitingGroupNotesRef.current = [];
    waitingNoteIdsRef.current.clear();
    satisfiedWaitIdsRef.current.clear();
    waitingSinceMsRef.current = null;
    setIsWaiting(false);
  }, []);

  const lastHintSigRef = useRef<string | null>(null);
  const lastPitchSigRef = useRef<string | null>(null);

  // Helper to update keyboard highlights only when notes actually touch the hit line
  const syncKeyboardHints = useCallback(
    (waitingNotes: SongNote[], hitLineNotes: SongNote[], pitchLookaheadNotes: SongNote[]) => {
      const hints = new Map<number, KeyboardKeyHint>();
      for (const n of hitLineNotes) {
        const existing = hints.get(n.midi);
        if (!existing) {
          hints.set(n.midi, {
            targetHand: n.hand,
            finger: n.finger,
            waiting: false,
          });
        } else if (existing.targetHand && existing.targetHand !== n.hand) {
          existing.targetHand = 'both';
        }
      }
      for (const n of waitingNotes) {
        const existing = hints.get(n.midi);
        hints.set(n.midi, {
          targetHand:
            existing?.targetHand && existing.targetHand !== n.hand ? 'both' : n.hand,
          finger: n.finger ?? existing?.finger,
          waiting: true,
        });
      }

      // Only push a new Map into React state when active key highlights actually change
      const hintSig = Array.from(hints.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([m, h]) => `${m}:${h.targetHand ?? ''}:${h.finger ?? ''}:${h.waiting ? 1 : 0}`)
        .join('|');
      if (hintSig !== lastHintSigRef.current) {
        lastHintSigRef.current = hintSig;
        setKeyHints(hints);
      }

      // Update pitch detection context hint (keeps small lookahead for early hits in Flow Mode)
      const preferredMode: 'mono' | 'poly' =
        waitingNotes.length > 0
          ? new Set(waitingNotes.map((n) => n.midi)).size > 1
            ? 'poly'
            : 'mono'
          : 'poly';
      const expectedMidis =
        waitingNotes.length > 0
          ? Array.from(new Set(waitingNotes.map((n) => n.midi)))
          : Array.from(new Set(pitchLookaheadNotes.map((n) => n.midi))).slice(0, 4);
      const pitchSig = `${preferredMode}:${expectedMidis.join(',')}`;
      if (pitchSig !== lastPitchSigRef.current) {
        lastPitchSigRef.current = pitchSig;
        setPitchContextHint({ preferredMode, expectedMidis });
      }
    },
    [setKeyHints, setPitchContextHint]
  );

  const syncHintsForCurrentTime = useCallback(() => {
    const t = currentTimeRef.current;
    const activeHand = handFilterRef.current;
    const hitLineNotes: SongNote[] = [];
    const pitchLookaheadNotes: SongNote[] = [];

    for (const n of song.notes) {
      if (n.startTime > t + 0.35) break;
      if (activeHand !== 'both' && n.hand !== activeHand) continue;

      const noteEnd = n.startTime + n.duration;
      // Light up key strictly when the falling bar touches the keyboard hit line
      if (n.startTime <= t && t <= noteEnd) {
        hitLineNotes.push(n);
      }
      if (n.startTime >= t - 0.15 && n.startTime <= t + 0.35) {
        pitchLookaheadNotes.push(n);
      }
    }

    const activeWaiting =
      practiceStyleRef.current === 'wait'
        ? waitingGroupNotesRef.current.filter(
          (n) => !satisfiedWaitIdsRef.current.has(n.id)
        )
        : [];
    syncKeyboardHints(activeWaiting, hitLineNotes, pitchLookaheadNotes);
  }, [song.notes, syncKeyboardHints]);

  const resetSongState = useCallback(
    (startTime = -1.2, autoPlay = false) => {
      currentTimeRef.current = startTime;
      setDisplayTime(startTime);
      hitNoteIdsRef.current.clear();
      missedNoteIdsRef.current.clear();
      synthTriggeredIdsRef.current.clear();
      clearWaitingState();
      frictionEventsRef.current = [];
      timingDeltasRef.current = [];
      perfectHitsRef.current = 0;
      setFrictionPoints([]);
      setTimingFeedback(null);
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

    if (
      p.songId &&
      p.sectionStartSec !== undefined &&
      p.sectionEndSec !== undefined &&
      p.sectionEndSec > p.sectionStartSec
    ) {
      setActiveSpotlight({
        songId: p.songId,
        section: {
          id: `${p.songId}-spotlight-${activeLessonSession.nonce}`,
          kind: p.sectionKind ?? 'chorus',
          label: p.sectionLabel ?? 'Section Spotlight',
          startBar: p.sectionStartBar ?? 1,
          endBar: p.sectionEndBar ?? 8,
          startTime: p.sectionStartSec,
          endTime: p.sectionEndSec,
        },
        skillLevel: p.skillLevel ?? effectiveSkillLevel,
        preferredStyle:
          p.spotlight?.practiceStyle ?? (p.practiceStyle === 'flow' ? 'flow' : 'wait'),
        conceptLabel: p.spotlightConceptLabel,
        matchedChordsLabel: p.matchedChordsLabel,
      });
      setLibraryOpen(false);
    } else {
      setActiveSpotlight(null);
    }
  }, [activeLessonSession, setSelectedSongId, effectiveSkillLevel]);

  // Clear Wait Mode lock & hints whenever switching out of Wait Mode (including via lesson presets)
  useEffect(() => {
    if (practiceStyle !== 'wait') {
      clearWaitingState();
      syncHintsForCurrentTime();
    }
  }, [practiceStyle, clearWaitingState, syncHintsForCurrentTime]);

  // Reset when song, hand filter, or active section spotlight changes
  const spotlightSkillKey = spotlightForRawSong
    ? `${spotlightForRawSong.section.id}:${spotlightForRawSong.skillLevel}`
    : 'full';
  useEffect(() => {
    setLoopA(null);
    setLoopB(null);
    resetSongState(defaultStartTime, false);
  }, [song.id, handFilter, defaultStartTime, spotlightSkillKey, resetSongState]);

  // Clear keyboard hints on unmount
  useEffect(() => {
    return () => {
      lastHintSigRef.current = null;
      lastPitchSigRef.current = null;
      setKeyHints(new Map());
      pianoSynth.stopAll();
      if (timingTimerRef.current !== null) window.clearTimeout(timingTimerRef.current);
      if (ladderTimerRef.current !== null) window.clearTimeout(ladderTimerRef.current);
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
            if (waitingSinceMsRef.current !== null) {
              const waitedMs = performance.now() - waitingSinceMsRef.current;
              if (waitedMs > 1800) {
                recordFriction(match.startTime, 1.5, 'hesitation');
              }
            }
            clearWaitingState();
          }

          setLiveStats({
            hits: hitNoteIdsRef.current.size,
            total: practicedNotes.length,
            streak: streakRef.current,
          });
        } else {
          // Wrong key pressed while waiting in Wait Mode
          streakRef.current = 0;
          recordFriction(curTime, 1, 'wrong-key');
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
          const timing = evaluateNoteTiming(candidate.startTime, curTime);
          timingDeltasRef.current.push(timing.deltaMs);
          if (timing.grade === 'perfect') perfectHitsRef.current += 1;
          flashTiming(timing);
          setLiveStats({
            hits: hitNoteIdsRef.current.size,
            total: practicedNotes.length,
            streak: streakRef.current,
          });
        }
      }
    });
  }, [subscribeNoteEvents, song.notes, practicedNotes.length, clearWaitingState, recordFriction, flashTiming]);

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
                waitingSinceMsRef.current = performance.now();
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
                recordFriction(n.startTime, 2, 'miss');
              }
            }
          }

          // Handle A-B loop (+ optional Tempo Ladder auto-ramp)
          const loop = loopRangeRef.current;
          if (loop && curTime >= loop[1]) {
            if (tempoLadderRef.current && style !== 'listen') {
              const loopNotes = song.notes.filter(
                (n) =>
                  (activeHand === 'both' || n.hand === activeHand) &&
                  n.startTime >= loop[0] - 0.05 &&
                  n.startTime <= loop[1] + 0.05
              );
              if (loopNotes.length > 0) {
                const loopHits = loopNotes.filter((n) => hitNoteIdsRef.current.has(n.id)).length;
                const loopAcc = Math.round((loopHits / loopNotes.length) * 100);
                const step = computeNextLadderTempo(tempoScaleRef.current, loopAcc, 1.0);
                if (step.nextTempo !== tempoScaleRef.current) {
                  setTempoScale(step.nextTempo);
                }
                flashLadderNotice(step.message);
              }
            }

            curTime = loop[0];
            clearWaitingState();
            if (style === 'listen' || activeHand !== 'both') {
              pianoSynth.stopAll();
            }
            for (const n of song.notes) {
              if (n.startTime >= loop[0] - 0.05) {
                hitNoteIdsRef.current.delete(n.id);
                missedNoteIdsRef.current.delete(n.id);
                synthTriggeredIdsRef.current.delete(n.id);
              }
            }
          }

          currentTimeRef.current = curTime;

          // Check Song / Section End
          const endThreshold = spotlightForRawSong
            ? spotlightForRawSong.section.endTime + 0.55
            : song.duration + 0.8;
          if (curTime > endThreshold) {
            isPlayingRef.current = false;
            setIsPlaying(false);
            if (style !== 'listen' && practicedNotes.length > 0) {
              const hits = hitNoteIdsRef.current.size;
              const acc = Math.round((hits / practicedNotes.length) * 100);
              const sectionDuration = spotlightForRawSong
                ? Math.max(
                    4,
                    spotlightForRawSong.section.endTime - spotlightForRawSong.section.startTime
                  )
                : song.duration;
              const elapsedSec = runStartMsRef.current
                ? Math.max(5, Math.round((Date.now() - runStartMsRef.current) / 1000))
                : Math.max(5, Math.round(sectionDuration / tempoScaleRef.current));
              runStartMsRef.current = null;
              if (!spotlightForRawSong) {
                recordSongScore(song.id, acc, hits * 100);
              }
              recordPracticeSession({
                mode: 'falling-notes',
                itemId: song.id,
                label: spotlightForRawSong
                  ? `${song.title} (${spotlightForRawSong.section.label})`
                  : song.title,
                durationSec: elapsedSec,
                accuracy: acc,
              });
              const deltas = timingDeltasRef.current;
              const perfectPct =
                deltas.length > 0
                  ? Math.round((perfectHitsRef.current / deltas.length) * 100)
                  : undefined;
              const avgDeltaMs =
                deltas.length > 0
                  ? Math.round(deltas.reduce((s, d) => s + d, 0) / deltas.length)
                  : undefined;
              const troubleSpots = detectTroubleSpots(song, frictionEventsRef.current, 4, 2);
              setCompletedSummary({
                accuracy: acc,
                hits,
                total: practicedNotes.length,
                perfectPct,
                avgDeltaMs,
                troubleSpots,
              });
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

      // Keep keyboard highlights synced at 60fps (diff-checked so React only updates on changes)
      syncHintsForCurrentTime();

      // Throttled scrubber / timestamp UI sync (~15fps)
      if (nowMs - lastUiSyncMs > 65) {
        lastUiSyncMs = nowMs;
        setDisplayTime(currentTimeRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    song,
    spotlightForRawSong,
    practicedNotes.length,
    recordSongScore,
    recordPracticeSession,
    clearWaitingState,
    syncHintsForCurrentTime,
    activeLessonSession,
    completeLessonStep,
    recordFriction,
    flashLadderNotice,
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

  // Pause playback cleanly when leaving the browser tab / app so returning on iOS triggers a fresh Play tap
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && isPlayingRef.current) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        pianoSynth.stopAll();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, []);

  const togglePlay = () => {
    pianoSynth.unlock();
    if (completedSummary) {
      setLibraryOpen(false);
      resetSongState(defaultStartTime, true);
      return;
    }
    const next = !isPlaying;
    if (next) setLibraryOpen(false);
    isPlayingRef.current = next;
    setIsPlaying(next);
    if (!next) pianoSynth.stopAll();
  };

  const handleSpotlightSkillChange = useCallback((nextSkill: SongDifficulty) => {
    setActiveSpotlight((prev) => {
      if (!prev) return prev;
      const preset = getSkillPresetForSection(nextSkill, prev.preferredStyle);
      setTempoScale(preset.tempoScale);
      setPracticeStyle(preset.practiceStyle);
      return { ...prev, skillLevel: nextSkill };
    });
  }, []);

  const handleToggleSpotlightLoop = useCallback(() => {
    if (!spotlightForRawSong) return;
    if (loopRange) {
      setLoopA(null);
      setLoopB(null);
      setTempoLadder(false);
    } else {
      setLoopA(spotlightForRawSong.section.startTime);
      setLoopB(spotlightForRawSong.section.endTime);
    }
  }, [spotlightForRawSong, loopRange]);

  const handleExitSpotlightToFullSong = useCallback(() => {
    setActiveSpotlight(null);
    setLoopA(null);
    setLoopB(null);
    setTempoLadder(false);
    setCompletedSummary(null);
  }, []);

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

  const handleSeekBy = (deltaSec: number) => {
    pianoSynth.stopAll();
    setCompletedSummary(null);
    const maxTime = Math.max(defaultStartTime, effectiveEndTime);
    const nextTime = Math.max(defaultStartTime, Math.min(maxTime, currentTimeRef.current + deltaSec));
    handleSeek(nextTime);
  };

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSongs.filter((s) => {
      if (difficultyFilter === 'classic-rock' && s.genre !== 'classic-rock') return false;
      if (difficultyFilter === 'cinematic' && s.genre !== 'cinematic') return false;
      if (difficultyFilter === 'video-game' && s.genre !== 'video-game') return false;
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

  const handleDrillTroubleSpot = (spot: TroubleSpot) => {
    setLoopA(spot.startSec);
    setLoopB(spot.endSec);
    setTempoScale(0.75);
    setTempoLadder(true);
    setLibraryOpen(false);
    resetSongState(Math.max(-1.2, spot.startSec - 0.8), true);
    flashLadderNotice(`Drilling ${spot.label} at 75% with Tempo Ladder (+5% per clean pass)`);
  };

  const currentChordIndex = useMemo(() => {
    if (!showChordsOverlay || songChords.length === 0) return -1;
    return songChords.findIndex((c) => displayTime >= c.startTime && displayTime < c.endTime);
  }, [showChordsOverlay, songChords, displayTime]);

  const activeChord = currentChordIndex >= 0 ? songChords[currentChordIndex] : null;
  const upcomingChord =
    currentChordIndex >= 0 && currentChordIndex + 1 < songChords.length
      ? songChords[currentChordIndex + 1]
      : null;

  const effectiveBpm = Math.round(song.bpm * tempoScale);
  const waitingLabel =
    practiceStyle === 'wait'
      ? waitingGroupNotesRef.current
        .filter((n) => !satisfiedWaitIdsRef.current.has(n.id))
        .map((n) => midiToNoteName(n.midi))
        .join(' + ')
      : '';

  const isMobileRotated = isCompactLandscape || rotatedStage;
  const isMobilePortrait = isMobile && !isMobileRotated;
  const effectiveZen = zenMode || isMobileRotated;
  const isFullMobileZen = isMobileRotated && zenMode;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Main Full-Width Trainer Stage (matches PianoKeyboard 100% horizontally!) */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Mobile Portrait Compact Liquid Glass HUD (replaces horizontal-scroll toolbar + stacked scrubber) */}
        {isMobilePortrait && !isFullMobileZen && (
          <div
            data-testid="mobile-portrait-hud"
            className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0c0f17]/95 px-2.5 py-1.5 backdrop-blur-md"
          >
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full bg-emerald-400 px-3 text-xs font-bold text-slate-950 shadow-sm shadow-emerald-400/25"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="flex min-h-10 min-w-0 flex-1 flex-col justify-center rounded-2xl border border-white/[0.09] bg-white/[0.04] px-3 py-1 text-left"
              title="Open Song Library"
            >
              <span className="truncate text-xs font-semibold text-white">{song.title}</span>
              <span className="truncate text-[10px] text-slate-400">
                {practiceStyle === 'wait' ? 'Wait Mode' : practiceStyle === 'flow' ? 'Flow' : 'Listen'} · {Math.round(tempoScale * 100)}% · Tap for songs
              </span>
            </button>

            <button
              type="button"
              onClick={toggleRotatedStage}
              aria-label="Rotate"
              className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full border border-sky-400/35 bg-sky-400/12 text-sky-200"
              title="Rotate into landscape play stage"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setMobileControlsOpen(true)}
              aria-label="Practice Controls"
              className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] text-slate-200"
              title="Practice Controls (Mode, Tempo, Hands, Loop)"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Desktop & Mobile-Landscape Practice Transport Bar (completely hidden in Mobile Rotated Zen) */}
        {!isMobilePortrait && !isFullMobileZen && (
          <div
            data-testid="falling-notes-transport"
            className={`no-scrollbar flex flex-nowrap items-center justify-between gap-2 overflow-x-auto border-b border-white/[0.08] bg-[#0c0f17]/95 backdrop-blur-md transition-all md:flex-wrap ${effectiveZen ? 'px-2.5 py-1 opacity-75 hover:opacity-100' : 'px-3 py-1.5 sm:px-3.5 sm:py-2'
              }`}
          >
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {!effectiveZen && (
                <button
                  onClick={() => setLibraryOpen((o) => !o)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${libraryOpen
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
                className="flex items-center gap-1.5 rounded-full bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-sm shadow-emerald-400/20 transition-colors hover:bg-emerald-300 sm:px-4"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                onClick={() => resetSongState(defaultStartTime, false)}
                className="rounded-full border border-white/[0.1] bg-white/[0.04] p-1.5 text-slate-300 transition-colors hover:bg-white/[0.09] hover:text-white"
                title={spotlightForRawSong ? 'Restart Section' : 'Restart Song'}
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

            {/* Practice Style + Hand + Speed + Loop + Fit Keys + Rotate + Zen */}
            <div className="flex shrink-0 flex-nowrap items-center gap-1.5 sm:gap-2 md:flex-wrap">
              {/* Quick -5s / +5s Seek Controls on mobile (when not in Zen mode) */}
              {(isMobile || rotatedStage) && !zenMode && (
                <div
                  data-testid="mobile-seek-controls"
                  className="flex shrink-0 items-center rounded-full border border-white/[0.08] bg-[#080a0f] p-0.5 text-[11px]"
                >
                  <button
                    type="button"
                    aria-label="Rewind 5 seconds"
                    title="Rewind 5 seconds"
                    onClick={() => handleSeekBy(-5)}
                    className="rounded-full px-2 py-1 font-mono font-semibold text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white active:bg-emerald-400/20 active:text-emerald-200"
                  >
                    -5s
                  </button>
                  <button
                    type="button"
                    aria-label="Forward 5 seconds"
                    title="Forward 5 seconds"
                    onClick={() => handleSeekBy(5)}
                    className="rounded-full px-2 py-1 font-mono font-semibold text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white active:bg-emerald-400/20 active:text-emerald-200"
                  >
                    +5s
                  </button>
                </div>
              )}

              {/* Style Switcher */}
              <div className="flex shrink-0 items-center rounded-full border border-white/[0.08] bg-[#080a0f] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'wait', label: 'Wait Mode', short: 'Wait' },
                    { id: 'flow', label: 'Flow', short: 'Flow' },
                    { id: 'listen', label: 'Listen', short: 'Listen' },
                  ] as Array<{ id: PracticeStyle; label: string; short: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-label={opt.label}
                    onClick={() => handlePracticeStyleChange(opt.id)}
                    className={`flex items-center gap-1 rounded-full px-2 py-1 font-medium transition-colors sm:px-2.5 ${practiceStyle === opt.id
                      ? 'bg-emerald-400/18 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                      }`}
                  >
                    {opt.id === 'listen' && <Headphones className="h-3 w-3" />}
                    <span className="sm:hidden">{opt.short}</span>
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                ))}
              </div>

              {!effectiveZen && (
                <>
                  {/* Hand Isolation */}
                  <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#080a0f] p-0.5 text-[11px]">
                    <Hand className="ml-1.5 h-3 w-3 text-slate-500" />
                    {(['both', 'left', 'right'] as HandFilter[]).map((h) => (
                      <button
                        key={h}
                        onClick={() => setHandFilter(h)}
                        className={`rounded-full px-2 py-1 font-medium capitalize transition-colors ${handFilter === h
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
                      className={`rounded-full px-1.5 py-0.5 font-mono font-semibold ${loopA !== null ? 'bg-amber-400/20 text-amber-200' : 'text-slate-400 hover:text-white'
                        }`}
                      title="Set Loop Start (A)"
                    >
                      A
                    </button>
                    <button
                      onClick={() => setLoopB(Math.max((loopA ?? 0) + 1, currentTimeRef.current))}
                      className={`rounded-full px-1.5 py-0.5 font-mono font-semibold ${loopB !== null ? 'bg-amber-400/20 text-amber-200' : 'text-slate-400 hover:text-white'
                        }`}
                      title="Set Loop End (B)"
                    >
                      B
                    </button>
                    {loopRange && (
                      <button
                        type="button"
                        onClick={() => setTempoLadder((v) => !v)}
                        className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono font-semibold transition-colors ${tempoLadder
                          ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/40'
                          : 'text-slate-400 hover:text-white'
                          }`}
                        title="Tempo Ladder: automatically increase speed +5% after each clean (>=90%) loop pass"
                      >
                        <TrendingUp className="h-2.5 w-2.5" />
                        +5%
                      </button>
                    )}
                    {(loopA !== null || loopB !== null) && (
                      <button
                        onClick={() => {
                          setLoopA(null);
                          setLoopB(null);
                          setTempoLadder(false);
                        }}
                        className="rounded px-1 text-slate-500 hover:text-rose-300"
                        title="Clear A-B Loop"
                      >
                        ×
                      </button>
                    )}
                  </div>

                  {/* Live Harmony Chords Toggle */}
                  {songChords.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowChordsOverlay((v) => !v)}
                      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${showChordsOverlay
                        ? 'border-indigo-400/40 bg-indigo-400/15 text-indigo-200'
                        : 'border-white/[0.1] bg-white/[0.04] text-slate-400 hover:text-white'
                        }`}
                      title="Show live chord symbols while playing"
                    >
                      <Music className="h-3 w-3" />
                      <span className="hidden md:inline">Chords</span>
                    </button>
                  )}
                </>
              )}

              {/* Fit Piano Width to Played Song Keys */}
              {fittedSongRange && (
                <button
                  type="button"
                  onClick={() => setFitToSong(!fitToSong)}
                  aria-pressed={fitToSong}
                  className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${fitToSong
                    ? 'border-emerald-400/45 bg-emerald-400/15 text-emerald-200'
                    : 'border-white/[0.1] bg-white/[0.04] text-slate-300 hover:text-white'
                    }`}
                  title={
                    fitToSong
                      ? `Fitted to song keys (${fittedSongRange.label}) — click to restore full keyboard`
                      : `Cut piano width to the ${fittedSongRange.totalKeyCount} keys played in this song (${fittedSongRange.label})`
                  }
                >
                  <Shrink className="h-3 w-3" />
                  <span>{fitToSong ? `Fit ${fittedSongRange.label}` : 'Fit Keys'}</span>
                </button>
              )}

              {/* Rotate to Landscape Play Mode (works on iPhone even with Portrait Lock ON) */}
              {!isCompactLandscape && (
                <button
                  type="button"
                  onClick={toggleRotatedStage}
                  aria-pressed={rotatedStage}
                  className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${rotatedStage
                    ? 'border-sky-400/45 bg-sky-400/15 text-sky-200'
                    : 'border-white/[0.1] bg-white/[0.04] text-slate-300 hover:text-white'
                    }`}
                  title={
                    rotatedStage
                      ? 'Exit Rotated Landscape Stage'
                      : 'Rotate into landscape play mode & fit piano keys to this song'
                  }
                >
                  <RotateCw className="h-3 w-3" />
                  <span>{rotatedStage ? 'Exit Rotate' : 'Rotate'}</span>
                </button>
              )}

              {/* Zen Practice Toggle (also available in Rotated Stage to hide all top chrome) */}
              <button
                type="button"
                aria-label={zenMode ? 'Exit Zen' : 'Zen'}
                onClick={() => {
                  const next = !zenMode;
                  setZenMode(next);
                  if (next) setLibraryOpen(false);
                }}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${zenMode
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
        )}

        {/* Section Spotlight Bar (shows matched Chorus/Intro, chords, live Skill switcher, Loop & Full Song) */}
        {spotlightForRawSong && !effectiveZen && (
          <div
            data-testid="section-spotlight-bar"
            className="no-scrollbar flex flex-nowrap items-center justify-between gap-2 overflow-x-auto border-b border-fuchsia-400/20 bg-gradient-to-r from-fuchsia-950/45 via-[#101423] to-indigo-950/35 px-3 py-1.5 text-[11px] sm:flex-wrap sm:px-4"
          >
            <div className="flex shrink-0 items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200 ring-1 ring-fuchsia-400/35">
                <Sparkles className="h-3 w-3" />
                {spotlightForRawSong.section.label}
              </span>
              <span className="font-mono text-[10px] text-slate-300">
                Bars {spotlightForRawSong.section.startBar}–{spotlightForRawSong.section.endBar}
              </span>
              {spotlightForRawSong.matchedChordsLabel && (
                <span className="hidden rounded-md border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-200 md:inline">
                  {spotlightForRawSong.matchedChordsLabel}
                </span>
              )}
              {adaptedExcerpt?.wasSimplified && (
                <span className="hidden text-[10px] text-emerald-300/90 lg:inline">
                  Simplified ({adaptedExcerpt.adaptedNoteCount}/{adaptedExcerpt.originalNoteCount} notes)
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <div
                aria-label="Spotlight Skill Level"
                className="flex items-center rounded-full border border-white/[0.1] bg-[#080a0f] p-0.5 text-[10px]"
              >
                {SKILL_LEVEL_ORDER.map((lvl) => {
                  const active = spotlightForRawSong.skillLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSpotlightSkillChange(lvl)}
                      className={`rounded-full px-2 py-0.5 font-semibold transition-colors ${
                        active
                          ? 'bg-fuchsia-500/25 text-fuchsia-200 ring-1 ring-fuchsia-400/45'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {SKILL_LEVEL_META[lvl].shortLabel}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleToggleSpotlightLoop}
                className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  loopRange
                    ? 'border-amber-400/50 bg-amber-400/20 text-amber-200'
                    : 'border-white/[0.1] bg-white/[0.04] text-slate-300 hover:text-white'
                }`}
                title="Loop this song section"
              >
                <Repeat className="h-3 w-3" />
                <span>{loopRange ? 'Looping' : 'Loop'}</span>
              </button>

              <button
                type="button"
                onClick={handleExitSpotlightToFullSong}
                className="rounded-full border border-white/[0.12] bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-semibold text-slate-200 transition-colors hover:bg-white/[0.1] hover:text-white"
                title="Exit excerpt and play the entire song"
              >
                Full Song
              </button>
            </div>
          </div>
        )}

        {/* Timeline Scrubber (hidden in Zen / Mobile Portrait / Compact Landscape / Rotated Stage) */}
        {!effectiveZen && !isMobilePortrait && (
          <div className="flex items-center gap-3 border-b border-white/[0.06] bg-[#090c13] px-4 py-1.5 text-[11px]">
            <span className="w-9 font-mono text-slate-400">{formatTime(displayTime)}</span>
            <div className="relative flex flex-1 items-center">
              <input
                type="range"
                min={defaultStartTime}
                max={Math.max(defaultStartTime + 1, effectiveEndTime + 0.5)}
                step={0.05}
                value={displayTime}
                onChange={(e) => handleSeek(parseFloat(e.target.value))}
                className="w-full"
              />
              {loopRange && effectiveEndTime > defaultStartTime && (
                <div
                  className="pointer-events-none absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-amber-400/45 ring-1 ring-amber-300/70"
                  style={{
                    left: `${Math.max(0, Math.min(100, ((loopRange[0] - defaultStartTime) / (effectiveEndTime + 0.5 - defaultStartTime)) * 100))}%`,
                    width: `${Math.max(1, Math.min(100, ((loopRange[1] - loopRange[0]) / (effectiveEndTime + 0.5 - defaultStartTime)) * 100))}%`,
                  }}
                />
              )}
              {frictionPoints.length > 0 && effectiveEndTime > defaultStartTime && (
                <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2">
                  {frictionPoints.map((pt, i) => {
                    const pct = Math.max(
                      0,
                      Math.min(100, ((pt - defaultStartTime) / (effectiveEndTime + 0.5 - defaultStartTime)) * 100)
                    );
                    return (
                      <span
                        key={`${pt}-${i}`}
                        style={{ left: `${pct}%` }}
                        className="absolute -top-1.5 h-3 w-1 rounded-full bg-rose-400/80"
                      />
                    );
                  })}
                </div>
              )}
            </div>
            <span className="w-9 text-right font-mono text-slate-400">
              {formatTime(effectiveEndTime)}
            </span>
          </div>
        )}

        {/* Waterfall Stage (always 100% width so notes align pixel-for-pixel with PianoKeyboard) */}
        <div className="relative min-h-0 min-w-0 w-full flex-1">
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

          {/* Song Library: iOS Detent Bottom Sheet on mobile, Slide-Over Drawer on desktop */}
          {libraryOpen && (
            <div
              className={
                isMobile
                  ? 'safe-top fixed inset-0 z-50 flex flex-col justify-end bg-black/65 backdrop-blur-sm'
                  : 'contents'
              }
            >
              {isMobile && <div className="flex-1" onClick={() => setLibraryOpen(false)} />}
              <aside
                data-testid="song-library-panel"
                className={
                  isMobile
                    ? 'safe-bottom-sheet flex max-h-[80dvh] w-full flex-col rounded-t-3xl border-t border-white/[0.12] bg-[#0e121c] shadow-2xl'
                    : 'absolute inset-y-0 left-0 z-20 flex w-[86vw] max-w-72 flex-col border-r border-white/[0.09] bg-[#0d111c]/95 shadow-2xl backdrop-blur-xl'
                }
              >
                {isMobile && (
                  <div className="flex justify-center pt-2.5 pb-1">
                    <div className="h-1 w-10 rounded-full bg-white/25" />
                  </div>
                )}
                <div className="border-b border-slate-800 p-3">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <ListMusic className="h-3.5 w-3.5 text-emerald-400" />
                      Song Library
                    </h2>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLibraryOpen(false)}
                        className="flex min-h-9 min-w-9 items-center justify-center rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="Close Song Library"
                        aria-label="Close Song Library"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Search Input */}
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${allSongs.length} songs or artists...`}
                    className="mb-2 w-full rounded-xl border border-slate-800 bg-[#0b0e14] px-3 py-2 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-emerald-500/60"
                  />

                  {/* Filter Pills: single horizontal scroll row on mobile, wrap on desktop */}
                  <div className={isMobile ? 'no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5' : 'flex flex-wrap gap-1'}>
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'video-game', label: 'Video Games' },
                      { id: 'cinematic', label: 'Cinematic' },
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
                        type="button"
                        onClick={() => setDifficultyFilter(f.id)}
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${difficultyFilter === f.id
                          ? f.id === 'pop'
                            ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-500/40'
                            : f.id === 'video-game'
                              ? 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-500/40'
                              : f.id === 'cinematic'
                                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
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
                        onClick={() => {
                          setActiveSpotlight(null);
                          setSelectedSongId(s.id);
                          if (isMobile) setLibraryOpen(false);
                        }}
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
            </div>
          )}

          {/* Mobile Practice Controls iOS Bottom Sheet */}
          {mobileControlsOpen && (
            <div
              className="safe-top fixed inset-0 z-50 flex flex-col justify-end bg-black/65 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label="Practice Controls"
              data-testid="mobile-controls-sheet"
            >
              <div className="flex-1" onClick={() => setMobileControlsOpen(false)} />
              <div className="safe-bottom-sheet max-h-[82dvh] overflow-y-auto rounded-t-3xl border-t border-white/[0.12] bg-[#121622] px-5 pt-3 shadow-2xl">
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-white">Practice Controls</h2>
                    <p className="text-[11px] text-slate-400">{song.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileControlsOpen(false)}
                    className="min-h-10 rounded-full bg-emerald-400/15 px-4 text-xs font-bold text-emerald-300"
                  >
                    Done
                  </button>
                </div>

                <div className="space-y-4 text-xs">
                  {/* Practice Style Segmented Switch (44pt targets) */}
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Practice Mode</div>
                    <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#090c12] p-1">
                      {(
                        [
                          { id: 'wait', label: 'Wait Mode' },
                          { id: 'flow', label: 'Flow' },
                          { id: 'listen', label: 'Listen' },
                        ] as Array<{ id: PracticeStyle; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handlePracticeStyleChange(opt.id)}
                          className={`min-h-11 rounded-xl font-semibold transition-colors ${practiceStyle === opt.id
                            ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/40'
                            : 'text-slate-400'
                            }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tempo Presets + Slider */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-400">Tempo</span>
                      <span className="font-mono font-bold text-white">
                        {Math.round(tempoScale * 100)}% ({effectiveBpm} BPM)
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 font-mono">
                      {[0.6, 0.75, 0.85, 1.0].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setTempoScale(val)}
                          className={`min-h-10 rounded-xl border font-semibold ${Math.abs(tempoScale - val) < 0.01
                            ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200'
                            : 'border-white/[0.08] bg-[#0b0e14] text-slate-300'
                            }`}
                        >
                          {Math.round(val * 100)}%
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={1.5}
                      step={0.05}
                      value={tempoScale}
                      onChange={(e) => setTempoScale(parseFloat(e.target.value))}
                      className="w-full"
                    />
                  </div>

                  {/* Hand Isolation */}
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Hands</div>
                    <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#090c12] p-1">
                      {(['both', 'left', 'right'] as HandFilter[]).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHandFilter(h)}
                          className={`min-h-10 rounded-xl font-semibold capitalize ${handFilter === h
                            ? h === 'left'
                              ? 'bg-indigo-400/20 text-indigo-200 ring-1 ring-indigo-400/40'
                              : 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/40'
                            : 'text-slate-400'
                            }`}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Scrubber */}
                  <div className="rounded-2xl border border-white/[0.08] bg-[#0b0e14] p-3">
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-slate-400">
                      <span>{formatTime(displayTime)}</span>
                      <span>{spotlightForRawSong ? spotlightForRawSong.section.label : 'Position'}</span>
                      <span>{formatTime(effectiveEndTime)}</span>
                    </div>
                    <input
                      type="range"
                      min={defaultStartTime}
                      max={Math.max(defaultStartTime + 1, effectiveEndTime + 0.5)}
                      step={0.05}
                      value={displayTime}
                      onChange={(e) => handleSeek(parseFloat(e.target.value))}
                      className="w-full"
                    />
                  </div>

                  {/* A-B Loop + Fit Keys + Restart + Landscape Zen */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setLoopA(Math.max(0, currentTimeRef.current))}
                      className={`min-h-11 rounded-xl border font-semibold ${loopA !== null
                        ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                        : 'border-white/[0.1] bg-[#0b0e14] text-slate-200'
                        }`}
                    >
                      Set Loop A
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoopB(Math.max((loopA ?? 0) + 1, currentTimeRef.current))}
                      className={`min-h-11 rounded-xl border font-semibold ${loopB !== null
                        ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                        : 'border-white/[0.1] bg-[#0b0e14] text-slate-200'
                        }`}
                    >
                      Set Loop B
                    </button>
                    {fittedSongRange && (
                      <button
                        type="button"
                        onClick={() => setFitToSong(!fitToSong)}
                        className={`min-h-11 rounded-xl border font-semibold ${fitToSong
                          ? 'border-emerald-400/45 bg-emerald-400/15 text-emerald-200'
                          : 'border-white/[0.1] bg-[#0b0e14] text-slate-200'
                          }`}
                      >
                        {fitToSong ? `Fit: ${fittedSongRange.label}` : 'Fit Keys to Song'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        resetSongState(defaultStartTime, false);
                        setMobileControlsOpen(false);
                      }}
                      className="min-h-11 rounded-xl border border-white/[0.1] bg-[#0b0e14] font-semibold text-slate-200"
                    >
                      {spotlightForRawSong ? 'Restart Section' : 'Restart Song'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMobileControlsOpen(false);
                      setZenMode(true);
                      if (!rotatedStage) toggleRotatedStage();
                    }}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-sky-400/40 bg-sky-400/15 font-bold text-sky-200"
                  >
                    <RotateCw className="h-4 w-4" />
                    Enter Landscape Zen Stage
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Minimal Floating Corner Controls when all top bars are hidden in Mobile Rotated Zen */}
          {isFullMobileZen && (
            <div className="absolute top-2 left-2 z-20 flex items-center gap-1.5 opacity-45 transition-opacity hover:opacity-100 focus-within:opacity-100">
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={togglePlay}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-400/90 text-slate-950 shadow-md backdrop-blur"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                aria-label="Exit Zen"
                onClick={() => setZenMode(false)}
                className="flex items-center gap-1 rounded-full border border-white/15 bg-[#0b0e14]/80 px-2.5 py-1 text-[10px] font-semibold text-amber-200 shadow-md backdrop-blur"
                title="Exit Zen Mode"
              >
                <Minimize2 className="h-3 w-3" />
                <span>Exit Zen</span>
              </button>
            </div>
          )}

          {/* One-time iPhone Safari tip in Zen Mode when not yet launched from Home Screen */}
          {zenMode && !iosZenTipDismissed && isIosBrowserNotStandalone() && (
            <div className="absolute top-2.5 right-2.5 z-20 flex max-w-[290px] items-center gap-2 rounded-full border border-sky-400/35 bg-[#0b0e14]/90 py-1 pr-1.5 pl-3 text-[10px] text-sky-100 shadow-lg backdrop-blur-md">
              <span className="leading-snug">
                Hide URL bar: tap <strong>Share → Add to Home Screen</strong>
              </span>
              <button
                type="button"
                aria-label="Dismiss fullscreen tip"
                onClick={() => {
                  setIosZenTipDismissed(true);
                  try {
                    window.sessionStorage.setItem('pianorain_ios_zen_tip_dismissed', '1');
                  } catch {
                    // ignore
                  }
                }}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Floating Legend & Mic Hint (hidden when rotated sideways on mobile to maximize waterfall space) */}
          {!isMobileRotated && (
            <div className="pointer-events-none absolute top-3 right-3 flex flex-wrap items-center justify-end gap-2">
              <span className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#0b0e14]/85 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-indigo-400" /> Left Hand
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#0b0e14]/85 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Right Hand
              </span>
              {!micRunning && !micTipDismissed && (
                <div className="pointer-events-auto flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 backdrop-blur">
                  <button
                    type="button"
                    onClick={() => setCalibrationOpen(true)}
                    className={`py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/15 ${
                      isMobile ? 'rounded-l-full pl-3 pr-1.5' : 'rounded-full px-3'
                    }`}
                  >
                    Tip: Enable Mic to play with your digital piano
                  </button>
                  {isMobile && (
                    <button
                      type="button"
                      aria-label="Dismiss mic tip"
                      title="Dismiss mic tip"
                      onClick={() => {
                        setMicTipDismissed(true);
                        try {
                          window.sessionStorage.setItem('pianorain_mic_tip_dismissed', '1');
                        } catch {
                          // ignore
                        }
                      }}
                      className="mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-amber-200/80 hover:bg-amber-500/25 hover:text-amber-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live Harmonic Chord Pill (hidden when rotated sideways on mobile to maximize waterfall space) */}
          {!isMobileRotated && showChordsOverlay && activeChord && (
            <div className="pointer-events-none absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-indigo-400/35 bg-[#0b0e14]/88 px-3.5 py-1 text-xs shadow-lg backdrop-blur">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300/80">
                Harmony
              </span>
              <span className="font-mono text-sm font-bold text-white">{activeChord.symbol}</span>
              {upcomingChord && (
                <span className="text-[11px] text-slate-400">
                  → <span className="font-mono text-slate-200">{upcomingChord.symbol}</span>
                </span>
              )}
            </div>
          )}

          {/* Live Flow Timing Pill */}
          {practiceStyle === 'flow' && timingFeedback && (
            <div
              className={`pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2 rounded-full border px-3.5 py-1 text-xs font-semibold shadow-lg backdrop-blur ${timingFeedback.grade === 'perfect'
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                : timingFeedback.grade === 'good'
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                }`}
            >
              {timingFeedback.label}
            </div>
          )}

          {/* Tempo Ladder Toast Banner */}
          {ladderNotice && (
            <div className="pointer-events-none absolute bottom-14 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-emerald-400/40 bg-[#0b0e14]/92 px-3.5 py-1.5 text-[11px] font-medium text-emerald-200 shadow-lg backdrop-blur">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              {ladderNotice}
            </div>
          )}

          {/* Wait Mode Prompt Pill */}
          {practiceStyle === 'wait' && isWaiting && waitingLabel && (
            <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full border border-amber-400/60 bg-[#0b0e14]/90 px-4 py-1.5 text-xs font-semibold text-amber-300 shadow-lg backdrop-blur">
              Waiting for: <span className="ml-1 font-mono text-white">{waitingLabel}</span>
            </div>
          )}

          {/* Song / Section Complete Modal Overlay */}
          {completedSummary && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-sm rounded-2xl border border-emerald-500/40 bg-[#131926] p-6 text-center shadow-2xl">
                <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-400" />
                <h3 className="text-lg font-bold text-white">
                  {spotlightForRawSong
                    ? `${spotlightForRawSong.section.label} Complete!`
                    : 'Song Complete!'}
                </h3>
                <p className="text-xs text-slate-400">
                  {song.title}
                  {spotlightForRawSong
                    ? ` · ${SKILL_LEVEL_META[spotlightForRawSong.skillLevel].label}`
                    : ''}
                </p>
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

                {completedSummary.perfectPct !== undefined && (
                  <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b0e14] px-3 py-2 text-xs">
                    <span className="text-slate-400">Timing Precision</span>
                    <span className="font-mono font-semibold text-sky-300">
                      {completedSummary.perfectPct}% Perfect
                      {completedSummary.avgDeltaMs !== undefined
                        ? ` · avg ${completedSummary.avgDeltaMs >= 0 ? '+' : ''}${completedSummary.avgDeltaMs}ms`
                        : ''}
                    </span>
                  </div>
                )}

                {completedSummary.troubleSpots.length > 0 && (
                  <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-left">
                    <div className="text-[11px] font-semibold text-rose-200">
                      Hardest Section Detected: {completedSummary.troubleSpots[0].label}
                    </div>
                    <p className="mt-0.5 text-[11px] text-rose-200/80">
                      {completedSummary.troubleSpots[0].eventCount} misses/hesitations — looping short sections at 75% builds muscle memory 3× faster.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleDrillTroubleSpot(completedSummary.troubleSpots[0])}
                      className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                    >
                      <TrendingUp className="h-3.5 w-3.5" />
                      Drill {completedSummary.troubleSpots[0].label} (75% + Ladder)
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => resetSongState(defaultStartTime, true)}
                    className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    {spotlightForRawSong
                      ? `Practice ${spotlightForRawSong.section.label} Again`
                      : 'Practice Again'}
                  </button>

                  {spotlightForRawSong && (() => {
                    const nextTier = getNextSkillLevel(spotlightForRawSong.skillLevel);
                    return (
                      <div className="grid grid-cols-2 gap-2">
                        {nextTier ? (
                          <button
                            type="button"
                            onClick={() => {
                              handleSpotlightSkillChange(nextTier);
                              setCompletedSummary(null);
                            }}
                            className="rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/15 py-2 text-xs font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
                          >
                            Try {SKILL_LEVEL_META[nextTier].shortLabel} Level
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setMode('daily-guide')}
                            className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" /> Daily Guide
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleExitSpotlightToFullSong}
                          className="rounded-xl border border-slate-700 bg-slate-800/80 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                        >
                          Play Full Song
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
