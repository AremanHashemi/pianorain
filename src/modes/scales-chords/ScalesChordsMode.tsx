import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Flame,
  Layers,
  Music,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { pianoSynth } from '../../audio/pianoSynth';
import {
  buildChord,
  CHORD_DEFINITIONS,
  CHORD_PROGRESSIONS,
  type ChordQuality,
} from '../../music/chords';
import {
  CIRCLE_OF_FIFTHS,
  formatCommonTones,
  getCircleKeyByRootPc,
  getDiatonicChords,
  getKeyRelationshipSummary,
  optimizeVoiceLeading,
  type DiatonicChordInfo,
} from '../../music/musicTheory';
import { midiToPitchClass, pitchClassToName, SHARP_NAMES } from '../../music/notes';
import {
  buildScaleSequence,
  getScaleTitle,
  SCALE_DEFINITIONS,
  type ScaleType,
} from '../../music/scales';
import { usePiano, type KeyboardKeyHint } from '../../store/PianoContext';
import { GrandStaffSvg } from '../sight-reading/GrandStaffSvg';

type SubTab = 'scales' | 'chords' | 'circle';

export const ScalesChordsMode: React.FC = () => {
  const {
    activeMidiList,
    subscribeNoteEvents,
    setKeyHints,
    setPitchContextHint,
    activeLessonSession,
    completeLessonStep,
    scalesChordsStats,
    recordScaleMastery,
    recordChordProgMastery,
    recordPracticeSession,
  } = usePiano();

  const [subTab, setSubTab] = useState<SubTab>('scales');

  // Scales State
  const [scaleRoot, setScaleRoot] = useState(0); // C
  const [scaleType, setScaleType] = useState<ScaleType>('major');
  const [scaleHand, setScaleHand] = useState<'right' | 'left'>('right');
  const [scaleOctaves, setScaleOctaves] = useState<1 | 2>(1);
  const [scaleDescending, setScaleDescending] = useState(true);
  const [scaleDrillActive, setScaleDrillActive] = useState(false);
  const [scaleStepIdx, setScaleStepIdx] = useState(0);
  const [scaleStreak, setScaleStreak] = useState(0);
  const [scaleMistakes, setScaleMistakes] = useState(0);
  const [scaleCompleted, setScaleCompleted] = useState(false);
  const [wrongMidiFlash, setWrongMidiFlash] = useState<number | null>(null);

  // Chords State
  const [chordRoot, setChordRoot] = useState(0);
  const [chordQuality, setChordQuality] = useState<ChordQuality>('maj');
  const [chordInversion, setChordInversion] = useState(0);
  const [chordHand, setChordHand] = useState<'right' | 'left'>('right');
  const [progId, setProgId] = useState(CHORD_PROGRESSIONS[0].id);
  const [smoothVoiceLeading, setSmoothVoiceLeading] = useState(true);
  const [progDrillActive, setProgDrillActive] = useState(false);
  const [progStepIdx, setProgStepIdx] = useState(0);
  const [progCompletedLoops, setProgCompletedLoops] = useState(0);

  // Circle of Fifths Explorer State
  const [circleRootPc, setCircleRootPc] = useState(0); // C
  const [circleMode, setCircleMode] = useState<'major' | 'minor'>('major');
  const [activeDiatonicIdx, setActiveDiatonicIdx] = useState<number>(0);
  const autoCompletedRef = useRef<string | null>(null);
  const scaleStartMsRef = useRef<number | null>(null);
  const scaleMistakesRef = useRef(0);
  const progStartMsRef = useRef<number | null>(null);

  // Apply Daily Lesson preset when launched from Daily Guide
  useEffect(() => {
    if (!activeLessonSession || activeLessonSession.preset.mode !== 'scales-chords') return;
    const p = activeLessonSession.preset;
    autoCompletedRef.current = null;
    if (p.scalesChordsTab) setSubTab(p.scalesChordsTab);
    if (p.scalesChordsTab === 'scales') {
      if (p.rootPc !== undefined) setScaleRoot(p.rootPc);
      if (p.scaleType) setScaleType(p.scaleType);
      if (p.scaleHand) setScaleHand(p.scaleHand);
      setScaleStepIdx(0);
      setScaleCompleted(false);
      setScaleMistakes(0);
      if (p.autoStartDrill) setScaleDrillActive(true);
    } else if (p.scalesChordsTab === 'chords') {
      if (p.rootPc !== undefined) setChordRoot(p.rootPc);
      if (p.chordQuality) setChordQuality(p.chordQuality);
      if (p.progressionId) {
        setProgId(p.progressionId);
        setProgStepIdx(0);
        setProgCompletedLoops(0);
        if (p.autoStartDrill) setProgDrillActive(true);
      }
    }
  }, [activeLessonSession]);

  // Auto-complete active daily lesson step on scale or chord progression completion
  useEffect(() => {
    if (!activeLessonSession || activeLessonSession.preset.mode !== 'scales-chords') return;
    const key = `${activeLessonSession.stepId}-${activeLessonSession.nonce}`;
    if (autoCompletedRef.current === key) return;
    if (
      (activeLessonSession.preset.scalesChordsTab === 'scales' && scaleCompleted) ||
      (activeLessonSession.preset.scalesChordsTab === 'chords' && progCompletedLoops >= 1)
    ) {
      autoCompletedRef.current = key;
      completeLessonStep(activeLessonSession.lessonId, activeLessonSession.stepId);
    }
  }, [activeLessonSession, scaleCompleted, progCompletedLoops, completeLessonStep]);

  const scaleStartOctave = scaleHand === 'right' ? 4 : 3;
  const scaleSteps = useMemo(
    () => buildScaleSequence(scaleRoot, scaleType, scaleStartOctave, scaleOctaves, scaleDescending),
    [scaleRoot, scaleType, scaleStartOctave, scaleOctaves, scaleDescending]
  );

  const scaleDef = SCALE_DEFINITIONS[scaleType];

  const builtChord = useMemo(
    () => buildChord(chordRoot, chordQuality, chordHand === 'right' ? 4 : 3, chordInversion),
    [chordRoot, chordQuality, chordHand, chordInversion]
  );

  const activeProgression = useMemo(
    () => CHORD_PROGRESSIONS.find((p) => p.id === progId) ?? CHORD_PROGRESSIONS[0],
    [progId]
  );

  const voiceLedResult = useMemo(
    () =>
      optimizeVoiceLeading(
        activeProgression.steps,
        chordRoot,
        chordHand === 'right' ? 4 : 3
      ),
    [activeProgression, chordRoot, chordHand]
  );

  const progressionChords = useMemo(() => {
    if (smoothVoiceLeading) {
      return voiceLedResult.steps;
    }
    return activeProgression.steps.map((step) => ({
      roman: step.roman,
      chord: buildChord(
        (chordRoot + step.rootOffset) % 12,
        step.quality,
        chordHand === 'right' ? 4 : 3,
        0
      ),
      commonToneMidis: [] as number[],
      semitoneMotion: 0,
      inversionLabel: 'Root',
    }));
  }, [smoothVoiceLeading, voiceLedResult, activeProgression, chordRoot, chordHand]);

  const selectedCircleKey = useMemo(() => getCircleKeyByRootPc(circleRootPc), [circleRootPc]);
  const circleDiatonicChords = useMemo<DiatonicChordInfo[]>(() => {
    const activePc = circleMode === 'major' ? selectedCircleKey.rootPc : selectedCircleKey.relativeMinorPc;
    return getDiatonicChords(activePc, circleMode, 4);
  }, [selectedCircleKey, circleMode]);

  // Reset scale drill when config changes
  useEffect(() => {
    setScaleStepIdx(0);
    setScaleCompleted(false);
    setScaleMistakes(0);
    scaleMistakesRef.current = 0;
    scaleStartMsRef.current = null;
  }, [scaleRoot, scaleType, scaleHand, scaleOctaves, scaleDescending]);

  useEffect(() => {
    if (scaleDrillActive && scaleStartMsRef.current === null) {
      scaleStartMsRef.current = Date.now();
    }
    if (!scaleDrillActive) {
      scaleStartMsRef.current = null;
    }
  }, [scaleDrillActive]);

  useEffect(() => {
    if (progDrillActive && progStartMsRef.current === null) {
      progStartMsRef.current = Date.now();
    }
    if (!progDrillActive) {
      progStartMsRef.current = null;
    }
  }, [progDrillActive]);

  // Clamp inversion when chord quality changes
  useEffect(() => {
    const maxInv = CHORD_DEFINITIONS[chordQuality].intervals.length - 1;
    if (chordInversion > maxInv) setChordInversion(0);
  }, [chordQuality, chordInversion]);

  // Sync PianoKeyboard hints & mic pitch context
  useEffect(() => {
    const hints = new Map<number, KeyboardKeyHint>();

    if (subTab === 'scales') {
      // Mark all scale notes with dots
      for (const s of scaleSteps) {
        if (!hints.has(s.midi)) {
          hints.set(s.midi, {
            scaleDot: true,
            isRoot: s.degree === 1,
            finger: !scaleDrillActive
              ? scaleHand === 'right'
                ? s.rhFinger
                : s.lhFinger
              : undefined,
            targetHand: !scaleDrillActive ? scaleHand : undefined,
          });
        }
      }

      if (scaleDrillActive && !scaleCompleted && scaleSteps[scaleStepIdx]) {
        const cur = scaleSteps[scaleStepIdx];
        hints.set(cur.midi, {
          targetHand: scaleHand,
          waiting: true,
          finger: scaleHand === 'right' ? cur.rhFinger : cur.lhFinger,
          scaleDot: true,
          isRoot: cur.degree === 1,
        });
        setPitchContextHint({
          preferredMode: 'mono',
          expectedMidis: [cur.midi],
        });
      } else {
        setPitchContextHint({ preferredMode: 'mono' });
      }
    } else if (subTab === 'circle') {
      const selectedDiatonic = circleDiatonicChords[activeDiatonicIdx] ?? circleDiatonicChords[0];
      if (selectedDiatonic) {
        selectedDiatonic.chord.midiNotes.forEach((m, idx) => {
          hints.set(m, {
            targetHand: 'right',
            finger: selectedDiatonic.chord.rhFingers[idx],
            isRoot: idx === 0,
            scaleDot: true,
          });
        });
        setPitchContextHint({
          preferredMode: 'poly',
          expectedMidis: selectedDiatonic.chord.midiNotes,
        });
      }
    } else {
      const activeStep = progDrillActive ? progressionChords[progStepIdx] : null;
      const targetChord = activeStep?.chord ?? builtChord;
      const commonSet = new Set(activeStep?.commonToneMidis ?? []);

      const fingers = chordHand === 'right' ? targetChord.rhFingers : targetChord.lhFingers;
      targetChord.midiNotes.forEach((m, idx) => {
        hints.set(m, {
          targetHand: chordHand,
          waiting: progDrillActive,
          finger: fingers[idx],
          isRoot: idx === 0 || commonSet.has(m),
          scaleDot: commonSet.has(m),
        });
      });

      setPitchContextHint({
        preferredMode: 'poly',
        expectedMidis: targetChord.midiNotes,
      });
    }

    if (wrongMidiFlash !== null) {
      hints.set(wrongMidiFlash, {
        ...(hints.get(wrongMidiFlash) ?? {}),
        feedback: 'wrong',
      });
    }

    setKeyHints(hints);
  }, [
    subTab,
    scaleSteps,
    scaleDrillActive,
    scaleStepIdx,
    scaleCompleted,
    scaleHand,
    builtChord,
    progDrillActive,
    progStepIdx,
    progressionChords,
    chordHand,
    circleDiatonicChords,
    activeDiatonicIdx,
    wrongMidiFlash,
    setKeyHints,
    setPitchContextHint,
  ]);

  useEffect(() => {
    return () => setKeyHints(new Map());
  }, [setKeyHints]);

  // Scale drill note listener
  const scaleIdxRef = useRef(scaleStepIdx);
  scaleIdxRef.current = scaleStepIdx;

  useEffect(() => {
    if (subTab !== 'scales' || !scaleDrillActive || scaleCompleted) return;
    return subscribeNoteEvents((ev) => {
      if (ev.type !== 'noteon') return;
      const target = scaleSteps[scaleIdxRef.current];
      if (!target) return;

      if (ev.midi === target.midi) {
        setScaleStreak((s) => s + 1);
        if (scaleIdxRef.current + 1 >= scaleSteps.length) {
          const mistakes = scaleMistakesRef.current;
          const totalAttempts = Math.max(1, scaleSteps.length + mistakes);
          const acc = Math.round((scaleSteps.length / totalAttempts) * 100);
          const durationSec = scaleStartMsRef.current
            ? Math.max(5, Math.round((Date.now() - scaleStartMsRef.current) / 1000))
            : Math.max(10, Math.round(scaleSteps.length * 1.2));
          scaleStartMsRef.current = null;
          setScaleCompleted(true);
          recordScaleMastery({
            rootPc: scaleRoot,
            scaleType,
            hand: scaleHand,
            mistakes,
            totalNotes: scaleSteps.length,
          });
          recordPracticeSession({
            mode: 'scales-chords',
            itemId: `${scaleRoot}:${scaleType}:${scaleHand}`,
            label: `${getScaleTitle(scaleRoot, scaleType)} (${scaleHand === 'right' ? 'RH' : 'LH'})`,
            durationSec,
            accuracy: acc,
          });
        } else {
          setScaleStepIdx((i) => i + 1);
        }
      } else {
        scaleMistakesRef.current += 1;
        setScaleMistakes((m) => m + 1);
        setScaleStreak(0);
        setWrongMidiFlash(ev.midi);
        window.setTimeout(() => setWrongMidiFlash(null), 350);
      }
    });
  }, [
    subTab,
    scaleDrillActive,
    scaleCompleted,
    scaleSteps,
    subscribeNoteEvents,
    scaleRoot,
    scaleType,
    scaleHand,
    recordScaleMastery,
    recordPracticeSession,
  ]);

  // Chord progression drill matcher (checks active pitch classes held together!)
  const progCooldownRef = useRef(0);
  useEffect(() => {
    if (subTab !== 'chords' || !progDrillActive) return;
    const now = performance.now();
    if (now < progCooldownRef.current) return;

    const currentTarget = progressionChords[progStepIdx]?.chord;
    if (!currentTarget) return;

    const activePcs = new Set(activeMidiList.map(midiToPitchClass));
    const requiredPcs = Array.from(new Set(currentTarget.midiNotes.map(midiToPitchClass)));
    const allPresent = requiredPcs.every((pc) => activePcs.has(pc));

    if (allPresent) {
      progCooldownRef.current = now + 550;
      if (progStepIdx + 1 >= progressionChords.length) {
        const durationSec = progStartMsRef.current
          ? Math.max(5, Math.round((Date.now() - progStartMsRef.current) / 1000))
          : 15;
        progStartMsRef.current = Date.now();
        setProgStepIdx(0);
        setProgCompletedLoops((c) => c + 1);
        recordChordProgMastery({
          rootPc: chordRoot,
          progressionId: activeProgression.id,
          hand: chordHand,
        });
        recordPracticeSession({
          mode: 'scales-chords',
          itemId: `${chordRoot}:${activeProgression.id}:${chordHand}`,
          label: `${pitchClassToName(chordRoot)} ${activeProgression.name} (${chordHand === 'right' ? 'RH' : 'LH'})`,
          durationSec,
          accuracy: 100,
        });
      } else {
        setProgStepIdx((i) => i + 1);
      }
    }
  }, [
    subTab,
    progDrillActive,
    activeMidiList,
    progressionChords,
    progStepIdx,
    chordRoot,
    activeProgression,
    chordHand,
    recordChordProgMastery,
    recordPracticeSession,
  ]);

  const currentScaleMastery = scalesChordsStats.scales[`${scaleRoot}:${scaleType}:${scaleHand}`];
  const currentProgMastery = scalesChordsStats.progressions[`${chordRoot}:${activeProgression.id}:${chordHand}`];

  const playScaleDemo = () => {
    scaleSteps.forEach((step, idx) => {
      window.setTimeout(() => {
        pianoSynth.playTimedNote(step.midi, 0.34, 0.72, true);
      }, idx * 240);
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0c1018] p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Header + Sub-Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold text-white">
              <Sparkles className="h-5 w-5 text-emerald-400" />
              Scales & Chords Studio
            </h1>
            <p className="text-xs text-slate-400">
              Master piano fingerings, chord voicings, inversions, and interactive play-through drills.
            </p>
          </div>

          <div className="flex flex-wrap rounded-xl border border-slate-800 bg-[#121723] p-1">
            <button
              onClick={() => setSubTab('scales')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${subTab === 'scales'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
                }`}
            >
              Scales &amp; Fingerings
            </button>
            <button
              onClick={() => setSubTab('chords')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${subTab === 'chords'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
                }`}
            >
              Chords &amp; Progressions
            </button>
            <button
              onClick={() => setSubTab('circle')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${subTab === 'circle'
                  ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/40'
                  : 'text-slate-400 hover:text-slate-200'
                }`}
            >
              <Compass className="h-3.5 w-3.5" />
              Circle of Fifths
            </button>
          </div>
        </div>

        {subTab === 'scales' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Controls Card */}
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-5">
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Root Note
                </label>
                <div className="grid grid-cols-6 gap-1.5">
                  {SHARP_NAMES.map((name, pc) => (
                    <button
                      key={name}
                      onClick={() => setScaleRoot(pc)}
                      className={`rounded-lg py-1.5 font-mono text-xs font-semibold transition-colors ${scaleRoot === pc
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[#0b0e14] text-slate-300 hover:bg-slate-800'
                        }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Scale Type
                </label>
                <select
                  value={scaleType}
                  onChange={(e) => setScaleType(e.target.value as ScaleType)}
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] px-3 py-2 text-xs font-medium text-white outline-none focus:border-emerald-500"
                >
                  {Object.values(SCALE_DEFINITIONS).map((s) => (
                    <option key={s.type} value={s.type}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Hand & Fingering</label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0b0e14] p-1 text-xs">
                    {(['left', 'right'] as const).map((h) => (
                      <button
                        key={h}
                        onClick={() => setScaleHand(h)}
                        className={`rounded-md py-1 font-medium capitalize ${scaleHand === h
                            ? h === 'left'
                              ? 'bg-indigo-500/25 text-indigo-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                            : 'text-slate-400'
                          }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Range</label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0b0e14] p-1 text-xs">
                    {([1, 2] as const).map((o) => (
                      <button
                        key={o}
                        onClick={() => setScaleOctaves(o)}
                        className={`rounded-md py-1 font-medium ${scaleOctaves === o
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'text-slate-400'
                          }`}
                      >
                        {o} Oct
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-[#0b0e14] px-3 py-2 text-xs text-slate-300">
                <span>Include Descending Return</span>
                <input
                  type="checkbox"
                  checked={scaleDescending}
                  onChange={(e) => setScaleDescending(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
            </div>

            {/* Interactive Scale Stage */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white">
                      {getScaleTitle(scaleRoot, scaleType)}
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">{scaleDef.description}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-2 rounded-lg bg-[#0b0e14] px-2.5 py-1 font-mono text-[11px] text-emerald-300">
                        Formula: {scaleDef.formula}
                      </div>
                      {currentScaleMastery && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {currentScaleMastery.completions} run{currentScaleMastery.completions === 1 ? '' : 's'} · Best {currentScaleMastery.bestAccuracy}%
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={playScaleDemo}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                      Hear Demo
                    </button>
                    <button
                      onClick={() => {
                        setScaleStepIdx(0);
                        setScaleCompleted(false);
                        setScaleMistakes(0);
                        setScaleDrillActive((a) => !a);
                      }}
                      className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${scaleDrillActive
                          ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        }`}
                    >
                      <Play className="h-3.5 w-3.5" />
                      {scaleDrillActive ? 'Stop Drill' : 'Play-Through Drill'}
                    </button>
                  </div>
                </div>

                {/* Note Sequence Chips */}
                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                    <span>
                      {scaleDrillActive
                        ? 'Play the highlighted amber note on your digital piano:'
                        : 'Scale Notes & Recommended Fingerings:'}
                    </span>
                    {scaleDrillActive && (
                      <span className="flex items-center gap-3 font-mono text-[11px]">
                        <span className="flex items-center gap-1 text-amber-300">
                          <Flame className="h-3.5 w-3.5" /> {scaleStreak}
                        </span>
                        <span className="text-slate-400">
                          Step {Math.min(scaleStepIdx + 1, scaleSteps.length)}/{scaleSteps.length}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {scaleSteps.map((step, idx) => {
                      const done = scaleDrillActive && (scaleCompleted || idx < scaleStepIdx);
                      const current = scaleDrillActive && !scaleCompleted && idx === scaleStepIdx;
                      const finger = scaleHand === 'right' ? step.rhFinger : step.lhFinger;
                      return (
                        <div
                          key={`${step.midi}-${idx}`}
                          className={`flex min-w-[46px] flex-col items-center rounded-xl border px-2 py-2 transition-all ${current
                              ? 'scale-105 border-amber-400 bg-amber-500/20 text-amber-200 shadow-lg shadow-amber-500/15'
                              : done
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                : 'border-slate-800 bg-[#0b0e14] text-slate-300'
                            }`}
                        >
                          <span className="font-mono text-xs font-bold">{step.noteName}</span>
                          <span
                            className={`mt-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold ${scaleHand === 'left'
                                ? 'bg-indigo-500/30 text-indigo-200'
                                : 'bg-emerald-500/25 text-emerald-200'
                              }`}
                          >
                            {finger}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {scaleCompleted && (
                <div className="mt-5 flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                    <div>
                      <div className="text-xs font-bold text-emerald-200">
                        Scale Complete! ({scaleMistakes} mistake{scaleMistakes === 1 ? '' : 's'})
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Great finger control — try the opposite hand or a new key!
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setScaleStepIdx(0);
                      setScaleMistakes(0);
                      setScaleCompleted(false);
                    }}
                    className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Repeat
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === 'chords' && (
          /* CHORDS & PROGRESSIONS SUB-TAB */
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Chord Builder Controls */}
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-5">
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Key / Root Note
                </label>
                <div className="grid grid-cols-6 gap-1.5">
                  {SHARP_NAMES.map((name, pc) => (
                    <button
                      key={name}
                      onClick={() => setChordRoot(pc)}
                      className={`rounded-lg py-1.5 font-mono text-xs font-semibold transition-colors ${chordRoot === pc
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[#0b0e14] text-slate-300 hover:bg-slate-800'
                        }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Chord Quality (Explorer)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {Object.values(CHORD_DEFINITIONS).map((def) => (
                    <button
                      key={def.quality}
                      onClick={() => {
                        setProgDrillActive(false);
                        setChordQuality(def.quality);
                      }}
                      className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${!progDrillActive && chordQuality === def.quality
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                          : 'bg-[#0b0e14] text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      {def.symbol || 'Maj'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Inversion</label>
                  <div className="flex gap-1 rounded-lg bg-[#0b0e14] p-1 text-[11px]">
                    {['Root', '1st', '2nd', '3rd']
                      .slice(0, CHORD_DEFINITIONS[chordQuality].intervals.length)
                      .map((label, inv) => (
                        <button
                          key={label}
                          onClick={() => {
                            setProgDrillActive(false);
                            setChordInversion(inv);
                          }}
                          className={`flex-1 rounded-md py-1 font-medium ${chordInversion === inv
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'text-slate-400'
                            }`}
                        >
                          {label}
                        </button>
                      ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Hand</label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0b0e14] p-1 text-[11px]">
                    {(['left', 'right'] as const).map((h) => (
                      <button
                        key={h}
                        onClick={() => setChordHand(h)}
                        className={`rounded-md py-1 font-medium capitalize ${chordHand === h
                            ? h === 'left'
                              ? 'bg-indigo-500/25 text-indigo-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                            : 'text-slate-400'
                          }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Chord Stage + Progression Drill */}
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-7">
              {/* Active Chord Info */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-3xl font-bold text-white">
                      {progDrillActive
                        ? progressionChords[progStepIdx]?.chord.symbol
                        : builtChord.symbol}
                    </span>
                    <span className="text-xs font-medium text-emerald-300">
                      {progDrillActive
                        ? progressionChords[progStepIdx]?.chord.fullName
                        : builtChord.fullName}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {(progDrillActive
                      ? progressionChords[progStepIdx]?.chord.definition.character
                      : builtChord.definition.character) ?? ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded bg-[#0b0e14] px-2 py-0.5 font-mono text-slate-300">
                      Intervals:{' '}
                      {progDrillActive
                        ? progressionChords[progStepIdx]?.chord.definition.formula
                        : builtChord.definition.formula}
                    </span>
                    <span className="rounded bg-[#0b0e14] px-2 py-0.5 font-mono text-amber-300">
                      Notes:{' '}
                      {(progDrillActive
                        ? progressionChords[progStepIdx]?.chord.midiNotes
                        : builtChord.midiNotes
                      )
                        ?.map((m) => pitchClassToName(midiToPitchClass(m)))
                        .join(' – ')}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      const target = progDrillActive
                        ? progressionChords[progStepIdx]?.chord
                        : builtChord;
                      if (target) pianoSynth.playChord(target.midiNotes, 0, 1.2, true);
                    }}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    Block
                  </button>
                  <button
                    onClick={() => {
                      const target = progDrillActive
                        ? progressionChords[progStepIdx]?.chord
                        : builtChord;
                      if (target) pianoSynth.playChord(target.midiNotes, 95, 1.3, true);
                    }}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Music className="h-3.5 w-3.5 text-indigo-400" />
                    Arpeggio
                  </button>
                </div>
              </div>

              {/* Chord Progression Practice Drill */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <span>Chord Progression Play-Through ({pitchClassToName(chordRoot)} Major)</span>
                      {currentProgMastery && (
                        <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold normal-case text-emerald-300">
                          {currentProgMastery.completedLoops} mastered loop{currentProgMastery.completedLoops === 1 ? '' : 's'}
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Hold all notes of each chord on your digital piano to advance.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSmoothVoiceLeading((v) => !v)}
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${smoothVoiceLeading
                          ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200'
                          : 'border-slate-700 bg-[#0b0e14] text-slate-400 hover:text-slate-200'
                        }`}
                      title="Automatically choose minimal-motion chord inversions and highlight common tones"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Voice Leading
                    </button>

                    <select
                      value={progId}
                      onChange={(e) => {
                        setProgId(e.target.value);
                        setProgStepIdx(0);
                      }}
                      className="rounded-lg border border-slate-700 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                    >
                      {CHORD_PROGRESSIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={() => {
                        setProgStepIdx(0);
                        setProgDrillActive((a) => !a);
                      }}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${progDrillActive
                          ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        }`}
                    >
                      {progDrillActive ? 'Stop Drill' : 'Start Drill'}
                    </button>
                  </div>
                </div>

                {smoothVoiceLeading &&
                  voiceLedResult.rootPositionMotion > voiceLedResult.totalSemitoneMotion && (
                    <div className="mb-3 flex items-center justify-between rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-3 py-1.5 text-[11px] text-indigo-200">
                      <span>
                        Smooth voice leading keeps your hand centered around Middle C by using compact inversions.
                      </span>
                      <span className="shrink-0 font-mono font-bold text-emerald-300">
                        −{voiceLedResult.rootPositionMotion - voiceLedResult.totalSemitoneMotion} semitones hand motion
                      </span>
                    </div>
                  )}

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {progressionChords.map((item, idx) => {
                    const isCurrent = progDrillActive && idx === progStepIdx;
                    const isDone = progDrillActive && idx < progStepIdx;
                    return (
                      <button
                        key={`${item.roman}-${idx}`}
                        type="button"
                        onClick={() => {
                          setProgStepIdx(idx);
                          pianoSynth.playChord(item.chord.midiNotes, 40, 1.0, true);
                        }}
                        className={`rounded-xl border p-3 text-left transition-all ${isCurrent
                            ? 'border-amber-400 bg-amber-500/15 shadow-lg shadow-amber-500/10'
                            : isDone
                              ? 'border-emerald-500/40 bg-emerald-500/10'
                              : 'border-slate-800 bg-[#0b0e14] hover:border-slate-700'
                          }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-400">
                          <span>{item.roman}</span>
                          {smoothVoiceLeading && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-indigo-300">
                              {item.inversionLabel}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-bold text-white">
                          {item.chord.symbol}
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-slate-400">
                          {item.chord.midiNotes
                            .map((m) => pitchClassToName(midiToPitchClass(m)))
                            .join(' · ')}
                        </div>
                        {smoothVoiceLeading && item.commonToneMidis.length > 0 && (
                          <div className="mt-1.5 text-[10px] font-medium text-amber-300">
                            Hold: {formatCommonTones(item.commonToneMidis)}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {progCompletedLoops > 0 && (
                  <div className="mt-3 text-xs font-medium text-emerald-300">
                    Completed loops: <span className="font-mono font-bold">{progCompletedLoops}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === 'circle' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Interactive SVG Circle of Fifths Wheel */}
            <div className="flex flex-col items-center justify-between rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-5">
              <div className="mb-2 flex w-full items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Interactive Circle of Fifths</h2>
                  <p className="text-[11px] text-slate-400">
                    Click any outer Major or inner Minor key to hear &amp; explore its harmony.
                  </p>
                </div>
                <div className="flex rounded-lg border border-slate-800 bg-[#0b0e14] p-0.5 text-[10px]">
                  {(['major', 'minor'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setCircleMode(m);
                        setActiveDiatonicIdx(0);
                      }}
                      className={`rounded-md px-2 py-1 font-semibold capitalize ${circleMode === m
                          ? 'bg-indigo-500/25 text-indigo-200'
                          : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <svg
                viewBox="0 0 320 320"
                className="my-2 h-72 w-72 select-none"
                role="img"
                aria-label="Interactive Circle of Fifths"
              >
                <circle cx="160" cy="160" r="144" fill="#0b0e14" stroke="#1e293b" strokeWidth="1.5" />
                <circle cx="160" cy="160" r="92" fill="#0e131e" stroke="#1e293b" strokeWidth="1.2" />
                <circle cx="160" cy="160" r="46" fill="#131823" stroke="#334155" strokeWidth="1.2" />

                {CIRCLE_OF_FIFTHS.map((k) => {
                  const angleRad = ((k.index * 30 - 90) * Math.PI) / 180;
                  const majorX = 160 + Math.cos(angleRad) * 118;
                  const majorY = 160 + Math.sin(angleRad) * 118;
                  const minorX = 160 + Math.cos(angleRad) * 69;
                  const minorY = 160 + Math.sin(angleRad) * 69;
                  const isSelected = k.rootPc === selectedCircleKey.rootPc;

                  return (
                    <g key={k.index}>
                      {/* Outer Major Node */}
                      <g
                        className="cursor-pointer"
                        onClick={() => {
                          setCircleRootPc(k.rootPc);
                          setCircleMode('major');
                          setActiveDiatonicIdx(0);
                          const tonic = buildChord(k.rootPc, 'maj', 4, 0);
                          pianoSynth.playChord(tonic.midiNotes, 35, 1.0, true);
                        }}
                      >
                        <circle
                          cx={majorX}
                          cy={majorY}
                          r={isSelected && circleMode === 'major' ? 22 : 19}
                          fill={isSelected && circleMode === 'major' ? '#10b981' : isSelected ? '#1e293b' : '#131823'}
                          stroke={isSelected ? '#34d399' : '#334155'}
                          strokeWidth={isSelected ? 2 : 1.2}
                        />
                        <text
                          x={majorX}
                          y={majorY + 4}
                          textAnchor="middle"
                          fill={isSelected && circleMode === 'major' ? '#020617' : '#f1f5f9'}
                          fontSize={k.majorLabel.length > 3 ? 9 : 12}
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="700"
                        >
                          {k.majorLabel}
                        </text>
                      </g>

                      {/* Inner Relative Minor Node */}
                      <g
                        className="cursor-pointer"
                        onClick={() => {
                          setCircleRootPc(k.rootPc);
                          setCircleMode('minor');
                          setActiveDiatonicIdx(0);
                          const tonic = buildChord(k.relativeMinorPc, 'min', 4, 0);
                          pianoSynth.playChord(tonic.midiNotes, 35, 1.0, true);
                        }}
                      >
                        <circle
                          cx={minorX}
                          cy={minorY}
                          r={isSelected && circleMode === 'minor' ? 16 : 13.5}
                          fill={isSelected && circleMode === 'minor' ? '#818cf8' : '#0b0e14'}
                          stroke={isSelected ? '#a5b4fc' : '#334155'}
                          strokeWidth={isSelected ? 1.8 : 1}
                        />
                        <text
                          x={minorX}
                          y={minorY + 3.5}
                          textAnchor="middle"
                          fill={isSelected && circleMode === 'minor' ? '#020617' : '#94a3b8'}
                          fontSize={k.relativeMinorLabel.length > 4 ? 7.5 : 9.5}
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="600"
                        >
                          {k.relativeMinorLabel.split(' ')[0]}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* Center Key Signature Readout */}
                <text
                  x="160"
                  y="156"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="16"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="800"
                >
                  {circleMode === 'major'
                    ? selectedCircleKey.majorLabel.split(' ')[0]
                    : selectedCircleKey.relativeMinorLabel.split(' ')[0]}
                </text>
                <text
                  x="160"
                  y="174"
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {selectedCircleKey.accidentalLabel}
                </text>
              </svg>

              <p className="text-center text-[11px] text-slate-400">
                {getKeyRelationshipSummary(selectedCircleKey)}
              </p>
            </div>

            {/* Key Signature + 7 Diatonic Chords Explorer */}
            <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white">
                      {circleMode === 'major'
                        ? `${selectedCircleKey.majorLabel} Major`
                        : `${selectedCircleKey.relativeMinorLabel} (Natural Minor)`}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Key Signature: <strong className="text-slate-200">{selectedCircleKey.accidentalLabel}</strong>
                      {selectedCircleKey.accidentalNotes.length > 0
                        ? ` (${selectedCircleKey.accidentalNotes.join(', ')})`
                        : ' (All natural white keys)'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setScaleRoot(
                          circleMode === 'major'
                            ? selectedCircleKey.rootPc
                            : selectedCircleKey.relativeMinorPc
                        );
                        setScaleType(circleMode === 'major' ? 'major' : 'natural_minor');
                        setSubTab('scales');
                      }}
                      className="rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      Practice Scale →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChordRoot(selectedCircleKey.rootPc);
                        setSubTab('chords');
                      }}
                      className="rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
                    >
                      Drill Progressions →
                    </button>
                  </div>
                </div>

                {/* Staff Preview of Selected Diatonic Chord */}
                <div className="mt-4 rounded-xl border border-slate-800 bg-[#0b0e14] p-2">
                  <GrandStaffSvg
                    mode="treble"
                    keySignature={selectedCircleKey.staffKeySigId ?? 'C'}
                    notes={[]}
                    liveStackMidis={circleDiatonicChords[activeDiatonicIdx]?.chord.midiNotes ?? []}
                    compact
                  />
                </div>

                {/* 7 Diatonic Chords Grid color-coded by Harmonic Function */}
                <div className="mt-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      7 Diatonic Chords in This Key (Click to Hear)
                    </span>
                    <div className="flex items-center gap-3 text-[10px]">
                      <span className="flex items-center gap-1 text-emerald-300">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" /> Tonic
                      </span>
                      <span className="flex items-center gap-1 text-sky-300">
                        <span className="h-2 w-2 rounded-full bg-sky-400" /> Subdominant
                      </span>
                      <span className="flex items-center gap-1 text-amber-300">
                        <span className="h-2 w-2 rounded-full bg-amber-400" /> Dominant
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                    {circleDiatonicChords.map((dc, idx) => {
                      const active = idx === activeDiatonicIdx;
                      const fnRing =
                        dc.harmonicFunction === 'tonic'
                          ? active
                            ? 'border-emerald-400 bg-emerald-500/20'
                            : 'border-emerald-500/25 bg-[#0b0e14] hover:border-emerald-400/50'
                          : dc.harmonicFunction === 'subdominant'
                            ? active
                              ? 'border-sky-400 bg-sky-500/20'
                              : 'border-sky-500/25 bg-[#0b0e14] hover:border-sky-400/50'
                            : active
                              ? 'border-amber-400 bg-amber-500/20'
                              : 'border-amber-500/25 bg-[#0b0e14] hover:border-amber-400/50';
                      return (
                        <button
                          key={`${dc.roman}-${dc.degree}`}
                          type="button"
                          onClick={() => {
                            setActiveDiatonicIdx(idx);
                            pianoSynth.playChord(dc.chord.midiNotes, 30, 1.1, true);
                          }}
                          className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition-all ${fnRing}`}
                        >
                          <span className="text-[10px] font-bold text-slate-400">{dc.roman}</span>
                          <span className="mt-0.5 font-mono text-sm font-bold text-white">
                            {dc.chord.symbol}
                          </span>
                          <span className="mt-1 font-mono text-[9px] text-slate-400">
                            {dc.chord.midiNotes
                              .map((m) => pitchClassToName(midiToPitchClass(m), selectedCircleKey.preferFlats))
                              .join(' ')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
