import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Flame,
  Keyboard,
  Mic,
  MicOff,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Volume2,
  X,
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
    micError,
    micTelemetry,
    startMic,
    stopMic,
    echoGuard,
    setEchoGuard,
    setCalibrationOpen,
    settingsOpen,
    setSettingsOpen,
    navCollapsed,
    setNavCollapsed,
    zenMode,
    setZenMode,
    isMobile,
    isCompactLandscape,
    midiDevices,
    dailyProgress,
  } = usePiano();

  const [audioSheetOpen, setAudioSheetOpen] = useState(false);
  const compactBar = zenMode || isCompactLandscape;

  const rank = getRankForXp(dailyProgress.totalXp);
  const currentHeader = MODE_HEADER[mode];

  const primaryPitch = micTelemetry.detected[0];
  const detectedLabel =
    micTelemetry.detected.length > 0
      ? micTelemetry.detected.slice(0, 3).map((d) => midiToNoteName(d.midi)).join(' ')
      : null;

  return (
    <>
    <header
      data-zen={compactBar ? 'true' : 'false'}
      className={`relative z-30 flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] backdrop-blur-md transition-all duration-200 ${compactBar
          ? 'safe-top-tight min-h-9 bg-[#0a0d14]/75 px-2.5 pb-1 opacity-75 hover:opacity-100'
          : 'safe-top min-h-14 bg-[#0a0d14]/90 px-3 pb-1.5 sm:px-5'
        }`}
    >
      {/* Left: Sidebar Toggle + Contextual Mode Heading */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setNavCollapsed(!navCollapsed)}
          aria-label={navCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={navCollapsed ? 'Expand left sidebar' : 'Collapse left sidebar'}
          className={`flex shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-[#121622] text-slate-300 transition-colors hover:border-emerald-400/40 hover:text-white ${compactBar ? 'h-8 w-8' : 'h-10 w-10 sm:h-8 sm:w-8'
            }`}
        >
          {navCollapsed ? (
            <PanelLeftOpen className={compactBar ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          ) : (
            <PanelLeftClose className={compactBar ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          )}
        </button>

        <div className="min-w-0 leading-tight">
          <h1
            className={`truncate font-semibold tracking-tight ${compactBar ? 'text-xs text-slate-200' : 'text-sm text-white'
              }`}
          >
            {currentHeader.title}
          </h1>
          {!compactBar && (
            <p className="hidden truncate text-[11px] text-slate-400 sm:block">
              {currentHeader.subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Right Utility Cluster: Streak + Live Audio/Mic + Settings Drawer */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Exit Zen shortcut when in Zen Mode outside Falling Notes */}
        {zenMode && mode !== 'falling-notes' && (
          <button
            type="button"
            onClick={() => setZenMode(false)}
            className="flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200 transition-colors hover:bg-amber-400/25"
            title="Exit Zen Mode"
          >
            <Minimize2 className="h-3 w-3" />
            <span>Exit Zen</span>
          </button>
        )}

        {/* Champagne Gold Streak & Level Pill (hidden in Zen / Compact Landscape) */}
        {!compactBar && (
          <button
            type="button"
            onClick={() => setMode('daily-guide')}
            title={`Level ${rank.current.level} ${rank.current.title} · ${dailyProgress.totalXp} XP · ${dailyProgress.currentStreak}-day streak`}
            className="hidden items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/[0.08] px-3 py-1.5 text-[11px] font-semibold transition-colors hover:border-amber-400/40 md:flex"
          >
            <Flame
              className={`h-3.5 w-3.5 ${dailyProgress.currentStreak > 0 ? 'text-amber-300' : 'text-slate-500'
                }`}
            />
            <span className="font-mono text-amber-200">{dailyProgress.currentStreak}d</span>
            <span className="text-white/15">·</span>
            <span className="font-mono text-emerald-300">Lv.{rank.current.level}</span>
          </button>
        )}

        {/* Connected USB MIDI Indicator (only when user opted in and a device is connected) */}
        {midiDevices.length > 0 && !compactBar && (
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

        {/* Mobile Smart Audio Capsule (replaces 4 cryptic icon buttons with 1 clear pill + Audio Sheet) */}
        {isMobile ? (
          <button
            type="button"
            data-testid="mobile-audio-capsule"
            data-mic-trigger="true"
            onClick={() => setAudioSheetOpen(true)}
            className={`flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${micRunning
              ? 'mic-pulse border-amber-400/45 bg-amber-400/15 text-amber-200'
              : 'border-white/[0.1] bg-[#121622] text-slate-200'
              }`}
            title="Audio, Microphone & Echo-Guard controls"
          >
            {micRunning ? (
              <Mic className="h-3.5 w-3.5 text-amber-300" />
            ) : (
              <MicOff className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span className="font-mono text-[11px]">
              {micRunning ? (detectedLabel ? `Mic · ${detectedLabel}` : 'Mic On') : 'Audio'}
            </span>
          </button>
        ) : (
          /* Desktop Digital Piano Mic & Live Pitch Pill */
          <div
            className={`flex items-center gap-1 rounded-full border border-white/[0.09] bg-[#121622] ${compactBar ? 'p-0.5' : 'p-1'
              }`}
          >
            <button
              type="button"
              data-mic-trigger="true"
              onClick={() => (micRunning ? void stopMic() : void startMic())}
              className={`flex items-center gap-1.5 rounded-full font-semibold transition-all ${compactBar ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs sm:px-3'
                } ${micRunning
                  ? 'mic-pulse bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40'
                  : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                }`}
              title={
                micRunning
                  ? 'Stop listening to digital piano microphone'
                  : 'Listen to your digital piano via microphone'
              }
            >
              {micRunning ? (
                <Mic className={`${compactBar ? 'h-3 w-3' : 'h-3.5 w-3.5'} text-amber-300`} />
              ) : (
                <MicOff className={`${compactBar ? 'h-3 w-3' : 'h-3.5 w-3.5'} text-slate-400`} />
              )}
              {!compactBar && (
                <span className="hidden sm:inline">{micRunning ? 'Listening' : 'Mic Off'}</span>
              )}
            </button>

            {/* Live Level & Detected Note Readout */}
            {micRunning && (
              <div className="hidden items-center gap-2 px-2 md:flex">
                <div className="flex h-3.5 items-end gap-0.5">
                  {[0.18, 0.36, 0.56, 0.78].map((thresh, i) => (
                    <span
                      key={i}
                      className={`w-1 rounded-full transition-all duration-75 ${micTelemetry.level >= thresh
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
              className={`rounded-full transition-colors ${compactBar ? 'p-1' : 'p-1.5'} ${echoGuard
                  ? 'text-emerald-400 hover:bg-white/[0.06]'
                  : 'text-slate-500 hover:bg-white/[0.06] hover:text-slate-300'
                }`}
            >
              {echoGuard ? (
                <Shield className={compactBar ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
              ) : (
                <ShieldOff className={compactBar ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
              )}
            </button>

            {/* Calibrate Mic Button */}
            {!compactBar && (
              <button
                type="button"
                onClick={() => setCalibrationOpen(true)}
                title="Calibrate Digital Piano Microphone"
                className="rounded-full px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white sm:px-2.5"
              >
                Tune
              </button>
            )}
          </div>
        )}

        {/* Unified Studio Settings Drawer Trigger */}
        <button
          type="button"
          onClick={() => setSettingsOpen(!settingsOpen)}
          className={`flex items-center justify-center rounded-full border transition-colors ${compactBar ? 'h-8 w-8' : 'h-10 w-10 sm:h-9 sm:w-9'
            } ${settingsOpen
              ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
              : 'border-white/[0.09] bg-[#121622] text-slate-300 hover:border-white/[0.18] hover:text-white'
            }`}
          title="Keyboard & Studio Settings"
        >
          <SlidersHorizontal className={compactBar ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        </button>
      </div>
    </header>

      {/* Mobile Smart Audio & Input Bottom Sheet — portaled to document.body so header backdrop-filter never traps fixed positioning */}
      {audioSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="safe-top fixed inset-0 z-50 flex flex-col justify-end bg-black/65 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Audio and Microphone Controls"
          >
            <div className="flex-1" onClick={() => setAudioSheetOpen(false)} />
            <div className="safe-bottom-sheet max-h-full overflow-y-auto rounded-t-3xl border-t border-white/[0.12] bg-[#121622] px-5 pt-3 shadow-2xl">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-bold text-white">Audio &amp; Piano Input</h2>
                </div>
                <button
                  type="button"
                  aria-label="Close audio controls"
                  onClick={() => setAudioSheetOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-slate-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  iPhone tip: Make sure the side Silent Switch is turned off to hear piano playback.
                </div>

                {micError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-500/12 px-3 py-2.5 text-[11px] leading-relaxed text-rose-200"
                  >
                    {micError}
                  </div>
                )}

                <button
                  type="button"
                  data-mic-trigger="true"
                  onClick={() => (micRunning ? void stopMic() : void startMic())}
                  className={`flex min-h-11 w-full items-center justify-between rounded-2xl border px-4 py-3 font-semibold ${micRunning
                    ? 'border-amber-400/45 bg-amber-400/15 text-amber-100'
                    : 'border-white/[0.1] bg-[#0b0e14] text-white'
                    }`}
                >
                  <span className="flex items-center gap-2.5">
                    {micRunning ? <Mic className="h-4 w-4 text-amber-300" /> : <MicOff className="h-4 w-4 text-slate-400" />}
                    {micRunning ? 'Microphone Listening (Tap to Stop)' : 'Enable Piano Microphone'}
                  </span>
                  <span className="font-mono text-[11px] text-amber-300">
                    {micRunning ? detectedLabel ?? 'Active' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setEchoGuard(!echoGuard)}
                  className="flex min-h-11 w-full items-center justify-between rounded-2xl border border-white/[0.1] bg-[#0b0e14] px-4 py-3 text-left"
                >
                  <span className="pr-3">
                    <span className="block font-semibold text-white">Echo-Guard</span>
                    <span className="block text-[11px] text-slate-400">
                      Mutes app piano speaker while mic listens to your real piano
                    </span>
                  </span>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${echoGuard ? 'bg-emerald-400/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                    {echoGuard ? 'ON' : 'OFF'}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAudioSheetOpen(false);
                      setCalibrationOpen(true);
                    }}
                    className="min-h-11 rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 font-semibold text-slate-200"
                  >
                    Calibrate Mic
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAudioSheetOpen(false);
                      setSettingsOpen(true);
                    }}
                    className="min-h-11 rounded-xl border border-emerald-400/35 bg-emerald-400/15 px-3 py-2 font-semibold text-emerald-200"
                  >
                    All Settings
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
