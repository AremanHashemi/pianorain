import { noteNameToMidi } from './notes';
import type { SongData, SongDifficulty, SongGenre, SongNote } from './midiParser';

export interface CompactNote {
  note: string;
  beat: number;
  len: number;
  hand: 'left' | 'right';
  finger?: 1 | 2 | 3 | 4 | 5;
  vel?: number;
}

export function buildCompactSong(
  meta: {
    id: string;
    title: string;
    composer: string;
    difficulty: SongDifficulty;
    genre: SongGenre;
    bpm: number;
    timeSignature: [number, number];
    description: string;
  },
  compactNotes: CompactNote[]
): SongData {
  const secPerBeat = 60 / meta.bpm;
  const notes: SongNote[] = compactNotes
    .map((cn, idx) => ({
      id: `${meta.id}-${idx}`,
      midi: noteNameToMidi(cn.note),
      startTime: Number((cn.beat * secPerBeat).toFixed(4)),
      duration: Number((cn.len * secPerBeat * 0.92).toFixed(4)),
      velocity: cn.vel ?? (cn.hand === 'right' ? 0.8 : 0.64),
      hand: cn.hand,
      finger: cn.finger,
    }))
    .sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);

  const duration = notes.reduce((max, n) => Math.max(max, n.startTime + n.duration), 0);
  return { ...meta, duration, notes };
}

function seq(
  items: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>,
  hand: 'left' | 'right',
  startBeat = 0,
  vel?: number
): CompactNote[] {
  const out: CompactNote[] = [];
  let b = startBeat;
  for (const [note, len, finger] of items) {
    if (note !== 'R') out.push({ note, beat: b, len, hand, finger, vel });
    b += len;
  }
  return out;
}

function chordAt(
  notes: string[],
  beat: number,
  len: number,
  hand: 'left' | 'right',
  vel = 0.66
): CompactNote[] {
  return notes.map((note) => ({ note, beat, len, hand, vel }));
}

function pulseChord(
  notes: string[],
  startBeat: number,
  pulses: number,
  stepBeats: number,
  hand: 'left' | 'right',
  vel = 0.74
): CompactNote[] {
  const out: CompactNote[] = [];
  for (let i = 0; i < pulses; i++) {
    const beat = startBeat + i * stepBeats;
    const accent = i % 2 === 0 ? vel : Math.max(0.48, vel - 0.1);
    for (const note of notes) {
      out.push({ note, beat, len: stepBeats * 0.9, hand, vel: accent });
    }
  }
  return out;
}

function waltzBar(
  bassNote: string | string[],
  chordNotes: string[],
  startBeat: number,
  vel = 0.74
): CompactNote[] {
  const bass = Array.isArray(bassNote) ? bassNote : [bassNote];
  return [
    ...chordAt(bass, startBeat, 2.8, 'left', Math.max(0.5, vel - 0.08)),
    ...chordAt(chordNotes, startBeat + 1, 0.9, 'right', vel),
    ...chordAt(chordNotes, startBeat + 2, 0.9, 'right', Math.max(0.5, vel - 0.08)),
  ];
}

function arpBar68(
  bassNotes: string[],
  arpSix: [string, string, string, string, string, string],
  startBeat: number,
  vel = 0.74
): CompactNote[] {
  return [
    ...chordAt(bassNotes, startBeat, 3, 'left', vel - 0.1),
    ...arpSix.map((note, idx) => ({
      note,
      beat: startBeat + idx * 0.5,
      len: 0.46,
      hand: 'right' as const,
      vel: idx === 0 || idx === 3 ? vel : vel - 0.08,
    })),
  ];
}

function concatBars(
  bars: Array<{ beats: number; build: (b: number) => CompactNote[] }>,
  startBeat = 0
): CompactNote[] {
  const out: CompactNote[] = [];
  let cursor = startBeat;
  for (const bar of bars) {
    out.push(...bar.build(cursor));
    cursor += bar.beats;
  }
  return out;
}

function pulseBar(
  rh: string[],
  lh: string[],
  beats = 4,
  step = 1,
  vel = 0.76,
  lhVel = 0.64
): { beats: number; build: (b: number) => CompactNote[] } {
  const pulses = Math.max(1, Math.round(beats / step));
  return {
    beats,
    build: (b) => [
      ...pulseChord(rh, b, pulses, step, 'right', vel),
      ...chordAt(lh, b, beats, 'left', lhVel),
    ],
  };
}

function holdBar(
  rh: string[],
  lh: string[],
  beats = 4,
  vel = 0.8,
  lhVel = 0.68
): { beats: number; build: (b: number) => CompactNote[] } {
  return {
    beats,
    build: (b) => [
      ...chordAt(rh, b, beats, 'right', vel),
      ...chordAt(lh, b, beats, 'left', lhVel),
    ],
  };
}

function arp8Bar(
  rhEight: string[],
  lh: string[],
  vel = 0.76,
  lhVel = 0.62
): { beats: number; build: (b: number) => CompactNote[] } {
  return {
    beats: 4,
    build: (b) => [
      ...rhEight.map((note, idx) => ({
        note,
        beat: b + idx * 0.5,
        len: 0.46,
        hand: 'right' as const,
        vel: idx % 2 === 0 ? vel : Math.max(0.5, vel - 0.06),
      })),
      ...chordAt(lh, b, 4, 'left', lhVel),
    ],
  };
}

function clocksBar(
  top: string,
  mid: string,
  low: string,
  lh: string[],
  vel = 0.78,
  lhPulse = false
): { beats: number; build: (b: number) => CompactNote[] } {
  return {
    beats: 4,
    build: (b) => [
      ...seq(
        [
          [top, 0.5, 5], [mid, 0.5, 2], [low, 0.5, 1],
          [top, 0.5, 5], [mid, 0.5, 2], [low, 0.5, 1],
          [top, 0.5, 5], [mid, 0.5, 2],
        ],
        'right',
        b,
        vel
      ),
      ...(lhPulse
        ? pulseChord(lh, b, 4, 1, 'left', 0.66)
        : chordAt(lh, b, 4, 'left', 0.64)),
    ],
  };
}

export const CLASSIC_PIANO_SONGS: SongData[] = [
  // 1. BILLY JOEL — PIANO MAN (Full 3/4 Waltz Arrangement)
  buildCompactSong(
    {
      id: 'classic-piano-man',
      title: 'Piano Man (Waltz Accompaniment)',
      composer: 'Billy Joel (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'classic-rock',
      bpm: 162,
      timeSignature: [3, 4],
      description: 'Complete 3/4 piano-bar waltz with cascading intro, walking bassline verses, bridge, chorus, and ragtime-waltz finale.',
    },
    (() => {
      const verseA = (vel: number, octaveBass = false) =>
        [
          { lh: octaveBass ? ['C2', 'C3'] : 'C3', rh: ['E4', 'G4', 'C5'] },
          { lh: octaveBass ? ['B1', 'B2'] : 'B2', rh: ['D4', 'G4', 'B4'] },
          { lh: octaveBass ? ['A1', 'A2'] : 'A2', rh: ['C4', 'F4', 'A4'] },
          { lh: octaveBass ? ['G1', 'G2'] : 'G2', rh: ['C4', 'E4', 'G4'] },
          { lh: octaveBass ? ['F1', 'F2'] : 'F2', rh: ['C4', 'F4', 'A4'] },
          { lh: octaveBass ? ['E1', 'E2'] : 'E2', rh: ['C4', 'E4', 'G4'] },
          { lh: octaveBass ? ['D2', 'A2'] : 'D2', rh: ['C4', 'F#4', 'A4'] },
          { lh: octaveBass ? ['G2', 'D3'] : 'G2', rh: ['B3', 'D4', 'G4'] },
        ].map(({ lh, rh }) => ({ beats: 3, build: (b: number) => waltzBar(lh, rh, b, vel) }));

      const verseB = (vel: number, octaveBass = false) =>
        [
          { lh: octaveBass ? ['C2', 'C3'] : 'C3', rh: ['E4', 'G4', 'C5'] },
          { lh: octaveBass ? ['B1', 'B2'] : 'B2', rh: ['D4', 'G4', 'B4'] },
          { lh: octaveBass ? ['A1', 'A2'] : 'A2', rh: ['C4', 'F4', 'A4'] },
          { lh: octaveBass ? ['G1', 'G2'] : 'G2', rh: ['C4', 'E4', 'G4'] },
          { lh: octaveBass ? ['F1', 'F2'] : 'F2', rh: ['C4', 'F4', 'A4'] },
          { lh: octaveBass ? ['G1', 'G2'] : 'G2', rh: ['B3', 'D4', 'G4'] },
          { lh: octaveBass ? ['C2', 'C3'] : 'C3', rh: ['C4', 'E4', 'G4'] },
          { lh: octaveBass ? ['C2', 'G2'] : 'C3', rh: ['E4', 'G4', 'C5'] },
        ].map(({ lh, rh }) => ({ beats: 3, build: (b: number) => waltzBar(lh, rh, b, vel) }));

      const bridge = (vel: number) =>
        [
          { lh: ['A2', 'E3'], rh: ['C4', 'E4', 'A4'] },
          { lh: ['G2', 'E3'], rh: ['C4', 'E4', 'A4'] },
          { lh: ['F#2', 'D3'], rh: ['C4', 'D4', 'A4'] },
          { lh: ['F2', 'C3'], rh: ['C4', 'F4', 'A4'] },
          { lh: ['A2', 'E3'], rh: ['C4', 'E4', 'A4'] },
          { lh: ['G2', 'E3'], rh: ['C4', 'E4', 'A4'] },
          { lh: ['F#2', 'D3'], rh: ['C4', 'D4', 'A4'] },
          { lh: ['G2', 'D3'], rh: ['B3', 'D4', 'G4'] },
          { lh: ['G2', 'D3'], rh: ['B3', 'D4', 'G4'] },
          { lh: ['F2', 'D3'], rh: ['B3', 'D4', 'G4'] },
          { lh: ['E2', 'C3'], rh: ['C4', 'E4', 'G4'] },
          { lh: ['D2', 'G2'], rh: ['B3', 'F4', 'G4'] },
        ].map(({ lh, rh }) => ({ beats: 3, build: (b: number) => waltzBar(lh, rh, b, vel) }));

      return concatBars([
        // Intro cascading piano vamp (8 bars)
        ...verseA(0.7, false),
        // Verse 1: "It's nine o'clock on a Saturday..." (16 bars)
        ...verseA(0.75, false),
        ...verseB(0.76, false),
        // Bridge: "La la la, di da da..." (12 bars)
        ...bridge(0.78),
        // Chorus 1: "Sing us a song, you're the piano man..." (16 bars)
        ...verseA(0.82, true),
        ...verseB(0.84, true),
        // Verse 2: "Now John at the bar is a friend of mine..." (16 bars)
        ...verseA(0.76, false),
        ...verseB(0.78, false),
        // Bridge 2 into Final Chorus (12 bars)
        ...bridge(0.8),
        // Final Chorus + Classic Piano-Bar Cadence (16 bars + final chord)
        ...verseA(0.85, true),
        ...verseB(0.86, true).slice(0, 7),
        holdBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 3, 0.86, 0.74),
      ]);
    })()
  ),

  // 2. THE BEATLES — LET IT BE (Complete Gospel Piano Ballad)
  buildCompactSong(
    {
      id: 'classic-let-it-be',
      title: 'Let It Be (Full Gospel Piano Ballad)',
      composer: 'The Beatles (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'classic-rock',
      bpm: 72,
      timeSignature: [4, 4],
      description: 'Complete C Major gospel piano ballad covering Intro, Verses, Choruses, iconic F–Em–Dm–C walkdowns, and Instrumental Interlude.',
    },
    (() => {
      const walkdownBar = (vel = 0.78, lowOctave = false) => ({
        beats: 4,
        build: (b: number) => [
          ...chordAt(['C4', 'F4', 'A4'], b, 1, 'right', vel),
          ...chordAt(lowOctave ? ['F2'] : ['F2', 'F3'], b, 1, 'left', 0.64),
          ...chordAt(['B3', 'E4', 'G4'], b + 1, 0.5, 'right', vel - 0.04),
          ...seq([[lowOctave ? 'E2' : 'E3', 0.5]], 'left', b + 1, 0.6),
          ...chordAt(['A3', 'D4', 'F4'], b + 1.5, 0.5, 'right', vel - 0.04),
          ...seq([[lowOctave ? 'D2' : 'D3', 0.5]], 'left', b + 1.5, 0.6),
          ...chordAt(['C4', 'E4', 'G4'], b + 2, 2, 'right', vel + 0.02),
          ...chordAt(['C2', 'C3'], b + 2, 2, 'left', 0.68),
        ],
      });

      const verse4 = (vel = 0.76, lhOct = false) => [
        pulseBar(['C4', 'E4', 'G4'], lhOct ? ['C2', 'C3'] : ['C3', 'G3'], 2, 1, vel, 0.62),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'G3'], 2, 1, vel - 0.02, 0.62),
        pulseBar(['C4', 'E4', 'A4'], lhOct ? ['A2', 'A3'] : ['A2', 'E3'], 2, 1, vel, 0.62),
        pulseBar(['C4', 'F4', 'A4'], lhOct ? ['F2', 'F3'] : ['F2', 'C3'], 2, 1, vel, 0.62),
        pulseBar(['C4', 'E4', 'G4'], ['C3', 'G3'], 2, 1, vel + 0.02, 0.64),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 2, 1, vel, 0.64),
        walkdownBar(vel + 0.02, false),
      ];

      const chorus4 = (vel = 0.8) => [
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'A3'], 2, 1, vel, 0.66),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'G3'], 2, 1, vel - 0.02, 0.66),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 2, 1, vel, 0.66),
        pulseBar(['C4', 'E4', 'G4'], ['C3', 'G3'], 2, 1, vel, 0.66),
        pulseBar(['C4', 'E4', 'G4'], ['C3', 'G3'], 2, 1, vel - 0.02, 0.64),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 2, 1, vel - 0.02, 0.64),
        walkdownBar(vel, true),
      ];

      const interludeBar = (vel = 0.82) => [
        // F -> Em -> Dm -> C | Bb -> F -> G -> F -> C
        walkdownBar(vel, true),
        {
          beats: 4,
          build: (b: number) => [
            ...chordAt(['D4', 'F4', 'Bb4'], b, 1, 'right', vel),
            ...chordAt(['Bb2', 'F3'], b, 1, 'left', 0.66),
            ...chordAt(['C4', 'F4', 'A4'], b + 1, 0.5, 'right', vel - 0.02),
            ...seq([['A2', 0.5]], 'left', b + 1, 0.62),
            ...chordAt(['B3', 'D4', 'G4'], b + 1.5, 0.5, 'right', vel - 0.02),
            ...seq([['G2', 0.5]], 'left', b + 1.5, 0.62),
            ...chordAt(['C4', 'F4', 'A4'], b + 2, 0.5, 'right', vel - 0.02),
            ...seq([['F2', 0.5]], 'left', b + 2, 0.62),
            ...chordAt(['C4', 'E4', 'G4'], b + 2.5, 1.5, 'right', vel + 0.02),
            ...chordAt(['C2', 'G2', 'C3'], b + 2.5, 1.5, 'left', 0.68),
          ],
        },
      ];

      return concatBars([
        // Intro (4 bars)
        ...verse4(0.72, false),
        // Verse 1 (8 bars)
        ...verse4(0.76, false),
        ...verse4(0.78, true),
        // Chorus 1 (4 bars)
        ...chorus4(0.8),
        // Verse 2 (8 bars)
        ...verse4(0.78, true),
        ...verse4(0.8, true),
        // Chorus 2 (4 bars)
        ...chorus4(0.82),
        // Instrumental Gospel Interlude (4 bars)
        ...interludeBar(0.82),
        ...interludeBar(0.84),
        // Verse 3 (4 bars)
        ...verse4(0.8, true),
        // Final Chorus + Classic Outro Turnaround
        ...chorus4(0.84),
        ...interludeBar(0.8),
        holdBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, 0.82, 0.7),
      ]);
    })()
  ),

  // 3. JOHN LENNON — IMAGINE (Complete Rocking Ballad)
  buildCompactSong(
    {
      id: 'classic-imagine',
      title: 'Imagine (Full Rocking Piano Ballad)',
      composer: 'John Lennon (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'classic-rock',
      bpm: 76,
      timeSignature: [4, 4],
      description: 'Complete C – Cmaj7 – F rocking piano ballad with the signature A–Bb–B turnaround, Pre-Chorus, and full Dreamer Chorus.',
    },
    (() => {
      const imaginePair = (vel = 0.74) => ({
        beats: 8,
        build: (b: number) => [
          ...chordAt(['E4', 'G4'], b + 0, 0.5, 'right', vel),
          { note: 'C4', beat: b + 0.5, len: 0.45, hand: 'right' as const, finger: 1 as const, vel: vel - 0.04 },
          ...chordAt(['E4', 'G4'], b + 1, 0.5, 'right', vel),
          { note: 'C4', beat: b + 1.5, len: 0.45, hand: 'right' as const, finger: 1 as const, vel: vel - 0.04 },
          ...chordAt(['E4', 'G4'], b + 2, 0.5, 'right', vel),
          { note: 'C4', beat: b + 2.5, len: 0.45, hand: 'right' as const, finger: 1 as const, vel: vel - 0.04 },
          ...chordAt(['E4', 'G4'], b + 3, 0.5, 'right', vel),
          { note: 'B3', beat: b + 3.5, len: 0.45, hand: 'right' as const, finger: 1 as const, vel: vel - 0.04 },
          ...chordAt(['C3', 'G3'], b + 0, 4, 'left', 0.6),

          ...chordAt(['F4', 'A4'], b + 4, 0.5, 'right', vel + 0.02),
          { note: 'C4', beat: b + 4.5, len: 0.45, hand: 'right' as const, finger: 1 as const, vel: vel - 0.02 },
          ...chordAt(['F4', 'A4'], b + 5, 0.5, 'right', vel + 0.02),
          { note: 'C4', beat: b + 5.5, len: 0.45, hand: 'right' as const, finger: 1 as const, vel: vel - 0.02 },
          ...chordAt(['F4', 'A4'], b + 6, 0.5, 'right', vel + 0.02),
          { note: 'C4', beat: b + 6.5, len: 0.45, hand: 'right' as const, finger: 1 as const, vel: vel - 0.02 },
          ...seq([['A4', 0.35, 3], ['Bb4', 0.35, 4], ['B4', 0.3, 5]], 'right', b + 7, vel + 0.02),
          ...chordAt(['F2', 'C3'], b + 4, 4, 'left', 0.62),
        ],
      });

      const preChorus = (vel = 0.76) => [
        // "Imagine all the people..." F -> Am/E -> Dm -> Dm/C -> G -> G7
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel, 0.64),
        pulseBar(['C4', 'E4', 'A4'], ['E2', 'C3'], 2, 1, vel, 0.64),
        pulseBar(['A3', 'D4', 'F4'], ['D2', 'A2'], 2, 1, vel, 0.64),
        pulseBar(['A3', 'D4', 'F4'], ['C2', 'A2'], 2, 1, vel, 0.64),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, vel + 0.02, 0.66),
        pulseBar(['B3', 'D4', 'F4', 'G4'], ['G2', 'G3'], 4, 1, vel + 0.04, 0.68),
      ];

      const chorus = (vel = 0.8) => [
        // "You may say I'm a dreamer..." (F -> G -> C -> E7) x3 + F -> G -> C
        ...[0, 1, 2].flatMap(() => [
          pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel, 0.66),
          pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 2, 1, vel, 0.66),
          pulseBar(['C4', 'E4', 'G4'], ['C3', 'G3'], 2, 1, vel, 0.66),
          pulseBar(['B3', 'D4', 'E4', 'G#4'], ['E2', 'B2'], 2, 1, vel, 0.66),
        ]),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel + 0.02, 0.66),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 2, 1, vel + 0.02, 0.66),
        holdBar(['C4', 'E4', 'G4'], ['C2', 'G2', 'C3'], 4, vel + 0.02, 0.68),
      ];

      return concatBars([
        // Intro (4 bars)
        imaginePair(0.7),
        imaginePair(0.72),
        // Verse 1 + Pre-Chorus (12 bars)
        imaginePair(0.74),
        imaginePair(0.74),
        imaginePair(0.76),
        ...preChorus(0.78),
        // Verse 2 + Pre-Chorus (10 bars)
        imaginePair(0.74),
        imaginePair(0.76),
        ...preChorus(0.78),
        // Chorus 1 (8 bars)
        ...chorus(0.8),
        // Verse 3 + Pre-Chorus (10 bars)
        imaginePair(0.76),
        imaginePair(0.78),
        ...preChorus(0.8),
        // Final Chorus & Tender Outro
        ...chorus(0.82),
        imaginePair(0.7),
        holdBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, 0.78, 0.66),
      ]);
    })()
  ),

  // 4. QUEEN — BOHEMIAN RHAPSODY (Full Ballad Section)
  buildCompactSong(
    {
      id: 'classic-bohemian-rhapsody',
      title: 'Bohemian Rhapsody (Full Piano Ballad)',
      composer: 'Queen (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'classic-rock',
      bpm: 72,
      timeSignature: [4, 4],
      description: 'Complete Bb Major ballad section: flowing Verse 1 & 2 arpeggios, soaring "Mama" Choruses, chromatic descent, and serene coda.',
    },
    (() => {
      const bbArp = (vel = 0.76) =>
        arp8Bar(['Bb3', 'F4', 'Bb4', 'D5', 'Bb4', 'F4', 'D4', 'F4'], ['Bb1', 'Bb2'], vel, 0.65);
      const gmArp = (vel = 0.76) =>
        arp8Bar(['G3', 'D4', 'G4', 'Bb4', 'G4', 'D4', 'Bb3', 'D4'], ['G1', 'G2'], vel, 0.65);
      const cmArp = (vel = 0.78) =>
        arp8Bar(['C4', 'G4', 'C5', 'Eb5', 'C5', 'G4', 'Eb4', 'G4'], ['C2', 'C3'], vel, 0.65);
      const f7Arp = (vel = 0.78) =>
        arp8Bar(['C4', 'F4', 'A4', 'Eb5', 'C5', 'A4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.66);
      const abArp = (vel = 0.78) =>
        arp8Bar(['C4', 'Eb4', 'Ab4', 'C5', 'Ab4', 'Eb4', 'C4', 'Eb4'], ['Ab1', 'Ab2'], vel, 0.66);

      return concatBars([
        // Intro (2 bars)
        bbArp(0.7),
        bbArp(0.72),
        // Verse 1: "Mama, just killed a man..." (8 bars)
        bbArp(0.76),
        gmArp(0.76),
        cmArp(0.78),
        f7Arp(0.78),
        bbArp(0.76),
        gmArp(0.76),
        cmArp(0.78),
        abArp(0.8),
        // Chorus 1: "Mama, ooh..." (6 bars)
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 1, 0.8, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['D2', 'D3'], 4, 1, 0.8, 0.68),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'C3'], 4, 1, 0.82, 0.68),
        pulseBar(['C4', 'F4', 'Ab4'], ['F2', 'F3'], 4, 1, 0.82, 0.68),
        bbArp(0.78),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 1, 0.78, 0.66),
        // Verse 2: "Too late, my time has come..." (8 bars)
        bbArp(0.78),
        gmArp(0.78),
        cmArp(0.8),
        f7Arp(0.8),
        bbArp(0.78),
        gmArp(0.78),
        cmArp(0.8),
        abArp(0.82),
        // Chorus 2 + Iconic Chromatic Descent: "Mama, ooh, I don't wanna die..." (10 bars)
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 1, 0.82, 0.7),
        pulseBar(['D4', 'F4', 'Bb4'], ['D2', 'D3'], 4, 1, 0.82, 0.7),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'C3'], 4, 1, 0.84, 0.7),
        pulseBar(['C4', 'F4', 'Ab4'], ['F2', 'F3'], 4, 1, 0.84, 0.7),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 2, 1, 0.84, 0.7),
        pulseBar(['D4', 'F#4', 'A4', 'C5'], ['D2', 'D3'], 2, 1, 0.84, 0.7),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], 2, 1, 0.84, 0.7),
        pulseBar(['D4', 'F#4', 'Bb4'], ['F#2', 'F#3'], 2, 1, 0.84, 0.7),
        pulseBar(['D4', 'F4', 'Bb4'], ['F2', 'F3'], 2, 1, 0.84, 0.7),
        pulseBar(['E4', 'G4', 'Bb4', 'D5'], ['E2', 'E3'], 2, 1, 0.84, 0.7),
        pulseBar(['Eb4', 'Gb4', 'Bb4'], ['Eb2', 'Eb3'], 4, 1, 0.82, 0.7),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 1, 0.8, 0.68),
        // Serene Ballad Coda: "Nothing really matters..." (6 bars)
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 1, 0.76, 0.64),
        pulseBar(['D4', 'F4', 'Bb4'], ['D2', 'D3'], 4, 1, 0.74, 0.64),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'C3'], 2, 1, 0.76, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 2, 1, 0.78, 0.64),
        bbArp(0.72),
        holdBar(['D4', 'F4', 'Bb4', 'D5'], ['Bb1', 'F2', 'Bb2'], 4, 0.82, 0.7),
      ]);
    })()
  ),

  // 5. ELTON JOHN — TINY DANCER (Full Piano Rock Ballad)
  buildCompactSong(
    {
      id: 'classic-tiny-dancer',
      title: 'Tiny Dancer (Full Piano Rock Ballad)',
      composer: 'Elton John (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'classic-rock',
      bpm: 74,
      timeSignature: [4, 4],
      description: 'Complete Elton John piano ballad: C – F/C pedal intro, full verse, iconic Ab Major pre-chorus shift, and soaring chorus.',
    },
    (() => {
      const chorus = (vel = 0.82) => [
        ...[0, 1].flatMap(() => [
          pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel, 0.66),
          pulseBar(['C4', 'E4', 'G4'], ['E2', 'C3'], 2, 1, vel, 0.66),
          pulseBar(['A3', 'D4', 'F4'], ['D2', 'A2'], 2, 1, vel, 0.66),
          pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 2, 1, vel + 0.02, 0.66),
          pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 2, 1, vel, 0.66),
          pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel, 0.66),
          pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 2, 1, vel + 0.02, 0.66),
          pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 2, 1, vel, 0.66),
        ]),
      ];

      return concatBars([
        // Intro: C -> F/C x2 (4 bars)
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.74, 0.62),
        pulseBar(['C4', 'F4', 'A4'], ['C2', 'C3'], 4, 1, 0.76, 0.62),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.76, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['C2', 'C3'], 4, 1, 0.78, 0.64),
        // Verse 1: "Blue jean baby..." (12 bars)
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.76, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['C2', 'C3'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.76, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['C2', 'C3'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'D4', 'F#4', 'A4'], ['F#2', 'D3'], 4, 1, 0.8, 0.66),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, 0.8, 0.66),
        pulseBar(['B3', 'E4', 'G4'], ['E2', 'B2'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, 0.8, 0.66),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, 0.82, 0.66),
        // Pre-Chorus: "Jesus freaks out in the street..." iconic Ab major modulation! (8 bars)
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Eb3'], 4, 1, 0.8, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.8, 0.66),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, 0.8, 0.66),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 4, 1, 0.82, 0.66),
        pulseBar(['C4', 'F4', 'Ab4'], ['F2', 'C3'], 4, 1, 0.8, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.82, 0.66),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, 0.82, 0.66),
        pulseBar(['B3', 'D4', 'F4', 'G4'], ['G2', 'D3'], 4, 1, 0.84, 0.68),
        // Chorus 1: "Hold me closer, tiny dancer..." (8 bars)
        ...chorus(0.82),
        // Verse 2 / Interlude (6 bars)
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.76, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['C2', 'C3'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, 0.78, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, 0.8, 0.66),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, 0.82, 0.66),
        pulseBar(['B3', 'D4', 'F4', 'G4'], ['G2', 'G3'], 4, 1, 0.84, 0.68),
        // Final Chorus + Resolution (9 bars)
        ...chorus(0.84),
        holdBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, 0.84, 0.72),
      ]);
    })()
  ),

  // 6. ELTON JOHN — ROCKET MAN (Full Space Ballad)
  buildCompactSong(
    {
      id: 'classic-rocket-man',
      title: 'Rocket Man (Full Space Ballad)',
      composer: 'Elton John (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'classic-rock',
      bpm: 76,
      timeSignature: [4, 4],
      description: 'Complete hypnotic Gm7 – C9 verses, Eb – Bb/D – Cm – F7 pre-chorus, soaring Bb Major choruses, and space-vamp outro.',
    },
    (() => {
      const verse = (vel = 0.75) => [
        pulseBar(['D4', 'F4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, vel, 0.62),
        pulseBar(['D4', 'E4', 'G4', 'Bb4'], ['C2', 'C3'], 4, 1, vel + 0.02, 0.64),
        pulseBar(['D4', 'F4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, vel, 0.62),
        pulseBar(['D4', 'E4', 'G4', 'Bb4'], ['C2', 'C3'], 4, 1, vel + 0.02, 0.64),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, vel + 0.03, 0.64),
        pulseBar(['D4', 'F4', 'Bb4'], ['D2', 'Bb2'], 4, 1, vel + 0.03, 0.64),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 4, 1, vel + 0.04, 0.66),
        pulseBar(['C4', 'Eb4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, vel + 0.05, 0.66),
      ];

      const chorus = (vel = 0.82) => [
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel, 0.68),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, vel, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['D2', 'Bb2'], 4, 1, vel, 0.68),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 2, 1, vel, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel + 0.02, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 2, 1, vel + 0.02, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel + 0.04, 0.68),
      ];

      return concatBars([
        // Intro (4 bars)
        pulseBar(['D4', 'F4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, 0.72, 0.6),
        pulseBar(['D4', 'E4', 'G4', 'Bb4'], ['C2', 'C3'], 4, 1, 0.74, 0.62),
        pulseBar(['D4', 'F4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, 0.74, 0.62),
        pulseBar(['D4', 'E4', 'G4', 'Bb4'], ['C2', 'C3'], 4, 1, 0.76, 0.64),
        // Verse 1 (8 bars)
        ...verse(0.75),
        // Chorus 1 (8 bars)
        ...chorus(0.82),
        // Verse 2 (8 bars)
        ...verse(0.77),
        // Final Chorus + Space Vamp Outro (13 bars)
        ...chorus(0.84),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.82, 0.66),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, 0.8, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.76, 0.64),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, 0.74, 0.62),
        holdBar(['D4', 'F4', 'Bb4', 'D5'], ['Bb1', 'F2', 'Bb2'], 4, 0.82, 0.7),
      ]);
    })()
  ),

  // 7. ELTON JOHN — YOUR SONG (Full Rolling Piano Ballad)
  buildCompactSong(
    {
      id: 'classic-your-song',
      title: 'Your Song (Full Rolling Piano Ballad)',
      composer: 'Elton John (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'classic-rock',
      bpm: 66,
      timeSignature: [4, 4],
      description: 'Complete Eb Major singer-songwriter ballad with rolling arpeggio intro, Verses 1 & 2, Chorus, and warm outro.',
    },
    (() => {
      const halfArp = (rh4: [string, string, string, string], lh: string[], vel = 0.74) => ({
        beats: 2,
        build: (b: number) => [
          ...seq(
            [
              [rh4[0], 0.5, 1], [rh4[1], 0.5, 2], [rh4[2], 0.5, 4], [rh4[3], 0.5, 5],
            ],
            'right',
            b,
            vel
          ),
          ...chordAt(lh, b, 2, 'left', 0.62),
        ],
      });

      const intro4 = (vel = 0.72) => [
        halfArp(['Eb4', 'G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2'], vel),
        halfArp(['Eb4', 'Ab4', 'C5', 'Eb5'], ['Eb2', 'Bb2'], vel),
        halfArp(['F4', 'Bb4', 'D5', 'Bb4'], ['Eb2', 'Bb2'], vel),
        halfArp(['Eb4', 'Ab4', 'C5', 'Eb5'], ['Eb2', 'Bb2'], vel),
      ];

      const verse8 = (vel = 0.75) => [
        halfArp(['Eb4', 'G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2'], vel),
        halfArp(['Eb4', 'G4', 'C5', 'Eb5'], ['Ab2', 'Eb3'], vel),
        halfArp(['F4', 'Bb4', 'D5', 'Bb4'], ['D2', 'Bb2'], vel),
        halfArp(['D4', 'G4', 'Bb4', 'G4'], ['G2', 'D3'], vel),
        halfArp(['Eb4', 'G4', 'C5', 'G4'], ['C2', 'G2'], vel),
        halfArp(['Eb4', 'G4', 'C5', 'G4'], ['Bb2', 'G3'], vel),
        halfArp(['Eb4', 'G4', 'C5', 'G4'], ['A2', 'Eb3'], vel),
        halfArp(['Eb4', 'Ab4', 'C5', 'Eb5'], ['Ab2', 'Eb3'], vel),
        halfArp(['Eb4', 'G4', 'Bb4', 'Eb5'], ['G2', 'Eb3'], vel),
        halfArp(['F4', 'Ab4', 'C5', 'Ab4'], ['F2', 'C3'], vel),
        halfArp(['Eb4', 'Ab4', 'C5', 'Eb5'], ['Bb2', 'F3'], vel),
        halfArp(['Eb4', 'G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2'], vel),
      ];

      const chorus8 = (vel = 0.8) => [
        // "And you can tell everybody..." Bb/D -> Cm -> Fm -> Ab (x2) -> Eb/G -> Fm -> Ab/Bb -> Eb
        halfArp(['F4', 'Bb4', 'D5', 'Bb4'], ['D2', 'Bb2'], vel),
        halfArp(['Eb4', 'G4', 'C5', 'Eb5'], ['C2', 'G2'], vel),
        halfArp(['F4', 'Ab4', 'C5', 'Ab4'], ['F2', 'C3'], vel),
        halfArp(['Eb4', 'Ab4', 'C5', 'Eb5'], ['Ab2', 'Eb3'], vel),
        halfArp(['F4', 'Bb4', 'D5', 'Bb4'], ['D2', 'Bb2'], vel),
        halfArp(['Eb4', 'G4', 'C5', 'Eb5'], ['C2', 'G2'], vel),
        halfArp(['F4', 'Ab4', 'C5', 'Ab4'], ['F2', 'C3'], vel),
        halfArp(['Eb4', 'Ab4', 'C5', 'Eb5'], ['Ab2', 'Eb3'], vel),
        halfArp(['Eb4', 'G4', 'Bb4', 'Eb5'], ['G2', 'Eb3'], vel),
        halfArp(['F4', 'Ab4', 'C5', 'Ab4'], ['F2', 'C3'], vel),
        halfArp(['F4', 'Ab4', 'Bb4', 'D5'], ['Bb2', 'F3'], vel + 0.02),
        halfArp(['Eb4', 'G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2'], vel),
      ];

      return concatBars([
        // Intro (4 bars)
        ...intro4(0.72),
        ...intro4(0.73),
        // Verse 1 (6 bars)
        ...verse8(0.75),
        // Verse 2 (6 bars)
        ...verse8(0.77),
        // Chorus 1 (6 bars)
        ...chorus8(0.8),
        // Chorus 2 (6 bars)
        ...chorus8(0.82),
        // Tender Outro (4 bars + resolution)
        ...intro4(0.72),
        holdBar(['Eb4', 'G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2', 'Eb3'], 4, 0.8, 0.68),
      ]);
    })()
  ),

  // 8. JOURNEY — DON'T STOP BELIEVIN' (Full Rock Piano Anthem)
  buildCompactSong(
    {
      id: 'classic-dont-stop-believin',
      title: "Don't Stop Believin' (Full Rock Piano Anthem)",
      composer: 'Journey (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'classic-rock',
      bpm: 118,
      timeSignature: [4, 4],
      description: 'Complete E Major anthem groove with iconic bass walk-ups, Verses 1 & 2, Pre-Chorus, Bridge, and triumphant Finale.',
    },
    (() => {
      const riff8 = (vel = 0.78) => [
        // Bars 1-4: E -> B -> C#m -> A
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['E4', 'G#4', 'B4'], b, 8, 0.5, 'right', vel),
            ...seq([['E2', 2], ['F#2', 1], ['G#2', 1]], 'left', b, 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['D#4', 'F#4', 'B4'], b, 8, 0.5, 'right', vel),
            ...seq([['B2', 2], ['A2', 1], ['B2', 1]], 'left', b, 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['E4', 'G#4', 'C#5'], b, 8, 0.5, 'right', vel),
            ...seq([['C#3', 2], ['B2', 1], ['A2', 1]], 'left', b, 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['E4', 'A4', 'C#5'], b, 8, 0.5, 'right', vel + 0.02),
            ...seq([['A2', 2], ['G#2', 1], ['F#2', 1]], 'left', b, 0.68),
          ],
        },
        // Bars 5-8: E -> B -> G#m -> A
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['E4', 'G#4', 'B4'], b, 8, 0.5, 'right', vel),
            ...seq([['E2', 2], ['F#2', 1], ['G#2', 1]], 'left', b, 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['D#4', 'F#4', 'B4'], b, 8, 0.5, 'right', vel),
            ...seq([['B2', 2], ['A2', 1], ['B2', 1]], 'left', b, 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['D#4', 'G#4', 'B4'], b, 8, 0.5, 'right', vel),
            ...seq([['G#2', 2], ['A2', 1], ['B2', 1]], 'left', b, 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['E4', 'A4', 'C#5'], b, 8, 0.5, 'right', vel + 0.02),
            ...seq([['A2', 2], ['G#2', 1], ['F#2', 1]], 'left', b, 0.68),
          ],
        },
      ];

      const preChorus = (vel = 0.82) => [
        // "Strangers waiting..." A -> A -> E -> E -> A -> A -> E -> B
        pulseBar(['E4', 'A4', 'C#5'], ['A2', 'E3'], 4, 0.5, vel, 0.7),
        pulseBar(['E4', 'A4', 'C#5'], ['A2', 'A3'], 4, 0.5, vel, 0.7),
        pulseBar(['E4', 'G#4', 'B4'], ['E2', 'B2'], 4, 0.5, vel, 0.7),
        pulseBar(['E4', 'G#4', 'B4'], ['E2', 'E3'], 4, 0.5, vel, 0.7),
        pulseBar(['E4', 'A4', 'C#5'], ['A2', 'E3'], 4, 0.5, vel + 0.02, 0.7),
        pulseBar(['E4', 'A4', 'C#5'], ['A2', 'A3'], 4, 0.5, vel + 0.02, 0.7),
        pulseBar(['E4', 'G#4', 'B4'], ['E2', 'B2'], 4, 0.5, vel + 0.02, 0.7),
        pulseBar(['D#4', 'F#4', 'B4'], ['B2', 'F#3'], 4, 0.5, vel + 0.04, 0.72),
      ];

      return concatBars([
        // Intro (8 bars)
        ...riff8(0.76),
        // Verse 1: "Just a small town girl..." (8 bars)
        ...riff8(0.78),
        // Verse 2: "A singer in a smoky room..." (8 bars)
        ...riff8(0.8),
        // Pre-Chorus: "Strangers waiting..." (8 bars)
        ...preChorus(0.82),
        // Anthem Chorus & Big Finale: "Don't stop believin'!" (10 bars)
        ...riff8(0.84),
        pulseBar(['E4', 'A4', 'C#5'], ['A2', 'E3'], 2, 0.5, 0.85, 0.72),
        pulseBar(['D#4', 'F#4', 'B4'], ['B2', 'F#3'], 2, 0.5, 0.86, 0.74),
        holdBar(['E4', 'G#4', 'B4', 'E5'], ['E2', 'B2', 'E3'], 4, 0.88, 0.76),
      ]);
    })()
  ),

  // 9. LEONARD COHEN — HALLELUJAH (Full 6/8 Gospel Ballad)
  buildCompactSong(
    {
      id: 'classic-hallelujah',
      title: 'Hallelujah (Full 6/8 Gospel Ballad)',
      composer: 'Leonard Cohen (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'classic-rock',
      bpm: 84,
      timeSignature: [6, 8],
      description: 'Complete soulful 6/8 rolling ballad covering Intro, full Verses 1 & 2, E7 turnarounds, and soaring Hallelujah Choruses.',
    },
    (() => {
      const cArp = (vel = 0.74) => ({
        beats: 3,
        build: (b: number) => arpBar68(['C2', 'C3'], ['C4', 'E4', 'G4', 'C5', 'G4', 'E4'], b, vel),
      });
      const amArp = (vel = 0.74) => ({
        beats: 3,
        build: (b: number) => arpBar68(['A2', 'E3'], ['C4', 'E4', 'A4', 'C5', 'A4', 'E4'], b, vel),
      });
      const fArp = (vel = 0.76) => ({
        beats: 3,
        build: (b: number) => arpBar68(['F2', 'C3'], ['C4', 'F4', 'A4', 'C5', 'A4', 'F4'], b, vel),
      });
      const gArp = (vel = 0.76) => ({
        beats: 3,
        build: (b: number) => arpBar68(['G2', 'D3'], ['B3', 'D4', 'G4', 'B4', 'G4', 'D4'], b, vel),
      });
      const e7Arp = (vel = 0.78) => ({
        beats: 3,
        build: (b: number) => arpBar68(['E2', 'B2'], ['B3', 'D4', 'E4', 'G#4', 'E4', 'D4'], b, vel),
      });

      const verse16 = (vel = 0.74) => [
        // C - Am - C - Am - F - G - C - G
        cArp(vel), amArp(vel), cArp(vel), amArp(vel),
        fArp(vel + 0.02), gArp(vel + 0.02), cArp(vel), gArp(vel),
        // C - F/G - Am - F - G - E7 - Am - Am
        cArp(vel + 0.02),
        {
          beats: 3,
          build: (b: number) => [
            ...chordAt(['F2', 'C3'], b, 1.5, 'left', 0.64),
            ...chordAt(['G2', 'D3'], b + 1.5, 1.5, 'left', 0.64),
            ...seq(
              [
                ['C4', 0.5, 1], ['F4', 0.5, 3], ['A4', 0.5, 5],
                ['B3', 0.5, 1], ['D4', 0.5, 2], ['G4', 0.5, 4],
              ],
              'right',
              b,
              vel + 0.02
            ),
          ],
        },
        amArp(vel + 0.02), fArp(vel + 0.04), gArp(vel + 0.04), e7Arp(vel + 0.04),
        amArp(vel + 0.02), amArp(vel),
      ];

      const chorus10 = (vel = 0.78) => [
        // F - F - Am - Am - F - F - C - G - C - G
        fArp(vel), fArp(vel + 0.02), amArp(vel), amArp(vel),
        fArp(vel + 0.02), fArp(vel + 0.02), cArp(vel), gArp(vel),
        cArp(vel), gArp(vel - 0.02),
      ];

      return concatBars([
        // Intro (4 bars)
        cArp(0.7), amArp(0.7), cArp(0.72), amArp(0.72),
        // Verse 1 (16 bars)
        ...verse16(0.74),
        // Chorus 1 (10 bars)
        ...chorus10(0.78),
        // Verse 2 (16 bars)
        ...verse16(0.76),
        // Final Hallelujah Chorus & Peaceful Resolution (11 bars)
        ...chorus10(0.8).slice(0, 8),
        cArp(0.78),
        amArp(0.74),
        holdBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 3, 0.8, 0.68),
      ]);
    })()
  ),

  // 10. COLDPLAY — CLOCKS (Full 3-3-2 Piano Anthem)
  buildCompactSong(
    {
      id: 'pop-clocks',
      title: 'Clocks (Full 3-3-2 Piano Anthem)',
      composer: 'Coldplay (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 130,
      timeSignature: [4, 4],
      description: 'Complete Eb – Bbm – Fm 3-3-2 arpeggio anthem including Intro, Verses, Chorus, sweeping Gb – Db – Ab Bridge, and Outro.',
    },
    (() => {
      const riffCycle = (vel = 0.78, lhPulse = false) => [
        clocksBar('Eb5', 'Bb4', 'G4', ['Eb2', 'Eb3'], vel, lhPulse),
        clocksBar('Db5', 'Bb4', 'F4', ['Bb1', 'Bb2'], vel, lhPulse),
        clocksBar('Db5', 'Bb4', 'F4', ['Bb1', 'Bb2'], vel - 0.02, lhPulse),
        clocksBar('C5', 'Ab4', 'F4', ['F2', 'F3'], vel, lhPulse),
      ];

      return concatBars([
        // Intro (8 bars)
        ...riffCycle(0.76, false),
        ...riffCycle(0.78, false),
        // Verse 1 (8 bars)
        ...riffCycle(0.78, true),
        ...riffCycle(0.8, true),
        // Chorus 1: "You are..." (8 bars)
        ...riffCycle(0.82, true),
        ...riffCycle(0.84, true),
        // Bridge: "And nothing else compares..." Gb -> Db -> Ab (12 bars)
        pulseBar(['Db4', 'Gb4', 'Bb4'], ['Gb2', 'Db3'], 4, 1, 0.82, 0.68),
        pulseBar(['Db4', 'F4', 'Ab4'], ['Db2', 'Ab2'], 4, 1, 0.82, 0.68),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 4, 1, 0.84, 0.7),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Ab3'], 4, 1, 0.84, 0.7),
        pulseBar(['Db4', 'Gb4', 'Bb4'], ['Gb2', 'Db3'], 4, 1, 0.84, 0.7),
        pulseBar(['Db4', 'F4', 'Ab4'], ['Db2', 'Ab2'], 4, 1, 0.84, 0.7),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 4, 1, 0.86, 0.72),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Ab3'], 4, 1, 0.86, 0.72),
        pulseBar(['Db4', 'Gb4', 'Bb4'], ['Gb2', 'Db3'], 4, 1, 0.84, 0.7),
        pulseBar(['Db4', 'F4', 'Ab4'], ['Db2', 'Ab2'], 4, 1, 0.84, 0.7),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 4, 1, 0.86, 0.72),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, 0.86, 0.72),
        // Final Riff & Fading Outro (9 bars)
        ...riffCycle(0.84, true),
        ...riffCycle(0.76, false),
        holdBar(['Eb4', 'G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2', 'Eb3'], 4, 0.8, 0.68),
      ]);
    })()
  ),

  // 11. COLDPLAY — THE SCIENTIST (Full Tender Piano Ballad)
  buildCompactSong(
    {
      id: 'pop-the-scientist',
      title: 'The Scientist (Full Piano Ballad)',
      composer: 'Coldplay (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 74,
      timeSignature: [4, 4],
      description: 'Complete F Major piano ballad: Dm7 – Bb – F – Fsus2 verses, "Nobody said it was easy" choruses, and emotional piano outro.',
    },
    (() => {
      const verse4 = (vel = 0.75) => [
        pulseBar(['C4', 'D4', 'F4', 'A4'], ['D2', 'D3'], 4, 1, vel, 0.62),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 1, vel + 0.02, 0.62),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, vel + 0.02, 0.62),
        pulseBar(['C4', 'F4', 'G4'], ['F2', 'C3'], 4, 1, vel, 0.62),
      ];

      const chorus9 = (vel = 0.8) => [
        // "Nobody said it was easy..." Bb - Bb - F - Fsus2 - Bb - Bb - F - Fsus2 - C
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 1, vel, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel, 0.66),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, vel, 0.66),
        pulseBar(['C4', 'F4', 'G4'], ['F2', 'C3'], 4, 1, vel - 0.02, 0.64),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['C4', 'F4', 'G4'], ['F2', 'C3'], 4, 1, vel, 0.66),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, vel + 0.04, 0.7),
      ];

      return concatBars([
        // Intro (4 bars)
        ...verse4(0.72),
        // Verse 1 (8 bars)
        ...verse4(0.75),
        ...verse4(0.76),
        // Chorus 1 (9 bars)
        ...chorus9(0.8),
        // Verse 2 (8 bars)
        ...verse4(0.76),
        ...verse4(0.78),
        // Chorus 2 (9 bars)
        ...chorus9(0.82),
        // Emotional Piano Outro: "Oh-oo-oh..." (8 bars + final F)
        ...verse4(0.78),
        pulseBar(['C4', 'D4', 'F4', 'A4'], ['D2', 'D3'], 4, 1, 0.74, 0.62),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 1, 0.74, 0.62),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.74, 0.62),
        holdBar(['C4', 'F4', 'A4'], ['F2', 'C3', 'F3'], 4, 0.8, 0.68),
      ]);
    })()
  ),

  // 12. ADELE — SOMEONE LIKE YOU (Full Rolling Ballad)
  buildCompactSong(
    {
      id: 'pop-someone-like-you',
      title: 'Someone Like You (Full Rolling Ballad)',
      composer: 'Adele (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 68,
      timeSignature: [4, 4],
      description: 'Complete A Major rolling ballad: Intro & Verses (A – E/G# – F#m – D), Pre-Chorus, soaring Choruses, Bridge, and soft Outro.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        arp8Bar(['A3', 'C#4', 'E4', 'A4', 'A3', 'C#4', 'E4', 'A4'], ['A2', 'E3'], vel, 0.6),
        arp8Bar(['G#3', 'B3', 'E4', 'G#4', 'G#3', 'B3', 'E4', 'G#4'], ['G#2', 'E3'], vel, 0.6),
        arp8Bar(['A3', 'C#4', 'F#4', 'A4', 'A3', 'C#4', 'F#4', 'A4'], ['F#2', 'C#3'], vel, 0.6),
        arp8Bar(['A3', 'D4', 'F#4', 'A4', 'A3', 'D4', 'F#4', 'A4'], ['D2', 'A2'], vel + 0.02, 0.62),
      ];

      const chorus4 = (vel = 0.82) => [
        arp8Bar(['A4', 'C#5', 'E5', 'A4', 'C#5', 'E5', 'A4', 'C#5'], ['A2', 'A3'], vel, 0.68),
        arp8Bar(['G#4', 'B4', 'E5', 'G#4', 'B4', 'E5', 'G#4', 'B4'], ['E2', 'E3'], vel, 0.68),
        arp8Bar(['A4', 'C#5', 'F#5', 'A4', 'C#5', 'F#5', 'A4', 'C#5'], ['F#2', 'F#3'], vel, 0.68),
        arp8Bar(['A4', 'D5', 'F#5', 'A4', 'D5', 'F#5', 'A4', 'D5'], ['D2', 'D3'], vel + 0.02, 0.68),
      ];

      return concatBars([
        // Intro (4 bars)
        ...verse4(0.7),
        // Verse 1 (8 bars)
        ...verse4(0.74),
        ...verse4(0.75),
        // Pre-Chorus: "I hate to turn up out of the blue..." (6 bars)
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'B2'], 4, 1, 0.78, 0.64),
        pulseBar(['A4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, 0.78, 0.64),
        pulseBar(['A4', 'D5', 'F#5'], ['D2', 'A2'], 4, 1, 0.8, 0.66),
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'B2'], 4, 1, 0.8, 0.66),
        pulseBar(['A4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, 0.8, 0.66),
        pulseBar(['A4', 'D5', 'F#5'], ['D2', 'A2'], 4, 1, 0.82, 0.66),
        // Chorus 1: "Never mind, I'll find someone like you..." (8 bars)
        ...chorus4(0.82),
        ...chorus4(0.84),
        // Bridge: "Nothing compares, no worries or cares..." (6 bars)
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'E3'], 4, 1, 0.82, 0.68),
        pulseBar(['A4', 'C#5', 'F#5'], ['F#2', 'F#3'], 4, 1, 0.82, 0.68),
        pulseBar(['A4', 'D5', 'F#5'], ['D2', 'D3'], 4, 1, 0.82, 0.68),
        pulseBar(['A4', 'B4', 'D5', 'F#5'], ['B2', 'F#3'], 4, 1, 0.82, 0.68),
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'E3'], 4, 1, 0.84, 0.7),
        pulseBar(['A4', 'D5', 'F#5'], ['D2', 'D3'], 4, 1, 0.84, 0.7),
        // Final Chorus & Tender Outro (11 bars)
        ...chorus4(0.84),
        ...chorus4(0.86),
        arp8Bar(['A3', 'C#4', 'E4', 'A4', 'A3', 'C#4', 'E4', 'A4'], ['A2', 'E3'], 0.72, 0.6),
        arp8Bar(['A3', 'D4', 'F#4', 'A4', 'A3', 'D4', 'F#4', 'A4'], ['D2', 'A2'], 0.7, 0.58),
        holdBar(['A3', 'C#4', 'E4', 'A4'], ['A2', 'E3', 'A3'], 4, 0.78, 0.64),
      ]);
    })()
  ),

  // 13. JOHN LEGEND — ALL OF ME (Full Soulful Ballad)
  buildCompactSong(
    {
      id: 'pop-all-of-me',
      title: 'All of Me (Full Soulful Piano Ballad)',
      composer: 'John Legend (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 64,
      timeSignature: [4, 4],
      description: 'Complete Ab Major ballad covering Fm – Db – Ab – Eb verses, Bbm pre-chorus, soaring Ab – Fm – Bbm – Eb chorus, and bridge.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        pulseBar(['C4', 'F4', 'Ab4'], ['F2', 'C3'], 4, 1, vel, 0.62),
        pulseBar(['Db4', 'F4', 'Ab4'], ['Db2', 'Ab2'], 4, 1, vel, 0.62),
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Eb3'], 4, 1, vel + 0.02, 0.62),
        pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Bb2'], 4, 1, vel + 0.02, 0.62),
      ];

      const preChorus6 = (vel = 0.78) => [
        pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel, 0.64),
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Eb3'], 4, 1, vel, 0.64),
        pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Bb2'], 4, 1, vel + 0.02, 0.66),
        pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel, 0.64),
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Eb3'], 4, 1, vel, 0.64),
        pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Eb3'], 4, 1, vel + 0.04, 0.68),
      ];

      const chorus8 = (vel = 0.82) => [
        ...[0, 1].flatMap(() => [
          pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Ab3'], 4, 1, vel, 0.68),
          pulseBar(['C4', 'F4', 'Ab4'], ['F2', 'F3'], 4, 1, vel, 0.68),
          pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel, 0.68),
          pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Bb2'], 4, 1, vel + 0.02, 0.68),
        ]),
      ];

      return concatBars([
        // Intro (4 bars)
        ...verse4(0.7),
        // Verse 1 (8 bars)
        ...verse4(0.74),
        ...verse4(0.76),
        // Pre-Chorus: "My head's under water..." (6 bars)
        ...preChorus6(0.78),
        // Chorus 1: "'Cause all of me loves all of you..." (8 bars)
        ...chorus8(0.82),
        // Bridge: "Give me all of you..." (6 bars)
        pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.8, 0.66),
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Eb3'], 4, 1, 0.8, 0.66),
        pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Bb2'], 4, 1, 0.82, 0.68),
        pulseBar(['C4', 'F4', 'Ab4'], ['F2', 'C3'], 4, 1, 0.82, 0.68),
        pulseBar(['Db4', 'F4', 'Ab4'], ['Db2', 'Ab2'], 4, 1, 0.82, 0.68),
        pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Eb3'], 4, 1, 0.84, 0.7),
        // Final Chorus & Warm Resolution (9 bars)
        ...chorus8(0.84),
        holdBar(['C4', 'Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3', 'Ab3'], 4, 0.82, 0.7),
      ]);
    })()
  ),

  // 14. VANESSA CARLTON — A THOUSAND MILES (Full Bright Pop Piano)
  buildCompactSong(
    {
      id: 'pop-thousand-miles',
      title: 'A Thousand Miles (Full Pop Piano)',
      composer: 'Vanessa Carlton (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 95,
      timeSignature: [4, 4],
      description: 'Complete B Major pop showcase with the sparkling cascading piano hook, Verses, Pre-Chorus, Chorus, Bridge, and Finale.',
    },
    (() => {
      const hook4 = (vel = 0.82) => [
        // Iconic sparkling descending B-major piano riff!
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['B5', 0.25, 5], ['B4', 0.25, 1], ['B5', 0.25, 5], ['B4', 0.25, 1],
                ['A#5', 0.25, 4], ['B4', 0.25, 1], ['B5', 0.5, 5],
                ['F#5', 0.5, 3], ['D#5', 0.5, 2], ['B4', 0.5, 1], ['F#5', 0.5, 3],
              ],
              'right',
              b,
              vel
            ),
            ...chordAt(['B2', 'F#3'], b, 4, 'left', 0.66),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['A#5', 0.25, 5], ['B4', 0.25, 1], ['A#5', 0.25, 5], ['B4', 0.25, 1],
                ['G#5', 0.25, 4], ['B4', 0.25, 1], ['F#5', 0.5, 3],
                ['D#5', 0.5, 2], ['C#5', 0.5, 1], ['D#5', 0.5, 2], ['F#5', 0.5, 3],
              ],
              'right',
              b,
              vel
            ),
            ...chordAt(['A#2', 'F#3'], b, 4, 'left', 0.66),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['B5', 0.25, 5], ['B4', 0.25, 1], ['B5', 0.25, 5], ['B4', 0.25, 1],
                ['A#5', 0.25, 4], ['B4', 0.25, 1], ['G#5', 0.5, 4],
                ['F#5', 0.5, 3], ['E5', 0.5, 2], ['D#5', 0.5, 1], ['E5', 0.5, 2],
              ],
              'right',
              b,
              vel
            ),
            ...chordAt(['G#2', 'E3'], b, 4, 'left', 0.66),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['F#5', 0.5, 4], ['D#5', 0.5, 2], ['C#5', 0.5, 1], ['D#5', 0.5, 2],
                ['F#5', 0.5, 4], ['E5', 0.5, 3], ['D#5', 0.5, 2], ['C#5', 0.5, 1],
              ],
              'right',
              b,
              vel
            ),
            ...chordAt(['F#2', 'C#3'], b, 4, 'left', 0.66),
          ],
        },
      ];

      const verse4 = (vel = 0.78) => [
        pulseBar(['B4', 'D#5', 'F#5'], ['B2', 'F#3'], 4, 1, vel, 0.66),
        pulseBar(['A#4', 'C#5', 'F#5'], ['A#2', 'F#3'], 4, 1, vel, 0.66),
        pulseBar(['B4', 'E5', 'G#5'], ['G#2', 'E3'], 4, 1, vel, 0.66),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, vel + 0.02, 0.66),
      ];

      const chorus8 = (vel = 0.84) => [
        // "'Cause you know I'd walk a thousand miles..." E -> F# -> G#m -> F# -> E -> F# -> B -> F#
        pulseBar(['B4', 'E5', 'G#5'], ['E2', 'B2'], 4, 0.5, vel, 0.7),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 0.5, vel, 0.7),
        pulseBar(['B4', 'D#5', 'G#5'], ['G#2', 'D#3'], 4, 0.5, vel, 0.7),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 0.5, vel, 0.7),
        pulseBar(['B4', 'E5', 'G#5'], ['E2', 'B2'], 4, 0.5, vel + 0.02, 0.72),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 0.5, vel + 0.02, 0.72),
        pulseBar(['B4', 'D#5', 'F#5'], ['B2', 'F#3'], 4, 0.5, vel + 0.02, 0.72),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 0.5, vel + 0.02, 0.72),
      ];

      return concatBars([
        // Iconic Sparkling Intro Hook (4 bars)
        ...hook4(0.8),
        // Verse 1: "Making my way downtown..." (8 bars)
        ...verse4(0.78),
        ...verse4(0.8),
        // Pre-Chorus: "And I need you, and I miss you..." (4 bars)
        pulseBar(['B4', 'E5', 'G#5'], ['E2', 'B2'], 4, 1, 0.82, 0.68),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, 0.82, 0.68),
        pulseBar(['B4', 'D#5', 'G#5'], ['G#2', 'D#3'], 4, 1, 0.82, 0.68),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, 0.84, 0.7),
        // Chorus 1 (8 bars)
        ...chorus8(0.84),
        // Interlude Hook (4 bars)
        ...hook4(0.82),
        // Bridge: "If I could fall into the sky..." (4 bars)
        pulseBar(['B4', 'D#5', 'G#5'], ['G#2', 'D#3'], 4, 1, 0.82, 0.68),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, 0.82, 0.68),
        pulseBar(['B4', 'E5', 'G#5'], ['E2', 'B2'], 4, 1, 0.84, 0.7),
        pulseBar(['A#4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, 0.86, 0.72),
        // Final Chorus + Outro Hook & B Major Resolution (13 bars)
        ...chorus8(0.86),
        ...hook4(0.82),
        holdBar(['B4', 'D#5', 'F#5', 'B5'], ['B2', 'F#3', 'B3'], 4, 0.84, 0.72),
      ]);
    })()
  ),

  // 15. SARA BAREILLES — LOVE SONG (Full Syncopated Pop Piano)
  buildCompactSong(
    {
      id: 'pop-love-song',
      title: 'Love Song (Full Pop Piano)',
      composer: 'Sara Bareilles (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 123,
      timeSignature: [4, 4],
      description:
        'Full transcription of Sara Bareilles’s iconic G-minor/F-major piano groove featuring the syncopated staccato riff, ascending bassline, Verses, Pre-Chorus, Chorus, Bridge, and Finale.',
    },
    (() => {
      // Signature syncopated staccato piano riff bar (e.g. Gm -> F/A, Bb -> C, Dm -> C/E, F -> D/F#)
      const grooveBar = (
        rhMain: string[],
        rhPass: string[],
        lhMain: string[],
        lhPass: string[],
        vel = 0.82,
        lhVel = 0.7
      ) => ({
        beats: 4,
        build: (b: number): CompactNote[] => [
          // Punchy syncopated RH chord stabs
          ...chordAt(rhMain, b + 0.0, 0.42, 'right', vel),
          ...chordAt(rhMain, b + 0.5, 0.42, 'right', vel - 0.1),
          ...chordAt(rhMain, b + 1.0, 0.42, 'right', vel - 0.04),
          ...chordAt(rhMain, b + 1.5, 0.88, 'right', vel + 0.02),
          ...chordAt(rhMain, b + 2.5, 0.42, 'right', vel - 0.02),
          ...chordAt(rhMain, b + 3.0, 0.42, 'right', vel - 0.08),
          ...chordAt(rhPass, b + 3.5, 0.46, 'right', vel),
          // Driving ascending LH bass groove
          ...chordAt(lhMain, b + 0.0, 1.35, 'left', lhVel),
          ...chordAt(lhMain, b + 1.5, 0.9, 'left', lhVel - 0.04),
          ...chordAt(lhMain, b + 2.5, 0.9, 'left', lhVel - 0.06),
          ...chordAt(lhPass, b + 3.5, 0.46, 'left', lhVel),
        ],
      });

      // Left-hand walking bass groove for vocal verses (keeps melody crisp in Falling Notes)
      const verseLh = (
        b: number,
        lhMain: string[],
        lhPass: string[],
        lhVel = 0.66
      ): CompactNote[] => [
        ...chordAt(lhMain, b + 0.0, 1.35, 'left', lhVel),
        ...chordAt(lhMain, b + 1.5, 0.9, 'left', lhVel - 0.05),
        ...chordAt(lhMain, b + 2.5, 0.9, 'left', lhVel - 0.06),
        ...chordAt(lhPass, b + 3.5, 0.46, 'left', lhVel),
      ];

      // Driving pop-rock 4-beat LH accompaniment for Pre-Chorus / Chorus / Bridge
      const driveLh = (b: number, root: string, fifth: string, lhVel = 0.7): CompactNote[] => [
        ...chordAt([root, fifth], b + 0.0, 0.92, 'left', lhVel),
        ...chordAt([root, fifth], b + 1.0, 0.92, 'left', lhVel - 0.06),
        ...chordAt([root, fifth], b + 2.0, 0.92, 'left', lhVel - 0.02),
        ...chordAt([root, fifth], b + 3.0, 0.92, 'left', lhVel - 0.06),
      ];

      // Iconic 4-bar piano riff: Gm -> F/A | Bb -> C | Dm -> C/E | F -> D/F#
      const introHook4 = (vel = 0.82) => [
        grooveBar(['G4', 'Bb4', 'D5'], ['F4', 'A4', 'C5'], ['G2', 'G3'], ['A2', 'A3'], vel, 0.7),
        grooveBar(['F4', 'Bb4', 'D5'], ['G4', 'C5', 'E5'], ['Bb2', 'F3'], ['C3', 'G3'], vel, 0.7),
        grooveBar(['A4', 'D5', 'F5'], ['G4', 'C5', 'E5'], ['D3', 'A3'], ['E3', 'G3'], vel, 0.7),
        grooveBar(['F4', 'A4', 'C5'], ['F#4', 'A4', 'D5'], ['F2', 'F3'], ['F#2', 'F#3'], vel, 0.7),
      ];

      // Verse (8 bars): "Head under water, and they tell me to breathe easy for a while..."
      const verse8 = (vel = 0.8) => [
        // Bar 1 (Gm -> F/A)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 5], ['D5', 0.5, 5], ['C5', 0.5, 4], ['Bb4', 1.0, 3],
                ['G4', 0.5, 1], ['Bb4', 0.5, 2], ['C5', 0.5, 3],
              ],
              'right',
              b,
              vel
            ),
            ...verseLh(b, ['G2', 'D3'], ['A2', 'F3'], 0.66),
          ],
        },
        // Bar 2 (Bb -> C)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 4], ['D5', 0.5, 4], ['C5', 0.5, 3], ['Bb4', 0.5, 2],
                ['F4', 0.5, 1], ['G4', 0.5, 2], ['Bb4', 0.5, 3], ['A4', 0.5, 2],
              ],
              'right',
              b,
              vel
            ),
            ...verseLh(b, ['Bb2', 'F3'], ['C3', 'G3'], 0.66),
          ],
        },
        // Bar 3 (Dm -> C/E)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['R', 0.5], ['A4', 0.5, 2], ['D5', 0.5, 4], ['D5', 0.5, 4],
                ['C5', 0.5, 3], ['A4', 0.5, 2], ['F4', 0.5, 1], ['G4', 0.5, 2],
              ],
              'right',
              b,
              vel
            ),
            ...verseLh(b, ['D3', 'A3'], ['E3', 'G3'], 0.66),
          ],
        },
        // Bar 4 (F -> D/F#)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['A4', 0.5, 3], ['C5', 0.5, 5], ['A4', 0.5, 3], ['G4', 0.5, 2],
                ['F4', 1.5, 1], ['R', 0.5],
              ],
              'right',
              b,
              vel
            ),
            ...verseLh(b, ['F2', 'C3'], ['F#2', 'D3'], 0.66),
          ],
        },
        // Bar 5 (Gm -> F/A): "Made room for me, it's too soon to see..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 5], ['D5', 0.5, 5], ['C5', 0.5, 4], ['Bb4', 0.5, 3],
                ['G4', 0.5, 1], ['Bb4', 0.5, 2], ['C5', 0.5, 3], ['D5', 0.5, 4],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...verseLh(b, ['G2', 'D3'], ['A2', 'F3'], 0.68),
          ],
        },
        // Bar 6 (Bb -> C)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 4], ['C5', 0.5, 3], ['Bb4', 0.5, 2], ['F4', 0.5, 1],
                ['Bb4', 0.5, 2], ['C5', 0.5, 3], ['D5', 1.0, 4],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...verseLh(b, ['Bb2', 'F3'], ['C3', 'G3'], 0.68),
          ],
        },
        // Bar 7 (Dm -> C/E): "If I'm happy in your hands..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['F5', 0.5, 5], ['E5', 0.5, 4], ['D5', 0.5, 3], ['C5', 0.5, 2],
                ['A4', 0.5, 1], ['D5', 0.5, 4], ['C5', 0.5, 3], ['A4', 0.5, 1],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...verseLh(b, ['D3', 'A3'], ['E3', 'G3'], 0.68),
          ],
        },
        // Bar 8 (F -> D/F#)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['C5', 0.5, 4], ['A4', 0.5, 2], ['G4', 0.5, 1], ['F4', 1.5, 1], ['R', 1.0],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...verseLh(b, ['F2', 'C3'], ['F#2', 'D3'], 0.68),
          ],
        },
      ];

      // Pre-Chorus (8 bars): "Blank stares at blank pages, no easy way to say this..."
      // Progression: Gm -> F -> Bb -> C | Gm -> F -> Bb -> C (building!)
      const preChorus8 = (vel = 0.82) => [
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 1.0, 5], ['C5', 0.5, 4], ['Bb4', 0.5, 3],
                ['A4', 0.5, 2], ['G4', 0.5, 1], ['Bb4', 1.0, 3],
              ],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'G2', 'D3', 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['C5', 0.5, 4], ['A4', 0.5, 2], ['G4', 0.5, 1], ['A4', 0.5, 2],
                ['F4', 1.5, 1], ['R', 0.5],
              ],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'F2', 'C3', 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['F4', 0.5, 1], ['G4', 0.5, 2], ['Bb4', 0.5, 3], ['C5', 0.5, 4],
                ['D5', 0.5, 5], ['C5', 0.5, 4], ['Bb4', 1.0, 3],
              ],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'Bb2', 'F3', 0.68),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [['C5', 1.0, 4], ['G4', 0.5, 1], ['A4', 0.5, 2], ['C5', 1.0, 4], ['R', 1.0]],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'C3', 'G3', 0.7),
          ],
        },
        // Second half: "You mean well, but you make this hard on me..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 5], ['D5', 0.5, 5], ['C5', 0.5, 4], ['Bb4', 0.5, 3],
                ['A4', 0.5, 2], ['G4', 0.5, 1], ['Bb4', 1.0, 3],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'G2', 'D3', 0.7),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['C5', 0.5, 4], ['A4', 0.5, 2], ['G4', 0.5, 1], ['A4', 0.5, 2],
                ['F4', 1.5, 1], ['R', 0.5],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'F2', 'C3', 0.7),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [['F4', 0.5, 1], ['G4', 0.5, 2], ['Bb4', 1.0, 3], ['C5', 1.0, 4], ['D5', 1.0, 5]],
              'right',
              b,
              vel + 0.04
            ),
            ...driveLh(b, 'Bb2', 'F3', 0.72),
          ],
        },
        // Bar 8 (C): Driving 8th-note crescendo build into the Chorus!
        pulseBar(['G4', 'C5', 'E5'], ['C2', 'C3'], 4, 0.5, vel + 0.06, 0.76),
      ];

      // Chorus (12 bars): "I'm not gonna write you a love song..."
      // Progression: Gm -> C -> F -> Bb | Gm -> C -> F -> Bb | Gm -> F -> Dm/Bb -> C
      const chorus12 = (vel = 0.86) => [
        // Bar 1 (Gm): "I'm not gonna write you a love..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 5], ['D5', 0.5, 5], ['D5', 0.5, 5], ['C5', 0.5, 4],
                ['Bb4', 0.5, 3], ['G4', 0.5, 1], ['Bb4', 0.5, 2], ['C5', 0.5, 3],
              ],
              'right',
              b,
              vel
            ),
            ...chordAt(['G4', 'Bb4'], b + 0.0, 1.0, 'right', vel - 0.14),
            ...driveLh(b, 'G2', 'D3', 0.74),
          ],
        },
        // Bar 2 (C): "...song, 'cause you asked for it..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['C5', 1.0, 4], ['G4', 0.5, 1], ['A4', 0.5, 2],
                ['C5', 0.5, 4], ['D5', 0.5, 5], ['C5', 0.5, 4], ['G4', 0.5, 1],
              ],
              'right',
              b,
              vel
            ),
            ...chordAt(['E4', 'G4'], b + 0.0, 1.0, 'right', vel - 0.14),
            ...driveLh(b, 'C3', 'G3', 0.74),
          ],
        },
        // Bar 3 (F): "...'cause you need one, you see..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['A4', 0.5, 2], ['C5', 0.5, 4], ['C5', 0.5, 4], ['A4', 0.5, 2],
                ['F4', 0.5, 1], ['A4', 0.5, 2], ['C5', 1.0, 4],
              ],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'F2', 'C3', 0.74),
          ],
        },
        // Bar 4 (Bb)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [['D5', 1.0, 5], ['C5', 0.5, 4], ['Bb4', 1.5, 3], ['R', 1.0]],
              'right',
              b,
              vel
            ),
            ...chordAt(['F4', 'Bb4'], b + 0.0, 1.5, 'right', vel - 0.14),
            ...driveLh(b, 'Bb2', 'F3', 0.74),
          ],
        },
        // Bar 5 (Gm): "I'm not gonna write you a love..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 5], ['D5', 0.5, 5], ['D5', 0.5, 5], ['C5', 0.5, 4],
                ['Bb4', 0.5, 3], ['G4', 0.5, 1], ['Bb4', 0.5, 2], ['C5', 0.5, 3],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'G2', 'D3', 0.75),
          ],
        },
        // Bar 6 (C): "...song, 'cause you tell me it's..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['C5', 1.0, 3], ['C5', 0.5, 3], ['D5', 0.5, 4],
                ['E5', 0.5, 5], ['D5', 0.5, 4], ['C5', 0.5, 3], ['G4', 0.5, 1],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'C3', 'G3', 0.75),
          ],
        },
        // Bar 7 (F): "...make or breaking this..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['F5', 0.5, 5], ['E5', 0.5, 4], ['D5', 0.5, 3], ['C5', 0.5, 2],
                ['A4', 0.5, 1], ['C5', 0.5, 3], ['D5', 0.5, 4], ['C5', 0.5, 3],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'F2', 'C3', 0.75),
          ],
        },
        // Bar 8 (Bb)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [['D5', 1.0, 4], ['C5', 0.5, 3], ['Bb4', 1.5, 2], ['R', 1.0]],
              'right',
              b,
              vel + 0.02
            ),
            ...chordAt(['F4', 'Bb4'], b + 0.0, 1.5, 'right', vel - 0.14),
            ...driveLh(b, 'Bb2', 'F3', 0.75),
          ],
        },
        // Bar 9 (Gm): "If you're on your way, I'm not gonna..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 5], ['D5', 0.5, 5], ['C5', 0.5, 4], ['Bb4', 0.5, 3],
                ['G4', 0.5, 1], ['Bb4', 0.5, 2], ['D5', 1.0, 5],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'G2', 'D3', 0.76),
          ],
        },
        // Bar 10 (F): "...write you to stay..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['C5', 0.5, 4], ['C5', 0.5, 4], ['A4', 0.5, 2], ['F4', 0.5, 1],
                ['A4', 0.5, 2], ['C5', 0.5, 4], ['C5', 1.0, 4],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'F2', 'C3', 0.76),
          ],
        },
        // Bar 11 (Dm -> Bb): "...If all you have is leaving, I'ma need a better..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 4], ['F5', 0.5, 5], ['E5', 0.5, 4], ['D5', 0.5, 3],
                ['D5', 0.5, 4], ['C5', 0.5, 3], ['Bb4', 0.5, 2], ['C5', 0.5, 3],
              ],
              'right',
              b,
              vel + 0.04
            ),
            ...chordAt(['D2', 'A2'], b + 0.0, 1.9, 'left', 0.76),
            ...chordAt(['Bb2', 'F3'], b + 2.0, 1.9, 'left', 0.76),
          ],
        },
        // Bar 12 (C): "...reason to write you a love song today!"
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['C5', 0.5, 3], ['D5', 0.5, 4], ['E5', 0.5, 5], ['D5', 0.5, 4],
                ['C5', 1.5, 3], ['R', 0.5],
              ],
              'right',
              b,
              vel + 0.04
            ),
            ...chordAt(['C2', 'G2', 'C3'], b + 0.0, 2.0, 'left', 0.76),
            ...chordAt(['C2', 'G2', 'C3'], b + 2.0, 1.5, 'left', 0.74),
            ...chordAt(['F#2', 'F#3'], b + 3.5, 0.46, 'left', 0.72),
          ],
        },
      ];

      // Bridge (12 bars): "Promise me you'll leave the light on to help me see..."
      // Progression: Dm -> Am -> Bb -> F/C | Dm -> Am -> Bb -> C | Dm -> A7 -> Bb -> C
      const bridge12 = (vel = 0.84) => [
        // Bar 1 (Dm)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['F5', 0.5, 5], ['E5', 0.5, 4], ['D5', 0.5, 3], ['A4', 0.5, 1],
                ['D5', 0.5, 3], ['E5', 0.5, 4], ['F5', 1.0, 5],
              ],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'D2', 'A2', 0.72),
          ],
        },
        // Bar 2 (Am)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['E5', 1.0, 5], ['C5', 0.5, 3], ['A4', 0.5, 1],
                ['C5', 0.5, 3], ['D5', 0.5, 4], ['E5', 1.0, 5],
              ],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'A2', 'E3', 0.72),
          ],
        },
        // Bar 3 (Bb)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 4], ['C5', 0.5, 3], ['Bb4', 1.0, 2],
                ['F4', 0.5, 1], ['Bb4', 0.5, 2], ['D5', 1.0, 4],
              ],
              'right',
              b,
              vel
            ),
            ...driveLh(b, 'Bb2', 'F3', 0.72),
          ],
        },
        // Bar 4 (F -> C/E)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [['C5', 1.0, 3], ['A4', 0.5, 1], ['C5', 0.5, 3], ['C5', 1.5, 3], ['R', 0.5]],
              'right',
              b,
              vel
            ),
            ...chordAt(['F2', 'C3'], b + 0.0, 1.9, 'left', 0.72),
            ...chordAt(['E2', 'C3'], b + 2.0, 1.9, 'left', 0.72),
          ],
        },
        // Bar 5 (Dm): "...with daylight, my guide, gone..."
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['F5', 0.5, 5], ['F5', 0.5, 5], ['E5', 0.5, 4], ['D5', 0.5, 3],
                ['A4', 0.5, 1], ['D5', 0.5, 3], ['F5', 1.0, 5],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'D2', 'A2', 0.74),
          ],
        },
        // Bar 6 (Am)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['E5', 1.0, 5], ['D5', 0.5, 4], ['C5', 0.5, 3],
                ['A4', 0.5, 1], ['C5', 0.5, 3], ['E5', 1.0, 5],
              ],
              'right',
              b,
              vel + 0.02
            ),
            ...driveLh(b, 'A2', 'E3', 0.74),
          ],
        },
        // Bar 7 (Bb)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [
                ['D5', 0.5, 4], ['D5', 0.5, 4], ['C5', 0.5, 3], ['Bb4', 0.5, 2],
                ['Bb4', 0.5, 2], ['C5', 0.5, 3], ['D5', 1.0, 4],
              ],
              'right',
              b,
              vel + 0.03
            ),
            ...driveLh(b, 'Bb2', 'F3', 0.74),
          ],
        },
        // Bar 8 (C)
        {
          beats: 4,
          build: (b: number) => [
            ...seq(
              [['E5', 1.0, 5], ['D5', 0.5, 4], ['C5', 1.5, 3], ['G4', 1.0, 1]],
              'right',
              b,
              vel + 0.04
            ),
            ...driveLh(b, 'C3', 'G3', 0.76),
          ],
        },
        // Bar 9-12: Dramatic Dm -> A7 (C#!) -> Bb -> C crescendo turnaround!
        pulseBar(['A4', 'D5', 'F5'], ['D2', 'A2'], 4, 1, vel + 0.04, 0.76),
        pulseBar(['A4', 'C#5', 'E5'], ['A2', 'E3'], 4, 1, vel + 0.05, 0.76),
        pulseBar(['Bb4', 'D5', 'F5'], ['Bb2', 'F3'], 4, 0.5, vel + 0.06, 0.78),
        pulseBar(['G4', 'C5', 'E5'], ['C2', 'C3'], 4, 0.5, vel + 0.08, 0.8),
      ];

      return concatBars([
        // Iconic Syncopated Intro Riff (4 bars)
        ...introHook4(0.82),
        // Verse 1 (8 bars)
        ...verse8(0.8),
        // Pre-Chorus 1 (8 bars)
        ...preChorus8(0.82),
        // Chorus 1 (12 bars)
        ...chorus12(0.86),
        // Post-Chorus Iconic Riff (4 bars)
        ...introHook4(0.84),
        // Verse 2 (8 bars)
        ...verse8(0.82),
        // Pre-Chorus 2 (8 bars)
        ...preChorus8(0.84),
        // Bridge (12 bars)
        ...bridge12(0.84),
        // Final Chorus (12 bars, full energy)
        ...chorus12(0.88),
        // Outro Signature Riff + Crisp Final Gm Resolution (5 bars)
        ...introHook4(0.84),
        holdBar(['G4', 'Bb4', 'D5', 'G5'], ['G2', 'D3', 'G3'], 4, 0.88, 0.78),
      ]);
    })()
  ),

  // 16. J.S. BACH — PRELUDE IN C MAJOR (BWV 846, Complete 35 Bars!)
  buildCompactSong(
    {
      id: 'classical-bach-prelude-c',
      title: 'Prelude in C Major (BWV 846 Complete)',
      composer: 'Johann Sebastian Bach',
      difficulty: 'early',
      genre: 'classical',
      bpm: 76,
      timeSignature: [4, 4],
      description: 'Complete 35-bar urtext broken-chord masterpiece from The Well-Tempered Clavier, Book I.',
    },
    (() => {
      // Bars 1-32: standard 8-sixteenth arpeggio repeated twice per bar
      const bars1to32: Array<{ lh: [string, string]; rh: [string, string, string] }> = [
        { lh: ['C4', 'E4'], rh: ['G4', 'C5', 'E5'] },     // Bar 1: C
        { lh: ['C4', 'D4'], rh: ['A4', 'D5', 'F5'] },     // Bar 2: Dm7/C
        { lh: ['B3', 'D4'], rh: ['G4', 'D5', 'F5'] },     // Bar 3: G7/B
        { lh: ['C4', 'E4'], rh: ['G4', 'C5', 'E5'] },     // Bar 4: C
        { lh: ['C4', 'E4'], rh: ['A4', 'E5', 'A5'] },     // Bar 5: Am/C
        { lh: ['C4', 'D4'], rh: ['F#4', 'A4', 'D5'] },    // Bar 6: D7/C
        { lh: ['B3', 'D4'], rh: ['G4', 'D5', 'G5'] },     // Bar 7: G/B
        { lh: ['B3', 'C4'], rh: ['E4', 'G4', 'C5'] },     // Bar 8: Cmaj7/B
        { lh: ['A3', 'C4'], rh: ['E4', 'G4', 'C5'] },     // Bar 9: Am7
        { lh: ['D3', 'A3'], rh: ['D4', 'F#4', 'C5'] },    // Bar 10: D7
        { lh: ['G3', 'B3'], rh: ['D4', 'G4', 'B4'] },     // Bar 11: G
        { lh: ['G3', 'Bb3'], rh: ['E4', 'G4', 'C#5'] },   // Bar 12: C#dim7/G
        { lh: ['F3', 'A3'], rh: ['D4', 'A4', 'D5'] },     // Bar 13: Dm/F
        { lh: ['F3', 'Ab3'], rh: ['D4', 'F4', 'B4'] },    // Bar 14: Bdim7/F
        { lh: ['E3', 'G3'], rh: ['C4', 'G4', 'C5'] },     // Bar 15: C/E
        { lh: ['E3', 'F3'], rh: ['A3', 'C4', 'F4'] },     // Bar 16: Fmaj7/E
        { lh: ['D3', 'F3'], rh: ['A3', 'C4', 'F4'] },     // Bar 17: Dm7
        { lh: ['G2', 'D3'], rh: ['G3', 'B3', 'F4'] },     // Bar 18: G7
        { lh: ['C3', 'E3'], rh: ['G3', 'C4', 'E4'] },     // Bar 19: C
        { lh: ['C3', 'G3'], rh: ['Bb3', 'C4', 'E4'] },    // Bar 20: C7
        { lh: ['F2', 'F3'], rh: ['A3', 'C4', 'E4'] },     // Bar 21: Fmaj7
        { lh: ['F#2', 'C3'], rh: ['A3', 'C4', 'Eb4'] },   // Bar 22: F#dim7
        { lh: ['Ab2', 'F3'], rh: ['B3', 'C4', 'D4'] },    // Bar 23: G7b9/Ab
        { lh: ['G2', 'F3'], rh: ['G3', 'B3', 'D4'] },     // Bar 24: G7
        { lh: ['G2', 'E3'], rh: ['G3', 'C4', 'E4'] },     // Bar 25: C/G
        { lh: ['G2', 'D3'], rh: ['G3', 'C4', 'F4'] },     // Bar 26: G7sus4
        { lh: ['G2', 'D3'], rh: ['G3', 'B3', 'F4'] },     // Bar 27: G7
        { lh: ['G2', 'Eb3'], rh: ['A3', 'C4', 'F#4'] },   // Bar 28: F#dim7/G
        { lh: ['G2', 'E3'], rh: ['G3', 'C4', 'G4'] },     // Bar 29: C/G
        { lh: ['G2', 'D3'], rh: ['G3', 'C4', 'F4'] },     // Bar 30: G7sus4
        { lh: ['G2', 'D3'], rh: ['G3', 'B3', 'F4'] },     // Bar 31: G7
        { lh: ['C2', 'C3'], rh: ['G3', 'Bb3', 'E4'] },    // Bar 32: C7
      ];

      const notes: CompactNote[] = bars1to32.flatMap(({ lh, rh }, barIdx) =>
        [0, 2].flatMap((half) => {
          const b = barIdx * 4 + half;
          return [
            { note: lh[0], beat: b, len: 1.9, hand: 'left' as const, finger: 5 as const, vel: 0.62 },
            { note: lh[1], beat: b + 0.25, len: 1.65, hand: 'left' as const, finger: 2 as const, vel: 0.64 },
            { note: rh[0], beat: b + 0.5, len: 0.25, hand: 'right' as const, finger: 1 as const, vel: 0.72 },
            { note: rh[1], beat: b + 0.75, len: 0.25, hand: 'right' as const, finger: 3 as const, vel: 0.74 },
            { note: rh[2], beat: b + 1.0, len: 0.25, hand: 'right' as const, finger: 5 as const, vel: 0.78 },
            { note: rh[0], beat: b + 1.25, len: 0.25, hand: 'right' as const, finger: 1 as const, vel: 0.7 },
            { note: rh[1], beat: b + 1.5, len: 0.25, hand: 'right' as const, finger: 3 as const, vel: 0.72 },
            { note: rh[2], beat: b + 1.75, len: 0.25, hand: 'right' as const, finger: 5 as const, vel: 0.76 },
          ];
        })
      );

      // Bar 33 (beat 128): F/C flourishing arpeggio
      const b33 = 32 * 4;
      notes.push(
        { note: 'C2', beat: b33, len: 3.9, hand: 'left', finger: 5, vel: 0.64 },
        { note: 'C3', beat: b33 + 0.25, len: 3.65, hand: 'left', finger: 1, vel: 0.66 },
        ...seq(
          [
            ['F3', 0.25, 1], ['A3', 0.25, 2], ['C4', 0.25, 3], ['F4', 0.25, 5],
            ['C4', 0.25, 3], ['A3', 0.25, 2], ['C4', 0.25, 3], ['A3', 0.25, 2],
            ['F3', 0.25, 1], ['A3', 0.25, 2], ['F3', 0.25, 1], ['D3', 0.25, 2],
            ['F3', 0.25, 3], ['D3', 0.25, 1],
          ],
          'right',
          b33 + 0.5,
          0.74
        )
      );

      // Bar 34 (beat 132): G7/C penultimate cascade
      const b34 = 33 * 4;
      notes.push(
        { note: 'C2', beat: b34, len: 3.9, hand: 'left', finger: 5, vel: 0.64 },
        { note: 'B2', beat: b34 + 0.25, len: 3.65, hand: 'left', finger: 1, vel: 0.66 },
        ...seq(
          [
            ['G4', 0.25, 1], ['B4', 0.25, 2], ['D5', 0.25, 4], ['F5', 0.25, 5],
            ['D5', 0.25, 4], ['B4', 0.25, 2], ['D5', 0.25, 4], ['B4', 0.25, 2],
            ['G4', 0.25, 1], ['B4', 0.25, 2], ['D4', 0.25, 1], ['F4', 0.25, 3],
            ['E4', 0.25, 2], ['D4', 0.25, 1],
          ],
          'right',
          b34 + 0.5,
          0.74
        )
      );

      // Bar 35 (beat 136): Final serene C Major resolution chord
      const b35 = 34 * 4;
      notes.push(
        ...chordAt(['C2', 'C3'], b35, 4, 'left', 0.68),
        ...chordAt(['E4', 'G4', 'C5'], b35, 4, 'right', 0.78)
      );

      return notes;
    })()
  ),

  // 16. CLAUDE DEBUSSY — CLAIR DE LUNE (Full Impressionist Suite Arrangement)
  buildCompactSong(
    {
      id: 'classical-clair-de-lune',
      title: 'Clair de Lune (Full Solo Arrangement)',
      composer: 'Claude Debussy',
      difficulty: 'intermediate',
      genre: 'classical',
      bpm: 56,
      timeSignature: [3, 4],
      description: 'Complete Impressionist journey in Db Major: opening moonlit thirds, octave theme, Un peu mosso arpeggios, and serene coda.',
    },
    (() => {
      const openingA = (offset: number, vel = 0.7): CompactNote[] => [
        // Bars 1-2: Descending Db Major thirds
        ...chordAt(['F4', 'Ab4'], offset + 0, 3, 'left', 0.52),
        ...chordAt(['F5', 'Ab5'], offset + 1, 2, 'right', vel),
        ...chordAt(['Db5', 'F5'], offset + 3, 2, 'right', vel - 0.02),
        ...chordAt(['C5', 'Eb5'], offset + 5, 0.5, 'right', vel - 0.04),
        ...chordAt(['Db5', 'F5'], offset + 5.5, 0.5, 'right', vel - 0.04),
        // Bar 3: Gb -> Eb minor tint
        ...chordAt(['C5', 'Eb5'], offset + 6, 3, 'right', vel - 0.04),
        ...chordAt(['Gb3', 'Bb3', 'Eb4'], offset + 6, 3, 'left', 0.54),
        // Bars 4-5: Gentle sighing thirds
        ...chordAt(['Bb4', 'Db5'], offset + 9, 1.5, 'right', vel - 0.02),
        ...chordAt(['C5', 'Eb5'], offset + 10.5, 0.5, 'right', vel - 0.04),
        ...chordAt(['Bb4', 'Db5'], offset + 11, 1, 'right', vel - 0.04),
        ...chordAt(['Ab4', 'C5'], offset + 12, 3, 'right', vel - 0.04),
        ...chordAt(['F3', 'Ab3', 'C4'], offset + 12, 3, 'left', 0.54),
        // Bars 6-8: Warm Gb -> F -> Eb -> Db descent
        ...chordAt(['Gb4', 'Bb4'], offset + 15, 1.5, 'right', vel),
        ...chordAt(['Ab4', 'C5'], offset + 16.5, 0.5, 'right', vel - 0.02),
        ...chordAt(['Gb4', 'Bb4'], offset + 17, 1, 'right', vel - 0.02),
        ...chordAt(['F4', 'Ab4'], offset + 18, 3, 'right', vel),
        ...chordAt(['Db3', 'Ab3', 'Db4'], offset + 18, 3, 'left', 0.58),
        ...chordAt(['Eb4', 'Gb4'], offset + 21, 1.5, 'right', vel - 0.04),
        ...chordAt(['F4', 'Ab4'], offset + 22.5, 0.5, 'right', vel - 0.04),
        ...chordAt(['Eb4', 'Gb4'], offset + 23, 1, 'right', vel - 0.04),
        ...chordAt(['Db4', 'F4'], offset + 24, 3, 'right', vel - 0.02),
        ...chordAt(['Db2', 'Ab2', 'F3'], offset + 24, 3, 'left', 0.56),
      ];

      // Section A2 (beats 27-51): Soaring expressive octave & full chord restatement
      const soaringA2 = (offset: number): CompactNote[] => [
        ...chordAt(['Db2', 'Ab2', 'F3'], offset + 0, 3, 'left', 0.6),
        ...chordAt(['F5', 'Ab5', 'Db6'], offset + 1, 2, 'right', 0.78),
        ...chordAt(['Db5', 'F5', 'Ab5'], offset + 3, 2, 'right', 0.76),
        ...chordAt(['C5', 'Eb5', 'Ab5'], offset + 5, 1, 'right', 0.74),
        ...chordAt(['Gb2', 'Db3', 'Bb3'], offset + 6, 3, 'left', 0.6),
        ...chordAt(['Bb4', 'Db5', 'Gb5'], offset + 6, 2, 'right', 0.76),
        ...chordAt(['C5', 'Eb5', 'Ab5'], offset + 8, 1, 'right', 0.76),
        ...chordAt(['F2', 'C3', 'Ab3'], offset + 9, 3, 'left', 0.6),
        ...chordAt(['Ab4', 'C5', 'F5'], offset + 9, 3, 'right', 0.76),
        ...chordAt(['Bb2', 'F3', 'Db4'], offset + 12, 3, 'left', 0.6),
        ...chordAt(['Db5', 'F5', 'Bb5'], offset + 12, 1.5, 'right', 0.78),
        ...chordAt(['C5', 'Eb5', 'Ab5'], offset + 13.5, 0.5, 'right', 0.74),
        ...chordAt(['Bb4', 'Db5', 'Gb5'], offset + 14, 1, 'right', 0.74),
        ...chordAt(['Eb2', 'Bb2', 'Gb3'], offset + 15, 3, 'left', 0.6),
        ...chordAt(['Gb4', 'Bb4', 'Eb5'], offset + 15, 3, 'right', 0.74),
        ...chordAt(['Ab2', 'Eb3', 'C4'], offset + 18, 3, 'left', 0.6),
        ...chordAt(['Eb4', 'Ab4', 'C5'], offset + 18, 3, 'right', 0.74),
        ...chordAt(['Db2', 'Ab2', 'F3'], offset + 21, 3, 'left', 0.6),
        ...chordAt(['Db4', 'F4', 'Ab4', 'Db5'], offset + 21, 3, 'right', 0.76),
      ];

      // Section B — Un peu mosso (beats 51-87): Flowing shimmering LH arpeggios + lyrical melody
      const unPeuMosso = (offset: number): CompactNote[] => {
        const arpBars: Array<{ lh: [string, string, string, string, string, string]; mel: Array<[string, number]> }> = [
          { lh: ['Db3', 'Ab3', 'F4', 'Ab4', 'F4', 'Ab3'], mel: [['Ab4', 1.5], ['Bb4', 0.5], ['C5', 1]] },
          { lh: ['Db3', 'Ab3', 'F4', 'Ab4', 'F4', 'Ab3'], mel: [['Db5', 1.5], ['Eb5', 0.5], ['F5', 1]] },
          { lh: ['Gb2', 'Db3', 'Bb3', 'Db4', 'Bb3', 'Db3'], mel: [['Gb5', 1], ['F5', 1], ['Eb5', 1]] },
          { lh: ['F2', 'C3', 'Ab3', 'C4', 'Ab3', 'C3'], mel: [['F5', 1.5], ['Eb5', 0.5], ['Db5', 1]] },
          { lh: ['Eb2', 'Bb2', 'Gb3', 'Bb3', 'Gb3', 'Bb2'], mel: [['Eb5', 1], ['Db5', 1], ['C5', 1]] },
          { lh: ['Ab2', 'Eb3', 'C4', 'Eb4', 'C4', 'Eb3'], mel: [['Db5', 1], ['C5', 1], ['Bb4', 1]] },
          { lh: ['Db3', 'Ab3', 'F4', 'Ab4', 'F4', 'Ab3'], mel: [['Ab4', 1.5], ['C5', 0.5], ['Eb5', 1]] },
          { lh: ['Gb2', 'Db3', 'Bb3', 'Db4', 'Bb3', 'Db3'], mel: [['F5', 1.5], ['Eb5', 0.5], ['Db5', 1]] },
          { lh: ['Ab2', 'Eb3', 'C4', 'Eb4', 'C4', 'Eb3'], mel: [['C5', 1.5], ['Bb4', 0.5], ['Ab4', 1]] },
          { lh: ['Db3', 'Ab3', 'F4', 'Ab4', 'F4', 'Ab3'], mel: [['Ab4', 3]] },
        ];

        const out: CompactNote[] = [];
        arpBars.forEach((bar, i) => {
          const b = offset + i * 3;
          bar.lh.forEach((n, idx) => {
            out.push({ note: n, beat: b + idx * 0.5, len: 0.48, hand: 'left', vel: idx === 0 ? 0.6 : 0.52 });
          });
          let mCursor = b;
          for (const [note, len] of bar.mel) {
            out.push({ note, beat: mCursor, len, hand: 'right', vel: 0.78 });
            mCursor += len;
          }
        });
        return out;
      };

      // Return A' pianissimo + Final serene arpeggiated Db major coda
      const coda = (offset: number): CompactNote[] => [
        ...openingA(offset, 0.64),
        // Rising moonlit Db Major arpeggio to glowing high Db6
        ...seq(
          [
            ['Db3', 0.5, 5], ['Ab3', 0.5, 2], ['Db4', 0.5, 1],
            ['F4', 0.5, 1], ['Ab4', 0.5, 2], ['Db5', 0.5, 4],
          ],
          'left',
          offset + 27,
          0.56
        ),
        ...seq(
          [
            ['F5', 1, 2], ['Ab5', 1, 3], ['Db6', 4, 5],
          ],
          'right',
          offset + 30,
          0.68
        ),
        ...chordAt(['Db2', 'Ab2', 'F3'], offset + 30, 6, 'left', 0.56),
      ];

      return [
        ...openingA(0, 0.72),
        ...soaringA2(27),
        ...unPeuMosso(51),
        ...coda(81),
      ];
    })()
  ),

  // 17. FRÉDÉRIC CHOPIN — NOCTURNE IN Eb MAJOR (Op. 9 No. 2, Full Solo Arrangement)
  buildCompactSong(
    {
      id: 'classical-chopin-nocturne',
      title: 'Nocturne in Eb Major (Op. 9 No. 2 Full)',
      composer: 'Frédéric Chopin',
      difficulty: 'advanced',
      genre: 'classical',
      bpm: 64,
      timeSignature: [4, 4],
      description: 'Complete romantic bel-canto form (A1 – A2 ornamented – B1 – A3 – B2 – A4 & Nocturne Coda) over Chopin’s bass-chord waltz.',
    },
    (() => {
      const lhWaltz4 = (
        offset: number,
        chords: Array<{ bass: string; mid: string[]; beat: number; len?: number }>
      ): CompactNote[] =>
        chords.flatMap(({ bass, mid, beat, len = 1 }) => [
          { note: bass, beat: offset + beat, len: 0.5, hand: 'left' as const, finger: 5 as const, vel: 0.6 },
          ...chordAt(mid, offset + beat + 0.5, len, 'left', 0.52),
        ]);

      // Section A1 (beats 0..16): Classic singing opening
      const sectionA1 = (offset: number): CompactNote[] => [
        ...seq(
          [
            ['Bb4', 0.5, 1],
            ['G5', 1.5, 5], ['F5', 0.5, 4], ['G5', 0.5, 5], ['F5', 0.5, 4], ['Eb5', 1, 3],
            ['Bb4', 0.5, 1], ['G5', 1.5, 5], ['C5', 0.5, 1], ['C6', 1.5, 5],
            ['Bb5', 0.5, 4], ['Ab5', 0.5, 3], ['G5', 1, 2], ['F5', 0.5, 1], ['G5', 0.5, 2],
            ['Eb5', 1.5, 1], ['Bb4', 0.5, 1],
            ['D5', 1.5, 3], ['Eb5', 0.5, 4], ['F5', 1, 5], ['Eb5', 1.5, 4],
          ],
          'right',
          offset,
          0.8
        ),
        ...lhWaltz4(offset, [
          { bass: 'Eb2', mid: ['G3', 'Bb3', 'Eb4'], beat: 0.5, len: 1.5 },
          { bass: 'G2', mid: ['G3', 'Bb3', 'Eb4'], beat: 2.5, len: 1.5 },
          { bass: 'C2', mid: ['G3', 'C4', 'Eb4'], beat: 4.5, len: 1.5 },
          { bass: 'F2', mid: ['Ab3', 'C4', 'F4'], beat: 6.5, len: 1.5 },
          { bass: 'Bb1', mid: ['Ab3', 'Bb3', 'D4'], beat: 8.5, len: 1.5 },
          { bass: 'Eb2', mid: ['G3', 'Bb3', 'Eb4'], beat: 10.5, len: 1.5 },
          { bass: 'Bb1', mid: ['F3', 'Ab3', 'D4'], beat: 12.5, len: 1.5 },
          { bass: 'Eb2', mid: ['G3', 'Bb3', 'Eb4'], beat: 14.5, len: 1.5 },
        ]),
      ];

      // Section A2 (beats 16..32): Expressive ornamented bel-canto variation
      const sectionA2 = (offset: number): CompactNote[] => [
        ...seq(
          [
            ['Bb4', 0.5, 1],
            ['G5', 1, 4], ['Ab5', 0.25, 5], ['G5', 0.25, 4], ['F#5', 0.25, 3], ['G5', 0.25, 4],
            ['F5', 0.5, 3], ['G5', 0.5, 4], ['Eb5', 1, 2],
            ['Bb4', 0.5, 1], ['G5', 1, 4], ['A5', 0.5, 5], ['C5', 0.5, 1], ['C6', 1.5, 5],
            ['Bb5', 0.5, 4], ['Ab5', 0.5, 3], ['G5', 0.5, 2], ['F5', 0.5, 1], ['G5', 0.5, 3], ['F5', 0.5, 2],
            ['Eb5', 1.5, 1], ['Bb4', 0.5, 1],
            ['D5', 1, 2], ['Eb5', 0.5, 3], ['F5', 0.5, 4], ['G5', 0.5, 5], ['F5', 0.5, 4], ['Eb5', 1.5, 3],
          ],
          'right',
          offset,
          0.82
        ),
        ...lhWaltz4(offset, [
          { bass: 'Eb2', mid: ['G3', 'Bb3', 'Eb4'], beat: 0.5, len: 1.5 },
          { bass: 'G2', mid: ['G3', 'B3', 'F4'], beat: 2.5, len: 1.5 },
          { bass: 'C2', mid: ['G3', 'C4', 'Eb4'], beat: 4.5, len: 1.5 },
          { bass: 'Ab2', mid: ['Ab3', 'C4', 'Eb4'], beat: 6.5, len: 1.5 },
          { bass: 'F2', mid: ['Ab3', 'C4', 'F4'], beat: 8.5, len: 1.5 },
          { bass: 'Bb1', mid: ['Ab3', 'Bb3', 'D4'], beat: 10.5, len: 1.5 },
          { bass: 'Bb1', mid: ['F3', 'Ab3', 'D4'], beat: 12.5, len: 1.5 },
          { bass: 'Eb2', mid: ['G3', 'Bb3', 'Eb4'], beat: 14.5, len: 1.5 },
        ]),
      ];

      // Section B (beats 32..48): Lyrical Bb Major / G minor contrasting episode
      const sectionB = (offset: number): CompactNote[] => [
        ...seq(
          [
            ['Bb4', 0.5, 1],
            ['D5', 1.5, 3], ['C5', 0.5, 2], ['Bb4', 0.5, 1], ['A4', 0.5, 2], ['Bb4', 0.5, 3], ['C5', 0.5, 4],
            ['D5', 1.5, 3], ['G5', 1, 5], ['F5', 0.5, 4], ['Eb5', 0.5, 3], ['D5', 0.5, 2],
            ['C5', 1, 1], ['D5', 0.5, 2], ['Eb5', 0.5, 3], ['F5', 1, 4], ['G5', 0.5, 5], ['F5', 0.5, 4],
            ['Eb5', 1, 3], ['D5', 1, 2], ['C5', 1, 1], ['Bb4', 1.5, 2],
          ],
          'right',
          offset,
          0.8
        ),
        ...lhWaltz4(offset, [
          { bass: 'Bb1', mid: ['F3', 'Bb3', 'D4'], beat: 0.5, len: 1.5 },
          { bass: 'A1', mid: ['F3', 'A3', 'Eb4'], beat: 2.5, len: 1.5 },
          { bass: 'G2', mid: ['G3', 'Bb3', 'D4'], beat: 4.5, len: 1.5 },
          { bass: 'C2', mid: ['G3', 'C4', 'Eb4'], beat: 6.5, len: 1.5 },
          { bass: 'F2', mid: ['A3', 'C4', 'Eb4'], beat: 8.5, len: 1.5 },
          { bass: 'Bb1', mid: ['F3', 'Bb3', 'D4'], beat: 10.5, len: 1.5 },
          { bass: 'F2', mid: ['Ab3', 'C4', 'F4'], beat: 12.5, len: 1.5 },
          { bass: 'Bb1', mid: ['Ab3', 'Bb3', 'D4'], beat: 14.5, len: 1.5 },
        ]),
      ];

      // Section A3 & Nocturne Coda (beats 64..92): Poignant return & cadenza descent to Eb major
      const coda = (offset: number): CompactNote[] => [
        ...sectionA2(offset),
        // Coda: Expressive sighing descent over Eb -> Fm7 -> Bb7 -> Eb
        ...seq(
          [
            ['Bb4', 0.5, 1],
            ['G5', 1, 5], ['F5', 0.5, 4], ['Eb5', 0.5, 3], ['D5', 0.5, 2], ['C5', 0.5, 1], ['Bb4', 0.5, 2], ['Ab4', 0.5, 1],
            ['G4', 1.5, 2], ['F4', 0.5, 1], ['G4', 1, 2], ['Bb4', 1, 4],
            ['Eb5', 4, 5],
          ],
          'right',
          offset + 16,
          0.76
        ),
        ...lhWaltz4(offset + 16, [
          { bass: 'Eb2', mid: ['G3', 'Bb3', 'Eb4'], beat: 0.5, len: 1.5 },
          { bass: 'F2', mid: ['Ab3', 'C4', 'Eb4'], beat: 2.5, len: 1.5 },
          { bass: 'Bb1', mid: ['F3', 'Ab3', 'D4'], beat: 4.5, len: 1.5 },
          { bass: 'Bb1', mid: ['G3', 'Bb3', 'D4'], beat: 6.5, len: 1.5 },
        ]),
        ...chordAt(['Eb2', 'Bb2', 'G3'], offset + 24.5, 4, 'left', 0.64),
      ];

      return [
        ...sectionA1(0),
        ...sectionA2(16),
        ...sectionB(32),
        ...sectionA1(48),
        ...coda(64),
      ];
    })()
  ),

  // 18. SCOTT JOPLIN — THE ENTERTAINER (Full Ragtime Classic: Intro, A, B, A, Trio!)
  buildCompactSong(
    {
      id: 'classical-entertainer',
      title: 'The Entertainer (Full Ragtime Classic)',
      composer: 'Scott Joplin',
      difficulty: 'intermediate',
      genre: 'classical',
      bpm: 84,
      timeSignature: [2, 4],
      description: 'Complete syncopated C Major ragtime showcase: Iconic Octave Intro, full Section A, Section B, A Reprise, and F Major Trio!',
    },
    (() => {
      const strideBar = (
        offset: number,
        bass1: string,
        ch1: string[],
        bass2: string,
        ch2: string[],
        vel = 0.6
      ): CompactNote[] => [
        { note: bass1, beat: offset, len: 0.45, hand: 'left', finger: 5, vel },
        ...chordAt(ch1, offset + 0.5, 0.45, 'left', vel - 0.04),
        { note: bass2, beat: offset + 1, len: 0.45, hand: 'left', finger: 5, vel },
        ...chordAt(ch2, offset + 1.5, 0.45, 'left', vel - 0.04),
      ];

      // Iconic Octave Intro (7.25 beats, leaving 0.75 beat for Section A's pickup!)
      const intro: CompactNote[] = [
        ...seq(
          [
            ['D5', 0.25, 4], ['E5', 0.25, 5], ['C5', 0.25, 3], ['A4', 0.5, 1], ['B4', 0.25, 2], ['G4', 0.5, 1],
            ['D4', 0.25, 4], ['E4', 0.25, 5], ['C4', 0.25, 3], ['A3', 0.5, 1], ['B3', 0.25, 2], ['G3', 0.5, 1],
            ['D4', 0.25, 4], ['E4', 0.25, 5], ['C4', 0.25, 3], ['A3', 0.5, 1], ['B3', 0.25, 2], ['A3', 0.25, 1], ['Ab3', 0.25, 2],
            ['G3', 1.25, 1],
          ],
          'right',
          0,
          0.82
        ),
        ...seq(
          [
            ['D4', 0.25, 1], ['E4', 0.25, 1], ['C4', 0.25, 2], ['A3', 0.5, 4], ['B3', 0.25, 3], ['G3', 0.5, 5],
            ['D3', 0.25, 1], ['E3', 0.25, 1], ['C3', 0.25, 2], ['A2', 0.5, 4], ['B2', 0.25, 3], ['G2', 0.5, 5],
            ['D3', 0.25, 1], ['E3', 0.25, 1], ['C3', 0.25, 2], ['A2', 0.5, 4], ['B2', 0.25, 3], ['A2', 0.25, 4], ['Ab2', 0.25, 4],
            ['G2', 1.25, 5],
          ],
          'left',
          0,
          0.74
        ),
      ];

      // Full 16-bar Section A (32 beats, starting with 0.75-beat pickup at offset - 0.75)
      const sectionA = (offset: number): CompactNote[] => [
        ...seq(
          [
            // Bars 1-4 (8 beats total after pickup)
            ['D4', 0.25, 1], ['D#4', 0.25, 2], ['E4', 0.25, 3],
            ['C5', 0.5, 5], ['E4', 0.25, 1], ['C5', 0.5, 5], ['E4', 0.25, 1], ['C5', 1.5, 5],
            ['C5', 0.25, 4], ['D5', 0.25, 5], ['D#5', 0.25, 4], ['E5', 0.25, 5],
            ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.5, 5], ['B4', 0.25, 2], ['D5', 0.5, 4], ['C5', 1.5, 3],
            // Bars 5-8 (8 beats total)
            ['D4', 0.25, 1], ['D#4', 0.25, 2], ['E4', 0.25, 3],
            ['C5', 0.5, 5], ['E4', 0.25, 1], ['C5', 0.5, 5], ['E4', 0.25, 1], ['C5', 1.5, 5],
            ['A4', 0.25, 2], ['G4', 0.25, 1], ['F#4', 0.25, 2], ['A4', 0.25, 3],
            ['C5', 0.25, 4], ['E5', 0.5, 5], ['D5', 0.25, 4], ['C5', 0.25, 3], ['A4', 0.25, 2], ['D5', 1.75, 4],
            // Bars 9-12 (8 beats total)
            ['D4', 0.25, 1], ['D#4', 0.25, 2], ['E4', 0.25, 3],
            ['C5', 0.5, 5], ['E4', 0.25, 1], ['C5', 0.5, 5], ['E4', 0.25, 1], ['C5', 1.5, 5],
            ['C5', 0.25, 4], ['D5', 0.25, 5], ['D#5', 0.25, 4], ['E5', 0.25, 5],
            ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.5, 5], ['B4', 0.25, 2], ['D5', 0.5, 4], ['C5', 1.5, 3],
            // Bars 13-16 (7.25 beats, leaving 0.75 beat for next pickup)
            ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.25, 5],
            ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.5, 5], ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.5, 5],
            ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.5, 5], ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.5, 5],
            ['C5', 0.25, 3], ['D5', 0.25, 4], ['E5', 0.5, 5], ['B4', 0.25, 2], ['D5', 0.5, 4], ['C5', 1.5, 3],
          ],
          'right',
          offset - 0.75,
          0.82
        ),
        // 16 bars of stride oom-pah LH
        ...strideBar(offset + 0, 'C2', ['G3', 'C4', 'E4'], 'G2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 2, 'C2', ['G3', 'C4', 'E4'], 'E2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 4, 'F2', ['A3', 'C4', 'F4'], 'G2', ['G3', 'B3', 'F4']),
        ...strideBar(offset + 6, 'C2', ['G3', 'C4', 'E4'], 'G2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 8, 'C2', ['G3', 'C4', 'E4'], 'G2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 10, 'C2', ['G3', 'C4', 'E4'], 'A2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 12, 'D2', ['F#3', 'A3', 'C4'], 'D2', ['F#3', 'A3', 'D4']),
        ...strideBar(offset + 14, 'G2', ['G3', 'B3', 'D4'], 'G2', ['G3', 'B3', 'F4']),
        ...strideBar(offset + 16, 'C2', ['G3', 'C4', 'E4'], 'G2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 18, 'C2', ['G3', 'C4', 'E4'], 'E2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 20, 'F2', ['A3', 'C4', 'F4'], 'G2', ['G3', 'B3', 'F4']),
        ...strideBar(offset + 22, 'C2', ['G3', 'C4', 'E4'], 'C2', ['G3', 'Bb3', 'E4']),
        ...strideBar(offset + 24, 'F2', ['A3', 'C4', 'F4'], 'F#2', ['A3', 'C4', 'Eb4']),
        ...strideBar(offset + 26, 'G2', ['G3', 'C4', 'E4'], 'A2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 28, 'D2', ['F3', 'A3', 'D4'], 'G2', ['G3', 'B3', 'F4']),
        ...strideBar(offset + 30, 'C2', ['G3', 'C4', 'E4'], 'C2', ['G3', 'C4', 'E4']),
      ];

      // Section B (8 bars = 16 beats): Joyful climbing syncopated B strain!
      const sectionB = (offset: number): CompactNote[] => [
        ...seq(
          [
            ['E4', 0.25, 1], ['F4', 0.25, 2], ['F#4', 0.25, 3],
            ['G4', 0.5, 3], ['A4', 0.25, 4], ['G4', 0.5, 3], ['E4', 0.25, 1], ['F4', 0.25, 2], ['G4', 0.25, 3],
            ['A4', 0.5, 4], ['C5', 0.5, 5], ['A4', 0.5, 4], ['G4', 0.5, 3],
            ['E4', 0.25, 1], ['F4', 0.25, 2], ['G4', 0.5, 3], ['A4', 0.25, 4], ['G4', 0.5, 3], ['E4', 0.25, 1],
            ['D4', 0.5, 1], ['G4', 0.5, 3], ['B4', 0.25, 5],
            ['E4', 0.25, 1], ['F4', 0.25, 2], ['F#4', 0.25, 3],
            ['G4', 0.5, 3], ['A4', 0.25, 4], ['G4', 0.5, 3], ['E4', 0.25, 1], ['G4', 0.25, 3], ['C5', 0.25, 5],
            ['D5', 0.5, 5], ['C5', 0.5, 4], ['A4', 0.5, 2], ['G4', 0.5, 1],
            ['E4', 0.5, 1], ['G4', 0.5, 2], ['C5', 0.5, 4], ['E5', 0.5, 5],
            ['D5', 0.5, 4], ['B4', 0.5, 2], ['C5', 0.25, 3],
          ],
          'right',
          offset - 0.75,
          0.84
        ),
        ...strideBar(offset + 0, 'C2', ['G3', 'C4', 'E4'], 'G2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 2, 'F2', ['A3', 'C4', 'F4'], 'C2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 4, 'C2', ['G3', 'C4', 'E4'], 'A2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 6, 'G2', ['G3', 'B3', 'D4'], 'G2', ['G3', 'B3', 'F4']),
        ...strideBar(offset + 8, 'C2', ['G3', 'C4', 'E4'], 'G2', ['G3', 'C4', 'E4']),
        ...strideBar(offset + 10, 'F2', ['A3', 'C4', 'F4'], 'F#2', ['A3', 'C4', 'Eb4']),
        ...strideBar(offset + 12, 'G2', ['G3', 'C4', 'E4'], 'G2', ['G3', 'B3', 'F4']),
        ...strideBar(offset + 14, 'C2', ['G3', 'C4', 'E4'], 'C2', ['G3', 'C4', 'E4']),
      ];

      // Section C / F Major Trio (8 bars = 16 beats) + Final Ragtime Cadence
      const trioC = (offset: number): CompactNote[] => [
        ...seq(
          [
            ['A4', 0.5, 2], ['C5', 0.5, 4], ['D5', 0.5, 5], ['C5', 0.5, 4],
            ['A4', 0.5, 2], ['F4', 0.5, 1], ['A4', 0.5, 2], ['C5', 0.5, 4],
            ['Bb4', 0.5, 3], ['G4', 0.5, 1], ['A4', 0.5, 2], ['Bb4', 0.5, 3],
            ['C5', 0.5, 4], ['A4', 0.5, 2], ['F4', 1, 1],
            ['D5', 0.5, 5], ['Bb4', 0.5, 3], ['F4', 0.5, 1], ['Bb4', 0.5, 3],
            ['C5', 0.5, 4], ['A4', 0.5, 2], ['F4', 0.5, 1], ['A4', 0.5, 2],
            ['G4', 0.5, 2], ['C5', 0.5, 5], ['Bb4', 0.5, 4], ['G4', 0.5, 2],
          ],
          'right',
          offset,
          0.84
        ),
        ...strideBar(offset + 0, 'F2', ['A3', 'C4', 'F4'], 'C2', ['A3', 'C4', 'F4']),
        ...strideBar(offset + 2, 'F2', ['A3', 'C4', 'F4'], 'C2', ['A3', 'C4', 'F4']),
        ...strideBar(offset + 4, 'C2', ['G3', 'Bb3', 'E4'], 'G2', ['G3', 'Bb3', 'E4']),
        ...strideBar(offset + 6, 'F2', ['A3', 'C4', 'F4'], 'C2', ['A3', 'C4', 'F4']),
        ...strideBar(offset + 8, 'Bb1', ['F3', 'Bb3', 'D4'], 'F2', ['F3', 'Bb3', 'D4']),
        ...strideBar(offset + 10, 'F2', ['A3', 'C4', 'F4'], 'D2', ['A3', 'C4', 'F4']),
        ...strideBar(offset + 12, 'G2', ['G3', 'Bb3', 'E4'], 'C2', ['G3', 'Bb3', 'E4']),
        ...chordAt(['F2', 'C3', 'F3'], offset + 14, 2, 'left', 0.72),
        ...chordAt(['A4', 'C5', 'F5'], offset + 14, 2, 'right', 0.86),
      ];

      return [
        ...intro,
        ...sectionA(8),
        ...sectionB(40),
        ...sectionA(56),
        ...trioC(88),
      ];
    })()
  ),
];
