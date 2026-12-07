import React, { useEffect, useMemo, useRef } from 'react';
import { getKeyLayout, midiToNoteName, midiToPitchClass } from '../../music/notes';
import type { SongData } from '../../music/midiParser';
import type { ActiveNoteState } from '../../store/PianoContext';

interface WaterfallCanvasProps {
  song: SongData;
  currentTimeRef: React.MutableRefObject<number>;
  minMidi: number;
  maxMidi: number;
  handFilter: 'both' | 'right' | 'left';
  showNoteLabels: boolean;
  showFingerNumbers: boolean;
  waitingNoteIdsRef: React.MutableRefObject<Set<string>>;
  hitNoteIdsRef: React.MutableRefObject<Set<string>>;
  activeNotesRef: React.MutableRefObject<Map<number, ActiveNoteState>>;
  loopRange: [number, number] | null;
  lookaheadSec?: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const WaterfallCanvas: React.FC<WaterfallCanvasProps> = ({
  song,
  currentTimeRef,
  minMidi,
  maxMidi,
  handFilter,
  showNoteLabels,
  showFingerNumbers,
  waitingNoteIdsRef,
  hitNoteIdsRef,
  activeNotesRef,
  loopRange,
  lookaheadSec = 3.2,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Keep frequently changing visual props in refs so the 60fps canvas loop & size
  // never tear down or wipe the canvas blank during playback or A-B looping.
  const loopRangeRef = useRef(loopRange);
  loopRangeRef.current = loopRange;
  const handFilterRef = useRef(handFilter);
  handFilterRef.current = handFilter;
  const showNoteLabelsRef = useRef(showNoteLabels);
  showNoteLabelsRef.current = showNoteLabels;
  const showFingerNumbersRef = useRef(showFingerNumbers);
  showFingerNumbersRef.current = showFingerNumbers;

  const keyMap = useMemo(() => {
    const layout = getKeyLayout(minMidi, maxMidi);
    const map = new Map<number, (typeof layout)[number]>();
    for (const k of layout) map.set(k.midi, k);
    return { layout, map };
  }, [minMidi, maxMidi]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const readCssSize = () => {
      // Use un-transformed CSS layout dimensions (clientWidth / clientHeight) rather than
      // getBoundingClientRect(), because CSS 90° rotation (.rotated-play-stage) swaps the
      // post-transform screen-space bounding box width & height while PianoKeyboard lays out
      // keys in un-transformed CSS percentages. Fall back to getBoundingClientRect() only in
      // headless test environments (jsdom) where clientWidth/clientHeight report 0.
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw > 0 && ch > 0) {
        return { cssW: cw, cssH: ch };
      }
      const rect = container.getBoundingClientRect();
      return {
        cssW: Math.max(1, rect.width),
        cssH: Math.max(1, rect.height),
      };
    };

    const syncCanvasSize = () => {
      const { cssW, cssH } = readCssSize();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(cssW * dpr));
      const nextH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      return { width: cssW, height: cssH };
    };

    syncCanvasSize();
    const handleViewportChange = () => {
      syncCanvasSize();
    };
    const ro = new ResizeObserver(handleViewportChange);
    ro.observe(container);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    window.visualViewport?.addEventListener('resize', handleViewportChange);

    let rafId = 0;

    const render = (nowMs: number) => {
      const { width, height } = syncCanvasSize();
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const scaleX = canvas.width / width;
      const scaleY = canvas.height / height;

      ctx.save();
      ctx.scale(scaleX, scaleY);

      // Background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#090c12');
      bgGrad.addColorStop(1, '#101622');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const hitLineY = height - 2;
      const pxPerSec = hitLineY / lookaheadSec;
      const curTime = currentTimeRef.current;

      // Subtle vertical lane shading & octave lines
      for (const k of keyMap.layout) {
        const x = k.x * width;
        const w = k.width * width;
        if (k.isBlack) {
          ctx.fillStyle = 'rgba(2, 6, 14, 0.42)';
          ctx.fillRect(x, 0, w, hitLineY);
        } else if (midiToPitchClass(k.midi) === 0) {
          ctx.strokeStyle =
            k.midi === 60 ? 'rgba(245, 158, 11, 0.24)' : 'rgba(148, 163, 184, 0.1)';
          ctx.lineWidth = k.midi === 60 ? 1.5 : 1;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, hitLineY);
          ctx.stroke();
        }
      }

      // Scrolling beat & measure lines
      const secPerBeat = 60 / Math.max(30, song.bpm);
      const beatsPerBar = song.timeSignature[0] || 4;
      const firstBeat = Math.max(0, Math.floor((curTime - 0.2) / secPerBeat));
      const lastBeat = Math.ceil((curTime + lookaheadSec) / secPerBeat);

      for (let b = firstBeat; b <= lastBeat; b++) {
        const beatTime = b * secPerBeat;
        const y = hitLineY - (beatTime - curTime) * pxPerSec;
        if (y < 0 || y > hitLineY) continue;
        const isMeasure = b % beatsPerBar === 0;
        ctx.strokeStyle = isMeasure
          ? 'rgba(148, 163, 184, 0.16)'
          : 'rgba(148, 163, 184, 0.05)';
        ctx.lineWidth = isMeasure ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Optional A-B loop boundary markers (clean dashed lines + edge badges, no yellow background wash)
      const activeLoop = loopRangeRef.current;
      if (activeLoop) {
        const [a, b] = activeLoop;
        const markers: Array<{ time: number; label: string }> = [
          { time: a, label: 'A' },
          { time: b, label: 'B' },
        ];
        for (const m of markers) {
          const y = hitLineY - (m.time - curTime) * pxPerSec;
          if (y < 0 || y > hitLineY) continue;
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
          ctx.lineWidth = 1.5;
          if (typeof ctx.setLineDash === 'function') {
            ctx.setLineDash([6, 4]);
          }
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
          if (typeof ctx.setLineDash === 'function') {
            ctx.setLineDash([]);
          }
          drawRoundedRect(ctx, 6, Math.max(2, y - 16), 18, 14, 4);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
          ctx.fill();
          ctx.fillStyle = '#080a0f';
          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(m.label, 15, Math.max(9, y - 9));
          ctx.restore();
        }
      }

      // Draw Falling Notes
      const waitingIds = waitingNoteIdsRef.current;
      const hitIds = hitNoteIdsRef.current;
      const curHandFilter = handFilterRef.current;
      const curShowNoteLabels = showNoteLabelsRef.current;
      const curShowFingerNumbers = showFingerNumbersRef.current;
      const pulse = 0.5 + 0.5 * Math.sin(nowMs / 150);

      for (const note of song.notes) {
        const noteEnd = note.startTime + note.duration;
        if (noteEnd < curTime - 0.15) continue;
        if (note.startTime > curTime + lookaheadSec + 0.1) break;

        const geom = keyMap.map.get(note.midi);
        if (!geom) continue;

        const yBottom = hitLineY - (note.startTime - curTime) * pxPerSec;
        const rawHeight = Math.max(12, note.duration * pxPerSec);
        const yTop = yBottom - rawHeight;

        const padX = geom.isBlack ? 1 : 1.5;
        const x = geom.x * width + padX;
        const w = Math.max(4, geom.width * width - padX * 2);

        const isPracticed = curHandFilter === 'both' || curHandFilter === note.hand;
        const isWaiting = waitingIds.has(note.id);
        const isHit = hitIds.has(note.id);
        const isActiveNow = curTime >= note.startTime - 0.04 && curTime <= noteEnd;

        ctx.save();
        if (!isPracticed) {
          ctx.globalAlpha = 0.3;
        }

        // Fill gradient
        const grad = ctx.createLinearGradient(x, yTop, x, yBottom);
        if (isWaiting) {
          grad.addColorStop(0, '#fbbf24');
          grad.addColorStop(1, '#f59e0b');
        } else if (isHit && isActiveNow) {
          grad.addColorStop(0, '#6ee7b7');
          grad.addColorStop(1, '#10b981');
        } else if (note.hand === 'right') {
          grad.addColorStop(0, geom.isBlack ? '#059669' : '#10b981');
          grad.addColorStop(1, geom.isBlack ? '#10b981' : '#34d399');
        } else {
          grad.addColorStop(0, geom.isBlack ? '#4f46e5' : '#6366f1');
          grad.addColorStop(1, geom.isBlack ? '#6366f1' : '#818cf8');
        }

        drawRoundedRect(ctx, x, yTop, w, rawHeight, 5);
        ctx.fillStyle = grad;
        ctx.fill();

        // Highlight border
        if (isWaiting) {
          ctx.strokeStyle = `rgba(254, 243, 199, ${0.65 + pulse * 0.35})`;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Note / Finger labels inside bar
        if (w >= 14 && rawHeight >= 20 && isPracticed) {
          ctx.fillStyle = '#06110e';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          if (curShowFingerNumbers && note.finger) {
            ctx.font = 'bold 10px Inter, system-ui, sans-serif';
            const badgeY = Math.min(yBottom - 4, hitLineY - 4);
            if (badgeY > yTop + 12) {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
              ctx.beginPath();
              ctx.arc(x + w / 2, badgeY - 5, 7, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.fillText(String(note.finger), x + w / 2, badgeY);
            }
          } else if (curShowNoteLabels) {
            ctx.font = '600 9px "JetBrains Mono", monospace';
            const labelY = Math.min(yBottom - 4, hitLineY - 4);
            if (labelY > yTop + 10) {
              ctx.fillText(midiToNoteName(note.midi), x + w / 2, labelY);
            }
          }
        }

        ctx.restore();
      }

      // Live played note glow columns at the hit line
      for (const [midi, active] of activeNotesRef.current) {
        const geom = keyMap.map.get(midi);
        if (!geom) continue;
        const cx = (geom.x + geom.width / 2) * width;
        const glowRadius = Math.max(14, geom.width * width * 1.1);
        const glow = ctx.createRadialGradient(cx, hitLineY, 2, cx, hitLineY, glowRadius);
        const color =
          active.source === 'mic'
            ? 'rgba(245, 158, 11, 0.55)'
            : 'rgba(52, 211, 153, 0.55)';
        glow.addColorStop(0, color);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(cx - glowRadius, hitLineY - glowRadius, glowRadius * 2, glowRadius);
      }

      // Hit Line
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, hitLineY);
      ctx.lineTo(width, hitLineY);
      ctx.stroke();

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
    };
  }, [
    song,
    currentTimeRef,
    keyMap,
    waitingNoteIdsRef,
    hitNoteIdsRef,
    activeNotesRef,
    lookaheadSec,
  ]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
};
