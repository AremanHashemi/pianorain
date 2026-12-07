import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Ear,
  Flame,
  Lightbulb,
  Piano,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { pianoSynth } from '../../audio/pianoSynth';
import { computeSrsQuality } from '../../learning/srsEngine';
import {
  doesPlayedChordMatch,
  generateEarQuestion,
  type EarDrillKind,
  type EarQuestion,
  type EarTier,
} from '../../music/earTraining';
import { midiToNoteName } from '../../music/notes';
import { usePiano, type KeyboardKeyHint } from '../../store/PianoContext';
import { GrandStaffSvg } from '../sight-reading/GrandStaffSvg';

const DRILL_TABS: Array<{ id: EarDrillKind; label: string; tagline: string }> = [
  { id: 'interval', label: 'Intervals', tagline: 'Hear distance between two notes' },
  { id: 'chord-quality', label: 'Chord Color', tagline: 'Distinguish major, minor, 7ths & more' },
  { id: 'melodic-echo', label: 'Melodic Echo', tagline: 'Play short melodies back by ear' },
  { id: 'scale-degree', label: 'Scale Degrees', tagline: 'Feel functional Do–Ti gravity in key' },
];

export const EarTrainingMode: React.FC = () => {
  const {
    activeMidiList,
    subscribeNoteEvents,
    setKeyHints,
    setPitchContextHint,
    earTrainingStats,
    recordEarTrainingAttempt,
    reviewSrsItem,
    recordPracticeSession,
    gateMicForAudioPrompt,
    micRunning,
  } = usePiano();

  const [drillKind, setDrillKind] = useState<EarDrillKind>('interval');
  const [tier, setTier] = useState<EarTier>(1);
  const [answerInputMode, setAnswerInputMode] = useState<'piano' | 'choice'>('choice');
  const [playbackStyle, setPlaybackStyle] = useState<'melodic' | 'harmonic'>('melodic');
  const [question, setQuestion] = useState<EarQuestion>(() => generateEarQuestion('interval', 1));
  const [isPlayingPrompt, setIsPlayingPrompt] = useState(false);

  // Answer state
  const [result, setResult] = useState<{
    correct: boolean;
    chosenLabel: string;
  } | null>(null);
  const [echoStepIdx, setEchoStepIdx] = useState(0);
  const [echoMistakeFlash, setEchoMistakeFlash] = useState<number | null>(null);

  // Session counters
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  const promptTimersRef = useRef<number[]>([]);
  const promptStartedAtRef = useRef<number>(Date.now());
  const sessionStartRef = useRef<number>(Date.now());
  const sessionHitsRef = useRef(0);
  const sessionMissesRef = useRef(0);

  const effectiveInputMode: 'piano' | 'choice' =
    drillKind === 'melodic-echo' ? 'piano' : answerInputMode;

  const clearPromptTimers = useCallback(() => {
    promptTimersRef.current.forEach((id) => window.clearTimeout(id));
    promptTimersRef.current = [];
  }, []);

  const playQuestionAudio = useCallback(
    (q: EarQuestion, style: 'melodic' | 'harmonic') => {
      clearPromptTimers();
      pianoSynth.stopAll();
      setIsPlayingPrompt(true);

      let cursorMs = 60;
      const schedule = (fn: () => void, delayMs: number) => {
        const id = window.setTimeout(fn, delayMs);
        promptTimersRef.current.push(id);
      };

      // Optional tonic cadence context (for scale-degree and melodic-echo)
      if (q.contextChords && q.contextChords.length > 0) {
        for (const chord of q.contextChords) {
          const start = cursorMs;
          schedule(() => {
            for (const m of chord) {
              pianoSynth.playTimedNote(m, 0.48, 0.58, true);
            }
          }, start);
          cursorMs += 520;
        }
        cursorMs += 260;
      }

      if (q.kind === 'chord-quality') {
        if (style === 'harmonic') {
          const start = cursorMs;
          schedule(() => {
            for (const m of q.promptMidis) {
              pianoSynth.playTimedNote(m, 1.15, 0.78, true);
            }
          }, start);
          cursorMs += 1150;
        } else {
          q.promptMidis.forEach((m, idx) => {
            const start = cursorMs + idx * 240;
            schedule(() => {
              pianoSynth.playTimedNote(m, 0.9, 0.78, true);
            }, start);
          });
          cursorMs += q.promptMidis.length * 240 + 650;
        }
      } else if (q.kind === 'interval' && style === 'harmonic') {
        const start = cursorMs;
        schedule(() => {
          for (const m of q.promptMidis) {
            pianoSynth.playTimedNote(m, 1.1, 0.8, true);
          }
        }, start);
        cursorMs += 1100;
      } else {
        const stepGap = q.kind === 'melodic-echo' ? 480 : 620;
        q.promptMidis.forEach((m, idx) => {
          const start = cursorMs + idx * stepGap;
          schedule(() => {
            pianoSynth.playTimedNote(m, 0.58, 0.82, true);
          }, start);
        });
        cursorMs += q.promptMidis.length * stepGap + 450;
      }

      gateMicForAudioPrompt(cursorMs);

      schedule(() => {
        setIsPlayingPrompt(false);
        promptStartedAtRef.current = Date.now();
      }, cursorMs);
    },
    [clearPromptTimers, gateMicForAudioPrompt]
  );

  const dealNewQuestion = useCallback(
    (nextKind: EarDrillKind, nextTier: EarTier, autoPlay = true) => {
      const q = generateEarQuestion(nextKind, nextTier);
      setQuestion(q);
      setResult(null);
      setEchoStepIdx(0);
      setEchoMistakeFlash(null);
      promptStartedAtRef.current = Date.now();
      if (autoPlay) {
        playQuestionAudio(q, playbackStyle);
      }
    },
    [playQuestionAudio, playbackStyle]
  );

  // Clean up audio & record session summary on unmount
  useEffect(() => {
    return () => {
      clearPromptTimers();
      pianoSynth.stopAll();
      setKeyHints(new Map());
      const total = sessionHitsRef.current + sessionMissesRef.current;
      if (total >= 3) {
        const acc = Math.round((sessionHitsRef.current / total) * 100);
        const durSec = Math.max(10, Math.round((Date.now() - sessionStartRef.current) / 1000));
        recordPracticeSession({
          mode: 'ear-training',
          itemId: drillKind,
          label: `Ear Training (${total} prompts)`,
          durationSec: durSec,
          accuracy: acc,
        });
      }
    };
  }, [clearPromptTimers, setKeyHints, recordPracticeSession, drillKind]);

  // Configure mic pitch detection & keyboard hints
  useEffect(() => {
    const hints = new Map<number, KeyboardKeyHint>();
    if (result) {
      // Reveal all prompt notes on keyboard after answering
      for (const m of question.promptMidis) {
        hints.set(m, {
          targetHand: m >= 60 ? 'right' : 'left',
          feedback: result.correct ? 'correct' : undefined,
          waiting: !result.correct,
        });
      }
    } else if (effectiveInputMode === 'piano' && question.anchorMidi !== undefined) {
      // Show anchor note in Play-on-Piano mode so learner has a starting reference
      hints.set(question.anchorMidi, {
        isRoot: true,
        scaleDot: true,
        targetHand: 'right',
      });
    }
    if (echoMistakeFlash !== null) {
      hints.set(echoMistakeFlash, { feedback: 'wrong' });
    }
    setKeyHints(hints);

    setPitchContextHint({
      preferredMode: question.expectSimultaneous ? 'poly' : 'mono',
      expectedMidis: question.expectedPlayMidis,
    });
  }, [
    question,
    result,
    effectiveInputMode,
    echoMistakeFlash,
    setKeyHints,
    setPitchContextHint,
  ]);

  const finalizeAttempt = useCallback(
    (correct: boolean, chosenLabel: string) => {
      const reactionMs = Math.max(250, Date.now() - promptStartedAtRef.current);
      setResult({ correct, chosenLabel });

      if (correct) {
        sessionHitsRef.current += 1;
        setHits((h) => h + 1);
        setStreak((s) => {
          const next = s + 1;
          setBestStreak((b) => Math.max(b, next));
          return next;
        });
      } else {
        sessionMissesRef.current += 1;
        setMisses((m) => m + 1);
        setStreak(0);
      }

      recordEarTrainingAttempt(question.srsKey, correct);
      reviewSrsItem({
        id: question.srsKey,
        kind: 'ear-training',
        label: question.title,
        quality: computeSrsQuality(correct, reactionMs),
        reactionMs,
      });
    },
    [question, recordEarTrainingAttempt, reviewSrsItem]
  );

  // Handle Multiple-Choice tap
  const handleSelectChoice = (choiceId: string) => {
    if (result) return;
    const choice = question.choices.find((c) => c.id === choiceId);
    const isCorrect = choiceId === question.correctChoiceId;
    finalizeAttempt(isCorrect, choice?.label ?? choiceId);
  };

  // Handle Live Piano Input (Intervals, Scale Degrees, Melodic Echo)
  const questionRef = useRef(question);
  const resultRef = useRef(result);
  const echoIdxRef = useRef(echoStepIdx);
  const isPlayingPromptRef = useRef(isPlayingPrompt);
  questionRef.current = question;
  resultRef.current = result;
  echoIdxRef.current = echoStepIdx;
  isPlayingPromptRef.current = isPlayingPrompt;

  useEffect(() => {
    if (effectiveInputMode !== 'piano') return;
    return subscribeNoteEvents((ev) => {
      if (ev.type !== 'noteon') return;
      if (resultRef.current || isPlayingPromptRef.current) return;

      const q = questionRef.current;
      if (q.expectSimultaneous) return; // handled by activeMidiList effect below

      if (q.kind === 'melodic-echo') {
        const expectedMidi = q.expectedPlayMidis[echoIdxRef.current];
        if (ev.midi === expectedMidi) {
          setEchoMistakeFlash(null);
          const nextIdx = echoIdxRef.current + 1;
          setEchoStepIdx(nextIdx);
          if (nextIdx >= q.expectedPlayMidis.length) {
            finalizeAttempt(true, 'Played melody back accurately');
          }
        } else {
          setEchoMistakeFlash(ev.midi);
          window.setTimeout(() => setEchoMistakeFlash(null), 500);
          finalizeAttempt(false, `Played ${midiToNoteName(ev.midi)} instead of ${midiToNoteName(expectedMidi)}`);
        }
      } else {
        // Single-target play-back (interval 2nd note or scale degree)
        const target = q.expectedPlayMidis[0];
        // Ignore re-pressing the anchor note in interval mode so user can feel the root first
        if (q.kind === 'interval' && ev.midi === q.anchorMidi && ev.midi !== target) {
          return;
        }
        const ok = ev.midi === target;
        finalizeAttempt(ok, midiToNoteName(ev.midi));
      }
    });
  }, [effectiveInputMode, subscribeNoteEvents, finalizeAttempt]);

  // Handle simultaneous chord play-back on piano
  useEffect(() => {
    if (effectiveInputMode !== 'piano' || !question.expectSimultaneous || result || isPlayingPrompt) {
      return;
    }
    if (activeMidiList.length >= question.expectedPlayMidis.length) {
      if (doesPlayedChordMatch(activeMidiList, question.expectedPlayMidis)) {
        finalizeAttempt(true, 'Matched chord by ear');
      }
    }
  }, [activeMidiList, effectiveInputMode, question, result, isPlayingPrompt, finalizeAttempt]);

  const totalAttempts = hits + misses;
  const accuracy = totalAttempts > 0 ? Math.round((hits / totalAttempts) * 100) : 100;

  const focusItems = useMemo(() => {
    return Object.entries(earTrainingStats)
      .map(([key, stat]) => {
        const total = stat.hits + stat.misses;
        const acc = total > 0 ? Math.round((stat.hits / total) * 100) : 100;
        const cleanLabel = key
          .replace(/^ear:interval:/, 'Interval ')
          .replace(/^ear:chord:/, 'Chord: ')
          .replace(/^ear:degree:/, 'Scale Degree ')
          .replace(/^ear:echo:/, 'Melodic Echo ');
        return { key, label: cleanLabel, acc, total };
      })
      .filter((x) => x.total >= 1)
      .sort((a, b) => a.acc - b.acc)
      .slice(0, 5);
  }, [earTrainingStats]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0c1018] p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold text-white">
              <Ear className="h-5 w-5 text-emerald-400" />
              Ear Training &amp; Audiation Studio
            </h1>
            <p className="text-xs text-slate-400">
              Train your inner ear — connect intervals, chord colors, and melodies directly to your piano keyboard.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <div className="rounded-xl border border-slate-800 bg-[#131823] px-3 py-1.5 font-mono">
              <span className="text-slate-400">Accuracy: </span>
              <span className="font-bold text-emerald-300">{accuracy}%</span>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#131823] px-3 py-1.5 font-mono">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-bold text-amber-300">{streak}</span>
              {bestStreak > 0 && <span className="text-[10px] text-slate-500">(best {bestStreak})</span>}
            </div>
          </div>
        </div>

        {/* Drill Selector & Controls Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#131823] p-3">
          <div className="flex flex-wrap gap-1.5">
            {DRILL_TABS.map((tab) => {
              const active = drillKind === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setDrillKind(tab.id);
                    dealNewQuestion(tab.id, tier, true);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'bg-[#0b0e14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {/* Tier Pills */}
            <div className="flex items-center rounded-lg border border-slate-800 bg-[#0b0e14] p-0.5">
              {([1, 2, 3] as EarTier[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTier(t);
                    dealNewQuestion(drillKind, t, true);
                  }}
                  className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                    tier === t ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Tier {t}
                </button>
              ))}
            </div>

            {/* Melodic / Harmonic toggle for Intervals & Chords */}
            {(drillKind === 'interval' || drillKind === 'chord-quality') && (
              <div className="flex items-center rounded-lg border border-slate-800 bg-[#0b0e14] p-0.5">
                {(['melodic', 'harmonic'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPlaybackStyle(st)}
                    className={`rounded-md px-2 py-1 font-medium capitalize transition-colors ${
                      playbackStyle === st
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}

            {/* Piano Play-Back vs Multiple Choice toggle */}
            {drillKind !== 'melodic-echo' && (
              <div className="flex items-center rounded-lg border border-slate-800 bg-[#0b0e14] p-0.5">
                <button
                  type="button"
                  onClick={() => setAnswerInputMode('choice')}
                  className={`rounded-md px-2 py-1 font-medium transition-colors ${
                    answerInputMode === 'choice'
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Tap Answer
                </button>
                <button
                  type="button"
                  onClick={() => setAnswerInputMode('piano')}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                    answerInputMode === 'piano'
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Piano className="h-3 w-3" />
                  Play on Piano
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Main Workspace: Prompt & Interaction (Left) + Visual Staff Reveal & Mastery (Right) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-8">
            <div>
              {/* Prompt Header & Audio Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
                    {question.title}
                  </span>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {effectiveInputMode === 'piano'
                      ? drillKind === 'melodic-echo'
                        ? 'Listen to the tonic chord + melody, then echo each note on your piano.'
                        : question.expectSimultaneous
                          ? `Listen carefully, then play the full chord starting on ${midiToNoteName(question.anchorMidi ?? 60)} on your piano.`
                          : `Anchor note ${midiToNoteName(question.anchorMidi ?? 60)} is marked below — play the target note by ear!`
                      : 'Listen to the sound and choose the matching theory label.'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playQuestionAudio(question, playbackStyle)}
                    className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                      isPlayingPrompt
                        ? 'bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20'
                        : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    }`}
                  >
                    <Volume2 className={`h-4 w-4 ${isPlayingPrompt ? 'animate-pulse' : ''}`} />
                    {isPlayingPrompt ? 'Listening…' : 'Replay Prompt'}
                  </button>
                  <button
                    type="button"
                    onClick={() => dealNewQuestion(drillKind, tier, true)}
                    className="rounded-xl border border-slate-700 bg-slate-800/70 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
                    title="Skip to a new prompt"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {micRunning && isPlayingPrompt && (
                <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                  Mic intake paused while prompt plays — ready for your piano response as soon as the sound finishes.
                </div>
              )}

              {/* Interaction Area */}
              <div className="mt-5">
                {effectiveInputMode === 'choice' ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                    {question.choices.map((c) => {
                      const isCorrectChoice = c.id === question.correctChoiceId;
                      const showCorrect = result && isCorrectChoice;
                      const showWrong = result && !result.correct && result.chosenLabel === c.label;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={Boolean(result)}
                          onClick={() => handleSelectChoice(c.id)}
                          className={`flex flex-col items-center justify-center rounded-xl border px-3 py-3 text-center transition-all ${
                            showCorrect
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-sm'
                              : showWrong
                                ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                                : 'border-slate-800 bg-[#0b0e14] text-slate-200 hover:border-emerald-500/50 hover:bg-slate-900 disabled:opacity-60'
                          }`}
                        >
                          <span className="font-mono text-sm font-bold">{c.label}</span>
                          {c.sublabel && (
                            <span className="mt-0.5 text-[10px] text-slate-400">{c.sublabel}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-5 text-center">
                    {drillKind === 'melodic-echo' ? (
                      <div className="space-y-3">
                        <div className="text-xs font-medium text-slate-300">
                          Echo Progress ({echoStepIdx}/{question.expectedPlayMidis.length} notes)
                        </div>
                        <div className="flex items-center justify-center gap-2.5">
                          {question.expectedPlayMidis.map((m, idx) => {
                            const done = idx < echoStepIdx || result?.correct;
                            const active = !result && idx === echoStepIdx;
                            return (
                              <div
                                key={`${m}-${idx}`}
                                className={`flex h-11 w-11 items-center justify-center rounded-xl border font-mono text-xs font-bold transition-all ${
                                  done
                                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                    : active
                                      ? 'scale-105 border-amber-400 bg-amber-500/15 text-amber-200'
                                      : 'border-slate-800 bg-[#131823] text-slate-500'
                                }`}
                              >
                                {done || result ? midiToNoteName(m) : idx + 1}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
                          <Piano className="h-3.5 w-3.5" />
                          Anchor Key: {midiToNoteName(question.anchorMidi ?? 60)}
                        </div>
                        <p className="text-xs text-slate-400">
                          {question.expectSimultaneous
                            ? 'Play all notes of the chord together on your piano or on-screen keyboard.'
                            : 'Play the matching pitch on your piano or on-screen keyboard below.'}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Post-Answer Pedagogical Feedback */}
              {result && (
                <div
                  className={`mt-5 rounded-xl border p-4 ${
                    result.correct
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-rose-500/40 bg-rose-500/10'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div
                        className={`flex items-center gap-1.5 text-sm font-bold ${
                          result.correct ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {result.correct ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                        {result.correct ? 'Spot On!' : `Not quite — ${result.chosenLabel}`}
                      </div>
                      <p className="text-xs text-slate-200">{question.explanation}</p>
                      {question.mnemonic && (
                        <div className="flex items-center gap-1.5 pt-1 text-[11px] text-amber-200">
                          <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span>
                            Song reference: <strong>{question.mnemonic}</strong>
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => dealNewQuestion(drillKind, tier, true)}
                      className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Next Prompt
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Staff Reveal + Ear Mastery */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Ear → Notation Bridge
                </h2>
                <span className="text-[10px] text-slate-500">
                  {result ? 'Revealed' : 'Hidden until answered'}
                </span>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0b0e14] p-2">
                {result ? (
                  <GrandStaffSvg
                    mode="treble"
                    notes={question.promptMidis.map((m, idx) => ({
                      id: `rev-${idx}`,
                      midi: m,
                      clef: m >= 60 ? 'treble' : 'bass',
                      status: 'current',
                    }))}
                    showNoteNames
                    compact
                  />
                ) : (
                  <div className="flex h-[155px] flex-col items-center justify-center text-center text-xs text-slate-500">
                    <Sparkles className="mb-1.5 h-5 w-5 text-slate-600" />
                    <span>Trust your ear first.</span>
                    <span className="text-[11px] text-slate-600">
                      Staff notation reveals after your answer.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#131823] p-4">
              <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                Ear Focus Areas
              </h2>
              {focusItems.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Answer a few prompts to track which intervals, chords, or degrees need extra ear practice.
                </p>
              ) : (
                <div className="space-y-2">
                  {focusItems.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between rounded-lg bg-[#0b0e14] px-3 py-1.5 text-xs"
                    >
                      <span className="truncate text-slate-300">{item.label}</span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          item.acc >= 85
                            ? 'text-emerald-300'
                            : item.acc >= 65
                              ? 'text-amber-300'
                              : 'text-rose-300'
                        }`}
                      >
                        {item.acc}% ({item.total})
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
