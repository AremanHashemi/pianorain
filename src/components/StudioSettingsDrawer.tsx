import React, { useEffect } from 'react';
import {
  Check,
  ChevronLeft,
  Cloud,
  Keyboard,
  Mic,
  Moon,
  Music2,
  Shield,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PIANO_PRESET_LIST, PIANO_PRESETS } from '../audio/pianoPresets';
import { pianoSynth } from '../audio/pianoSynth';
import { KEYBOARD_RANGES, type KeyboardRangeId } from '../music/notes';
import { useAuth } from '../store/AuthContext';
import { usePiano } from '../store/PianoContext';

export const StudioSettingsDrawer: React.FC = () => {
  const {
    settingsOpen,
    setSettingsOpen,
    keyboardRange,
    setKeyboardRange,
    fitToSong,
    setFitToSong,
    showNoteLabels,
    setShowNoteLabels,
    showFingerNumbers,
    setShowFingerNumbers,
    showComputerKeys,
    setShowComputerKeys,
    keyboardCollapsed,
    setKeyboardCollapsed,
    theme,
    setTheme,
    synthVolume,
    setSynthVolume,
    pianoPreset,
    setPianoPreset,
    reverbMix,
    setReverbMix,
    sustainLatched,
    setSustainLatched,
    sampleStatus,
    sampleLoadedCount,
    sampleTotalCount,
    echoGuard,
    setEchoGuard,
    micRunning,
    setCalibrationOpen,
    midiEnabled,
    midiConnecting,
    midiError,
    setMidiEnabled,
    midiDevices,
  } = usePiano();

  const { user, syncStatus, setAuthModalOpen } = useAuth();

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, setSettingsOpen]);

  if (!settingsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Studio Settings"
    >
      {/* Clickable backdrop */}
      <div className="flex-1" onClick={() => setSettingsOpen(false)} />

      {/* Slide-over Obsidian Sheet */}
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/[0.1] bg-[#0e121c] shadow-2xl">
        {/* Notch-Safe Header with clear < Back button and Close action */}
        <div className="safe-top-drawer flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-4 pb-3.5 sm:px-5">
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label="Back to Studio"
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.05] pr-3 pl-2 text-xs font-semibold text-slate-100 transition-colors hover:border-emerald-400/40 hover:bg-white/[0.1]"
          >
            <ChevronLeft className="h-4 w-4 text-emerald-300" />
            <span>Back</span>
          </button>

          <div className="min-w-0 text-center">
            <h2 className="truncate text-sm font-bold text-white">Studio Settings</h2>
            <p className="truncate text-[10px] text-slate-400">Keyboard, display, audio &amp; MIDI</p>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label="Close Studio Settings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Sections */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pt-4 pb-6 text-xs">
          {/* 1. Keyboard & Display */}
          <section className="space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#131826] p-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Keyboard &amp; Display
            </h3>

            <div>
              <label className="mb-1.5 block font-medium text-slate-300">Appearance</label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#090c12] p-1">
                <button
                  type="button"
                  onClick={() => setTheme('obsidian')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${theme === 'obsidian'
                      ? 'bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/40'
                      : 'text-slate-400 hover:text-slate-200'
                    }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  Obsidian Dark
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('daylight')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${theme === 'daylight'
                      ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                      : 'text-slate-400 hover:text-slate-200'
                    }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  Daylight Ivory
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-slate-300">Keyboard Range</label>
              <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#090c12] p-1">
                {(['25', '37', '61', '88'] as KeyboardRangeId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setKeyboardRange(id)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold transition-all ${keyboardRange === id
                        ? 'bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/40'
                        : 'text-slate-400 hover:text-slate-200'
                      }`}
                  >
                    {KEYBOARD_RANGES[id].shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
              <label className="flex cursor-pointer items-center justify-between text-slate-200">
                <span>
                  <span className="block">Fit Keys to Song (Falling Notes)</span>
                  <span className="block text-[10px] text-slate-400">
                    Cuts piano width to only the notes played in the song
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={fitToSong}
                  onChange={(e) => setFitToSong(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-slate-200">
                <span>Note Names on Keys</span>
                <input
                  type="checkbox"
                  checked={showNoteLabels}
                  onChange={(e) => setShowNoteLabels(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-slate-200">
                <span>Finger Numbers (1–5)</span>
                <input
                  type="checkbox"
                  checked={showFingerNumbers}
                  onChange={(e) => setShowFingerNumbers(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-slate-200">
                <span>Computer Key Hints (QWERTY)</span>
                <input
                  type="checkbox"
                  checked={showComputerKeys}
                  onChange={(e) => setShowComputerKeys(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-slate-200">
                <span>Collapse Piano Keyboard Dock</span>
                <input
                  type="checkbox"
                  checked={keyboardCollapsed}
                  onChange={(e) => setKeyboardCollapsed(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
              </label>
            </div>
          </section>

          {/* 2. Audio & Microphone */}
          <section className="space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#131826] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Audio &amp; Microphone
              </h3>
              <button
                type="button"
                onClick={() => pianoSynth.playChord([48, 55, 60, 64, 67], 48, 1.4, true)}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-400/20"
              >
                <Music2 className="h-3 w-3" />
                Test Sound
              </button>
            </div>

            {/* Piano Sound Preset */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="font-medium text-slate-300">Piano Sound</label>
                {PIANO_PRESETS[pianoPreset].usesSamples && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${sampleStatus === 'ready'
                        ? 'bg-emerald-400/15 text-emerald-300'
                        : sampleStatus === 'loading'
                          ? 'bg-amber-400/15 text-amber-300'
                          : 'bg-white/[0.06] text-slate-400'
                      }`}
                  >
                    {sampleStatus === 'ready'
                      ? 'Yamaha C5 Ready'
                      : sampleStatus === 'loading'
                        ? `Loading (${sampleLoadedCount}/${sampleTotalCount})`
                        : sampleStatus === 'fallback'
                          ? 'Acoustic Synth Fallback'
                          : 'Loads on first key'}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#090c12] p-1">
                {PIANO_PRESET_LIST.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setPianoPreset(preset.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-left transition-all ${pianoPreset === preset.id
                        ? 'bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-400/40'
                        : 'text-slate-400 hover:bg-white/[0.03] hover:text-slate-200'
                      }`}
                  >
                    <div className="text-[11px] font-semibold">{preset.label}</div>
                    <div className="text-[9px] text-slate-400 line-clamp-1">
                      {preset.usesSamples ? 'Multi-sampled' : 'Web Audio synth'}
                    </div>
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] text-slate-400">
                {PIANO_PRESETS[pianoPreset].description}
              </p>
              <div className="mt-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                iPhone tip: Make sure the side Silent Switch is turned off to hear piano playback.
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-3">
              <div className="mb-1.5 flex items-center justify-between text-slate-200">
                <span className="flex items-center gap-1.5 font-medium">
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

            <div>
              <div className="mb-1.5 flex items-center justify-between text-slate-200">
                <span className="flex items-center gap-1.5 font-medium">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  Hall Reverb
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {Math.round(reverbMix * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={reverbMix}
                onChange={(e) => setReverbMix(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between border-t border-white/[0.06] pt-3 text-slate-200">
              <span>
                <span className="block font-medium">Sustain Pedal Latch</span>
                <span className="block text-[10px] text-slate-400">
                  Or hold Spacebar / press USB MIDI CC64 pedal
                </span>
              </span>
              <input
                type="checkbox"
                checked={sustainLatched}
                onChange={(e) => setSustainLatched(e.target.checked)}
                className="h-4 w-4 accent-amber-400"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between border-t border-white/[0.06] pt-3 text-slate-200">
              <span className="flex items-center gap-1.5">
                <Shield className={`h-3.5 w-3.5 ${echoGuard ? 'text-emerald-400' : 'text-slate-500'}`} />
                Echo-Guard (mute synth while mic listens)
              </span>
              <input
                type="checkbox"
                checked={echoGuard}
                onChange={(e) => setEchoGuard(e.target.checked)}
                className="h-4 w-4 accent-emerald-400"
              />
            </label>

            <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0b0e16] px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Mic className={`h-4 w-4 ${micRunning ? 'text-amber-400' : 'text-slate-500'}`} />
                <div>
                  <div className="font-semibold text-slate-200">Microphone Pitch Calibration</div>
                  <div className="text-[10px] text-slate-400">
                    {micRunning ? 'Microphone is actively listening' : 'Noise gate, sensitivity & A4 tuning'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setCalibrationOpen(true);
                }}
                className="rounded-lg bg-amber-400/15 px-3 py-1.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/30 transition-colors hover:bg-amber-400/25"
              >
                Calibrate
              </button>
            </div>
          </section>

          {/* 3. Opt-In USB MIDI Keyboard */}
          <section className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#131826] p-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Hardware Input
            </h3>

            <label className="flex cursor-pointer items-center justify-between text-slate-200">
              <span className="flex items-center gap-1.5 font-medium">
                <Keyboard className={`h-3.5 w-3.5 ${midiEnabled ? 'text-indigo-400' : 'text-slate-500'}`} />
                USB MIDI Keyboard
              </span>
              <input
                type="checkbox"
                checked={midiEnabled}
                disabled={midiConnecting}
                onChange={(e) => void setMidiEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-400"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Opt-in read-only key input for USB digital pianos. Your browser will ask for MIDI permission only when enabled.
            </p>
            {midiEnabled && (
              <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-3 py-2 text-[11px] text-indigo-200">
                {midiConnecting
                  ? 'Requesting browser MIDI access…'
                  : midiDevices.length > 0
                    ? `Connected: ${midiDevices.join(', ')}`
                    : 'Listening — plug in a USB MIDI piano.'}
              </div>
            )}
            {midiError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                {midiError}
              </div>
            )}
          </section>

          {/* 4. Account & Sync Shortcut */}
          <section className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#131826] p-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
                <Cloud className="h-4 w-4" />
              </div>
              <div>
                <div className="font-semibold text-white">{user.displayName}</div>
                <div className="text-[10px] text-slate-400">
                  {user.provider === 'firebase' ? `Firebase Cloud Sync (${syncStatus})` : 'Local profiles & JSON backup'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setAuthModalOpen(true);
              }}
              className="rounded-lg border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.1]"
            >
              Manage
            </button>
          </section>
        </div>

        {/* Sticky Thumb-Zone Footer so mobile users can always return immediately */}
        <div className="safe-bottom-footer shrink-0 border-t border-white/[0.08] bg-[#0e121c]/95 px-5 pt-3 backdrop-blur-md">
          <button
            type="button"
            data-testid="settings-done-button"
            onClick={() => setSettingsOpen(false)}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm shadow-emerald-400/20 transition-colors hover:bg-emerald-300"
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  );
};
