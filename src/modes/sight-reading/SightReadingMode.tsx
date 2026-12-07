import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Eye,
  EyeOff,
  Flame,
  RotateCcw,
  Target,
  Trash2,
  Volume2,
} from 'lucide-react';
import { pianoSynth } from '../../audio/pianoSynth';
import {
  KEY_SIGNATURES,
  midiToNoteName,
  midiToPitchClass,
  type KeySignatureId,
} from '../../music/notes';
import { usePiano, type KeyboardKeyHint } from '../../store/PianoContext';
import { GrandStaffSvg, type StaffCueNote } from './GrandStaffSvg';

type TierId = 'tier1' | 'tier2' | 'tier3' | 'tier4';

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
    subscribeNoteEvents,
    setKeyHints,
    setPitchContextHint,
    sightReadingStats,
    recordSightReadingAttempt,
    resetSightReadingStats,
    recordPracticeSession,
    activeLessonSession,
    completeLessonStep,
  } = usePiano();

  const [tierId, setTierId] = useState<TierId>('tier1');
  const [keySig, setKeySig] = useState<KeySignatureId>('C');
  const [showKeyboardHint, setShowKeyboardHint] = useState(false);
  const [showStaffLabels, setShowStaffLabels] = useState(false);

  const [queue, setQueue] = useState<StaffCueNote[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [wrongGhost, setWrongGhost] = useState<{ midi: number; clef: 'treble' | 'bass' } | null>(null);
  const [lastFeedback, setLastFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [sessionHits, setSessionHits] = useState(0);
  const [sessionMisses, setSessionMisses] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const autoCompletedRef = useRef<string | null>(null);
  const measureStartMsRef = useRef<number | null>(null);
  const measureHitsRef = useRef(0);
  const measureMissesRef = useRef(0);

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

    for (let i = 0; i < QUEUE_LENGTH; i++) {
      const clef: 'treble' | 'bass' =
        tier.staffMode === 'treble'
          ? 'treble'
          : tier.staffMode === 'bass'
            ? 'bass'
            : Math.random() < 0.55
              ? 'treble'
              : 'bass';
      const pool = clef === 'treble' ? treblePool : bassPool;
      let chosen = pool[Math.floor(Math.random() * pool.length)] ?? 60;
      if (pool.length > 1 && chosen === lastMidi) {
        chosen = pool[(pool.indexOf(chosen) + 1) % pool.length];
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
  }, [tier, effectiveKeySig]);

  // Regenerate drill line when tier or key signature changes
  useEffect(() => {
    setQueue(generateMeasure());
    setCurrentIdx(0);
    setWrongGhost(null);
    setLastFeedback(null);
    measureStartMsRef.current = null;
    measureHitsRef.current = 0;
    measureMissesRef.current = 0;
  }, [generateMeasure]);

  const currentNote = queue[currentIdx];

  // Update keyboard hints & set mic to fast Monophonic YIN mode!
  useEffect(() => {
    const hints = new Map<number, KeyboardKeyHint>();
    if (currentNote) {
      if (showKeyboardHint) {
        hints.set(currentNote.midi, {
          targetHand: currentNote.clef === 'treble' ? 'right' : 'left',
          waiting: true,
        });
      }
      setPitchContextHint({
        preferredMode: 'mono',
        expectedMidis: [currentNote.midi],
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

  useEffect(() => {
    return subscribeNoteEvents((ev) => {
      if (ev.type !== 'noteon') return;
      const target = queueRef.current[idxRef.current];
      if (!target) return;

      setSessionStartMs((prev) => prev ?? Date.now());
      if (measureStartMsRef.current === null) {
        measureStartMsRef.current = Date.now();
      }

      if (ev.midi === target.midi) {
        setWrongGhost(null);
        measureHitsRef.current += 1;
        setSessionHits((h) => h + 1);
        setStreak((s) => {
          const next = s + 1;
          setBestStreak((b) => Math.max(b, next));
          return next;
        });
        recordSightReadingAttempt(target.midi, true);
        setLastFeedback({
          text: `Correct! ${midiToNoteName(target.midi, KEY_SIGNATURES[effectiveKeySig].preferFlats)}`,
          ok: true,
        });

        if (idxRef.current + 1 >= queueRef.current.length) {
          const mHits = measureHitsRef.current;
          const mMisses = measureMissesRef.current;
          const mAcc = mHits + mMisses > 0 ? Math.round((mHits / (mHits + mMisses)) * 100) : 100;
          const durationSec = measureStartMsRef.current
            ? Math.max(5, Math.round((Date.now() - measureStartMsRef.current) / 1000))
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
          // Immediately deal a fresh 8-note line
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
      } else {
        measureMissesRef.current += 1;
        setSessionMisses((m) => m + 1);
        setStreak(0);
        recordSightReadingAttempt(target.midi, false);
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
    recordPracticeSession,
    effectiveKeySig,
    generateMeasure,
    tier.id,
    tier.name,
  ]);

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
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                showKeyboardHint
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-[#131823] text-slate-400 hover:text-slate-200'
              }`}
              title="Highlight target key on the piano keyboard"
            >
              {showKeyboardHint ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              Key Hint
            </button>

            <button
              onClick={() => setShowStaffLabels((v) => !v)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                showStaffLabels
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
                className={`rounded-xl border p-3 text-left transition-all ${
                  active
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
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {tier.name} · {KEY_SIGNATURES[effectiveKeySig].label}
              </span>
              <div className="flex items-center gap-2">
                {currentNote && (
                  <button
                    onClick={() => pianoSynth.playTimedNote(currentNote.midi, 0.7, 0.75, true)}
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
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-xs">
              {lastFeedback ? (
                <span
                  className={`font-medium ${
                    lastFeedback.ok ? 'text-emerald-300' : 'text-rose-300'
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
