import { detectChord } from './chords';
import type { SongData } from './midiParser';

export type TimingGrade = 'perfect' | 'good' | 'early' | 'late';

export interface TimingEvaluation {
  grade: TimingGrade;
  deltaMs: number; // negative = early, positive = late
  label: string;
}

export interface PracticeFrictionEvent {
  timeSec: number;
  weight: number; // e.g. 2 for miss, 1.5 for long hesitation, 1 for wrong key
  kind: 'miss' | 'hesitation' | 'wrong-key';
}

export interface TroubleSpot {
  startSec: number;
  endSec: number;
  startBar: number;
  endBar: number;
  score: number;
  eventCount: number;
  label: string;
}

export interface TimedChordSpan {
  startTime: number;
  endTime: number;
  symbol: string;
  fullName: string;
}

export interface LadderStepResult {
  nextTempo: number;
  direction: 'up' | 'down' | 'hold';
  message: string;
}

/**
 * Evaluates Flow Mode hit timing relative to expected note start time.
 * deltaMs < 0 means played early; deltaMs > 0 means played late.
 */
export function evaluateNoteTiming(expectedSec: number, actualSec: number): TimingEvaluation {
  const deltaMs = Math.round((actualSec - expectedSec) * 1000);
  const abs = Math.abs(deltaMs);

  if (abs <= 65) {
    return { grade: 'perfect', deltaMs, label: 'Perfect' };
  }
  if (abs <= 150) {
    return {
      grade: 'good',
      deltaMs,
      label: deltaMs < 0 ? 'Good (slightly early)' : 'Good (slightly late)',
    };
  }
  return {
    grade: deltaMs < 0 ? 'early' : 'late',
    deltaMs,
    label: deltaMs < 0 ? `Early (${deltaMs}ms)` : `Late (+${deltaMs}ms)`,
  };
}

/**
 * Groups misses, Wait Mode hesitations, and wrong keys into 4-bar windows
 * and returns the top highest-friction sections for focused A-B looping.
 */
export function detectTroubleSpots(
  song: SongData,
  events: PracticeFrictionEvent[],
  windowBars = 4,
  maxResults = 3
): TroubleSpot[] {
  if (events.length === 0 || song.duration <= 0) return [];

  const secPerBeat = 60 / Math.max(30, song.bpm);
  const beatsPerBar = song.timeSignature[0] || 4;
  const barSec = secPerBeat * beatsPerBar;
  const windowSec = barSec * windowBars;
  const totalBars = Math.max(1, Math.ceil(song.duration / barSec));

  const candidates: TroubleSpot[] = [];
  const stepBars = Math.max(1, Math.floor(windowBars / 2));

  for (let startBar = 0; startBar < totalBars; startBar += stepBars) {
    const startSec = startBar * barSec;
    const endBar = Math.min(totalBars, startBar + windowBars);
    const endSec = Math.min(song.duration + 0.3, startSec + windowSec);

    let score = 0;
    let eventCount = 0;
    for (const ev of events) {
      if (ev.timeSec >= startSec - 0.1 && ev.timeSec <= endSec + 0.1) {
        score += ev.weight;
        eventCount += 1;
      }
    }

    if (eventCount > 0) {
      candidates.push({
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(Math.max(startSec + 1.5, endSec).toFixed(2)),
        startBar: startBar + 1,
        endBar,
        score: Number(score.toFixed(2)),
        eventCount,
        label: `Bars ${startBar + 1}–${endBar}`,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.startBar - b.startBar);

  // Pick non-overlapping top trouble spots
  const picked: TroubleSpot[] = [];
  for (const c of candidates) {
    const overlaps = picked.some(
      (p) => Math.max(p.startBar, c.startBar) <= Math.min(p.endBar, c.endBar) - 1
    );
    if (!overlaps) {
      picked.push(c);
      if (picked.length >= maxResults) break;
    }
  }
  return picked;
}

/**
 * Computes progressive tempo laddering for deliberate A-B loop practice.
 * Steps up +5% on >= 90% accuracy, holds on 70-89%, steps down -5% on < 70%.
 */
export function computeNextLadderTempo(
  currentTempo: number,
  loopAccuracy: number,
  targetTempo = 1.0,
  minTempo = 0.4
): LadderStepResult {
  const roundedCur = Math.round(currentTempo * 20) / 20;
  if (loopAccuracy >= 90) {
    const next = Math.min(targetTempo, Math.round((roundedCur + 0.05) * 20) / 20);
    if (next > roundedCur) {
      return {
        nextTempo: next,
        direction: 'up',
        message: `Clean pass (${loopAccuracy}%) — Tempo Ladder up to ${Math.round(next * 100)}%!`,
      };
    }
    return {
      nextTempo: roundedCur,
      direction: 'hold',
      message: `Target tempo mastered (${loopAccuracy}% at ${Math.round(roundedCur * 100)}%)!`,
    };
  }

  if (loopAccuracy < 70) {
    const next = Math.max(minTempo, Math.round((roundedCur - 0.05) * 20) / 20);
    if (next < roundedCur) {
      return {
        nextTempo: next,
        direction: 'down',
        message: `Tricky pass (${loopAccuracy}%) — slowing to ${Math.round(next * 100)}% to lock it in.`,
      };
    }
  }

  return {
    nextTempo: roundedCur,
    direction: 'hold',
    message: `Steady pass (${loopAccuracy}%) — holding at ${Math.round(roundedCur * 100)}%.`,
  };
}

/**
 * Extracts timed harmonic chord spans per half-bar/bar from a SongData
 * so learners can see the live chord progression as notes fall.
 */
export function analyzeSongChords(song: SongData): TimedChordSpan[] {
  if (song.notes.length === 0 || song.duration <= 0) return [];

  const secPerBeat = 60 / Math.max(30, song.bpm);
  const beatsPerBar = song.timeSignature[0] || 4;
  // Use half-bar slices for 4/4, full-bar slices for 3/4, 6/8, 2/4
  const sliceBeats = beatsPerBar >= 4 ? 2 : beatsPerBar;
  const sliceSec = secPerBeat * sliceBeats;
  const totalSlices = Math.ceil(song.duration / sliceSec);

  const rawSpans: TimedChordSpan[] = [];

  for (let i = 0; i < totalSlices; i++) {
    const startTime = i * sliceSec;
    const endTime = (i + 1) * sliceSec;

    // Gather notes sounding during this slice
    const midis: number[] = [];
    for (const n of song.notes) {
      if (n.startTime > endTime - 0.02) break;
      if (n.startTime + n.duration > startTime + 0.02) {
        midis.push(n.midi);
      }
    }

    if (midis.length < 3) continue;
    const detected = detectChord(midis);
    if (!detected) continue;

    const prev = rawSpans[rawSpans.length - 1];
    if (prev && prev.symbol === detected.symbol && Math.abs(prev.endTime - startTime) < 0.05) {
      prev.endTime = Number(endTime.toFixed(3));
    } else {
      rawSpans.push({
        startTime: Number(startTime.toFixed(3)),
        endTime: Number(endTime.toFixed(3)),
        symbol: detected.symbol,
        fullName: `${detected.rootName} ${detected.qualityName}`,
      });
    }
  }

  return rawSpans;
}
