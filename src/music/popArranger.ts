import type { CompactNote } from './classicSongs';

export interface BarBuilder {
  beats: number;
  build: (b: number) => CompactNote[];
}

export function seq(
  items: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>,
  hand: 'left' | 'right',
  startBeat = 0,
  vel = 0.78
): CompactNote[] {
  const out: CompactNote[] = [];
  let b = startBeat;
  for (const [note, len, finger] of items) {
    if (note !== 'R') {
      out.push({ note, beat: b, len: Math.max(0.18, len * 0.92), hand, finger, vel });
    }
    b += len;
  }
  return out;
}

export function chordAt(
  notes: string[],
  beat: number,
  len: number,
  hand: 'left' | 'right',
  vel = 0.7
): CompactNote[] {
  return notes.map((note) => ({ note, beat, len: Math.max(0.18, len * 0.94), hand, vel }));
}

export function concatBars(bars: BarBuilder[], startBeat = 0): CompactNote[] {
  const out: CompactNote[] = [];
  let cursor = startBeat;
  for (const bar of bars) {
    out.push(...bar.build(cursor));
    cursor += bar.beats;
  }
  return out;
}

/** Steady quarter-note or half-note pop piano chord pulse (Adele / John Legend / Coldplay ballad style) */
export function pulseBar(
  rh: string[],
  lh: string[],
  beats = 4,
  step = 1,
  vel = 0.76,
  lhVel = 0.64
): BarBuilder {
  const count = Math.max(1, Math.round(beats / step));
  return {
    beats,
    build: (b) => {
      const out: CompactNote[] = [...chordAt(lh, b, beats, 'left', lhVel)];
      for (let i = 0; i < count; i++) {
        const accent = i === 0 ? vel : i % 2 === 0 ? vel - 0.04 : Math.max(0.5, vel - 0.1);
        out.push(...chordAt(rh, b + i * step, step * 0.9, 'right', accent));
      }
      return out;
    },
  };
}

/** Warm sustained hymn/organ-style chord hold with optional beat-3 re-articulation (Fix You / Billie Eilish) */
export function hymnBar(
  rh: string[],
  lh: string[],
  beats = 4,
  reStrikeMid = false,
  vel = 0.74,
  lhVel = 0.62
): BarBuilder {
  return {
    beats,
    build: (b) => {
      const out: CompactNote[] = [...chordAt(lh, b, beats, 'left', lhVel)];
      if (reStrikeMid && beats >= 4) {
        out.push(...chordAt(rh, b, 2, 'right', vel));
        out.push(...chordAt(rh, b + 2, 2, 'right', Math.max(0.5, vel - 0.08)));
      } else {
        out.push(...chordAt(rh, b, beats, 'right', vel));
      }
      return out;
    },
  };
}

/** Driving eighth-note pop-rock piano pulse (Keane / Coldplay climax / Lewis Capaldi) */
export function driving8thBar(
  rh: string[],
  lh: string[],
  beats = 4,
  vel = 0.76,
  lhVel = 0.66
): BarBuilder {
  const count = Math.round(beats * 2);
  return {
    beats,
    build: (b) => {
      const out: CompactNote[] = [
        ...chordAt(lh, b, Math.min(2, beats), 'left', lhVel),
        ...(beats >= 4 ? chordAt(lh, b + 2, 2, 'left', lhVel - 0.04) : []),
      ];
      for (let i = 0; i < count; i++) {
        const accent = i % 2 === 0 ? vel : Math.max(0.5, vel - 0.12);
        out.push(...chordAt(rh, b + i * 0.5, 0.46, 'right', accent));
      }
      return out;
    },
  };
}

/** Crisp 8th-note rolling arpeggio bar (4/4: 8 notes, e.g. Someone Like You / Let Her Go / Talking to the Moon) */
export function arp8Bar(
  rhEight: string[],
  lh: string[],
  vel = 0.74,
  lhVel = 0.62
): BarBuilder {
  return {
    beats: 4,
    build: (b) => [
      ...chordAt(lh, b, 4, 'left', lhVel),
      ...rhEight.map((note, idx) => ({
        note,
        beat: b + idx * 0.5,
        len: 0.48,
        hand: 'right' as const,
        vel: idx % 2 === 0 ? vel : Math.max(0.5, vel - 0.08),
      })),
    ],
  };
}

/** Classic pop-ballad broken-chord 1-5-3-5 pattern (e.g. Someone You Loved / Chasing Cars shimmer) */
export function broken4Bar(
  lowNote: string,
  midNote: string,
  highNote: string,
  lh: string[],
  vel = 0.74,
  lhVel = 0.62
): BarBuilder {
  return arp8Bar(
    [lowNote, highNote, midNote, highNote, lowNote, highNote, midNote, highNote],
    lh,
    vel,
    lhVel
  );
}

/** Two-note oscillating pedal riff bar (Snow Patrol Chasing Cars / Interstellar feel) */
export function oscillateBar(
  noteA: string,
  noteB: string,
  lh: string[],
  beats = 4,
  vel = 0.74,
  lhVel = 0.6
): BarBuilder {
  const count = Math.round(beats * 2);
  return {
    beats,
    build: (b) => {
      const out: CompactNote[] = [...chordAt(lh, b, beats, 'left', lhVel)];
      for (let i = 0; i < count; i++) {
        out.push({
          note: i % 2 === 0 ? noteA : noteB,
          beat: b + i * 0.5,
          len: 0.48,
          hand: 'right',
          finger: i % 2 === 0 ? 1 : 5,
          vel: i % 2 === 0 ? vel : Math.max(0.5, vel - 0.07),
        });
      }
      return out;
    },
  };
}

/** Syncopated pop-piano groove (hits on beats 0, 1.5, 3 — classic 3-3-2 Pop / Viva la Vida / How to Save a Life) */
export function sync332Bar(
  rh: string[],
  lh: string[],
  vel = 0.8,
  lhVel = 0.66
): BarBuilder {
  return {
    beats: 4,
    build: (b) => [
      ...chordAt(lh, b, 1.5, 'left', lhVel),
      ...chordAt(lh, b + 1.5, 1.5, 'left', lhVel - 0.03),
      ...chordAt(lh, b + 3, 1.0, 'left', lhVel - 0.05),
      ...chordAt(rh, b, 1.4, 'right', vel),
      ...chordAt(rh, b + 1.5, 1.4, 'right', vel - 0.03),
      ...chordAt(rh, b + 3, 0.92, 'right', vel - 0.05),
    ],
  };
}

/** Romantic 6/8 rolling arpeggio bar (3 beats = 6 eighth notes, e.g. Perfect / A Thousand Years / If I Ain't Got You) */
export function arp68Bar(
  rhSix: [string, string, string, string, string, string],
  lh: string[],
  vel = 0.74,
  lhVel = 0.62
): BarBuilder {
  return {
    beats: 3,
    build: (b) => [
      ...chordAt(lh, b, 3, 'left', lhVel),
      ...rhSix.map((note, idx) => ({
        note,
        beat: b + idx * 0.5,
        len: 0.52,
        hand: 'right' as const,
        vel: idx === 0 || idx === 3 ? vel : Math.max(0.48, vel - 0.09),
      })),
    ],
  };
}

/** Intimate 3/4 waltz bar: bass on beat 1, right-hand chord on beats 2 & 3 (Say Something / Lover) */
export function waltz34Bar(
  rh: string[],
  lhBass: string[],
  vel = 0.72,
  lhVel = 0.6
): BarBuilder {
  return {
    beats: 3,
    build: (b) => [
      ...chordAt(lhBass, b, 2.8, 'left', lhVel),
      ...chordAt(rh, b + 1, 0.9, 'right', vel),
      ...chordAt(rh, b + 2, 0.9, 'right', Math.max(0.5, vel - 0.08)),
    ],
  };
}

/** Upbeat stride / pop-rock bounce: LH bass on 1 & 3, crisp RH chords on 1, 2, 3, 4 with backbeat lift (Vienna / Don't Stop Me Now) */
export function strideBar(
  rh: string[],
  lhBass: string[],
  lhMid: string[],
  vel = 0.8,
  lhVel = 0.66
): BarBuilder {
  return {
    beats: 4,
    build: (b) => [
      ...chordAt(lhBass, b, 0.95, 'left', lhVel + 0.04),
      ...chordAt(lhMid, b + 1, 0.85, 'left', lhVel - 0.06),
      ...chordAt(lhBass, b + 2, 0.95, 'left', lhVel),
      ...chordAt(lhMid, b + 3, 0.85, 'left', lhVel - 0.06),
      ...chordAt(rh, b, 0.9, 'right', vel),
      ...chordAt(rh, b + 1, 0.85, 'right', vel - 0.06),
      ...chordAt(rh, b + 2, 0.9, 'right', vel - 0.02),
      ...chordAt(rh, b + 3, 0.85, 'right', vel - 0.06),
    ],
  };
}

/** Split 2+2 bar (two chords sharing a single 4/4 bar, e.g. Shallow Em7->D/F#, Thinking Out Loud D->D/F#) */
export function split2Bar(
  rh1: string[],
  lh1: string[],
  rh2: string[],
  lh2: string[],
  vel = 0.76,
  lhVel = 0.64
): BarBuilder {
  return {
    beats: 4,
    build: (b) => [
      ...chordAt(lh1, b, 2, 'left', lhVel),
      ...chordAt(rh1, b, 1, 'right', vel),
      ...chordAt(rh1, b + 1, 0.92, 'right', vel - 0.08),
      ...chordAt(lh2, b + 2, 2, 'left', lhVel),
      ...chordAt(rh2, b + 2, 1, 'right', vel),
      ...chordAt(rh2, b + 3, 0.92, 'right', vel - 0.08),
    ],
  };
}

/** Custom bar with explicit right-hand melody/riff + left-hand accompaniment */
export function customBar(
  beats: number,
  build: (b: number) => CompactNote[]
): BarBuilder {
  return { beats, build };
}

/** Split-melody + accompaniment helper: layers an authentic melody phrase cleanly over a BarBuilder array */
export function overlayMelody(
  bars: BarBuilder[],
  melody: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>,
  vel = 0.86
): BarBuilder {
  const totalBeats = bars.reduce((s, bar) => s + bar.beats, 0);
  return {
    beats: totalBeats,
    build: (b) => [
      ...concatBars(bars, b),
      ...seq(melody, 'right', b, vel),
    ],
  };
}
