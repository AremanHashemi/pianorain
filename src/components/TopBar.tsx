import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Compass,
  Disc3,
  Flame,
  Keyboard,
  Mic,
  MicOff,
  Music2,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getRankForXp } from '../music/curriculum';
import { useAuth } from '../store/AuthContext';
import { usePiano, type AppMode } from '../store/PianoContext';
import { KEYBOARD_RANGES, midiToNoteName, type KeyboardRangeId } from '../music/notes';

const MODE_TABS: Array<{ id: AppMode; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'daily-guide', label: 'Daily Guide', icon: Compass },
  { id: 'falling-notes', label: 'Falling Notes', icon: Music2 },
  { id: 'scales-chords', label: 'Scales & Chords', icon: Sparkles },
  { id: 'sight-reading', label: 'Sight-Reading', icon: BookOpen },
  { id: 'free-play', label: 'Free Play', icon: Disc3 },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
];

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
    keyboardRange,
    setKeyboardRange,
    showNoteLabels,
    setShowNoteLabels,
    showFingerNumbers,
    setShowFingerNumbers,
    showComputerKeys,
    setShowComputerKeys,
    synthVolume,
    setSynthVolume,
    midiEnabled,
    midiConnecting,
    midiError,
    setMidiEnabled,
    midiDevices,
    dailyProgress,
  } = usePiano();

  const { user, syncStatus, setAuthModalOpen } = useAuth();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const rank = getRankForXp(dailyProgress.totalXp);

  const userInitials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const shortUserName = user.isGuest ? 'Sign In' : user.displayName.split(/\s+/)[0];
  const syncDotClass =
    user.provider === 'firebase'
      ? syncStatus === 'synced'
        ? 'bg-emerald-400'
        : syncStatus === 'syncing'
          ? 'bg-amber-400 animate-pulse'
          : syncStatus === 'error'
            ? 'bg-rose-400'
            : 'bg-amber-300'
      : user.provider === 'local'
        ? 'bg-sky-400'
        : 'bg-slate-500';

  const primaryPitch = micTelemetry.detected[0];
  const detectedLabel =
    micTelemetry.detected.length > 0
      ? micTelemetry.detected.slice(0, 3).map((d) => midiToNoteName(d.midi)).join(' ')
      : null;

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between border-b border-slate-800/90 bg-[#10141f]/95 px-4 backdrop-blur-md">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-indigo-500 shadow-lg shadow-emerald-500/20">
          <Activity className="h-4 w-4 text-slate-950 stroke-[2.5]" />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight text-white">
            PianoRain
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              STUDIO
            </span>
          </div>
          <p className="text-[10px] text-slate-400">Digital Piano Pitch Coach</p>
        </div>
      </div>

      {/* Mode Switcher */}
      <nav className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-[#0b0e14] p-1">
        {MODE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setMode(tab.id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${active
                  ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-700/80'
                  : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right Controls: Streak Pill + Live Mic Pill + Settings */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setMode('daily-guide')}
          title={`Level ${rank.current.level} ${rank.current.title} · ${dailyProgress.totalXp} XP · ${dailyProgress.currentStreak}-day streak`}
          className="hidden items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:border-amber-500/40 lg:flex"
        >
          <Flame
            className={`h-3.5 w-3.5 ${dailyProgress.currentStreak > 0 ? 'text-amber-400' : 'text-slate-500'
              }`}
          />
          <span className="font-mono text-amber-300">{dailyProgress.currentStreak}</span>
          <span className="text-slate-700">|</span>
          <span className="font-mono text-emerald-300">Lv.{rank.current.level}</span>
        </button>

        {midiDevices.length > 0 && (
          <div
            title={`MIDI connected: ${midiDevices.join(', ')}`}
            className="hidden items-center gap-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2 py-1 text-[11px] font-medium text-indigo-300 xl:flex"
          >
            <Keyboard className="h-3.5 w-3.5" />
            MIDI
          </div>
        )}

        {/* Digital Piano Mic Status Pill */}
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0b0e14] p-1 pl-2">
          <button
            onClick={() => (micRunning ? void stopMic() : void startMic())}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${micRunning
                ? 'mic-pulse bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50 hover:bg-amber-500/30'
                : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/25'
              }`}
            title={micRunning ? 'Stop listening to digital piano' : 'Listen to your digital piano via microphone'}
          >
            {micRunning ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            <span>{micRunning ? 'Listening' : 'Enable Mic'}</span>
          </button>

          {/* Live level & detected pitch */}
          {micRunning && (
            <div className="hidden items-center gap-2 px-1.5 md:flex">
              <div className="flex h-4 w-12 items-end gap-0.5 rounded bg-slate-900 px-1 py-0.5">
                {[0.18, 0.34, 0.52, 0.72, 0.9].map((thresh, i) => (
                  <div
                    key={i}
                    className={`w-1.5 rounded-xs transition-all duration-75 ${micTelemetry.level >= thresh
                        ? i >= 4
                          ? 'bg-rose-400'
                          : i >= 3
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                        : 'bg-slate-700/60'
                      }`}
                    style={{ height: `${35 + i * 16}%` }}
                  />
                ))}
              </div>
              <div className="min-w-[54px] text-center font-mono text-[11px] font-semibold">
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

          {/* Echo-Guard toggle */}
          <button
            onClick={() => setEchoGuard(!echoGuard)}
            title={
              echoGuard
                ? 'Echo-Guard ON: App piano synth muted while mic listens (prevents speaker feedback)'
                : 'Echo-Guard OFF: App synth plays aloud (recommended with headphones)'
            }
            className={`rounded-lg p-1.5 transition-colors ${echoGuard
                ? 'text-emerald-400 hover:bg-slate-800'
                : 'text-slate-500 hover:bg-slate-800 hover:text-slate-300'
              }`}
          >
            {echoGuard ? <Shield className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
          </button>

          {/* Calibrate Mic Button */}
          <button
            onClick={() => setCalibrationOpen(true)}
            title="Calibrate Digital Piano Microphone"
            className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            Tune
          </button>
        </div>

        {/* Account / Sign-In & Sync Pill */}
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          title={
            user.provider === 'firebase'
              ? `${user.displayName} (${syncStatus}) · Click to manage account & sync`
              : `${user.displayName} · Click to sign in, switch profiles, or export backup`
          }
          className="flex h-9 items-center gap-2 rounded-xl border border-slate-800 bg-[#0b0e14] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-500/40 hover:text-white"
        >
          <span className="relative flex h-5 w-5 items-center justify-center">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : user.isGuest ? (
              <User className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-slate-950"
                style={{ backgroundColor: user.avatarColor ?? '#10b981' }}
              >
                {userInitials}
              </span>
            )}
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-[#0b0e14] ${syncDotClass}`}
            />
          </span>
          <span className="hidden max-w-[80px] truncate xl:inline">{shortUserName}</span>
        </button>

        {/* Keyboard & Audio Settings Popover */}
        <div className="relative">
          <button
            onClick={() => setSettingsOpen((o) => !o)}
            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${settingsOpen
                ? 'border-emerald-500/50 bg-slate-800 text-emerald-300'
                : 'border-slate-800 bg-[#0b0e14] text-slate-400 hover:border-slate-700 hover:text-white'
              }`}
            title="Keyboard & Studio Settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

          {settingsOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setSettingsOpen(false)} />
              <div className="absolute right-0 top-11 z-50 w-72 rounded-2xl border border-slate-700/80 bg-[#141a26] p-4 shadow-2xl">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Keyboard & Audio
                </h3>

                <div className="space-y-3.5 text-xs">
                  <div>
                    <label className="mb-1.5 block text-slate-300">Keyboard Range</label>
                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0b0e14] p-1">
                      {(['37', '61', '88'] as KeyboardRangeId[]).map((id) => (
                        <button
                          key={id}
                          onClick={() => setKeyboardRange(id)}
                          className={`rounded-md py-1.5 text-[11px] font-medium transition-colors ${keyboardRange === id
                              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                              : 'text-slate-400 hover:text-slate-200'
                            }`}
                        >
                          {KEYBOARD_RANGES[id].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-slate-800 pt-3">
                    <label className="flex cursor-pointer items-center justify-between text-slate-300">
                      <span>Note Names on Keys</span>
                      <input
                        type="checkbox"
                        checked={showNoteLabels}
                        onChange={(e) => setShowNoteLabels(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between text-slate-300">
                      <span>Finger Numbers (1–5)</span>
                      <input
                        type="checkbox"
                        checked={showFingerNumbers}
                        onChange={(e) => setShowFingerNumbers(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between text-slate-300">
                      <span>Computer Key Hints (QWERTY)</span>
                      <input
                        type="checkbox"
                        checked={showComputerKeys}
                        onChange={(e) => setShowComputerKeys(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                    </label>
                  </div>

                  <div className="border-t border-slate-800 pt-3">
                    <div className="mb-1.5 flex items-center justify-between text-slate-300">
                      <span className="flex items-center gap-1.5">
                        {synthVolume === 0 ? (
                          <VolumeX className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                        App Synth Volume
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {Math.round(synthVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={synthVolume}
                      onChange={(e) => setSynthVolume(parseFloat(e.target.value))}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1.5 border-t border-slate-800 pt-3">
                    <label className="flex cursor-pointer items-center justify-between text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Keyboard className={`h-3.5 w-3.5 ${midiEnabled ? 'text-indigo-400' : 'text-slate-500'}`} />
                        USB MIDI Keyboard
                      </span>
                      <input
                        type="checkbox"
                        checked={midiEnabled}
                        disabled={midiConnecting}
                        onChange={(e) => void setMidiEnabled(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                    </label>
                    <p className="text-[10px] leading-relaxed text-slate-500">
                      Opt-in read-only key input for USB digital pianos. Browser will ask for MIDI permission when enabled.
                    </p>
                    {midiEnabled && (
                      <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 text-[10px] text-indigo-200">
                        {midiConnecting
                          ? 'Requesting browser MIDI access…'
                          : midiDevices.length > 0
                            ? `Connected: ${midiDevices.join(', ')}`
                            : 'Listening — plug in a USB MIDI piano.'}
                      </div>
                    )}
                    {midiError && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[10px] text-rose-200">
                        {midiError}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
