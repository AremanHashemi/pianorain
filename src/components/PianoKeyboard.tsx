import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Keyboard } from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import { getKeyLayout, midiToNoteName, midiToPitchClass } from '../music/notes';
import { MIDI_TO_COMPUTER_KEY, usePiano } from '../store/PianoContext';

function computePointerVelocity(
  e: React.PointerEvent,
  rotatedStage: boolean,
  baseBias = 0
): number {
  const rect = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect();
  let vel = 0.78;
  if (rect) {
    if (rotatedStage && rect.width > 8) {
      // In 90° clockwise rotated stage, felt rail is at rect.right and key tip is at rect.left
      const ratio = Math.max(0, Math.min(1, (rect.right - e.clientX) / rect.width));
      vel = 0.5 + ratio * 0.44;
    } else if (!rotatedStage && rect.height > 8) {
      // Normal orientation: top near felt rail = softer (0.50), bottom tip = stronger (0.94)
      const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      vel = 0.5 + ratio * 0.44;
    }
  }
  const humanize = (Math.random() - 0.5) * 0.05;
  return Math.max(0.35, Math.min(0.98, vel + baseBias + humanize));
}

export const PianoKeyboard: React.FC = () => {
  const {
    mode,
    activeKeyRangeLabel,
    minMidi,
    maxMidi,
    isMobilePortraitWindow,
    mobileOctaveStart,
    setMobileOctaveStart,
    activeNotes,
    activeMidiList,
    keyHints,
    showNoteLabels,
    showFingerNumbers,
    showComputerKeys,
    keyboardCollapsed,
    setKeyboardCollapsed,
    sustainActive,
    sustainLatched,
    setSustainLatched,
    isMobile,
    isCompactLandscape,
    rotatedStage,
    triggerNoteOn,
    triggerNoteOff,
  } = usePiano();

  // Multi-touch pointer map (pointerId -> active MIDI note) so iPhone/iPad chords work cleanly
  const activePointersRef = useRef<Map<number, number>>(new Map());

  const layout = useMemo(() => getKeyLayout(minMidi, maxMidi), [minMidi, maxMidi]);
  const whiteKeys = useMemo(() => layout.filter((k) => !k.isBlack), [layout]);
  const blackKeys = useMemo(() => layout.filter((k) => k.isBlack), [layout]);

  const countPointersOnMidi = useCallback((midi: number): number => {
    let count = 0;
    for (const m of activePointersRef.current.values()) {
      if (m === midi) count++;
    }
    return count;
  }, []);

  const releasePointer = useCallback(
    (pointerId: number) => {
      const midi = activePointersRef.current.get(pointerId);
      if (midi === undefined) return;
      activePointersRef.current.delete(pointerId);
      if (countPointersOnMidi(midi) === 0) {
        triggerNoteOff(midi, 'pointer');
      }
    },
    [countPointersOnMidi, triggerNoteOff]
  );

  const releaseAllPointers = useCallback(() => {
    const midis = new Set(activePointersRef.current.values());
    activePointersRef.current.clear();
    for (const midi of midis) {
      triggerNoteOff(midi, 'pointer');
    }
  }, [triggerNoteOff]);

  useEffect(() => {
    window.addEventListener('blur', releaseAllPointers);
    return () => {
      window.removeEventListener('blur', releaseAllPointers);
      releaseAllPointers();
    };
  }, [releaseAllPointers]);

  const handleKeyPointerDown = (midi: number, e: React.PointerEvent) => {
    e.preventDefault();
    pianoSynth.unlockAudio();

    const prevMidi = activePointersRef.current.get(e.pointerId);
    if (prevMidi === midi) return;
    if (prevMidi !== undefined) {
      releasePointer(e.pointerId);
    }

    activePointersRef.current.set(e.pointerId, midi);
    if (e.pointerType === 'touch' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(6);
    }
    triggerNoteOn(midi, computePointerVelocity(e, rotatedStage), 'pointer');
  };

  // Supports touch glissandos (finger sliding across keys) + multi-touch chords
  const handleContainerPointerMove = (e: React.PointerEvent) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    if (typeof document.elementFromPoint !== 'function') return;

    const hitEl = document.elementFromPoint(e.clientX, e.clientY);
    const keyBtn = hitEl?.closest?.('[data-midi]') as HTMLElement | null;
    if (!keyBtn) return;

    const nextMidi = Number(keyBtn.getAttribute('data-midi'));
    if (!Number.isInteger(nextMidi)) return;

    const currentMidi = activePointersRef.current.get(e.pointerId);
    if (currentMidi !== undefined && currentMidi !== nextMidi) {
      releasePointer(e.pointerId);
      activePointersRef.current.set(e.pointerId, nextMidi);
      triggerNoteOn(nextMidi, computePointerVelocity(e, rotatedStage, -0.04), 'pointer');
    }
  };

  // Fallback for desktop mouse drag across keys
  const handleKeyPointerEnter = (midi: number, e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons !== 1) return;
    const currentMidi = activePointersRef.current.get(e.pointerId);
    if (currentMidi !== undefined && currentMidi !== midi) {
      releasePointer(e.pointerId);
      activePointersRef.current.set(e.pointerId, midi);
      triggerNoteOn(midi, computePointerVelocity(e, rotatedStage, -0.04), 'pointer');
    }
  };

  const handlePointerEnd = (e: React.PointerEvent) => {
    releasePointer(e.pointerId);
  };

  const compactLabels = whiteKeys.length > 38;
  const activeNotesLabel =
    activeMidiList.length > 0
      ? activeMidiList.slice(0, 4).map((m) => midiToNoteName(m)).join(' · ')
      : null;

  if (keyboardCollapsed && !rotatedStage) {
    // When MobileBottomTabBar sits directly below this bar on mobile portrait, don't double-pad bottom safe area
    const bottomTabBelow = isMobile && !isCompactLandscape;
    return (
      <div
        role="region"
        aria-label="Interactive Piano Keyboard"
        className={`${bottomTabBelow ? 'pb-1.5' : 'safe-bottom'} flex min-h-10 w-full shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#0c0f17] px-3 pt-1.5 text-xs sm:px-4`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-400/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            <Keyboard className="h-3 w-3" />
            Piano Docked
          </span>
          <span className="truncate text-[11px] text-slate-400">
            {activeKeyRangeLabel}
            {activeNotesLabel ? ` · Playing ${activeNotesLabel}` : ' · Expand anytime to play'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setKeyboardCollapsed(false)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:border-emerald-400/40 hover:text-white"
        >
          Show Piano
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const isMobileRotated = rotatedStage || isCompactLandscape;
  const showQwertyHints = showComputerKeys && !compactLabels && !isMobile && !isMobileRotated;
  const showHideTab = (mode === 'daily-guide' || mode === 'progress') && !rotatedStage;
  const showSustainTab = mode !== 'falling-notes' && !rotatedStage;

  // Responsive keyboard height: include home-indicator clearance inside calc() so iOS standalone
  // safe-area padding never crushes the playable key height or leaves an awkward oversized black slab.
  const keyboardHeightClass = rotatedStage
    ? 'h-[26%] min-h-[76px] max-h-[108px]'
    : isCompactLandscape
      ? 'h-[calc(26dvh+min(14px,env(safe-area-inset-bottom,0px)))] min-h-[76px] max-h-[118px]'
      : isMobilePortraitWindow
        ? 'h-[calc(11rem+min(22px,env(safe-area-inset-bottom,0px)))]'
        : 'h-36 sm:h-40';

  return (
    <div
      className={`relative flex w-full shrink-0 flex-col select-none touch-none bg-[#080a0f] shadow-[0_-6px_28px_rgba(0,0,0,0.6)] ${keyboardHeightClass} ${isMobile ? 'safe-bottom-play' : ''
        }`}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') releasePointer(e.pointerId);
      }}
      role="region"
      aria-label="Interactive Piano Keyboard"
    >
      {/* GarageBand-style Playable Octave Mini-Map Rail (mobile portrait only) */}
      {isMobilePortraitWindow && (
        <div
          data-testid="mobile-octave-rail"
          className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0c1019] px-2 text-[10px]"
        >
          <button
            type="button"
            aria-label="Shift keyboard down one octave"
            disabled={mobileOctaveStart <= 36}
            onClick={() => setMobileOctaveStart(mobileOctaveStart - 12)}
            className="flex h-6 min-w-9 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.04] text-slate-300 disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <div
            className="relative flex h-5 flex-1 cursor-pointer items-center rounded-md bg-slate-800/80 px-0.5"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              const octSteps = [36, 48, 60, 72];
              const idx = Math.min(octSteps.length - 1, Math.floor(ratio * octSteps.length));
              setMobileOctaveStart(octSteps[idx]);
            }}
            title="Tap to slide playable 2-octave window"
          >
            <div
              className="h-3.5 w-[40%] rounded bg-emerald-400/30 ring-1 ring-emerald-400 transition-all duration-150"
              style={{ marginLeft: `${((mobileOctaveStart - 36) / 36) * 60}%` }}
            />
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold text-slate-100">
              {activeKeyRangeLabel}
            </span>
          </div>

          <button
            type="button"
            aria-label="Shift keyboard up one octave"
            disabled={mobileOctaveStart >= 72}
            onClick={() => setMobileOctaveStart(mobileOctaveStart + 12)}
            className="flex h-6 min-w-9 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.04] text-slate-300 disabled:opacity-35"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* Floating Sustain Pedal toggle on non-waterfall modes (hold Space or MIDI CC64 anytime) */}
      {showSustainTab && (
        <button
          type="button"
          onClick={() => setSustainLatched(!sustainLatched)}
          aria-pressed={sustainActive}
          className={`absolute -top-6 left-3 z-20 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 px-2.5 py-1 text-[10px] font-medium backdrop-blur transition-colors ${sustainActive
              ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
              : 'border-white/[0.1] bg-[#0c0f17]/95 text-slate-400 hover:text-slate-100'
            }`}
          title="Toggle Sustain (Damper) Pedal — or hold Spacebar / press USB MIDI pedal"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${sustainActive ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]' : 'bg-slate-600'
              }`}
          />
          Sustain{sustainActive ? ' On' : ''}
        </button>
      )}

      {/* Subtle Hide Piano tab only on reading/dashboard modes (never in Falling Notes or play modes) */}
      {showHideTab && (
        <button
          type="button"
          onClick={() => setKeyboardCollapsed(true)}
          className="absolute -top-6 right-3 z-20 inline-flex items-center gap-1 rounded-t-lg border border-b-0 border-white/[0.1] bg-[#0c0f17]/95 px-2.5 py-1 text-[10px] font-medium text-slate-400 backdrop-blur transition-colors hover:text-slate-100"
          title="Collapse piano keyboard for more workspace"
        >
          Hide Piano
          <ChevronDown className="h-3 w-3" />
        </button>
      )}

      {/* Flush Acoustic Crimson Felt Rail (warms to amber when sustain pedal is held) */}
      <div
        className={`h-[3px] w-full shrink-0 transition-colors duration-150 ${sustainActive
            ? 'bg-gradient-to-r from-amber-700 via-amber-400 to-amber-700 shadow-[0_0_10px_rgba(251,191,36,0.45)]'
            : 'bg-gradient-to-r from-rose-950 via-red-800/90 to-rose-950'
          }`}
      />

      <div className="relative min-h-0 flex-1 w-full touch-none">
        {/* White Keys */}
        {whiteKeys.map((key) => {
          const active = activeNotes.get(key.midi);
          const hint = keyHints.get(key.midi);
          const isMiddleC = key.midi === 60;
          const isC = midiToPitchClass(key.midi) === 0;
          const qwerty = MIDI_TO_COMPUTER_KEY[key.midi];

          let bgClass =
            'bg-gradient-to-b from-[#f8fafc] via-[#f1f5f9] to-[#e2e8f0] hover:from-white hover:to-[#eef2f7]';

          if (hint?.feedback === 'wrong') {
            bgClass = 'bg-gradient-to-b from-rose-300 to-rose-500';
          } else if (hint?.feedback === 'correct') {
            bgClass = 'bg-gradient-to-b from-emerald-300 to-emerald-500';
          } else if (active) {
            bgClass =
              active.source === 'mic'
                ? 'bg-gradient-to-b from-amber-200 via-amber-300 to-amber-400 shadow-[inset_0_3px_10px_rgba(180,83,9,0.45)]'
                : 'bg-gradient-to-b from-emerald-200 via-emerald-300 to-emerald-400 shadow-[inset_0_3px_10px_rgba(6,95,70,0.4)]';
          } else if (hint?.targetHand === 'right') {
            bgClass = 'bg-gradient-to-b from-emerald-100 via-emerald-200/90 to-emerald-300';
          } else if (hint?.targetHand === 'left') {
            bgClass = 'bg-gradient-to-b from-indigo-100 via-indigo-200/90 to-indigo-300';
          } else if (hint?.targetHand === 'both') {
            bgClass = 'bg-gradient-to-b from-teal-100 via-cyan-200/90 to-indigo-300';
          }

          return (
            <button
              key={key.midi}
              type="button"
              data-midi={key.midi}
              onPointerDown={(e) => handleKeyPointerDown(key.midi, e)}
              onPointerEnter={(e) => handleKeyPointerEnter(key.midi, e)}
              style={{
                left: `${key.x * 100}%`,
                width: `${key.width * 100}%`,
              }}
              className={`absolute top-0 bottom-0 flex touch-none flex-col items-center justify-end rounded-b-md border-r border-slate-400/70 transition-all duration-75 ${isMobileRotated ? 'pb-1' : 'pb-1.5'} ${bgClass} ${active ? 'piano-key-pressed' : ''} ${hint?.waiting ? 'ring-2 ring-inset ring-amber-400' : ''
                }`}
            >
              {/* Scale dot */}
              {hint?.scaleDot && !hint.finger && (
                <span
                  className={`mb-1 h-2.5 w-2.5 rounded-full ${hint.isRoot
                      ? 'bg-amber-500 ring-2 ring-amber-200'
                      : 'bg-emerald-600/80'
                    }`}
                />
              )}

              {/* Finger Number Badge */}
              {showFingerNumbers && hint?.finger !== undefined && (
                <span
                  className={`flex items-center justify-center rounded-full font-bold text-white shadow ${isMobileRotated ? 'mb-0.5 h-4 w-4 text-[9px]' : 'mb-1 h-5 w-5 text-[10px]'} ${hint.targetHand === 'left' ? 'bg-indigo-600' : 'bg-emerald-600'
                    }`}
                >
                  {hint.finger}
                </span>
              )}

              {/* Computer keyboard key hint (desktop only) */}
              {showQwertyHints && qwerty && (
                <span className="mb-0.5 rounded bg-slate-800/15 px-1 font-mono text-[9px] font-semibold text-slate-600">
                  {qwerty}
                </span>
              )}

              {/* Note Name Label */}
              {showNoteLabels && (!compactLabels || isC) && (
                <span
                  className={`font-mono leading-none font-semibold ${compactLabels || isMobileRotated ? 'text-[8px]' : 'text-[10px]'
                    } ${isMiddleC
                      ? 'rounded bg-amber-500/20 px-1 py-0.5 text-amber-800'
                      : active
                        ? 'text-slate-950'
                        : 'text-slate-500'
                    }`}
                >
                  {midiToNoteName(key.midi)}
                </span>
              )}
            </button>
          );
        })}

        {/* Black Keys */}
        {blackKeys.map((key) => {
          const active = activeNotes.get(key.midi);
          const hint = keyHints.get(key.midi);
          const qwerty = MIDI_TO_COMPUTER_KEY[key.midi];

          let bgClass =
            'bg-gradient-to-b from-[#272f40] via-[#131722] to-[#0a0d14] hover:from-[#333d54]';

          if (hint?.feedback === 'wrong') {
            bgClass = 'bg-gradient-to-b from-rose-400 to-rose-600';
          } else if (hint?.feedback === 'correct') {
            bgClass = 'bg-gradient-to-b from-emerald-400 to-emerald-600';
          } else if (active) {
            bgClass =
              active.source === 'mic'
                ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500'
                : 'bg-gradient-to-b from-emerald-300 via-emerald-400 to-emerald-500';
          } else if (hint?.targetHand === 'right') {
            bgClass = 'bg-gradient-to-b from-emerald-500 to-emerald-700';
          } else if (hint?.targetHand === 'left') {
            bgClass = 'bg-gradient-to-b from-indigo-500 to-indigo-700';
          } else if (hint?.targetHand === 'both') {
            bgClass = 'bg-gradient-to-b from-cyan-500 to-indigo-600';
          }

          return (
            <button
              key={key.midi}
              type="button"
              data-midi={key.midi}
              onPointerDown={(e) => handleKeyPointerDown(key.midi, e)}
              onPointerEnter={(e) => handleKeyPointerEnter(key.midi, e)}
              style={{
                left: `${key.x * 100}%`,
                width: `${key.width * 100}%`,
              }}
              className={`absolute top-0 z-10 flex touch-none flex-col items-center justify-end rounded-b-md border-x border-b border-slate-950 shadow-[0_5px_10px_rgba(0,0,0,0.65)] transition-all duration-75 ${isMobileRotated ? 'h-[58%] pb-1' : 'h-[62%] pb-1.5'} ${bgClass} ${active ? 'piano-key-pressed shadow-[0_2px_4px_rgba(0,0,0,0.85)]' : ''} ${hint?.waiting ? 'ring-2 ring-amber-300' : ''
                }`}
            >
              {hint?.scaleDot && !hint.finger && (
                <span
                  className={`mb-1 h-2 w-2 rounded-full ${hint.isRoot ? 'bg-amber-400 ring-2 ring-amber-200' : 'bg-emerald-400'
                    }`}
                />
              )}

              {showFingerNumbers && hint?.finger !== undefined && (
                <span className="mb-1 flex h-4 w-4 items-center justify-center rounded-full bg-white/95 text-[9px] font-bold text-slate-900 shadow">
                  {hint.finger}
                </span>
              )}

              {showQwertyHints && qwerty && (
                <span className="font-mono text-[8px] font-semibold text-slate-300/80">
                  {qwerty}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
