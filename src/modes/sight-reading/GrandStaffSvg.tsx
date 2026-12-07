import React from 'react';
import {
  KEY_SIGNATURES,
  midiToNoteName,
  midiToStaffPosition,
  type KeySignatureId,
} from '../../music/notes';

export interface StaffCueNote {
  id: string;
  midi: number;
  /** Optional stacked MIDI notes for dyad / triad chord-shape reading */
  chordMidis?: number[];
  clef: 'treble' | 'bass';
  status: 'done' | 'current' | 'upcoming';
}

interface GrandStaffSvgProps {
  mode: 'treble' | 'bass' | 'grand';
  keySignature?: KeySignatureId;
  notes: StaffCueNote[];
  /** Optional ghost note shown at the current note's X position when a wrong note was played */
  wrongGhost?: { midi: number; clef: 'treble' | 'bass' } | null;
  /** Optional live notes rendered stacked at center (used in Free-Play Studio) */
  liveStackMidis?: number[];
  showNoteNames?: boolean;
  /** Highlights the 5 universal landmark reference notes (C4, G4, C5, F3, C3) */
  showLandmarks?: boolean;
  compact?: boolean;
}

const LINE_SPACING = 14; // pixels between adjacent staff lines
const STEP_PX = LINE_SPACING / 2; // 7px per diatonic step

// Standard key signature accidental positions in clefStep units (0 = bottom line, 8 = top line)
const TREBLE_SHARP_STEPS = [8, 5, 9, 6, 3]; // F5, C5, G5, D5, A4
const BASS_SHARP_STEPS = [6, 3, 7, 4, 1];   // F3, C3, G3, D3, A2
const TREBLE_FLAT_STEPS = [4, 7, 3, 6, 2];  // B4, E5, A4, D5, G4
const BASS_FLAT_STEPS = [2, 5, 1, 4, 0];    // B2, E3, A2, D3, G2

function accidentalGlyph(acc: 'sharp' | 'flat' | 'natural' | 'none'): string {
  if (acc === 'sharp') return '♯';
  if (acc === 'flat') return '♭';
  if (acc === 'natural') return '♮';
  return '';
}

export const GrandStaffSvg: React.FC<GrandStaffSvgProps> = ({
  mode,
  keySignature = 'C',
  notes,
  wrongGhost,
  liveStackMidis,
  showNoteNames = false,
  showLandmarks = false,
  compact = false,
}) => {
  const showTreble = mode === 'treble' || mode === 'grand';
  const showBass = mode === 'bass' || mode === 'grand';

  const trebleTopY = compact ? 38 : 54;
  const bassTopY = mode === 'grand' ? trebleTopY + (compact ? 104 : 118) : compact ? 38 : 54;
  const svgHeight = mode === 'grand' ? bassTopY + (compact ? 94 : 108) : trebleTopY + (compact ? 104 : 116);
  const svgWidth = compact ? 340 : 760;

  // Helper: bottom line (clefStep = 0) is topY + 4 * LINE_SPACING
  const stepToY = (clef: 'treble' | 'bass', clefStep: number): number => {
    const topY = clef === 'treble' ? trebleTopY : bassTopY;
    const bottomLineY = topY + 4 * LINE_SPACING;
    return bottomLineY - clefStep * STEP_PX;
  };

  const keyInfo = KEY_SIGNATURES[keySignature];
  const accCount = Math.abs(keyInfo.accidentals);
  const isSharpSig = keyInfo.accidentals > 0;
  const sigStartX = 76;
  const notesStartX = sigStartX + accCount * 13 + (compact ? 38 : 54);
  const noteGap = compact ? 52 : Math.min(76, (svgWidth - notesStartX - 36) / Math.max(1, notes.length));

  const renderStaffLines = (topY: number) => (
    <g>
      {[0, 1, 2, 3, 4].map((i) => (
        <line
          key={i}
          x1={26}
          y1={topY + i * LINE_SPACING}
          x2={svgWidth - 20}
          y2={topY + i * LINE_SPACING}
          stroke="#475569"
          strokeWidth={1.25}
        />
      ))}
    </g>
  );

  const renderKeySignature = (clef: 'treble' | 'bass') => {
    if (accCount === 0) return null;
    const steps =
      clef === 'treble'
        ? isSharpSig
          ? TREBLE_SHARP_STEPS
          : TREBLE_FLAT_STEPS
        : isSharpSig
          ? BASS_SHARP_STEPS
          : BASS_FLAT_STEPS;

    return (
      <g>
        {steps.slice(0, accCount).map((s, idx) => (
          <text
            key={idx}
            x={sigStartX + idx * 12}
            y={stepToY(clef, s) + 5}
            fill="#cbd5e1"
            fontSize={16}
            fontFamily="serif"
          >
            {isSharpSig ? '♯' : '♭'}
          </text>
        ))}
      </g>
    );
  };

  const renderNote = (
    midi: number,
    clef: 'treble' | 'bass',
    x: number,
    fill: string,
    key: string,
    options?: { opacity?: number; showLabel?: boolean; glow?: boolean; stemHidden?: boolean }
  ) => {
    const pos = midiToStaffPosition(midi, clef, keySignature);
    const y = stepToY(clef, pos.clefStep);
    const stemUp = pos.clefStep < 4;
    const acc = accidentalGlyph(pos.displayedAccidental);

    return (
      <g key={key} opacity={options?.opacity ?? 1}>
        {/* Ledger Lines */}
        {pos.ledgerLines.map((ls) => {
          const ly = stepToY(clef, ls);
          return (
            <line
              key={ls}
              x1={x - 14}
              y1={ly}
              x2={x + 14}
              y2={ly}
              stroke="#94a3b8"
              strokeWidth={1.4}
            />
          );
        })}

        {/* Glow halo for active note */}
        {options?.glow && (
          <circle cx={x} cy={y} r={14} fill={fill} opacity={0.18} />
        )}

        {/* Accidental */}
        {acc && (
          <text
            x={x - 21}
            y={y + 6}
            fill={fill}
            fontSize={17}
            fontWeight="bold"
            fontFamily="serif"
          >
            {acc}
          </text>
        )}

        {/* Notehead (tilted ellipse) */}
        <ellipse
          cx={x}
          cy={y}
          rx={7.6}
          ry={5.6}
          transform={`rotate(-18 ${x} ${y})`}
          fill={fill}
        />

        {/* Stem */}
        {!options?.stemHidden && (
          <line
            x1={stemUp ? x + 6.8 : x - 6.8}
            y1={y}
            x2={stemUp ? x + 6.8 : x - 6.8}
            y2={stemUp ? y - 36 : y + 36}
            stroke={fill}
            strokeWidth={1.7}
          />
        )}

        {/* Optional Note Name Label */}
        {options?.showLabel && (
          <text
            x={x}
            y={stemUp ? y + 21 : y - 14}
            textAnchor="middle"
            fill={fill}
            fontSize={10}
            fontFamily="JetBrains Mono, monospace"
            fontWeight={600}
          >
            {midiToNoteName(midi, keyInfo.preferFlats)}
          </text>
        )}
      </g>
    );
  };

  const currentNoteIndex = notes.findIndex((n) => n.status === 'current');

  return (
    <svg
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="Musical Grand Staff"
    >
      {/* Left System Barline & Brace */}
      <line
        x1={26}
        y1={showTreble ? trebleTopY : bassTopY}
        x2={26}
        y2={(showBass ? bassTopY : trebleTopY) + 4 * LINE_SPACING}
        stroke="#94a3b8"
        strokeWidth={2.2}
      />
      {mode === 'grand' && (
        <path
          d={`M 22 ${trebleTopY} C 10 ${trebleTopY + 28}, 18 ${(trebleTopY + bassTopY) / 2 + 12}, 8 ${(trebleTopY + bassTopY + 4 * LINE_SPACING) / 2} C 18 ${(trebleTopY + bassTopY) / 2 + 44}, 10 ${bassTopY + 4 * LINE_SPACING - 24}, 22 ${bassTopY + 4 * LINE_SPACING}`}
          fill="none"
          stroke="#94a3b8"
          strokeWidth={2}
        />
      )}

      {/* Right Closing Barline */}
      <line
        x1={svgWidth - 20}
        y1={showTreble ? trebleTopY : bassTopY}
        x2={svgWidth - 20}
        y2={(showBass ? bassTopY : trebleTopY) + 4 * LINE_SPACING}
        stroke="#64748b"
        strokeWidth={2}
      />

      {/* Treble Staff */}
      {showTreble && (
        <g>
          {renderStaffLines(trebleTopY)}
          {/* Crisp Stylized Treble Clef */}
          <text
            x={34}
            y={trebleTopY + 47}
            fill="#e2e8f0"
            fontSize={58}
            fontFamily="'Segoe UI Symbol', 'Noto Music', serif"
          >
            𝄞
          </text>
          {renderKeySignature('treble')}
        </g>
      )}

      {/* Bass Staff */}
      {showBass && (
        <g>
          {renderStaffLines(bassTopY)}
          {/* Crisp Stylized Bass Clef */}
          <text
            x={34}
            y={bassTopY + 40}
            fill="#e2e8f0"
            fontSize={44}
            fontFamily="'Segoe UI Symbol', 'Noto Music', serif"
          >
            𝄢
          </text>
          {renderKeySignature('bass')}
        </g>
      )}

      {/* Optional Pedagogical Landmark Guides (G4, C5, C4, F3, C3) */}
      {showLandmarks && (
        <g opacity={0.7}>
          {showTreble &&
            [
              { step: -2, label: 'C4', color: '#f59e0b' },
              { step: 2, label: 'G4', color: '#10b981' },
              { step: 5, label: 'C5', color: '#38bdf8' },
            ].map((lm) => {
              const y = stepToY('treble', lm.step);
              return (
                <g key={`tl-${lm.label}`}>
                  <line
                    x1={notesStartX - 18}
                    y1={y}
                    x2={svgWidth - 26}
                    y2={y}
                    stroke={lm.color}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    opacity={0.45}
                  />
                  <text
                    x={svgWidth - 16}
                    y={y + 3.5}
                    fill={lm.color}
                    fontSize={9}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={700}
                  >
                    {lm.label}
                  </text>
                </g>
              );
            })}
          {showBass &&
            [
              { step: 6, label: 'F3', color: '#818cf8' },
              { step: 3, label: 'C3', color: '#38bdf8' },
            ].map((lm) => {
              const y = stepToY('bass', lm.step);
              return (
                <g key={`bl-${lm.label}`}>
                  <line
                    x1={notesStartX - 18}
                    y1={y}
                    x2={svgWidth - 26}
                    y2={y}
                    stroke={lm.color}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    opacity={0.45}
                  />
                  <text
                    x={svgWidth - 16}
                    y={y + 3.5}
                    fill={lm.color}
                    fontSize={9}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={700}
                  >
                    {lm.label}
                  </text>
                </g>
              );
            })}
        </g>
      )}

      {/* Queued Sight-Reading Notes */}
      {notes.map((note, idx) => {
        const x = notesStartX + idx * noteGap;
        const fill =
          note.status === 'current'
            ? '#fbbf24'
            : note.status === 'done'
              ? '#10b981'
              : '#e2e8f0';
        const stack = note.chordMidis && note.chordMidis.length > 1 ? note.chordMidis : [note.midi];
        return (
          <g key={note.id}>
            {stack.map((m, sIdx) => {
              const prev = stack[sIdx - 1];
              const dx = prev !== undefined && Math.abs(m - prev) <= 2 ? 12 : 0;
              return renderNote(m, note.clef, x + dx, fill, `${note.id}-${m}-${sIdx}`, {
                opacity: note.status === 'done' ? 0.55 : 1,
                glow: note.status === 'current',
                stemHidden: stack.length > 1 && sIdx > 0,
                showLabel: (showNoteNames || note.status === 'done') && sIdx === 0,
              });
            })}
          </g>
        );
      })}

      {/* Ghost Feedback Note when wrong key played */}
      {wrongGhost && currentNoteIndex >= 0 && (
        <g>
          {renderNote(
            wrongGhost.midi,
            wrongGhost.clef,
            notesStartX + currentNoteIndex * noteGap + 18,
            '#fb7185',
            'wrong-ghost',
            { opacity: 0.9, showLabel: true }
          )}
        </g>
      )}

      {/* Live Stacked Notes (for Free-Play Studio chord preview) */}
      {liveStackMidis &&
        liveStackMidis.map((midi, i) => {
          const clef: 'treble' | 'bass' =
            mode === 'bass' ? 'bass' : mode === 'treble' ? 'treble' : midi >= 60 ? 'treble' : 'bass';
          // Slight horizontal offset if adjacent notes are a 2nd apart
          const prev = liveStackMidis[i - 1];
          const offset = prev !== undefined && Math.abs(midi - prev) <= 2 ? 13 : 0;
          return renderNote(midi, clef, svgWidth * 0.56 + offset, '#fbbf24', `live-${midi}`, {
            glow: true,
            stemHidden: liveStackMidis.length > 1,
            showLabel: false,
          });
        })}
    </svg>
  );
};
