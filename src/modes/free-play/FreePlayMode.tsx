import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Disc3,
  Download,
  FileMusic,
  Hand,
  Music2,
  Play,
  Square,
  Timer,
  Trash2,
  Upload,
} from 'lucide-react';
import { metronomeEngine, type TimeSignatureOption } from '../../audio/metronome';
import { pianoSynth } from '../../audio/pianoSynth';
import { detectChord } from '../../music/chords';
import {
  exportNotesToMidiBlob,
  inspectMidiBuffer,
  MAX_MIDI_FILE_BYTES,
  parseMidiToSong,
  type MidiInspection,
  type RecordedNoteEvent,
  type SongData,
} from '../../music/midiParser';
import { midiToNoteName } from '../../music/notes';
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
  } = usePiano();

  // Metronome state
  const [metroRunning, setMetroRunning] = useState(false);
  const [bpm, setBpm] = useState(96);
  const [timeSig, setTimeSig] = useState<TimeSignatureOption>('4/4');
  const [metroVol, setMetroVol] = useState(0.65);
  const [activeBeat, setActiveBeat] = useState(-1);
  const tapTimesRef = useRef<number[]>([]);

  // Recorder state
  const [isRecording, setIsRecording] = useState(false);
  const [isPlayingBack, setIsPlayingBack] = useState(false);
  const [recordedNotes, setRecordedNotes] = useState<RecordedNoteEvent[]>([]);
  const recordStartRef = useRef<number>(0);
  const openRecordedNotesRef = useRef<Map<number, { startTime: number; velocity: number }>>(new Map());
  const playbackTimersRef = useRef<number[]>([]);

  // Custom MIDI importer state
  const [pendingBuffer, setPendingBuffer] = useState<ArrayBuffer | null>(null);
  const [midiInspection, setMidiInspection] = useState<MidiInspection | null>(null);
  const [importTitle, setImportTitle] = useState('');
  const [splitPoint, setSplitPoint] = useState(60);
  const [trackHands, setTrackHands] = useState<Record<number, 'auto' | 'right' | 'left' | 'ignore'>>({});
  const [importError, setImportError] = useState<string | null>(null);

  // Set mic context to Polyphonic for Free Play chord detection
  useEffect(() => {
    setKeyHints(new Map());
    setPitchContextHint({ preferredMode: 'poly' });
    return () => {
      metronomeEngine.stop();
      playbackTimersRef.current.forEach((id) => window.clearTimeout(id));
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

  // Session Recorder capture
  useEffect(() => {
    if (!isRecording) return;
    return subscribeNoteEvents((ev) => {
      const elapsedSec = (performance.now() - recordStartRef.current) / 1000;
      if (ev.type === 'noteon') {
        openRecordedNotesRef.current.set(ev.midi, {
          startTime: Math.max(0, elapsedSec),
          velocity: ev.velocity,
        });
      } else if (ev.type === 'noteoff') {
        const started = openRecordedNotesRef.current.get(ev.midi);
        if (started) {
          openRecordedNotesRef.current.delete(ev.midi);
          const duration = Math.max(0.1, elapsedSec - started.startTime);
          setRecordedNotes((prev) => [
            ...prev,
            {
              midi: ev.midi,
              startTime: started.startTime,
              duration,
              velocity: started.velocity,
            },
          ]);
        }
      }
    });
  }, [isRecording, subscribeNoteEvents]);

  const toggleRecording = () => {
    if (isRecording) {
      // Flush any still-held notes
      const elapsedSec = (performance.now() - recordStartRef.current) / 1000;
      const flushed: RecordedNoteEvent[] = [];
      for (const [midi, info] of openRecordedNotesRef.current) {
        flushed.push({
          midi,
          startTime: info.startTime,
          duration: Math.max(0.12, elapsedSec - info.startTime),
          velocity: info.velocity,
        });
      }
      openRecordedNotesRef.current.clear();
      if (flushed.length > 0) {
        setRecordedNotes((prev) => [...prev, ...flushed]);
      }
      setIsRecording(false);
    } else {
      setRecordedNotes([]);
      openRecordedNotesRef.current.clear();
      recordStartRef.current = performance.now();
      setIsRecording(true);
    }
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
    const notes = sorted.map((n, idx) => ({
      id: `rec-${idx}`,
      midi: n.midi,
      startTime: Number(Math.max(0, n.startTime - offset).toFixed(3)),
      duration: Number(n.duration.toFixed(3)),
      velocity: n.velocity,
      hand: (n.midi >= 60 ? 'right' : 'left') as 'left' | 'right',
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

  const handleMidiFile = async (file: File) => {
    setImportError(null);
    if (file.size > MAX_MIDI_FILE_BYTES) {
      setImportError('MIDI file is too large (maximum size is 512 KB).');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const info = inspectMidiBuffer(buf, file.name);
      if (info.tracks.length === 0) {
        setImportError('No playable note tracks found in this MIDI file.');
        return;
      }
      setPendingBuffer(buf);
      setMidiInspection(info);
      setImportTitle(info.title);
      const defaults: Record<number, 'auto' | 'right' | 'left' | 'ignore'> = {};
      info.tracks.forEach((t) => {
        defaults[t.index] = t.suggestedHand === 'both' ? 'auto' : t.suggestedHand;
      });
      setTrackHands(defaults);
    } catch {
      setImportError('Could not parse MIDI file. Please upload a valid .mid or .midi file.');
    }
  };

  const confirmMidiImport = () => {
    if (!pendingBuffer) return;
    const song = parseMidiToSong(pendingBuffer, {
      title: importTitle || 'Custom MIDI Song',
      splitPoint,
      handByTrack: trackHands,
    });
    addCustomSong(song);
    setPendingBuffer(null);
    setMidiInspection(null);
    openSongInTrainer(song.id);
  };

  const detectedChord = useMemo(() => detectChord(activeMidiList), [activeMidiList]);
  const beatsCount = timeSig === '2/4' ? 2 : timeSig === '3/4' ? 3 : timeSig === '6/8' ? 6 : 4;
  const recordingDuration = useMemo(() => {
    if (recordedNotes.length === 0) return 0;
    const first = Math.min(...recordedNotes.map((n) => n.startTime));
    const last = Math.max(...recordedNotes.map((n) => n.startTime + n.duration));
    return Math.max(0, last - first);
  }, [recordedNotes]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0c1018] p-4 sm:p-6">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Live Chord Detector & Staff Preview */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#131823] p-5 lg:col-span-7">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Disc3 className="h-4 w-4 text-emerald-400" />
                Live Chord & Pitch Inspector
              </h2>
              <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
                Polyphonic Listening
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              {/* Big Chord Display */}
              <div className="flex min-h-[152px] flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#0b0e14] p-4 text-center">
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
              <div className="rounded-2xl border border-slate-800 bg-[#0b0e14] p-2">
                <GrandStaffSvg mode="grand" notes={[]} liveStackMidis={activeMidiList} compact />
              </div>
            </div>
          </div>

          {/* Session Recorder Strip */}
          <div className="mt-5 rounded-xl border border-slate-800 bg-[#0b0e14] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Take Recorder & MIDI Export
                </h3>
                <p className="text-[11px] text-slate-400">
                  {isRecording
                    ? `Recording live... ${recordedNotes.length} notes captured`
                    : recordedNotes.length > 0
                      ? `${recordedNotes.length} notes · ${recordingDuration.toFixed(1)}s take ready`
                      : 'Record a musical phrase from your digital piano to play back or practice.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={toggleRecording}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isRecording
                      ? 'bg-rose-500 text-white hover:bg-rose-400'
                      : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/25'
                  }`}
                >
                  {isRecording ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 fill-current" />
                  )}
                  {isRecording ? 'Stop' : 'Record'}
                </button>

                <button
                  disabled={recordedNotes.length === 0 || isRecording}
                  onClick={playBackRecording}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  {isPlayingBack ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {isPlayingBack ? 'Stop' : 'Play'}
                </button>

                <button
                  disabled={recordedNotes.length === 0 || isRecording}
                  onClick={handleDownloadMidi}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-slate-700 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  .mid
                </button>

                <button
                  disabled={recordedNotes.length === 0 || isRecording}
                  onClick={handlePracticeRecording}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  <Music2 className="h-3.5 w-3.5" />
                  Practice
                </button>

                {recordedNotes.length > 0 && !isRecording && (
                  <button
                    onClick={() => setRecordedNotes([])}
                    className="rounded-lg p-1.5 text-slate-500 hover:text-rose-300"
                    title="Clear take"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Precision Metronome + Custom MIDI Importer */}
        <div className="space-y-5 lg:col-span-5">
          {/* Precision Metronome Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Timer className="h-4 w-4 text-emerald-400" />
                Studio Metronome
              </h2>
              <button
                onClick={toggleMetronome}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  metroRunning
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
                    className={`h-4 w-4 rounded-full transition-all duration-75 ${
                      lit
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
            <div className="mb-3 flex items-center justify-between gap-3">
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
                      className={`rounded py-1 font-mono text-[10px] font-semibold ${
                        timeSig === sig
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

          {/* Custom MIDI Importer Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#131823] p-5">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-white">
              <FileMusic className="h-4 w-4 text-indigo-400" />
              Import Custom MIDI Song
            </h2>

            {importError && (
              <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-200">
                {importError}
              </div>
            )}

            {!midiInspection ? (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files[0];
                  if (f) void handleMidiFile(f);
                }}
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#0b0e14] p-6 text-center transition-colors hover:border-emerald-500/60 hover:bg-slate-900/60"
              >
                <Upload className="mb-2 h-6 w-6 text-emerald-400" />
                <span className="text-xs font-semibold text-slate-200">
                  Drop a .mid file here or click to browse
                </span>
                <span className="mt-1 text-[11px] text-slate-500">
                  Assign Left/Right hands and launch directly into Falling Notes Wait Mode
                </span>
                <input
                  type="file"
                  accept=".mid,.midi"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleMidiFile(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Song Title</label>
                  <input
                    type="text"
                    value={importTitle}
                    onChange={(e) => setImportTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0b0e14] px-3 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Auto Hand Split Point</span>
                    <span className="font-mono text-emerald-300">{midiToNoteName(splitPoint)}</span>
                  </div>
                  <input
                    type="range"
                    min={48}
                    max={72}
                    value={splitPoint}
                    onChange={(e) => setSplitPoint(Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div className="max-h-28 space-y-1.5 overflow-y-auto">
                  {midiInspection.tracks.map((t) => (
                    <div
                      key={t.index}
                      className="flex items-center justify-between rounded-lg bg-[#0b0e14] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-semibold text-slate-200">
                          {t.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {t.noteCount} notes · avg {midiToNoteName(t.avgMidi)}
                        </div>
                      </div>
                      <select
                        value={trackHands[t.index] ?? 'auto'}
                        onChange={(e) =>
                          setTrackHands((prev) => ({
                            ...prev,
                            [t.index]: e.target.value as 'auto' | 'right' | 'left' | 'ignore',
                          }))
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200"
                      >
                        <option value="auto">Split Auto</option>
                        <option value="right">Right Hand</option>
                        <option value="left">Left Hand</option>
                        <option value="ignore">Ignore</option>
                      </select>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={confirmMidiImport}
                    className="flex-1 rounded-xl bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Import & Open Trainer
                  </button>
                  <button
                    onClick={() => {
                      setPendingBuffer(null);
                      setMidiInspection(null);
                    }}
                    className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
