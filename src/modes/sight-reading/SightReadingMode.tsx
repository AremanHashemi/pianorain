import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Compass,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  RotateCcw,
  Target,
  Trash2,
  Volume2,
} from 'lucide-react';
import { pianoSynth } from '../../audio/pianoSynth';
import {
  computeAdaptiveNoteWeights,
  computeSrsQuality,
  pickWeightedIndex,
} from '../../learning/srsEngine';
import { getIntervalNameForSemitones } from '../../music/musicTheory';
import {
  KEY_SIGNATURES,
  midiToNoteName,
  midiToPitchClass,
  type KeySignatureId,
} from '../../music/notes';
import { usePiano, type KeyboardKeyHint } from '../../store/PianoContext';
import { GrandStaffSvg, type StaffCueNote } from './GrandStaffSvg';

type TierId = 'tier1' | 'tier2' | 'tier3' | 'tier4';
type ReadingPattern = 'adaptive' | 'contour' | 'chords';

interface SightReadingTier {
  id: TierId;
  name: string;
  subtitle: string;
  staffMode: 'treble' | 'bass' | 'grand';
  treblePool: number[];
  bassPool: number[];
  allowKeySignatures: boolean;
}

const TIERS: SightReadingTier[] = [
  {
    id: 'tier1',
    name: 'Tier 1 · Middle C',
    subtitle: 'Treble C4–G4 (5-finger position)',
    staffMode: 'treble',
    treblePool: [60, 62, 64, 65, 67],
    bassPool: [],
    allowKeySignatures: false,
  },
  {
    id: 'tier2',
    name: 'Tier 2 · Treble Staff',
    subtitle: 'Full Treble Clef (C4–A5)',
    staffMode: 'treble',
    treblePool: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81],
    bassPool: [],
    allowKeySignatures: true,
  },
  {
    id: 'tier3',
    name: 'Tier 3 · Bass Staff',
    subtitle: 'Bass Clef (F2–C4)',
    staffMode: 'bass',
    treblePool: [],
    bassPool: [41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60],
    allowKeySignatures: true,
  },
  {
    id: 'tier4',
    name: 'Tier 4 · Grand Staff',
    subtitle: 'Two-Clef Reading (G2–G5) + Key Signatures',
    staffMode: 'grand',
    treblePool: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79],
    bassPool: [43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60],
    allowKeySignatures: true,
  },
];

function buildDiatonicPool(minMidi: number, maxMidi: number, keySig: KeySignatureId): number[] {
  const allowedPcs = new Set(KEY_SIGNATURES[keySig].scalePitchClasses);
  const pool: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    if (allowedPcs.has(midiToPitchClass(m))) pool.push(m);
  }
  return pool;
}

const QUEUE_LENGTH = 8;

export const SightReadingMode: React.FC = () => {
  const {
    activeMidiList,
    subscribeNoteEvents,
    setKeyHints,
    setPitchContextHint,
    sightReadingStats,
    srsCards,
    recordSightReadingAttempt,
    reviewSrsItem,
    resetSightReadingStats,
    recordPracticeSession,
    activeLessonSession,
    completeLessonStep,
  } = usePiano();

  const [tierId, setTierId] = useState<TierId>('tier1');
  const [keySig, setKeySig] = useState<KeySignatureId>('C');
  const [pattern, setPattern] = useState<ReadingPattern>('adaptive');
  const [showKeyboardHint, setShowKeyboardHint] = useState(false);
  const [showStaffLabels, setShowStaffLabels] = useState(false);
  const [showLandmarks, setShowLandmarks] = useState(true);

  const [queue, setQueue] = useState<StaffCueNote[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [wrongGhost, setWrongGhost] = useState<{ midi: number; clef: 'treble' | 'bass' } | null>(null);
  const [lastFeedback, setLastFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [sessionHits, setSessionHits] = useState(0);
  const [sessionMisses, setSessionMisses] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [avgReactionMs, setAvgReactionMs] = useState<number | null>(null);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const autoCompletedRef = useRef<string | null>(null);
  const measureStartMsRef = useRef<number | null>(null);
  const noteCueStartMsRef = useRef<number>(Date.now());
  const reactionSamplesRef = useRef<number[]>([]);
  const chordCooldownRef = useRef<number>(0);
  const measureHitsRef = useRef(0);
  const measureMissesRef = useRef(0);
  const statsRef = useRef(sightReadingStats);
  const srsCardsRef = useRef(srsCards);
  statsRef.current = sightReadingStats;
  srsCardsRef.current = srsCards;

  // Apply Daily Lesson preset when launched from Daily Guide
  useEffect(() => {
    if (!activeLessonSession || activeLessonSession.preset.mode !== 'sight-reading') return;
    const p = activeLessonSession.preset;
    autoCompletedRef.current = null;
    setSessionHits(0);
    setSessionMisses(0);
    if (p.sightReadingTier) setTierId(p.sightReadingTier);
    if (p.sightReadingKeySig) setKeySig(p.sightReadingKeySig);
  }, [activeLessonSession]);

  // Auto-complete active sight-reading daily step once target note count reached
  useEffect(() => {
    if (!activeLessonSession || activeLessonSession.preset.mode !== 'sight-reading') return;
    const target = activeLessonSession.preset.sightReadingTargetNotes ?? 8;
    const key = `${activeLessonSession.stepId}-${activeLessonSession.nonce}`;
    if (sessionHits >= target && autoCompletedRef.current !== key) {
      autoCompletedRef.current = key;
      completeLessonStep(activeLessonSession.lessonId, activeLessonSession.stepId);
    }
  }, [activeLessonSession, sessionHits, completeLessonStep]);

  const tier = useMemo(() => TIERS.find((t) => t.id === tierId) ?? TIERS[0], [tierId]);
  const effectiveKeySig: KeySignatureId = tier.allowKeySignatures ? keySig : 'C';

  const generateMeasure = useCallback((): StaffCueNote[] => {
    const treblePool =
      tier.staffMode === 'bass'
        ? []
        : tier.id === 'tier1'
          ? tier.treblePool
          : buildDiatonicPool(60, tier.id === 'tier2' ? 81 : 79, effectiveKeySig);

    const bassPool =
      tier.staffMode === 'treble'
        ? []
        : buildDiatonicPool(tier.id === 'tier3' ? 41 : 43, 60, effectiveKeySig);

    const items: StaffCueNote[] = [];
    let lastMidi = -1;
    let contourIdx = -1;
    const targetLen = pattern === 'chords' ? 6 : QUEUE_LENGTH;

    for (let i = 0; i < targetLen; i++) {
      const clef: 'treble' | 'bass' =
        tier.staffMode === 'treble'
          ? 'treble'
          : tier.staffMode === 'bass'
            ? 'bass'
            : pattern === 'contour'
              ? i < targetLen / 2
                ? 'treble'
                : 'bass'
              : Math.random() < 0.55
                ? 'treble'
                : 'bass';
      const pool = clef === 'treble' ? treblePool : bassPool;
      if (pool.length === 0) continue;

      if (pattern === 'chords' && pool.length >= 3) {
        // Build diatonic 3rds (dyad) or triads stacked directly from the scale pool
        const useTriad = tier.id !== 'tier1' && pool.length >= 5 && Math.random() < 0.55;
        const maxRootIdx = Math.max(0, pool.length - (useTriad ? 5 : 3));
        const rootIdx = Math.floor(Math.random() * (maxRootIdx + 1));
        const chordMidis = useTriad
          ? [pool[rootIdx], pool[rootIdx + 2], pool[rootIdx + 4]]
          : [pool[rootIdx], pool[rootIdx + 2]];
        items.push({
          id: `sr-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          midi: chordMidis[0],
          chordMidis,
          clef,
          status: i === 0 ? 'current' : 'upcoming',
        });
        continue;
      }

      let chosen: number;
      if (pattern === 'contour') {
        // Intervallic stepwise + 3rd/4th/5th musical contour
        if (contourIdx < 0 || contourIdx >= pool.length || (i === targetLen / 2 && tier.staffMode === 'grand')) {
          contourIdx = Math.floor(pool.length / 2);
        } else {
          const deltas = [-4, -3, -2, -1, 1, 2, 3, 4].filter(
            (d) => contourIdx + d >= 0 && contourIdx + d < pool.length
          );
          const d = deltas[Math.floor(Math.random() * deltas.length)] ?? 0;
          contourIdx += d;
        }
        chosen = pool[contourIdx] ?? 60;
      } else {
        // Adaptive SRS weighted sampling prioritizing weak / slow / due notes
        const weights = computeAdaptiveNoteWeights(pool, statsRef.current, srsCardsRef.current, clef);
        chosen = pool[pickWeightedIndex(weights)] ?? 60;
        if (pool.length > 1 && chosen === lastMidi) {
          chosen = pool[(pool.indexOf(chosen) + 1) % pool.length];
        }
      }

      lastMidi = chosen;
      items.push({
        id: `sr-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        midi: chosen,
        clef,
        status: i === 0 ? 'current' : 'upcoming',
      });
    }
    return items;
  }, [tier, effectiveKeySig, pattern]);

  // Regenerate drill line when tier, key signature, or pattern changes
  useEffect(() => {
    setQueue(generateMeasure());
    setCurrentIdx(0);
    setWrongGhost(null);
    setLastFeedback(null);
    noteCueStartMsRef.current = Date.now();
    measureStartMsRef.current = null;
    measureHitsRef.current = 0;
    measureMissesRef.current = 0;
  }, [generateMeasure]);

  const currentNote = queue[currentIdx];

  // Update keyboard hints & pitch mode (mono for single notes, poly for chord shapes)
  useEffect(() => {
    const hints = new Map<number, KeyboardKeyHint>();
    if (currentNote) {
      const targetMidis = currentNote.chordMidis ?? [currentNote.midi];
      if (showKeyboardHint) {
        for (const m of targetMidis) {
          hints.set(m, {
            targetHand: currentNote.clef === 'treble' ? 'right' : 'left',
            waiting: true,
          });
        }
      }
      setPitchContextHint({
        preferredMode: targetMidis.length > 1 ? 'poly' : 'mono',
        expectedMidis: targetMidis,
      });
    }
    if (wrongGhost) {
      hints.set(wrongGhost.midi, { feedback: 'wrong' });
    }
    setKeyHints(hints);
  }, [currentNote, showKeyboardHint, wrongGhost, setKeyHints, setPitchContextHint]);

  useEffect(() => {
    return () => setKeyHints(new Map());
  }, [setKeyHints]);

  // Refs for instant note matching
  const queueRef = useRef(queue);
  const idxRef = useRef(currentIdx);
  queueRef.current = queue;
  idxRef.current = currentIdx;

  const advanceAfterHit = useCallback(
    (target: StaffCueNote, prevTarget?: StaffCueNote) => {
      const now = Date.now();
      const reactionMs = Math.max(150, Math.min(8000, now - noteCueStartMsRef.current));
      noteCueStartMsRef.current = now;

      reactionSamplesRef.current = [...reactionSamplesRef.current.slice(-24), reactionMs];
      const avg = Math.round(
        reactionSamplesRef.current.reduce((s, v) => s + v, 0) / reactionSamplesRef.current.length
      );
      setAvgReactionMs(avg);

      setWrongGhost(null);
      measureHitsRef.current += 1;
      setSessionHits((h) => h + 1);
      setStreak((s) => {
        const next = s + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });

      const targetMidis = target.chordMidis ?? [target.midi];
      const preferFlats = KEY_SIGNATURES[effectiveKeySig].preferFlats;
      for (const m of targetMidis) {
        recordSightReadingAttempt(m, true);
        reviewSrsItem({
          id: `sr:${target.clef}:${m}`,
          kind: 'sight-reading',
          label: `${target.clef === 'treble' ? 'Treble' : 'Bass'} ${midiToNoteName(m, preferFlats)}`,
          quality: computeSrsQuality(true, reactionMs),
          reactionMs,
        });
      }

      const intervalHint =
        pattern === 'contour' && prevTarget && prevTarget.clef === target.clef
          ? ` (${getIntervalNameForSemitones(target.midi - prevTarget.midi)})`
          : '';
      const names = targetMidis.map((m) => midiToNoteName(m, preferFlats)).join(' + ');
      setLastFeedback({
        text: `Correct! ${names}${intervalHint} · ${reactionMs}ms`,
        ok: true,
      });

      if (idxRef.current + 1 >= queueRef.current.length) {
        const mHits = measureHitsRef.current;
        const mMisses = measureMissesRef.current;
        const mAcc = mHits + mMisses > 0 ? Math.round((mHits / (mHits + mMisses)) * 100) : 100;
        const durationSec = measureStartMsRef.current
          ? Math.max(5, Math.round((now - measureStartMsRef.current) / 1000))
          : 15;
        recordPracticeSession({
          mode: 'sight-reading',
          itemId: tier.id,
          label: `${tier.name} (${KEY_SIGNATURES[effectiveKeySig].label})`,
          durationSec,
          accuracy: mAcc,
        });
        measureStartMsRef.current = null;
        measureHitsRef.current = 0;
        measureMissesRef.current = 0;
        setQueue(generateMeasure());
        setCurrentIdx(0);
      } else {
        const nextIdx = idxRef.current + 1;
        setCurrentIdx(nextIdx);
        setQueue((prev) =>
          prev.map((item, i) => ({
            ...item,
            status: i < nextIdx ? 'done' : i === nextIdx ? 'current' : 'upcoming',
          }))
        );
      }
    },
    [
      effectiveKeySig,
      pattern,
      recordSightReadingAttempt,
      reviewSrsItem,
      recordPracticeSession,
      tier.id,
      tier.name,
      generateMeasure,
    ]
  );

  // Single-note matching
  useEffect(() => {
    return subscribeNoteEvents((ev) => {
      if (ev.type !== 'noteon') return;
      const target = queueRef.current[idxRef.current];
      if (!target || (target.chordMidis && target.chordMidis.length > 1)) return;

      setSessionStartMs((prev) => prev ?? Date.now());
      if (measureStartMsRef.current === null) {
        measureStartMsRef.current = Date.now();
      }

      if (ev.midi === target.midi) {
        const prev = idxRef.current > 0 ? queueRef.current[idxRef.current - 1] : undefined;
        advanceAfterHit(target, prev);
      } else {
        measureMissesRef.current += 1;
        setSessionMisses((m) => m + 1);
        setStreak(0);
        recordSightReadingAttempt(target.midi, false);
        reviewSrsItem({
          id: `sr:${target.clef}:${target.midi}`,
          kind: 'sight-reading',
          label: `${target.clef === 'treble' ? 'Treble' : 'Bass'} ${midiToNoteName(target.midi, KEY_SIGNATURES[effectiveKeySig].preferFlats)}`,
          quality: computeSrsQuality(false),
        });
        setWrongGhost({ midi: ev.midi, clef: target.clef });
        setLastFeedback({
          text: `You played ${midiToNoteName(ev.midi)} — look at the red ghost note to adjust!`,
          ok: false,
        });
      }
    });
  }, [
    subscribeNoteEvents,
    recordSightReadingAttempt,
    reviewSrsItem,
    effectiveKeySig,
    advanceAfterHit,
  ]);

  // Multi-note chord-shape matching
  useEffect(() => {
    const target = queue[currentIdx];
    if (!target?.chordMidis || target.chordMidis.length <= 1) return;
    if (Date.now() < chordCooldownRef.current) return;
    if (activeMidiList.length < target.chordMidis.length) return;

    const heldSet = new Set(activeMidiList);
    if (target.chordMidis.every((m) => heldSet.has(m))) {
      chordCooldownRef.current = Date.now() + 450;
      setSessionStartMs((prev) => prev ?? Date.now());
      if (measureStartMsRef.current === null) measureStartMsRef.current = Date.now();
      advanceAfterHit(target);
    }
  }, [activeMidiList, queue, currentIdx, advanceAfterHit]);

  const totalAttempts = sessionHits + sessionMisses;
  const accuracy = totalAttempts > 0 ? Math.round((sessionHits / totalAttempts) * 100) : 100;
  const elapsedMin = sessionStartMs ? Math.max(0.15, (Date.now() - sessionStartMs) / 60000) : 0;
  const notesPerMin = sessionHits > 0 && elapsedMin > 0 ? Math.round(sessionHits / elapsedMin) : 0;

  // Identify weakest notes from persisted stats
  const weakNotes = useMemo(() => {
    return Object.entries(sightReadingStats)
      .map(([midiStr, stat]) => {
        const total = stat.hits + stat.misses;
        const acc = total > 0 ? Math.round((stat.hits / total) * 100) : 100;
        return { midi: Number(midiStr), ...stat, total, acc };
      })
      .filter((x) => x.misses > 0)
      .sort((a, b) => a.acc - b.acc || b.misses - a.misses)
      .slice(0, 6);
  }, [sightReadingStats]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0c1018] p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Header & Tier Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold text-white">
              <BookOpen className="h-5 w-5 text-emerald-400" />
              Sight-Reading & Sheet Music Studio
            </h1>
            <p className="text-xs text-slate-400">
              Read each highlighted note on the staff and play it on your digital piano. Uses ultra-fast monophonic pitch tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tier.allowKeySignatures && (
              <select
                value={keySig}
                onChange={(e) => setKeySig(e.target.value as KeySignatureId)}
                className="rounded-xl border border-slate-700 bg-[#131823] px-3 py-1.5 text-xs font-medium text-slate-200 outline-none focus:border-emerald-500"
              >
                {Object.values(KEY_SIGNATURES).map((k) => (
                  <option key={k.id} value={k.id}>
                    Key: {k.label}
                  </option>
                ))}
              </select>
            )}

            <button
              onClick={() => setShowKeyboardHint((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${showKeyboardHint
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-[#131823] text-slate-400 hover:text-slate-200'
                }`}
              title="Highlight target key on the piano keyboard"
            >
              {showKeyboardHint ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              Key Hint
            </button>

            <button
              onClick={() => setShowLandmarks((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${showLandmarks
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'border-slate-800 bg-[#131823] text-slate-400 hover:text-slate-200'
                }`}
              title="Highlight landmark reference lines (C4, G4, C5, F3, C3)"
            >
              <Compass className="h-3.5 w-3.5" />
              Landmarks
            </button>

            <button
              onClick={() => setShowStaffLabels((v) => !v)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${showStaffLabels
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-[#131823] text-slate-400 hover:text-slate-200'
                }`}
            >
              Note Names
            </button>
          </div>
        </div>

        {/* Tier Cards */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {TIERS.map((t) => {
            const active = t.id === tierId;
            return (
              <button
                key={t.id}
                onClick={() => setTierId(t.id)}
                className={`rounded-xl border p-3 text-left transition-all ${active
                    ? 'border-emerald-500/50 bg-emerald-500/10 shadow-sm'
                    : 'border-slate-800 bg-[#131823] hover:border-slate-700'
                  }`}
              >
                <div className="text-xs font-bold text-white">{t.name}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">{t.subtitle}</div>
              </button>
            );
          })}
        </div>

        {/* Main Grand Staff Card + Live Metrics */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-9">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {tier.name} · {KEY_SIGNATURES[effectiveKeySig].label}
                </span>
                <div className="flex items-center rounded-lg border border-slate-800 bg-[#0b0e14] p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'adaptive', label: 'Adaptive SRS' },
                      { id: 'contour', label: 'Melodic Contour' },
                      { id: 'chords', label: 'Chord Shapes' },
                    ] as Array<{ id: ReadingPattern; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPattern(opt.id)}
                      className={`rounded-md px-2 py-0.5 font-medium transition-colors ${pattern === opt.id
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {currentNote && (
                  <button
                    onClick={() => {
                      const midis = currentNote.chordMidis ?? [currentNote.midi];
                      if (midis.length > 1) {
                        pianoSynth.playChord(midis, 0, 0.9, true);
                      } else {
                        pianoSynth.playTimedNote(midis[0], 0.7, 0.75, true);
                      }
                    }}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    Hear Pitch
                  </button>
                )}
                <button
                  onClick={() => {
                    setQueue(generateMeasure());
                    setCurrentIdx(0);
                    setWrongGhost(null);
                    noteCueStartMsRef.current = Date.now();
                  }}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  New Line
                </button>
              </div>
            </div>

            <div className="my-2 rounded-xl border border-slate-800/90 bg-[#0b0f17] px-2 py-3">
              <GrandStaffSvg
                mode={tier.staffMode}
                keySignature={effectiveKeySig}
                notes={queue}
                wrongGhost={wrongGhost}
                showNoteNames={showStaffLabels}
                showLandmarks={showLandmarks}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-xs">
              {lastFeedback ? (
                <span
                  className={`font-medium ${lastFeedback.ok ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                >
                  {lastFeedback.text}
                </span>
              ) : (
                <span className="text-slate-400">
                  Play the <strong className="text-amber-300">amber note</strong> on your digital piano to advance.
                </span>
              )}
              <span className="font-mono text-[11px] text-slate-400">
                Note {currentIdx + 1} of {queue.length}
              </span>
            </div>
          </div>

          {/* Metrics & Weak-Note Column */}
          <div className="space-y-4 lg:col-span-3">
            <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-800 bg-[#131823] p-4">
              <div className="rounded-xl bg-[#0b0e14] p-3">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Target className="h-3 w-3 text-emerald-400" /> Accuracy
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-emerald-400">
                  {accuracy}%
                </div>
              </div>
              {avgReactionMs !== null && (
                <div className="col-span-2 flex items-center justify-between rounded-xl border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-[11px]">
                  <span className="flex items-center gap-1 text-slate-300">
                    <Gauge className="h-3.5 w-3.5 text-sky-400" />
                    Avg Reaction Speed
                  </span>
                  <span className="font-mono font-bold text-sky-300">
                    {avgReactionMs}ms {avgReactionMs <= 900 ? '· Fluent!' : ''}
                  </span>
                </div>
              )}
              <div className="rounded-xl bg-[#0b0e14] p-3">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Flame className="h-3 w-3 text-amber-400" /> Streak
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-amber-300">
                  {streak}
                  <span className="ml-1 text-[10px] text-slate-500">/{bestStreak}</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#0b0e14] p-3">
                <div className="text-[10px] text-slate-400">Speed</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  {notesPerMin} <span className="text-[10px] text-slate-400">NPM</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#0b0e14] p-3">
                <div className="text-[10px] text-slate-400">Read</div>
                <div className="mt-1 font-mono text-lg font-bold text-sky-300">{sessionHits}</div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                  Needs Practice
                </h3>
                {weakNotes.length > 0 && (
                  <button
                    onClick={resetSightReadingStats}
                    className="text-slate-500 hover:text-rose-300"
                    title="Clear sight-reading history"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {weakNotes.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Notes you miss will appear here so you can track weak spots on the staff.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {weakNotes.map((w) => (
                    <div
                      key={w.midi}
                      className="flex items-center justify-between rounded-lg bg-[#0b0e14] px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-mono font-bold text-white">
                        {midiToNoteName(w.midi)}
                      </span>
                      <span className="font-mono text-[11px] text-rose-300">
                        {w.acc}% ({w.hits}/{w.total})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
