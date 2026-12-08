import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Disc3,
  Download,
  Hand,
  Music2,
  Play,
  Sparkles,
  Square,
  Timer,
  Trash2,
} from 'lucide-react';
import { metronomeEngine, type TimeSignatureOption } from '../../audio/metronome';
import { micInputEngine } from '../../audio/micInput';
import { pianoSynth } from '../../audio/pianoSynth';
import {
  assignHandsToRecordedNotes,
  cleanRecordedNotes,
  quantizeRecordedNotes,
  runPostTakeRefinerAsync,
} from '../../audio/postTakeRefiner';
import { detectChord } from '../../music/chords';
import {
  exportNotesToMidiBlob,
  type RecordedNoteEvent,
  type SongData,
} from '../../music/midiParser';
import { KEYBOARD_RANGES, midiToNoteName } from '../../music/notes';
import { usePiano } from '../../store/PianoContext';
import { GrandStaffSvg } from '../sight-reading/GrandStaffSvg';

export const FreePlayMode: React.FC = () => {
  const {
    activeMidiList,
    activeNotes,
    subscribeNoteEvents,
    setKeyHints,
    setPitchContextHint,
    addCustomSong,
    openSongInTrainer,
    micRunning,
    micConfig,
    keyboardRange,
    gateMicForAudioPrompt,
  } = usePiano();

  // Metronome state
  const [metroRunning, setMetroRunning] = useState(false);
  const [bpm, setBpm] = useState(96);
  const [timeSig, setTimeSig] = useState<TimeSignatureOption>('4/4');
  const [metroVol, setMetroVol] = useState(0.65);
  const [activeBeat, setActiveBeat] = useState(-1);
  const tapTimesRef = useRef<number[]>([]);

  // Recorder state (Dual-Pass: live real-time events + Pass-2 post-take studio audio refiner)
  const [isRecording, setIsRecording] = useState(false);
  const [countInEnabled, setCountInEnabled] = useState(false);
  const [countInRemaining, setCountInRemaining] = useState<number | null>(null);
  const [isPlayingBack, setIsPlayingBack] = useState(false);
  const [isRefiningTake, setIsRefiningTake] = useState(false);
  const [rawRecordedNotes, setRawRecordedNotes] = useState<RecordedNoteEvent[]>([]);
  const [refinedRecordedNotes, setRefinedRecordedNotes] = useState<RecordedNoteEvent[] | null>(null);
  const [useRefinedTake, setUseRefinedTake] = useState(true);
  const [quantizeStrength, setQuantizeStrength] = useState<0 | 0.5 | 1>(0);

  const recordStartRef = useRef<number>(0);
  const liveCapturedRef = useRef<RecordedNoteEvent[]>([]);
  const openRecordedNotesRef = useRef<Map<number, { startTime: number; velocity: number }>>(new Map());
  const playbackTimersRef = useRef<number[]>([]);
  const countInTimerRef = useRef<number | null>(null);
  const startedMetroForCountInRef = useRef(false);

  // Set mic context to Polyphonic for Free Play chord detection
  useEffect(() => {
    setKeyHints(new Map());
    setPitchContextHint({ preferredMode: 'poly' });
    return () => {
      metronomeEngine.stop();
      playbackTimersRef.current.forEach((id) => window.clearTimeout(id));
      if (countInTimerRef.current !== null) window.clearInterval(countInTimerRef.current);
    };
  }, [setKeyHints, setPitchContextHint]);

  // Sync metronome engine parameters
  useEffect(() => {
    metronomeEngine.setBpm(bpm);
    metronomeEngine.setTimeSignature(timeSig);
    metronomeEngine.setVolume(metroVol);
    metronomeEngine.setOnBeat((beatIdx) => {
      setActiveBeat(beatIdx);
    });
  }, [bpm, timeSig, metroVol]);

  const toggleMetronome = () => {
    if (metroRunning) {
      metronomeEngine.stop();
      setMetroRunning(false);
      setActiveBeat(-1);
    } else {
      metronomeEngine.start();
      setMetroRunning(true);
    }
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-6);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avgMs = sum / (recent.length - 1);
      const tapped = Math.round(60000 / avgMs);
      setBpm(Math.max(30, Math.min(240, tapped)));
    }
  };

  const beatsCount = timeSig === '2/4' ? 2 : timeSig === '3/4' ? 3 : timeSig === '6/8' ? 6 : 4;

  // Session Recorder capture (Pass 1 live events with back-dated acoustic onset timestamps)
  useEffect(() => {
    if (!isRecording) return;
    return subscribeNoteEvents((ev) => {
      const eventTs = ev.type === 'noteon' ? (ev.onsetTimestamp ?? ev.timestamp) : ev.timestamp;
      const elapsedSec = Math.max(0, (eventTs - recordStartRef.current) / 1000);

      if (ev.type === 'noteon') {
        // If same key was still open (rapid re-strike), close previous note cleanly first
        const prevOpen = openRecordedNotesRef.current.get(ev.midi);
        if (prevOpen) {
          const prevDur = Math.max(0.04, elapsedSec - prevOpen.startTime - 0.005);
          const closed: RecordedNoteEvent = {
            midi: ev.midi,
            startTime: prevOpen.startTime,
            duration: prevDur,
            velocity: prevOpen.velocity,
          };
          liveCapturedRef.current.push(closed);
          setRawRecordedNotes((prev) => [...prev, closed]);
        }
        openRecordedNotesRef.current.set(ev.midi, {
          startTime: elapsedSec,
          velocity: ev.velocity,
        });
      } else if (ev.type === 'noteoff') {
        const started = openRecordedNotesRef.current.get(ev.midi);
        if (started) {
          openRecordedNotesRef.current.delete(ev.midi);
          const duration = Math.max(0.055, elapsedSec - started.startTime);
          const completed: RecordedNoteEvent = {
            midi: ev.midi,
            startTime: started.startTime,
            duration,
            velocity: started.velocity,
          };
          liveCapturedRef.current.push(completed);
          setRawRecordedNotes((prev) => [...prev, completed]);
        }
      }
    });
  }, [isRecording, subscribeNoteEvents]);

  const beginLiveRecordingNow = useCallback(() => {
    setRawRecordedNotes([]);
    setRefinedRecordedNotes(null);
    setUseRefinedTake(true);
    liveCapturedRef.current = [];
    openRecordedNotesRef.current.clear();
    recordStartRef.current = performance.now();
    if (micRunning) {
      micInputEngine.startTakeCapture();
    }
    setIsRecording(true);
  }, [micRunning]);

  const toggleRecording = () => {
    // Cancel active count-in if user presses Stop during count-in
    if (countInRemaining !== null) {
      if (countInTimerRef.current !== null) {
        window.clearInterval(countInTimerRef.current);
        countInTimerRef.current = null;
      }
      setCountInRemaining(null);
      if (startedMetroForCountInRef.current) {
        metronomeEngine.stop();
        setMetroRunning(false);
        setActiveBeat(-1);
        startedMetroForCountInRef.current = false;
      }
      return;
    }

    if (isRecording) {
      // Flush any still-held notes
      const elapsedSec = Math.max(0, (performance.now() - recordStartRef.current) / 1000);
      const flushed: RecordedNoteEvent[] = [];
      for (const [midi, info] of openRecordedNotesRef.current) {
        flushed.push({
          midi,
          startTime: info.startTime,
          duration: Math.max(0.08, elapsedSec - info.startTime),
          velocity: info.velocity,
        });
      }
      openRecordedNotesRef.current.clear();

      const allLive = cleanRecordedNotes([...liveCapturedRef.current, ...flushed]);
      liveCapturedRef.current = allLive;
      setRawRecordedNotes(allLive);
      setIsRecording(false);

      if (startedMetroForCountInRef.current) {
        metronomeEngine.stop();
        setMetroRunning(false);
        setActiveBeat(-1);
        startedMetroForCountInRef.current = false;
      }

      // Pass 2: High-precision background Web Worker Studio Refinement on captured PCM audio
      const capturedAudio = micInputEngine.stopTakeCapture();
      if (capturedAudio && capturedAudio.pcm.length >= 4096) {
        const rangeCfg = KEYBOARD_RANGES[keyboardRange];
        const refinerMinMidi = Math.max(21, Math.min(36, rangeCfg.minMidi));
        const refinerMaxMidi = Math.min(108, Math.max(96, rangeCfg.maxMidi));
        setIsRefiningTake(true);
        void runPostTakeRefinerAsync(capturedAudio.pcm, capturedAudio.sampleRate, allLive, {
          a4Hz: micConfig.a4Hz,
          sensitivity: micConfig.sensitivity,
          noiseGateDb: micConfig.noiseGateDb,
          minMidi: refinerMinMidi,
          maxMidi: refinerMaxMidi,
        })
          .then((res) => {
            if (res.refinedFromAudio && res.notes.length > 0) {
              setRefinedRecordedNotes(res.notes);
              setUseRefinedTake(true);
            }
          })
          .finally(() => {
            setIsRefiningTake(false);
          });
      }
    } else if (countInEnabled) {
      if (!metroRunning) {
        metronomeEngine.start();
        setMetroRunning(true);
        startedMetroForCountInRef.current = true;
      } else {
        startedMetroForCountInRef.current = false;
      }
      const secPerBeat = 60 / Math.max(30, bpm);
      let beatsLeft = beatsCount;
      setCountInRemaining(beatsLeft);
      countInTimerRef.current = window.setInterval(() => {
        beatsLeft -= 1;
        if (beatsLeft <= 0) {
          if (countInTimerRef.current !== null) {
            window.clearInterval(countInTimerRef.current);
            countInTimerRef.current = null;
          }
          setCountInRemaining(null);
          beginLiveRecordingNow();
        } else {
          setCountInRemaining(beatsLeft);
        }
      }, secPerBeat * 1000);
    } else {
      beginLiveRecordingNow();
    }
  };

  const baseSelectedNotes =
    useRefinedTake && refinedRecordedNotes !== null ? refinedRecordedNotes : rawRecordedNotes;

  const recordedNotes = useMemo(
    () => quantizeRecordedNotes(baseSelectedNotes, bpm, quantizeStrength, 4),
    [baseSelectedNotes, bpm, quantizeStrength]
  );

  const clearTake = () => {
    setRawRecordedNotes([]);
    setRefinedRecordedNotes(null);
  };

  const playBackRecording = () => {
    if (recordedNotes.length === 0) return;
    if (isPlayingBack) {
      playbackTimersRef.current.forEach((id) => window.clearTimeout(id));
      playbackTimersRef.current = [];
      pianoSynth.stopAll();
      setIsPlayingBack(false);
      return;
    }

    const sorted = [...recordedNotes].sort((a, b) => a.startTime - b.startTime);
    const offset = sorted[0]?.startTime ?? 0;
    const totalDur = sorted.reduce(
      (max, n) => Math.max(max, n.startTime - offset + n.duration),
      0
    );

    // Suppress microphone intake during playback so speaker output never self-triggers fake notes
    if (micRunning) {
      gateMicForAudioPrompt((totalDur + 0.4) * 1000);
    }

    setIsPlayingBack(true);
    const timers: number[] = [];
    for (const n of sorted) {
      const delayMs = Math.max(0, (n.startTime - offset) * 1000);
      timers.push(
        window.setTimeout(() => {
          pianoSynth.playTimedNote(n.midi, n.duration, n.velocity, true);
        }, delayMs)
      );
    }
    timers.push(
      window.setTimeout(() => {
        setIsPlayingBack(false);
      }, (totalDur + 0.3) * 1000)
    );
    playbackTimersRef.current = timers;
  };

  const handleDownloadMidi = () => {
    if (recordedNotes.length === 0) return;
    const sorted = [...recordedNotes].sort((a, b) => a.startTime - b.startTime);
    const offset = sorted[0]?.startTime ?? 0;
    const normalized = sorted.map((n) => ({ ...n, startTime: Math.max(0, n.startTime - offset) }));
    const blob = exportNotesToMidiBlob(normalized, bpm, 'PianoRain Take');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pianorain-recording-${Date.now()}.mid`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePracticeRecording = () => {
    if (recordedNotes.length === 0) return;
    const sorted = [...recordedNotes].sort((a, b) => a.startTime - b.startTime);
    const offset = sorted[0]?.startTime ?? 0;
    const normalized = sorted.map((n) => ({ ...n, startTime: Math.max(0, n.startTime - offset) }));
    const handSeparated = assignHandsToRecordedNotes(normalized);
    const notes = handSeparated.map((n, idx) => ({
      id: `rec-${idx}`,
      midi: n.midi,
      startTime: Number(n.startTime.toFixed(3)),
      duration: Number(n.duration.toFixed(3)),
      velocity: n.velocity,
      hand: n.hand,
    }));
    const duration = notes.reduce((m, n) => Math.max(m, n.startTime + n.duration), 0);
    const song: SongData = {
      id: `custom-rec-${Date.now()}`,
      title: `My Recording (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      composer: 'Recorded in Studio',
      difficulty: 'intermediate',
      bpm,
      timeSignature: [4, 4],
      duration,
      notes,
      isCustom: true,
    };
    addCustomSong(song);
    openSongInTrainer(song.id);
  };

  const detectedChord = useMemo(() => detectChord(activeMidiList), [activeMidiList]);
  const recordingDuration = useMemo(() => {
    if (recordedNotes.length === 0) return 0;
    const first = Math.min(...recordedNotes.map((n) => n.startTime));
    const last = Math.max(...recordedNotes.map((n) => n.startTime + n.duration));
    return Math.max(0, last - first);
  }, [recordedNotes]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0c1018] px-3 pt-2.5 pb-10 sm:p-6">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-3.5 sm:gap-5 lg:grid-cols-12">
        {/* Left: Live Chord Detector & Staff Preview */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#131823] p-3.5 sm:p-5 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex min-w-0 items-center gap-2 text-sm font-bold text-white">
                <Disc3 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="truncate">Live Chord &amp; Pitch Inspector</span>
              </h2>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
                Polyphonic Listening
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 items-center gap-3 sm:mt-4 sm:grid-cols-2 sm:gap-4">
              {/* Big Chord Display */}
              <div className="flex min-h-[112px] flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#0b0e14] p-3 text-center sm:min-h-[152px] sm:p-4">
                {detectedChord ? (
                  <>
                    <div className="font-mono text-4xl font-bold tracking-tight text-amber-300">
                      {detectedChord.symbol}
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-300">
                      {detectedChord.rootName} {detectedChord.qualityName}
                      {detectedChord.isInversion ? ` over ${detectedChord.bassName}` : ''}
                    </div>
                  </>
                ) : activeMidiList.length === 1 ? (
                  <>
                    <div className="font-mono text-4xl font-bold text-emerald-300">
                      {midiToNoteName(activeMidiList[0])}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      Single note · Add 2 more notes for chord detection
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-mono text-2xl font-semibold text-slate-600">—</div>
                    <div className="mt-1 text-xs text-slate-500">
                      Play notes or chords on your digital piano
                    </div>
                  </>
                )}

                {/* Active Note Chips */}
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {activeMidiList.map((m) => {
                    const info = activeNotes.get(m);
                    return (
                      <span
                        key={m}
                        className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-200"
                      >
                        {midiToNoteName(m)}
                        {info?.cents !== undefined && (
                          <span className="ml-1 text-[9px] text-amber-300">
                            {info.cents >= 0 ? `+${info.cents}` : info.cents}¢
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Live Mini Grand Staff */}
              <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#0b0e14] p-2 [&>svg]:max-h-[156px] [&>svg]:w-auto sm:[&>svg]:max-h-none sm:[&>svg]:w-full">
                <GrandStaffSvg mode="grand" notes={[]} liveStackMidis={activeMidiList} compact />
              </div>
            </div>
          </div>

          {/* Session Recorder Strip */}
          <div className="mt-3.5 rounded-xl border border-slate-800 bg-[#0b0e14] p-3.5 sm:mt-5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Take Recorder & MIDI Export
                  </h3>
                  {isRefiningTake && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      <Sparkles className="h-2.5 w-2.5 animate-spin" />
                      Refining audio…
                    </span>
                  )}
                  {!isRefiningTake && refinedRecordedNotes && (
                    <button
                      type="button"
                      onClick={() => setUseRefinedTake((v) => !v)}
                      title="Toggle between Pass-2 Studio Refined audio transcription and raw live events"
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${useRefinedTake
                          ? 'bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/35'
                          : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      {useRefinedTake ? 'Studio Refined' : 'Live Raw'}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {countInRemaining !== null
                    ? `Count-in (${bpm} BPM): starting in ${countInRemaining}…`
                    : isRecording
                      ? `Recording live${micRunning ? ' (Dual-Pass Mic)' : ''}... ${rawRecordedNotes.length} notes captured`
                      : recordedNotes.length > 0
                        ? `${recordedNotes.length} notes · ${recordingDuration.toFixed(1)}s take ready`
                        : 'Record a musical phrase from your digital or acoustic piano to play back or practice.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!isRecording && countInRemaining === null && (
                  <button
                    type="button"
                    onClick={() => setCountInEnabled((v) => !v)}
                    aria-pressed={countInEnabled}
                    title="1-bar metronome count-in before recording begins"
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${countInEnabled
                        ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                        : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200'
                      }`}
                  >
                    1-Bar Count
                  </button>
                )}

                <button
                  onClick={toggleRecording}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${isRecording || countInRemaining !== null
                      ? 'bg-rose-500 text-white hover:bg-rose-400'
                      : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/25'
                    }`}
                >
                  {isRecording || countInRemaining !== null ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 fill-current" />
                  )}
                  {countInRemaining !== null ? `Cancel (${countInRemaining})` : isRecording ? 'Stop' : 'Record'}
                </button>

                <button
                  disabled={recordedNotes.length === 0 || isRecording || countInRemaining !== null}
                  onClick={playBackRecording}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  {isPlayingBack ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {isPlayingBack ? 'Stop' : 'Play'}
                </button>

                <button
                  disabled={recordedNotes.length === 0 || isRecording || countInRemaining !== null}
                  onClick={handleDownloadMidi}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-slate-700 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  .mid
                </button>

                <button
                  disabled={recordedNotes.length === 0 || isRecording || countInRemaining !== null}
                  onClick={handlePracticeRecording}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  <Music2 className="h-3.5 w-3.5" />
                  Practice
                </button>

                {recordedNotes.length > 0 && !isRecording && countInRemaining === null && (
                  <button
                    onClick={clearTake}
                    className="rounded-lg p-1.5 text-slate-500 hover:text-rose-300"
                    title="Clear take"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Non-Destructive Quantize / Timing Feel Control when a take is recorded */}
            {baseSelectedNotes.length > 0 && !isRecording && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-[11px]">
                <span className="text-slate-400">Timing Quantize ({bpm} BPM · 1/16 grid):</span>
                <div className="flex items-center gap-1 rounded-lg bg-[#0b0e14] p-0.5">
                  {(
                    [
                      { val: 0, label: 'Natural (0%)' },
                      { val: 0.5, label: 'Tight (50%)' },
                      { val: 1, label: 'Grid (100%)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setQuantizeStrength(opt.val)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors ${quantizeStrength === opt.val
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Precision Metronome */}
        <div className="space-y-3.5 sm:space-y-5 lg:col-span-5">
          {/* Precision Metronome Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-3.5 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Timer className="h-4 w-4 text-emerald-400" />
                Studio Metronome
              </h2>
              <button
                onClick={toggleMetronome}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${metroRunning
                    ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  }`}
              >
                {metroRunning ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
                {metroRunning ? 'Stop' : 'Start'}
              </button>
            </div>

            {/* Beat Dots */}
            <div className="mb-4 flex items-center justify-center gap-3 rounded-xl bg-[#0b0e14] py-3">
              {Array.from({ length: beatsCount }).map((_, idx) => {
                const lit = metroRunning && activeBeat === idx;
                return (
                  <div
                    key={idx}
                    className={`h-4 w-4 rounded-full transition-all duration-75 ${lit
                        ? idx === 0
                          ? 'scale-125 bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                          : 'scale-115 bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
                        : 'bg-slate-800'
                      }`}
                  />
                );
              })}
            </div>

            {/* BPM + Tap Tempo */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setBpm((b) => Math.max(30, b - 5))}
                  className="rounded-lg bg-slate-800 px-2 py-1 font-mono text-xs text-slate-300 hover:bg-slate-700"
                >
                  -5
                </button>
                <div className="text-center">
                  <span className="font-mono text-2xl font-bold text-white">{bpm}</span>
                  <span className="ml-1 text-[10px] text-slate-400">BPM</span>
                </div>
                <button
                  onClick={() => setBpm((b) => Math.min(240, b + 5))}
                  className="rounded-lg bg-slate-800 px-2 py-1 font-mono text-xs text-slate-300 hover:bg-slate-700"
                >
                  +5
                </button>
              </div>

              <button
                onClick={handleTapTempo}
                className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 active:scale-95"
              >
                <Hand className="h-3.5 w-3.5 text-amber-400" />
                Tap Tempo
              </button>
            </div>

            <input
              type="range"
              min={30}
              max={240}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              className="mb-3 w-full"
            />

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Time Signature</label>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0b0e14] p-1">
                  {(['2/4', '3/4', '4/4', '6/8'] as TimeSignatureOption[]).map((sig) => (
                    <button
                      key={sig}
                      onClick={() => setTimeSig(sig)}
                      className={`rounded py-1 font-mono text-[10px] font-semibold ${timeSig === sig
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      {sig}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Click Vol</span>
                  <span className="font-mono">{Math.round(metroVol * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={metroVol}
                  onChange={(e) => setMetroVol(parseFloat(e.target.value))}
                  className="mt-1.5 w-full"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
