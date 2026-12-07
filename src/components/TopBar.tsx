import React from 'react';
import {
  Flame,
  Keyboard,
  Mic,
  MicOff,
  Shield,
  ShieldOff,
  SlidersHorizontal,
} from 'lucide-react';
import { getRankForXp } from '../music/curriculum';
import { midiToNoteName } from '../music/notes';
import { usePiano, type AppMode } from '../store/PianoContext';

const MODE_HEADER: Record<AppMode, { title: string; subtitle: string }> = {
  'daily-guide': {
    title: 'Daily Practice Guide',
    subtitle: 'Structured daily routines, streaks & learning tracks',
  },
  'falling-notes': {
    title: 'Falling Notes Studio',
    subtitle: 'Interactive song trainer with Wait, Flow & Listen modes',
  },
  'scales-chords': {
    title: 'Scales & Chords Lab',
    subtitle: 'Guided fingerings, harmonic drills & chord progressions',
  },
  'sight-reading': {
    title: 'Sight-Reading Studio',
    subtitle: 'Grand staff note recognition & real-time pitch accuracy',
  },
  'ear-training': {
    title: 'Ear Training Studio',
    subtitle: 'Interval, chord & melody recognition by ear',
  },
  'free-play': {
    title: 'Free Play Studio',
    subtitle: 'Live chord inspector, metronome & MIDI take recorder',
  },
  progress: {
    title: 'Progress & Mastery',
    subtitle: 'Practice heatmap, skill mastery & session history',
  },
};

export const TopBar: React.FC = () => {
  const {
    mode,
    setMode,
    micRunning,
    micTelemetry,
    startMic,
    stopMic,
    echoGuard,
    setEchoGuard,
    setCalibrationOpen,
    settingsOpen,
    setSettingsOpen,
    midiDevices,
    dailyProgress,
  } = usePiano();

  const rank = getRankForXp(dailyProgress.totalXp);
  const currentHeader = MODE_HEADER[mode];

  const primaryPitch = micTelemetry.detected[0];
  const detectedLabel =
    micTelemetry.detected.length > 0
      ? micTelemetry.detected.slice(0, 3).map((d) => midiToNoteName(d.midi)).join(' ')
      : null;

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0a0d14]/90 px-4 backdrop-blur-md sm:px-5">
      {/* Contextual Mode Heading */}
      <div className="min-w-0 leading-tight">
        <h1 className="truncate text-sm font-semibold tracking-tight text-white">
          {currentHeader.title}
        </h1>
        <p className="hidden truncate text-[11px] text-slate-400 sm:block">
          {currentHeader.subtitle}
        </p>
      </div>

      {/* Right Utility Cluster: Streak + Live Audio/Mic + Settings Drawer */}
      <div className="flex shrink-0 items-center gap-2">
        {/* Champagne Gold Streak & Level Pill */}
        <button
          type="button"
          onClick={() => setMode('daily-guide')}
          title={`Level ${rank.current.level} ${rank.current.title} · ${dailyProgress.totalXp} XP · ${dailyProgress.currentStreak}-day streak`}
          className="hidden items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/[0.08] px-3 py-1.5 text-[11px] font-semibold transition-colors hover:border-amber-400/40 md:flex"
        >
          <Flame
            className={`h-3.5 w-3.5 ${
              dailyProgress.currentStreak > 0 ? 'text-amber-300' : 'text-slate-500'
            }`}
          />
          <span className="font-mono text-amber-200">{dailyProgress.currentStreak}d</span>
          <span className="text-white/15">·</span>
          <span className="font-mono text-emerald-300">Lv.{rank.current.level}</span>
        </button>

        {/* Connected USB MIDI Indicator (only when user opted in and a device is connected) */}
        {midiDevices.length > 0 && (
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title={`MIDI connected: ${midiDevices.join(', ')}`}
            className="hidden items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/12 px-2.5 py-1.5 text-[11px] font-medium text-indigo-200 transition-colors hover:bg-indigo-500/20 xl:flex"
          >
            <Keyboard className="h-3.5 w-3.5 text-indigo-300" />
            <span>MIDI</span>
          </button>
        )}

        {/* Digital Piano Mic & Live Pitch Pill */}
        <div className="flex items-center gap-1 rounded-full border border-white/[0.09] bg-[#121622] p-1">
          <button
            type="button"
            onClick={() => (micRunning ? void stopMic() : void startMic())}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
              micRunning
                ? 'mic-pulse bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40'
                : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
            }`}
            title={micRunning ? 'Stop listening to digital piano microphone' : 'Listen to your digital piano via microphone'}
          >
            {micRunning ? <Mic className="h-3.5 w-3.5 text-amber-300" /> : <MicOff className="h-3.5 w-3.5 text-slate-400" />}
            <span className="hidden sm:inline">{micRunning ? 'Listening' : 'Mic Off'}</span>
          </button>

          {/* Live Level & Detected Note Readout */}
          {micRunning && (
            <div className="hidden items-center gap-2 px-2 md:flex">
              <div className="flex h-3.5 items-end gap-0.5">
                {[0.18, 0.36, 0.56, 0.78].map((thresh, i) => (
                  <span
                    key={i}
                    className={`w-1 rounded-full transition-all duration-75 ${
                      micTelemetry.level >= thresh
                        ? i >= 3
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                        : 'bg-white/15'
                    }`}
                    style={{ height: `${35 + i * 16}%` }}
                  />
                ))}
              </div>
              <div className="min-w-[50px] text-center font-mono text-[11px] font-semibold">
                {detectedLabel ? (
                  <span className="text-amber-300">
                    {detectedLabel}
                    {micTelemetry.detected.length === 1 && primaryPitch && (
                      <span className="ml-1 text-[9px] text-slate-400">
                        {primaryPitch.cents >= 0 ? `+${primaryPitch.cents}` : primaryPitch.cents}¢
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-slate-500">—</span>
                )}
              </div>
            </div>
          )}

          {/* Echo-Guard quick toggle */}
          <button
            type="button"
            onClick={() => setEchoGuard(!echoGuard)}
            title={
              echoGuard
                ? 'Echo-Guard ON: App piano synth muted while mic listens (prevents speaker feedback)'
                : 'Echo-Guard OFF: App synth plays aloud (recommended with headphones)'
            }
            className={`rounded-full p-1.5 transition-colors ${
              echoGuard
                ? 'text-emerald-400 hover:bg-white/[0.06]'
                : 'text-slate-500 hover:bg-white/[0.06] hover:text-slate-300'
            }`}
          >
            {echoGuard ? <Shield className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
          </button>

          {/* Calibrate Mic Button */}
          <button
            type="button"
            onClick={() => setCalibrationOpen(true)}
            title="Calibrate Digital Piano Microphone"
            className="rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white"
          >
            Tune
          </button>
        </div>

        {/* Unified Studio Settings Drawer Trigger */}
        <button
          type="button"
          onClick={() => setSettingsOpen(!settingsOpen)}
          className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
            settingsOpen
              ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
              : 'border-white/[0.09] bg-[#121622] text-slate-300 hover:border-white/[0.18] hover:text-white'
          }`}
          title="Keyboard & Studio Settings"
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
