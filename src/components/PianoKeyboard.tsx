import React, { useMemo, useRef } from 'react';
import { ChevronDown, ChevronUp, Keyboard } from 'lucide-react';
import { getKeyLayout, KEYBOARD_RANGES, midiToNoteName, midiToPitchClass } from '../music/notes';
import { MIDI_TO_COMPUTER_KEY, usePiano } from '../store/PianoContext';

export const PianoKeyboard: React.FC = () => {
  const {
    keyboardRange,
    minMidi,
    maxMidi,
    activeNotes,
    activeMidiList,
    keyHints,
    showNoteLabels,
    showFingerNumbers,
    showComputerKeys,
    keyboardCollapsed,
    setKeyboardCollapsed,
    triggerNoteOn,
    triggerNoteOff,
  } = usePiano();

  const pointerActiveMidiRef = useRef<number | null>(null);

  const layout = useMemo(() => getKeyLayout(minMidi, maxMidi), [minMidi, maxMidi]);
  const whiteKeys = useMemo(() => layout.filter((k) => !k.isBlack), [layout]);
  const blackKeys = useMemo(() => layout.filter((k) => k.isBlack), [layout]);

  const handlePointerDown = (midi: number, e: React.PointerEvent) => {
    e.preventDefault();
    pointerActiveMidiRef.current = midi;
    triggerNoteOn(midi, 0.8, 'pointer');
  };

  const handlePointerEnter = (midi: number, e: React.PointerEvent) => {
    if (e.buttons !== 1) return;
    if (pointerActiveMidiRef.current !== null && pointerActiveMidiRef.current !== midi) {
      triggerNoteOff(pointerActiveMidiRef.current, 'pointer');
      pointerActiveMidiRef.current = midi;
      triggerNoteOn(midi, 0.78, 'pointer');
    }
  };

  const handlePointerUpOrLeave = () => {
    if (pointerActiveMidiRef.current !== null) {
      triggerNoteOff(pointerActiveMidiRef.current, 'pointer');
      pointerActiveMidiRef.current = null;
    }
  };

  const compactLabels = whiteKeys.length > 42; // 88-key compact sizing
  const activeNotesLabel =
    activeMidiList.length > 0
      ? activeMidiList.slice(0, 4).map((m) => midiToNoteName(m)).join(' · ')
      : null;

  if (keyboardCollapsed) {
    return (
      <div
        role="region"
        aria-label="Interactive Piano Keyboard"
        className="flex h-10 w-full shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#0c0f17] px-4 text-xs"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            <Keyboard className="h-3 w-3" />
            Piano Docked
          </span>
          <span className="text-[11px] text-slate-400">
            {KEYBOARD_RANGES[keyboardRange].shortLabel}
            {activeNotesLabel ? ` · Playing ${activeNotesLabel}` : ' · Expand anytime to play on screen'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setKeyboardCollapsed(false)}
          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:border-emerald-400/40 hover:text-white"
        >
          Show Piano
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="relative flex h-[170px] w-full shrink-0 flex-col select-none border-t border-white/[0.08] bg-[#080a0f] shadow-[0_-10px_36px_rgba(0,0,0,0.65)] sm:h-[186px]"
      onPointerUp={handlePointerUpOrLeave}
      onPointerLeave={handlePointerUpOrLeave}
      role="region"
      aria-label="Interactive Piano Keyboard"
    >
      {/* Whisper-thin Obsidian Piano Control Strip */}
      <div className="flex h-6 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#0c0f17] px-3 text-[10px] text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-300">{KEYBOARD_RANGES[keyboardRange].shortLabel}</span>
          {activeNotesLabel ? (
            <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 font-mono font-semibold text-emerald-300">
              {activeNotesLabel}
            </span>
          ) : (
            <span className="hidden text-slate-500 sm:inline">Click keys or use QWERTY / Mic / MIDI</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setKeyboardCollapsed(true)}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-100"
          title="Collapse piano keyboard for more workspace"
        >
          Hide Piano
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>

      {/* Acoustic Crimson Felt Rail */}
      <div className="h-1.5 w-full shrink-0 bg-gradient-to-r from-rose-950 via-red-900/85 to-rose-950 shadow-inner" />

      <div className="relative min-h-0 flex-1 w-full">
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
              onPointerDown={(e) => handlePointerDown(key.midi, e)}
              onPointerEnter={(e) => handlePointerEnter(key.midi, e)}
              style={{
                left: `${key.x * 100}%`,
                width: `${key.width * 100}%`,
              }}
              className={`absolute top-0 bottom-0 flex flex-col items-center justify-end rounded-b-md border-r border-slate-400/70 pb-1.5 transition-colors duration-75 ${bgClass} ${
                hint?.waiting ? 'ring-2 ring-inset ring-amber-400' : ''
              }`}
            >
              {/* Scale dot */}
              {hint?.scaleDot && !hint.finger && (
                <span
                  className={`mb-1 h-2.5 w-2.5 rounded-full ${
                    hint.isRoot
                      ? 'bg-amber-500 ring-2 ring-amber-200'
                      : 'bg-emerald-600/80'
                  }`}
                />
              )}

              {/* Finger Number Badge */}
              {showFingerNumbers && hint?.finger !== undefined && (
                <span
                  className={`mb-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white shadow ${
                    hint.targetHand === 'left' ? 'bg-indigo-600' : 'bg-emerald-600'
                  }`}
                >
                  {hint.finger}
                </span>
              )}

              {/* Computer keyboard key hint */}
              {showComputerKeys && qwerty && !compactLabels && (
                <span className="mb-0.5 rounded bg-slate-800/15 px-1 font-mono text-[9px] font-semibold text-slate-600">
                  {qwerty}
                </span>
              )}

              {/* Note Name Label */}
              {showNoteLabels && (!compactLabels || isC) && (
                <span
                  className={`font-mono leading-none font-semibold ${
                    compactLabels ? 'text-[8px]' : 'text-[10px]'
                  } ${
                    isMiddleC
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
              onPointerDown={(e) => handlePointerDown(key.midi, e)}
              onPointerEnter={(e) => handlePointerEnter(key.midi, e)}
              style={{
                left: `${key.x * 100}%`,
                width: `${key.width * 100}%`,
              }}
              className={`absolute top-0 z-10 flex h-[62%] flex-col items-center justify-end rounded-b-md border-x border-b border-slate-950 pb-1.5 shadow-[0_5px_10px_rgba(0,0,0,0.65)] transition-colors duration-75 ${bgClass} ${
                hint?.waiting ? 'ring-2 ring-amber-300' : ''
              }`}
            >
              {hint?.scaleDot && !hint.finger && (
                <span
                  className={`mb-1 h-2 w-2 rounded-full ${
                    hint.isRoot ? 'bg-amber-400 ring-2 ring-amber-200' : 'bg-emerald-400'
                  }`}
                />
              )}

              {showFingerNumbers && hint?.finger !== undefined && (
                <span className="mb-1 flex h-4 w-4 items-center justify-center rounded-full bg-white/95 text-[9px] font-bold text-slate-900 shadow">
                  {hint.finger}
                </span>
              )}

              {showComputerKeys && qwerty && !compactLabels && (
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
