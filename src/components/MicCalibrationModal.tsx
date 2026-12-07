import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mic, MicOff, Shield, Sparkles, Volume2, X } from 'lucide-react';
import { micInputEngine, type PitchDetectionMode } from '../audio/micInput';
import { midiToNoteName } from '../music/notes';
import { usePiano } from '../store/PianoContext';

export const MicCalibrationModal: React.FC = () => {
  const {
    calibrationOpen,
    setCalibrationOpen,
    micRunning,
    micError,
    micTelemetry,
    micConfig,
    updateMicConfig,
    startMic,
    stopMic,
    echoGuard,
    setEchoGuard,
    activeMidiList,
  } = usePiano();

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [measuringNoise, setMeasuringNoise] = useState(false);
  const [noiseMeasureResult, setNoiseMeasureResult] = useState<number | null>(null);
  const [c4Verified, setC4Verified] = useState(false);
  const [triadVerified, setTriadVerified] = useState(false);

  useEffect(() => {
    if (!calibrationOpen) return;
    void micInputEngine.listInputDevices().then(setDevices);
  }, [calibrationOpen, micRunning]);

  // Verify Middle C4 and C Major Triad live during calibration
  useEffect(() => {
    if (!calibrationOpen || !micRunning) return;
    const set = new Set(activeMidiList);
    if (set.has(60)) setC4Verified(true);
    if (set.has(60) && set.has(64) && set.has(67)) setTriadVerified(true);
  }, [calibrationOpen, micRunning, activeMidiList]);

  if (!calibrationOpen) return null;

  const handleMeasureNoise = async () => {
    setMeasuringNoise(true);
    setNoiseMeasureResult(null);
    try {
      if (!micRunning) await startMic();
      const recommendedDb = await micInputEngine.measureNoiseFloor(1400);
      updateMicConfig({ noiseGateDb: recommendedDb });
      setNoiseMeasureResult(recommendedDb);
    } finally {
      setMeasuringNoise(false);
    }
  };

  const primary = micTelemetry.detected[0];

  return (
    <div
      onClick={() => setCalibrationOpen(false)}
      className="safe-top safe-bottom fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0e121c] shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Mic className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Digital Piano Microphone Setup & Calibration
              </h2>
              <p className="text-xs text-slate-400">
                Raw musical capture (browser noise suppression & echo cancellation disabled)
              </p>
            </div>
          </div>
          <button
            onClick={() => setCalibrationOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-sm">
          {micError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {micError}
            </div>
          )}

          {/* Step 1: Device & Start */}
          <div className="rounded-xl border border-slate-800 bg-[#0d111a] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                1. Microphone Input
              </span>
              <button
                onClick={() => (micRunning ? void stopMic() : void startMic(micConfig.deviceId))}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  micRunning
                    ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/25'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                }`}
              >
                {micRunning ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {micRunning ? 'Stop Microphone' : 'Start Listening'}
              </button>
            </div>

            {devices.length > 0 && (
              <select
                value={micConfig.deviceId ?? ''}
                onChange={(e) => {
                  const devId = e.target.value || undefined;
                  updateMicConfig({ deviceId: devId });
                  if (micRunning) void startMic(devId);
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 outline-none focus:border-emerald-500"
              >
                <option value="">Default System Microphone</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Microphone (${d.deviceId.slice(0, 8)})`}
                  </option>
                ))}
              </select>
            )}

            {/* Live Input Meter */}
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Volume2 className="h-3.5 w-3.5" /> Live Input Level
                </span>
                <span className="font-mono text-slate-300">
                  {micRunning ? `${micTelemetry.rmsDb} dB` : 'Inactive'} (Gate: {micConfig.noiseGateDb} dB)
                </span>
              </div>
              <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-75"
                  style={{ width: `${Math.round(micTelemetry.level * 100)}%` }}
                />
                {/* Noise gate marker */}
                <div
                  className="absolute top-0 h-full w-0.5 bg-white shadow"
                  style={{
                    left: `${Math.max(0, Math.min(100, ((micConfig.noiseGateDb + 65) / 55) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Step 2: Noise Gate, Sensitivity & Mode */}
          <div className="rounded-xl border border-slate-800 bg-[#0d111a] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                2. Room Calibration & Sensitivity
              </span>
              <button
                disabled={measuringNoise}
                onClick={() => void handleMeasureNoise()}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {measuringNoise ? 'Stay quiet (1.4s)...' : 'Auto-Calibrate Noise Gate'}
              </button>
            </div>

            {noiseMeasureResult !== null && (
              <p className="text-xs text-emerald-300">
                Room hum profile captured &amp; noise gate calibrated to <strong>{noiseMeasureResult} dB</strong>.
              </p>
            )}

            {/* Quick Ghost-Note Rejection Presets */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-slate-300">Ghost-Key Rejection Preset</span>
                <span className="text-[10px] text-slate-500">Recommended: Strict or Balanced for laptop mics</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-900 p-1">
                {(
                  [
                    { label: 'Strict (Speakers + Mic)', sensitivity: 0.42, noiseGateDb: -40 },
                    { label: 'Balanced', sensitivity: 0.55, noiseGateDb: -44 },
                    { label: 'Sensitive (Line-In)', sensitivity: 0.72, noiseGateDb: -50 },
                  ] as const
                ).map((preset) => {
                  const active = Math.abs(micConfig.sensitivity - preset.sensitivity) < 0.03;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        updateMicConfig({
                          sensitivity: preset.sensitivity,
                          noiseGateDb: preset.noiseGateDb,
                        })
                      }
                      className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-300">Noise Gate</span>
                  <span className="font-mono text-slate-400">{micConfig.noiseGateDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-64}
                  max={-22}
                  step={1}
                  value={micConfig.noiseGateDb}
                  onChange={(e) => updateMicConfig({ noiseGateDb: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-300">Chord Sensitivity</span>
                  <span className="font-mono text-slate-400">
                    {Math.round(micConfig.sensitivity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1.0}
                  step={0.02}
                  value={micConfig.sensitivity}
                  onChange={(e) => updateMicConfig({ sensitivity: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Pitch Detection Mode</label>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900 p-1">
                  {(['auto', 'mono', 'poly'] as PitchDetectionMode[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => updateMicConfig({ mode: m })}
                      className={`rounded-md py-1 text-[11px] font-medium capitalize transition-colors ${
                        micConfig.mode === m
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                  Auto uses fast YIN for single-note drills & polyphonic comb for chords/songs.
                </p>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-300">A4 Reference Tuning</span>
                  <span className="font-mono text-slate-400">{micConfig.a4Hz} Hz</span>
                </div>
                <input
                  type="range"
                  min={432}
                  max={446}
                  step={1}
                  value={micConfig.a4Hz}
                  onChange={(e) => updateMicConfig({ a4Hz: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* Step 3: Live Piano Verification & Echo Guard */}
          <div className="rounded-xl border border-slate-800 bg-[#0d111a] p-4 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              3. Play Check on Your Digital Piano
            </span>

            <div className="grid grid-cols-2 gap-3">
              <div
                className={`flex items-center justify-between rounded-xl border p-3 ${
                  c4Verified
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">Strike Middle C (C4)</div>
                  <div className="text-[11px] text-slate-400">Tests single-note tracking</div>
                </div>
                <CheckCircle2
                  className={`h-5 w-5 ${c4Verified ? 'text-emerald-400' : 'text-slate-600'}`}
                />
              </div>

              <div
                className={`flex items-center justify-between rounded-xl border p-3 ${
                  triadVerified
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">Play C Major (C4-E4-G4)</div>
                  <div className="text-[11px] text-slate-400">Tests polyphonic chords</div>
                </div>
                <CheckCircle2
                  className={`h-5 w-5 ${triadVerified ? 'text-emerald-400' : 'text-slate-600'}`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-slate-900/80 px-3 py-2 text-xs">
              <span className="text-slate-400">Currently Hearing:</span>
              <span className="font-mono font-semibold text-amber-300">
                {micTelemetry.detected.length > 0
                  ? micTelemetry.detected
                      .map(
                        (d) =>
                          `${midiToNoteName(d.midi)} (${d.cents >= 0 ? `+${d.cents}` : d.cents}¢)`
                      )
                      .join(' · ')
                  : primary
                    ? midiToNoteName(primary.midi)
                    : 'Waiting for piano note...'}
              </span>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs">
              <input
                type="checkbox"
                checked={echoGuard}
                onChange={(e) => setEchoGuard(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-500"
              />
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Shield className="h-3.5 w-3.5 text-emerald-400" />
                  Echo-Guard (Recommended without headphones)
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Mutes PianoRain&apos;s internal synth while the microphone listens so your speakers don&apos;t trigger false notes. Turn off if you wear headphones.
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end border-t border-slate-800 px-5 py-3">
          <button
            onClick={() => setCalibrationOpen(false)}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
