import { noteNameToMidi } from './notes';
import type { SongData, SongDifficulty, SongGenre, SongNote } from './midiParser';
import { CLASSIC_PIANO_SONGS } from './classicSongs';
import { CINEMATIC_PIANO_SONGS } from './cinematicSongs';
import { MUSESCORE_SONGS } from './musescoreSongs';
import { VIDEO_GAME_PIANO_SONGS } from './videoGameSongs';

interface CompactNote {
  note: string;
  beat: number;   // 0-indexed beat
  len: number;    // beats
  hand: 'left' | 'right';
  finger?: 1 | 2 | 3 | 4 | 5;
  vel?: number;
}

function buildSong(
  meta: {
    id: string;
    title: string;
    composer: string;
    difficulty: SongDifficulty;
    genre?: SongGenre;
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
      velocity: cn.vel ?? (cn.hand === 'right' ? 0.82 : 0.65),
      hand: cn.hand,
      finger: cn.finger,
    }))
    .sort((a, b) => a.startTime - b.startTime || a.midi - b.midi);

  const duration = notes.reduce((max, n) => Math.max(max, n.startTime + n.duration), 0);
  return { ...meta, duration, notes };
}

// Helper for sequential melody building
function seq(
  items: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>,
  hand: 'left' | 'right',
  startBeat = 0,
  vel?: number
): CompactNote[] {
  const out: CompactNote[] = [];
  let b = startBeat;
  for (const [note, len, finger] of items) {
    if (note !== 'R') {
      out.push({ note, beat: b, len, hand, finger, vel });
    }
    b += len;
  }
  return out;
}

// Helper for simultaneous chord at a beat
function chordAt(
  notes: string[],
  beat: number,
  len: number,
  hand: 'left' | 'right',
  vel = 0.62
): CompactNote[] {
  return notes.map((note) => ({ note, beat, len, hand, vel }));
}

function pulseChord(
  notes: string[],
  startBeat: number,
  pulses: number,
  stepBeats: number,
  hand: 'left' | 'right',
  vel = 0.72
): CompactNote[] {
  const out: CompactNote[] = [];
  for (let i = 0; i < pulses; i++) {
    const beat = startBeat + i * stepBeats;
    const accent = i % 2 === 0 ? vel : Math.max(0.45, vel - 0.1);
    for (const note of notes) {
      out.push({ note, beat, len: stepBeats * 0.9, hand, vel: accent });
    }
  }
  return out;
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

const CORE_SONGS: SongData[] = [
  // ==========================================
  // POP PIANO PACK: OLIVIA RODRIGO
  // ==========================================
  buildSong(
    {
      id: 'rodrigo-drivers-license',
      title: 'drivers license (Full Piano Ballad)',
      composer: 'Olivia Rodrigo (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 72,
      timeSignature: [4, 4],
      description: 'Complete Bb Major piano ballad: Verse 1 & 2 pulsing chords, Choruses, soaring "Red lights, stop signs" Bridge, and soft Outro.',
    },
    (() => {
      const verse8 = (vel = 0.76, octLh = false) => [
        pulseBar(['D4', 'F4', 'Bb4'], octLh ? ['Bb1', 'Bb2'] : ['Bb2', 'F3'], 4, 1, vel, 0.62),
        pulseBar(['D4', 'F4', 'Bb4'], octLh ? ['Bb1', 'Bb2'] : ['Bb2', 'F3'], 4, 1, vel, 0.62),
        pulseBar(['D4', 'G4', 'Bb4'], octLh ? ['G1', 'G2'] : ['G2', 'D3'], 4, 1, vel - 0.02, 0.62),
        pulseBar(['D4', 'G4', 'Bb4'], octLh ? ['G1', 'G2'] : ['G2', 'D3'], 4, 1, vel - 0.02, 0.62),
        pulseBar(['Eb4', 'G4', 'Bb4'], octLh ? ['Eb2', 'Eb3'] : ['Eb2', 'Bb2'], 4, 1, vel, 0.62),
        pulseBar(['Eb4', 'G4', 'Bb4'], octLh ? ['Eb2', 'Eb3'] : ['Eb2', 'Bb2'], 4, 1, vel, 0.62),
        pulseBar(['D4', 'F4', 'Bb4'], octLh ? ['Bb1', 'Bb2'] : ['Bb2', 'F3'], 4, 1, vel - 0.02, 0.62),
        pulseBar(['D4', 'F4', 'Bb4'], octLh ? ['Bb1', 'Bb2'] : ['Bb2', 'F3'], 4, 1, vel - 0.02, 0.62),
      ];

      const chorus8 = (vel = 0.82) => [
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, vel, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel, 0.66),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, vel, 0.66),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 2, 1, vel + 0.02, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 2, 1, vel + 0.04, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, vel - 0.04, 0.64),
      ];

      return concatBars([
        // Verse 1 (8 bars)
        ...verse8(0.76, false),
        // Chorus 1 (7 bars)
        ...chorus8(0.8),
        // Verse 2 (8 bars)
        ...verse8(0.78, true),
        // Chorus 2 (7 bars)
        ...chorus8(0.82),
        // Iconic Emotional Bridge: "Red lights, stop signs..." Gm -> Eb -> Bb -> F (building into 8th-note climax!)
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, 0.8, 0.66),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, 0.82, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.84, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, 0.84, 0.7),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], 4, 0.5, 0.86, 0.72),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 0.5, 0.86, 0.72),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 0.5, 0.88, 0.74),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 0.5, 0.88, 0.74),
        // Final Chorus & Quiet Outro (9 bars)
        ...chorus8(0.84).slice(0, 6),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.74, 0.62),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, 0.72, 0.6),
        holdBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3', 'Bb3'], 4, 0.78, 0.66),
      ]);
    })()
  ),

  buildSong(
    {
      id: 'rodrigo-vampire',
      title: 'vampire (Full Chromatic Piano Arrangement)',
      composer: 'Olivia Rodrigo (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 70,
      timeSignature: [4, 4],
      description: 'Complete F – A7 – Bb – Bbm chromatic ballad journey from tender intro through Pre-Chorus, tempo-shift Chorus, Bridge, and Finale.',
    },
    (() => {
      const balladCycle = (vel = 0.74) => [
        {
          beats: 4,
          build: (b: number) => [
            ...chordAt(['C4', 'F4', 'A4'], b, 2, 'right', vel),
            ...chordAt(['C4', 'F4', 'A4'], b + 2, 2, 'right', vel - 0.06),
            ...chordAt(['F2', 'C3'], b, 4, 'left', 0.6),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...chordAt(['C#4', 'E4', 'G4', 'A4'], b, 2, 'right', vel + 0.02),
            ...chordAt(['C#4', 'E4', 'A4'], b + 2, 2, 'right', vel - 0.04),
            ...chordAt(['A2', 'E3'], b, 4, 'left', 0.6),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...chordAt(['D4', 'F4', 'Bb4'], b, 2, 'right', vel + 0.04),
            ...chordAt(['D4', 'F4', 'Bb4'], b + 2, 2, 'right', vel - 0.02),
            ...chordAt(['Bb2', 'F3'], b, 4, 'left', 0.62),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...chordAt(['Db4', 'F4', 'Bb4'], b, 2, 'right', vel + 0.04),
            ...chordAt(['Db4', 'F4', 'Bb4'], b + 2, 2, 'right', vel - 0.04),
            ...chordAt(['Bb2', 'F3'], b, 4, 'left', 0.62),
          ],
        },
      ];

      const drivingCycle = (vel = 0.84) => [
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['C4', 'F4', 'A4'], b, 8, 0.5, 'right', vel),
            ...pulseChord(['F2', 'F3'], b, 4, 1, 'left', 0.7),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['C#4', 'E4', 'A4'], b, 8, 0.5, 'right', vel + 0.02),
            ...pulseChord(['A2', 'A3'], b, 4, 1, 'left', 0.7),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['D4', 'F4', 'Bb4'], b, 8, 0.5, 'right', vel + 0.04),
            ...pulseChord(['Bb2', 'Bb3'], b, 4, 1, 'left', 0.72),
          ],
        },
        {
          beats: 4,
          build: (b: number) => [
            ...pulseChord(['Db4', 'F4', 'Bb4'], b, 8, 0.5, 'right', vel + 0.04),
            ...pulseChord(['Bb2', 'F3'], b, 4, 1, 'left', 0.72),
          ],
        },
      ];

      return concatBars([
        // Intro & Verse 1: Tender ballad opening (8 bars)
        ...balladCycle(0.72),
        ...balladCycle(0.75),
        // Pre-Chorus build (4 bars): Gm7 -> C7 -> F -> A7 -> Bb -> Bbm
        pulseBar(['D4', 'F4', 'G4', 'Bb4'], ['G2', 'D3'], 2, 1, 0.78, 0.66),
        pulseBar(['C4', 'E4', 'G4', 'Bb4'], ['C2', 'G2'], 2, 1, 0.8, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 2, 1, 0.82, 0.68),
        pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'F3'], 2, 1, 0.84, 0.7),
        // Chorus 1: Dramatic driving 8th-note chorus pulse (8 bars)
        ...drivingCycle(0.82),
        ...drivingCycle(0.84),
        // Verse 2: Quarter-note bounce (4 bars)
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, 0.78, 0.66),
        pulseBar(['C#4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, 0.78, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.8, 0.68),
        pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.8, 0.68),
        // Bridge: "You said it was true love..." (6 bars)
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 0.5, 0.82, 0.7),
        pulseBar(['C4', 'E4', 'G4', 'Bb4'], ['C2', 'G2'], 4, 0.5, 0.84, 0.7),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 0.5, 0.84, 0.7),
        pulseBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 4, 0.5, 0.84, 0.7),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], 4, 0.5, 0.86, 0.72),
        pulseBar(['C4', 'E4', 'G4', 'Bb4'], ['C2', 'C3'], 4, 0.5, 0.88, 0.74),
        // Climax Final Chorus & Stark Resolution (9 bars)
        ...drivingCycle(0.86),
        ...drivingCycle(0.88),
        holdBar(['C4', 'F4', 'A4', 'C5'], ['F2', 'C3', 'F3'], 4, 0.84, 0.72),
      ]);
    })()
  ),

  buildSong(
    {
      id: 'rodrigo-traitor',
      title: 'traitor (Full 6/8 Ballad Arrangement)',
      composer: 'Olivia Rodrigo (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 92,
      timeSignature: [6, 8],
      description: 'Complete flowing 6/8 ballad in Eb Major covering Verses, G7 Choruses, emotional Ab – Bb Bridge, and soft Outro.',
    },
    (() => {
      const cycle = (useG7: boolean, vel = 0.76) => ({
        beats: 12,
        build: (b: number) => [
          ...seq(
            [
              ['Eb4', 0.5, 1], ['G4', 0.5, 2], ['Bb4', 0.5, 4], ['Eb5', 0.5, 5], ['Bb4', 0.5, 4], ['G4', 0.5, 2],
              ...(useG7
                ? ([
                    ['F4', 0.5, 1], ['G4', 0.5, 2], ['B4', 0.5, 3], ['D5', 0.5, 5], ['B4', 0.5, 3], ['G4', 0.5, 2],
                  ] as Array<[string, number, 1 | 2 | 3 | 4 | 5]>)
                : ([
                    ['D4', 0.5, 1], ['G4', 0.5, 2], ['Bb4', 0.5, 4], ['D5', 0.5, 5], ['Bb4', 0.5, 4], ['G4', 0.5, 2],
                  ] as Array<[string, number, 1 | 2 | 3 | 4 | 5]>)),
              ['Eb4', 0.5, 1], ['G4', 0.5, 2], ['C5', 0.5, 4], ['Eb5', 0.5, 5], ['C5', 0.5, 4], ['G4', 0.5, 2],
              ['Eb4', 0.5, 1], ['Ab4', 0.5, 2], ['C5', 0.5, 4], ['Eb5', 0.5, 5], ['C5', 0.5, 4], ['Ab4', 0.5, 2],
            ],
            'right',
            b,
            vel
          ),
          ...chordAt(['Eb2', 'Bb2'], b + 0, 3, 'left', 0.62),
          ...chordAt(['G2', 'D3'], b + 3, 3, 'left', 0.62),
          ...chordAt(['C2', 'G2'], b + 6, 3, 'left', 0.62),
          ...chordAt(['Ab2', 'Eb3'], b + 9, 3, 'left', 0.62),
        ],
      });

      const bridge68 = (vel = 0.82) => [
        // "God, I wish that you had thought this through..." Ab -> Bb -> Eb -> Cm -> Ab -> Bb
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 3, 1.5, vel, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 3, 1.5, vel, 0.68),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 3, 1.5, vel + 0.02, 0.68),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 3, 1.5, vel + 0.02, 0.68),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 3, 0.5, vel + 0.04, 0.7),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], 3, 0.5, vel + 0.04, 0.7),
      ];

      return concatBars([
        // Verse 1 (8 bars)
        cycle(false, 0.74),
        cycle(false, 0.76),
        // Chorus 1 (8 bars)
        cycle(true, 0.8),
        cycle(true, 0.82),
        // Verse 2 (8 bars)
        cycle(false, 0.76),
        cycle(false, 0.78),
        // Bridge (6 bars)
        ...bridge68(0.82),
        // Final Chorus & Quiet Outro (9 bars)
        cycle(true, 0.84),
        cycle(true, 0.78),
        holdBar(['Eb4', 'G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2', 'Eb3'], 3, 0.8, 0.66),
      ]);
    })()
  ),

  buildSong(
    {
      id: 'rodrigo-deja-vu',
      title: 'deja vu (Full Pop Piano Groove)',
      composer: 'Olivia Rodrigo (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 90,
      timeSignature: [4, 4],
      description: 'Complete shimmering A Major – E Major groove with bright D – E – F#m Choruses, Verse 2, Strawberry Ice Cream Bridge, and Outro.',
    },
    (() => {
      const verse4 = (vel = 0.78, pulseLh = false) => ({
        beats: 16,
        build: (b: number) => [
          ...seq(
            [
              ['A4', 0.5, 1], ['C#5', 0.5, 2], ['E5', 1, 5], ['C#5', 0.5, 2], ['E5', 0.5, 5], ['A4', 1, 1],
              ['G#4', 0.5, 1], ['B4', 0.5, 2], ['E5', 1, 5], ['B4', 0.5, 2], ['E5', 0.5, 5], ['G#4', 1, 1],
              ['A4', 0.5, 1], ['C#5', 0.5, 2], ['E5', 1, 5], ['C#5', 0.5, 2], ['E5', 0.5, 5], ['A4', 1, 1],
              ['G#4', 0.5, 1], ['B4', 0.5, 2], ['E5', 1, 5], ['B4', 0.5, 2], ['E5', 0.5, 5], ['G#4', 1, 1],
            ],
            'right',
            b,
            vel
          ),
          ...(pulseLh
            ? [
                ...pulseChord(['A2', 'E3'], b + 0, 2, 2, 'left', 0.64),
                ...pulseChord(['E2', 'B2'], b + 4, 2, 2, 'left', 0.64),
                ...pulseChord(['A2', 'E3'], b + 8, 2, 2, 'left', 0.64),
                ...pulseChord(['E2', 'B2'], b + 12, 2, 2, 'left', 0.64),
              ]
            : [
                ...chordAt(['A2', 'E3'], b + 0, 4, 'left', 0.62),
                ...chordAt(['E2', 'B2'], b + 4, 4, 'left', 0.62),
                ...chordAt(['A2', 'E3'], b + 8, 4, 'left', 0.62),
                ...chordAt(['E2', 'B2'], b + 12, 4, 'left', 0.62),
              ]),
        ],
      });

      const chorus8 = (vel = 0.82) => [
        ...[0, 1].flatMap(() => [
          pulseBar(['A4', 'D5', 'F#5'], ['D2', 'A2'], 4, 1, vel, 0.66),
          pulseBar(['G#4', 'B4', 'E5'], ['E2', 'B2'], 4, 1, vel, 0.66),
          pulseBar(['A4', 'C#5', 'F#5'], ['F#2', 'C#3'], 4, 1, vel, 0.66),
          pulseBar(['G#4', 'B4', 'E5'], ['E2', 'B2'], 4, 1, vel + 0.02, 0.68),
        ]),
      ];

      return concatBars([
        // Verse 1 (8 bars)
        verse4(0.76, false),
        verse4(0.78, false),
        // Chorus 1 (8 bars)
        ...chorus8(0.82),
        // Verse 2 (8 bars)
        verse4(0.78, true),
        verse4(0.8, true),
        // Bridge: "Strawberry ice cream in Malibu..." building into 8th-note drive (6 bars)
        pulseBar(['A4', 'C#5', 'E5'], ['A2', 'E3'], 4, 1, 0.8, 0.66),
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'B2'], 4, 1, 0.8, 0.66),
        pulseBar(['A4', 'C#5', 'E5'], ['A2', 'A3'], 4, 0.5, 0.84, 0.7),
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'E3'], 4, 0.5, 0.84, 0.7),
        pulseBar(['A4', 'D5', 'F#5'], ['D2', 'D3'], 4, 0.5, 0.86, 0.72),
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'E3'], 4, 0.5, 0.88, 0.72),
        // Final Chorus & Shimmering Outro (13 bars)
        ...chorus8(0.84),
        verse4(0.74, false),
        holdBar(['A4', 'C#5', 'E5'], ['A2', 'E3', 'A3'], 4, 0.82, 0.68),
      ]);
    })()
  ),

  buildSong(
    {
      id: 'rodrigo-honeybee',
      title: 'honeybee (Full Piano Ballad)',
      composer: 'Olivia Rodrigo (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 67,
      timeSignature: [4, 4],
      description:
        'Tender E Major piano ballad (F#m – B – E – C#m & A – B) featuring gentle intro arpeggios, bittersweet pulsing verses, emotional chorus lift, and warm outro.',
    },
    (() => {
      const arpBar = (
        notes: [string, string, string],
        lh: string[],
        vel = 0.72
      ): { beats: number; build: (b: number) => CompactNote[] } => ({
        beats: 4,
        build: (b) => [
          ...seq(
            [
              [notes[0], 0.5, 1], [notes[1], 0.5, 2], [notes[2], 0.5, 5], [notes[1], 0.5, 2],
              [notes[0], 0.5, 1], [notes[1], 0.5, 2], [notes[2], 0.5, 5], [notes[1], 0.5, 2],
            ],
            'right',
            b,
            vel
          ),
          ...chordAt(lh, b, 4, 'left', 0.6),
        ],
      });

      const cycle4Pulse = (vel = 0.76, octLh = false) => [
        pulseBar(['A3', 'C#4', 'F#4'], octLh ? ['F#1', 'F#2'] : ['F#2', 'C#3'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'D#4', 'F#4'], octLh ? ['B1', 'B2'] : ['B2', 'F#3'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'E4', 'G#4'], octLh ? ['E2', 'E3'] : ['E2', 'B2'], 4, 1, vel + 0.02, 0.64),
        pulseBar(['G#3', 'C#4', 'E4'], octLh ? ['C#2', 'C#3'] : ['C#2', 'G#2'], 4, 1, vel, 0.62),
      ];

      const cycle4Arp = (vel = 0.72) => [
        arpBar(['A3', 'C#4', 'F#4'], ['F#2', 'C#3'], vel),
        arpBar(['B3', 'D#4', 'F#4'], ['B1', 'F#2'], vel),
        arpBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], vel + 0.02),
        arpBar(['G#3', 'C#4', 'E4'], ['C#2', 'G#2'], vel),
      ];

      const chorus8 = (vel = 0.82, octLh = true) => [
        pulseBar(['C#4', 'F#4', 'A4'], octLh ? ['F#1', 'F#2'] : ['F#2', 'C#3'], 4, 1, vel, 0.66),
        pulseBar(['B3', 'D#4', 'F#4'], octLh ? ['B1', 'B2'] : ['B2', 'F#3'], 4, 1, vel, 0.66),
        pulseBar(['B3', 'E4', 'G#4'], octLh ? ['E2', 'E3'] : ['E2', 'B2'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['C#4', 'E4', 'G#4'], octLh ? ['C#2', 'C#3'] : ['C#2', 'G#2'], 4, 1, vel, 0.66),
        // Hook: F#m – B – E – A
        pulseBar(['C#4', 'F#4', 'A4'], ['F#2', 'C#3'], 4, 1, vel, 0.66),
        pulseBar(['B3', 'D#4', 'F#4'], ['B1', 'B2'], 4, 1, vel, 0.66),
        pulseBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['C#4', 'E4', 'A4'], ['A1', 'A2'], 4, 1, vel + 0.02, 0.68),
      ];

      return concatBars([
        // Intro (4 bars)
        ...cycle4Arp(0.68),
        // Verse 1 + Pre-Chorus lift (10 bars)
        ...cycle4Pulse(0.74, false),
        ...cycle4Pulse(0.76, false),
        pulseBar(['A3', 'C#4', 'E4'], ['A2', 'E3'], 4, 1, 0.78, 0.64),
        pulseBar(['B3', 'D#4', 'F#4'], ['B1', 'F#2'], 4, 1, 0.8, 0.66),
        // Chorus 1 + "Here's to hoping" turnaround (10 bars)
        ...chorus8(0.8, false),
        pulseBar(['A3', 'C#4', 'F#4'], ['F#2', 'C#3'], 4, 1, 0.76, 0.62),
        holdBar(['B3', 'D#4', 'F#4'], ['B1', 'F#2'], 4, 0.78, 0.64),
        // Verse 2 rolling arpeggios + Pre-Chorus (10 bars)
        ...cycle4Arp(0.74),
        ...cycle4Arp(0.76),
        pulseBar(['A3', 'C#4', 'E4'], ['A1', 'A2'], 4, 1, 0.8, 0.66),
        pulseBar(['B3', 'D#4', 'F#4'], ['B1', 'B2'], 4, 1, 0.82, 0.68),
        // Final Chorus + Soft Outro (13 bars)
        ...chorus8(0.84, true),
        ...cycle4Arp(0.66),
        holdBar(['B3', 'E4', 'G#4'], ['E2', 'B2', 'E3'], 4, 0.78, 0.66),
      ]);
    })()
  ),

  buildSong(
    {
      id: 'pop-sign-of-the-times',
      title: 'Sign of the Times (Full Piano Ballad)',
      composer: 'Harry Styles (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 120,
      timeSignature: [4, 4],
      description:
        'Anthemic F Major piano rock ballad built on the iconic F – Dm – C – C pulsing chord progression, building into a soaring chorus and emotional F – Dm – C – Bb bridge.',
    },
    (() => {
      const main4Pulse = (vel = 0.76, step = 1, octLh = false) => [
        pulseBar(['C4', 'F4', 'A4'], octLh ? ['F1', 'F2'] : ['F2', 'C3'], 4, step, vel, 0.64),
        pulseBar(['D4', 'F4', 'A4'], octLh ? ['D2', 'D3'] : ['D2', 'A2'], 4, step, vel - 0.02, 0.64),
        pulseBar(['C4', 'E4', 'G4'], octLh ? ['C2', 'C3'] : ['C2', 'G2'], 4, step, vel, 0.64),
        pulseBar(['C4', 'E4', 'G4'], octLh ? ['C2', 'C3'] : ['C2', 'G2'], 4, step, vel - 0.02, 0.62),
      ];

      const chorus4 = (vel = 0.84, step = 1) => [
        pulseBar(['F4', 'A4', 'C5'], ['F1', 'F2'], 4, step, vel, 0.72),
        pulseBar(['F4', 'A4', 'D5'], ['D2', 'D3'], 4, step, vel, 0.72),
        pulseBar(['E4', 'G4', 'C5'], ['C2', 'C3'], 4, step, vel + 0.02, 0.72),
        pulseBar(['E4', 'G4', 'C5'], ['C2', 'C3'], 4, step, vel, 0.7),
      ];

      const arpBar = (
        notes: [string, string, string],
        lh: string[],
        vel = 0.74
      ): { beats: number; build: (b: number) => CompactNote[] } => ({
        beats: 4,
        build: (b) => [
          ...seq(
            [
              [notes[0], 0.5, 1], [notes[1], 0.5, 3], [notes[2], 0.5, 5], [notes[1], 0.5, 3],
              [notes[0], 0.5, 1], [notes[1], 0.5, 3], [notes[2], 0.5, 5], [notes[1], 0.5, 3],
            ],
            'right',
            b,
            vel
          ),
          ...chordAt(lh, b, 4, 'left', 0.64),
        ],
      });

      const bridge4 = (vel = 0.82) => [
        pulseBar(['F4', 'A4', 'C5'], ['F1', 'F2'], 4, 1, vel, 0.7),
        pulseBar(['F4', 'A4', 'D5'], ['D2', 'D3'], 4, 1, vel, 0.7),
        pulseBar(['E4', 'G4', 'C5'], ['C2', 'C3'], 4, 1, vel, 0.7),
        pulseBar(['F4', 'Bb4', 'D5'], ['Bb1', 'Bb2'], 4, 1, vel + 0.04, 0.74),
      ];

      return concatBars([
        // Iconic Quiet Piano Intro (8 bars: half-note warmth then steady quarters)
        holdBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 0.7, 0.58),
        holdBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 4, 0.7, 0.58),
        holdBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 0.7, 0.58),
        holdBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 0.68, 0.56),
        ...main4Pulse(0.74, 1, false),
        // Verse 1 (8 bars)
        ...main4Pulse(0.76, 1, false),
        ...main4Pulse(0.78, 1, false),
        // Chorus 1: "We gotta get away from here..." (8 bars)
        ...chorus4(0.84, 1),
        ...chorus4(0.86, 1),
        // Verse 2: Rolling broken-chord texture (8 bars)
        arpBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 0.74),
        arpBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 0.74),
        arpBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 0.74),
        arpBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 0.72),
        ...main4Pulse(0.78, 1, true),
        // Chorus 2: Driving eighth-note anthemic pulse (8 bars)
        ...chorus4(0.86, 0.5),
        ...chorus4(0.88, 0.5),
        // Bridge with soaring Bb lift (8 bars)
        ...bridge4(0.84),
        ...bridge4(0.88),
        // Final Chorus + Soft Piano Outro (13 bars)
        ...chorus4(0.9, 0.5),
        ...chorus4(0.86, 1),
        ...main4Pulse(0.7, 2, false),
        holdBar(['C4', 'F4', 'A4'], ['F2', 'C3', 'F3'], 4, 0.78, 0.66),
      ]);
    })()
  ),

  // ==========================================
  // LEVEL 1: BEGINNER (5-Finger Position, RH)
  // ==========================================
  buildSong(
    {
      id: 'ode-to-joy',
      title: 'Ode to Joy (Complete Theme)',
      composer: 'Ludwig van Beethoven',
      difficulty: 'beginner',
      bpm: 100,
      timeSignature: [4, 4],
      description: 'Complete 16-bar Beethoven anthem (A – A′ – B – A′) staying comfortably in Middle C position with finger numbers.',
    },
    [
      ...seq(
        [
          // Section A (bars 1-4)
          ['E4', 1, 3], ['E4', 1, 3], ['F4', 1, 4], ['G4', 1, 5],
          ['G4', 1, 5], ['F4', 1, 4], ['E4', 1, 3], ['D4', 1, 2],
          ['C4', 1, 1], ['C4', 1, 1], ['D4', 1, 2], ['E4', 1, 3],
          ['E4', 1.5, 3], ['D4', 0.5, 2], ['D4', 2, 2],
          // Section A' (bars 5-8)
          ['E4', 1, 3], ['E4', 1, 3], ['F4', 1, 4], ['G4', 1, 5],
          ['G4', 1, 5], ['F4', 1, 4], ['E4', 1, 3], ['D4', 1, 2],
          ['C4', 1, 1], ['C4', 1, 1], ['D4', 1, 2], ['E4', 1, 3],
          ['D4', 1.5, 2], ['C4', 0.5, 1], ['C4', 2, 1],
          // Section B — Classic Contrasting Middle Section (bars 9-12)
          ['D4', 1, 2], ['D4', 1, 2], ['E4', 1, 3], ['C4', 1, 1],
          ['D4', 1, 2], ['E4', 0.5, 3], ['F4', 0.5, 4], ['E4', 1, 3], ['C4', 1, 1],
          ['D4', 1, 2], ['E4', 0.5, 3], ['F4', 0.5, 4], ['E4', 1, 3], ['D4', 1, 2],
          ['C4', 1, 1], ['D4', 1, 2], ['G3', 2, 1],
          // Section A' Finale (bars 13-16)
          ['E4', 1, 3], ['E4', 1, 3], ['F4', 1, 4], ['G4', 1, 5],
          ['G4', 1, 5], ['F4', 1, 4], ['E4', 1, 3], ['D4', 1, 2],
          ['C4', 1, 1], ['C4', 1, 1], ['D4', 1, 2], ['E4', 1, 3],
          ['D4', 1.5, 2], ['C4', 0.5, 1], ['C4', 2, 1],
        ],
        'right',
        0
      ),
      // Gentle left hand whole & half notes across all 16 bars
      ...seq(
        [
          ['C3', 4, 5], ['G3', 4, 1], ['C3', 4, 5], ['G3', 4, 1],
          ['C3', 4, 5], ['G3', 4, 1], ['C3', 2, 5], ['G3', 2, 1], ['C3', 4, 5],
          // B section LH
          ['G3', 4, 1], ['G3', 2, 1], ['C3', 2, 5], ['G3', 2, 1], ['C3', 2, 5], ['F3', 2, 2], ['G3', 2, 1],
          // Final A' LH
          ['C3', 4, 5], ['G3', 4, 1], ['C3', 4, 5], ['G3', 2, 1], ['C3', 2, 5],
        ],
        'left',
        0,
        0.55
      ),
    ]
  ),

  buildSong(
    {
      id: 'twinkle-twinkle',
      title: 'Twinkle Twinkle Little Star (Theme & Variation)',
      composer: 'Traditional / Mozart',
      difficulty: 'beginner',
      bpm: 96,
      timeSignature: [4, 4],
      description: 'Complete A–B–A theme plus a playful Mozart-style Variation I teaching gentle 6th stretches and flowing eighth notes.',
    },
    [
      ...seq(
        [
          // Theme A-B-A (bars 1-12)
          ['C4', 1, 1], ['C4', 1, 1], ['G4', 1, 4], ['G4', 1, 4],
          ['A4', 1, 5], ['A4', 1, 5], ['G4', 2, 4],
          ['F4', 1, 3], ['F4', 1, 3], ['E4', 1, 2], ['E4', 1, 2],
          ['D4', 1, 2], ['D4', 1, 2], ['C4', 2, 1],
          ['G4', 1, 5], ['G4', 1, 5], ['F4', 1, 4], ['F4', 1, 4],
          ['E4', 1, 3], ['E4', 1, 3], ['D4', 2, 2],
          ['G4', 1, 5], ['G4', 1, 5], ['F4', 1, 4], ['F4', 1, 4],
          ['E4', 1, 3], ['E4', 1, 3], ['D4', 2, 2],
          ['C4', 1, 1], ['C4', 1, 1], ['G4', 1, 4], ['G4', 1, 4],
          ['A4', 1, 5], ['A4', 1, 5], ['G4', 2, 4],
          ['F4', 1, 3], ['F4', 1, 3], ['E4', 1, 2], ['E4', 1, 2],
          ['D4', 1, 2], ['D4', 1, 2], ['C4', 2, 1],
          // Variation I (Mozart-inspired gentle passing tones, bars 13-24)
          ['C4', 0.5, 1], ['D4', 0.5, 2], ['C4', 1, 1], ['G4', 0.5, 4], ['F4', 0.5, 3], ['G4', 1, 4],
          ['A4', 0.5, 5], ['G4', 0.5, 4], ['A4', 1, 5], ['G4', 2, 4],
          ['F4', 0.5, 3], ['G4', 0.5, 4], ['F4', 1, 3], ['E4', 0.5, 2], ['F4', 0.5, 3], ['E4', 1, 2],
          ['D4', 0.5, 2], ['E4', 0.5, 3], ['D4', 1, 2], ['C4', 2, 1],
          ['G4', 0.5, 5], ['F4', 0.5, 4], ['G4', 1, 5], ['F4', 0.5, 4], ['E4', 0.5, 3], ['F4', 1, 4],
          ['E4', 0.5, 3], ['D4', 0.5, 2], ['E4', 1, 3], ['D4', 2, 2],
          ['G4', 0.5, 5], ['F4', 0.5, 4], ['G4', 1, 5], ['F4', 0.5, 4], ['E4', 0.5, 3], ['F4', 1, 4],
          ['E4', 0.5, 3], ['D4', 0.5, 2], ['E4', 1, 3], ['D4', 2, 2],
          ['C4', 0.5, 1], ['D4', 0.5, 2], ['C4', 1, 1], ['G4', 0.5, 4], ['F4', 0.5, 3], ['G4', 1, 4],
          ['A4', 0.5, 5], ['G4', 0.5, 4], ['A4', 1, 5], ['G4', 2, 4],
          ['F4', 0.5, 3], ['E4', 0.5, 2], ['F4', 1, 3], ['E4', 0.5, 2], ['D4', 0.5, 1], ['E4', 1, 2],
          ['D4', 1, 2], ['G4', 1, 5], ['C4', 2, 1],
        ],
        'right',
        0
      ),
      ...seq(
        [
          // Theme LH (bars 1-12)
          ['C3', 4, 5], ['F3', 2, 2], ['C3', 2, 5],
          ['F3', 2, 2], ['C3', 2, 5], ['G3', 2, 1], ['C3', 2, 5],
          ['C3', 2, 5], ['F3', 2, 2], ['C3', 2, 5], ['G3', 2, 1],
          ['C3', 2, 5], ['F3', 2, 2], ['C3', 2, 5], ['G3', 2, 1],
          ['C3', 4, 5], ['F3', 2, 2], ['C3', 2, 5],
          ['F3', 2, 2], ['C3', 2, 5], ['G3', 2, 1], ['C3', 2, 5],
          // Variation I LH (bars 13-24: gentle Alberti-style bass stepping)
          ['C3', 2, 5], ['E3', 2, 3], ['F3', 2, 2], ['E3', 2, 3],
          ['D3', 2, 4], ['C3', 2, 5], ['G3', 2, 1], ['C3', 2, 5],
          ['E3', 2, 3], ['D3', 2, 4], ['C3', 2, 5], ['G3', 2, 1],
          ['E3', 2, 3], ['D3', 2, 4], ['C3', 2, 5], ['G3', 2, 1],
          ['C3', 2, 5], ['E3', 2, 3], ['F3', 2, 2], ['E3', 2, 3],
          ['D3', 2, 4], ['C3', 2, 5], ['G3', 2, 1], ['C3', 2, 5],
        ],
        'left',
        0,
        0.55
      ),
    ]
  ),

  buildSong(
    {
      id: 'mary-lamb',
      title: 'Mary Had a Little Lamb (Full 2 Verses)',
      composer: 'Traditional',
      difficulty: 'beginner',
      bpm: 108,
      timeSignature: [4, 4],
      description: 'Complete 2-verse 5-finger C position classic with optional gentle C3 & G3 left-hand accompaniment.',
    },
    [
      ...seq(
        [
          // Verse 1 (bars 1-8)
          ['E4', 1, 3], ['D4', 1, 2], ['C4', 1, 1], ['D4', 1, 2],
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
          ['D4', 1, 2], ['D4', 1, 2], ['D4', 2, 2],
          ['E4', 1, 3], ['G4', 1, 5], ['G4', 2, 5],
          ['E4', 1, 3], ['D4', 1, 2], ['C4', 1, 1], ['D4', 1, 2],
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 1, 3], ['E4', 1, 3],
          ['D4', 1, 2], ['D4', 1, 2], ['E4', 1, 3], ['D4', 1, 2],
          ['C4', 4, 1],
          // Verse 2: "Everywhere that Mary went..." (bars 9-16)
          ['E4', 1, 3], ['D4', 1, 2], ['C4', 1, 1], ['D4', 1, 2],
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
          ['D4', 1, 2], ['D4', 1, 2], ['D4', 2, 2],
          ['E4', 1, 3], ['G4', 1, 5], ['G4', 2, 5],
          ['E4', 1, 3], ['D4', 1, 2], ['C4', 1, 1], ['D4', 1, 2],
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 1, 3], ['E4', 1, 3],
          ['D4', 1, 2], ['D4', 1, 2], ['E4', 1, 3], ['D4', 1, 2],
          ['C4', 4, 1],
        ],
        'right',
        0
      ),
      // Gentle optional LH bass anchors (C3 & G3)
      ...seq(
        [
          ['C3', 4, 5], ['C3', 4, 5], ['G3', 4, 1], ['C3', 4, 5],
          ['C3', 4, 5], ['C3', 4, 5], ['G3', 4, 1], ['C3', 4, 5],
          ['C3', 2, 5], ['G3', 2, 1], ['C3', 4, 5], ['G3', 2, 1], ['D3', 2, 4], ['C3', 4, 5],
          ['C3', 2, 5], ['G3', 2, 1], ['C3', 4, 5], ['G3', 4, 1], ['C3', 4, 5],
        ],
        'left',
        0,
        0.54
      ),
    ]
  ),

  // ==========================================
  // LEVEL 2: EARLY BEGINNER (Melody + Bass)
  // ==========================================
  buildSong(
    {
      id: 'jingle-bells',
      title: 'Jingle Bells (Full Verse & Chorus)',
      composer: 'James Lord Pierpont',
      difficulty: 'early',
      bpm: 118,
      timeSignature: [4, 4],
      description: 'Complete holiday classic: "Dashing through the snow" Verse + full 16-bar Chorus with lively C, F, and G chords.',
    },
    [
      ...seq(
        [
          // VERSE: "Dashing through the snow..." (16 bars = 64 beats)
          ['G3', 1, 1], ['E4', 1, 4], ['D4', 1, 3], ['C4', 1, 2],
          ['G3', 3, 1], ['G3', 0.5, 1], ['G3', 0.5, 1],
          ['G3', 1, 1], ['E4', 1, 4], ['D4', 1, 3], ['C4', 1, 2],
          ['A3', 4, 1],
          ['A3', 1, 1], ['F4', 1, 4], ['E4', 1, 3], ['D4', 1, 2],
          ['B3', 4, 1],
          ['G4', 1, 5], ['G4', 1, 5], ['F4', 1, 4], ['D4', 1, 2],
          ['E4', 4, 3],

          ['G3', 1, 1], ['E4', 1, 4], ['D4', 1, 3], ['C4', 1, 2],
          ['G3', 4, 1],
          ['G3', 1, 1], ['E4', 1, 4], ['D4', 1, 3], ['C4', 1, 2],
          ['A3', 3, 1], ['A3', 1, 1],
          ['A3', 1, 1], ['F4', 1, 4], ['E4', 1, 3], ['D4', 1, 2],
          ['G4', 1, 5], ['G4', 1, 5], ['G4', 1, 5], ['G4', 1, 5],
          ['A4', 1, 5], ['G4', 1, 4], ['F4', 1, 3], ['D4', 1, 2],
          ['C4', 4, 1],

          // CHORUS PART 1: "Jingle bells... one-horse open sleigh, hey!" (8 bars = 32 beats)
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
          ['E4', 1, 3], ['G4', 1, 5], ['C4', 1.5, 1], ['D4', 0.5, 2],
          ['E4', 4, 3],
          ['F4', 1, 4], ['F4', 1, 4], ['F4', 1.5, 4], ['F4', 0.5, 4],
          ['F4', 1, 4], ['E4', 1, 3], ['E4', 1, 3], ['E4', 0.5, 3], ['E4', 0.5, 3],
          ['E4', 1, 3], ['D4', 1, 2], ['D4', 1, 2], ['E4', 1, 3],
          ['D4', 2, 2], ['G4', 2, 5],

          // CHORUS PART 2: "Jingle bells... one-horse open sleigh!" (8 bars = 32 beats)
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
          ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
          ['E4', 1, 3], ['G4', 1, 5], ['C4', 1.5, 1], ['D4', 0.5, 2],
          ['E4', 4, 3],
          ['F4', 1, 4], ['F4', 1, 4], ['F4', 1.5, 4], ['F4', 0.5, 4],
          ['F4', 1, 4], ['E4', 1, 3], ['E4', 1, 3], ['E4', 0.5, 3], ['E4', 0.5, 3],
          ['G4', 1, 5], ['G4', 1, 5], ['F4', 1, 4], ['D4', 1, 2],
          ['C4', 4, 1],
        ],
        'right',
        0
      ),
      // Verse LH chords (beats 0..64)
      ...chordAt(['C3', 'G3'], 0, 4, 'left'),
      ...chordAt(['C3', 'G3'], 4, 4, 'left'),
      ...chordAt(['C3', 'G3'], 8, 4, 'left'),
      ...chordAt(['F2', 'C3'], 12, 4, 'left'),
      ...chordAt(['F2', 'C3'], 16, 4, 'left'),
      ...chordAt(['G2', 'D3'], 20, 4, 'left'),
      ...chordAt(['G2', 'F3'], 24, 4, 'left'),
      ...chordAt(['C3', 'G3'], 28, 4, 'left'),
      ...chordAt(['C3', 'G3'], 32, 4, 'left'),
      ...chordAt(['C3', 'G3'], 36, 4, 'left'),
      ...chordAt(['C3', 'G3'], 40, 4, 'left'),
      ...chordAt(['F2', 'C3'], 44, 4, 'left'),
      ...chordAt(['F2', 'C3'], 48, 4, 'left'),
      ...chordAt(['C3', 'G3'], 52, 4, 'left'),
      ...chordAt(['G2', 'F3'], 56, 4, 'left'),
      ...chordAt(['C3', 'E3', 'G3'], 60, 4, 'left'),
      // Chorus Part 1 LH chords (beats 64..96)
      ...chordAt(['C3', 'G3'], 64, 4, 'left'),
      ...chordAt(['C3', 'G3'], 68, 4, 'left'),
      ...chordAt(['C3', 'G3'], 72, 4, 'left'),
      ...chordAt(['C3', 'G3'], 76, 4, 'left'),
      ...chordAt(['F3', 'A3'], 80, 4, 'left'),
      ...chordAt(['C3', 'G3'], 84, 4, 'left'),
      ...chordAt(['D3', 'F#3', 'A3'], 88, 4, 'left'),
      ...chordAt(['G2', 'B2', 'D3'], 92, 4, 'left'),
      // Chorus Part 2 LH chords (beats 96..128)
      ...chordAt(['C3', 'G3'], 96, 4, 'left'),
      ...chordAt(['C3', 'G3'], 100, 4, 'left'),
      ...chordAt(['C3', 'G3'], 104, 4, 'left'),
      ...chordAt(['C3', 'G3'], 108, 4, 'left'),
      ...chordAt(['F3', 'A3'], 112, 4, 'left'),
      ...chordAt(['C3', 'G3'], 116, 4, 'left'),
      ...chordAt(['G2', 'G3'], 120, 4, 'left'),
      ...chordAt(['C3', 'E3', 'G3'], 124, 4, 'left'),
    ]
  ),

  buildSong(
    {
      id: 'canon-in-c',
      title: 'Canon in D (Full C Major Variations)',
      composer: 'Johann Pachelbel',
      difficulty: 'early',
      bpm: 84,
      timeSignature: [4, 4],
      description: 'Complete 6-variation Pachelbel Canon in C Major: half-note theme, quarter arpeggios, flowing eighth-note climax, and serene finale.',
    },
    (() => {
      const groundBassPass: Array<[string, number, 1 | 2 | 3 | 4 | 5]> = [
        ['C3', 2, 1], ['G2', 2, 5], ['A2', 2, 4], ['E2', 2, 5],
        ['F2', 2, 4], ['C2', 2, 5], ['F2', 2, 2], ['G2', 2, 1],
      ];

      return [
        ...seq(
          [
            // Variation 1: Classic half-note opening theme (16 beats)
            ['E5', 2, 5], ['D5', 2, 4], ['C5', 2, 3], ['B4', 2, 2],
            ['A4', 2, 1], ['G4', 2, 2], ['A4', 2, 3], ['B4', 2, 4],
            // Variation 2: Quarter-note arpeggiated melody (16 beats)
            ['C5', 1, 3], ['E5', 1, 5], ['G5', 1, 5], ['G4', 1, 1],
            ['A4', 1, 2], ['C5', 1, 4], ['E5', 1, 5], ['E4', 1, 1],
            ['F4', 1, 1], ['A4', 1, 3], ['C5', 1, 5], ['G4', 1, 2],
            ['A4', 1, 3], ['F4', 1, 1], ['G4', 1, 2], ['B4', 1, 4],
            // Variation 3: Iconic flowing eighth-note cascade (16 beats)
            ['E5', 0.5, 5], ['C5', 0.5, 3], ['D5', 0.5, 4], ['E5', 0.5, 5], ['D5', 0.5, 4], ['B4', 0.5, 2], ['C5', 0.5, 3], ['D5', 0.5, 4],
            ['C5', 0.5, 3], ['A4', 0.5, 1], ['B4', 0.5, 2], ['C5', 0.5, 3], ['B4', 0.5, 2], ['G4', 0.5, 1], ['A4', 0.5, 2], ['B4', 0.5, 3],
            ['A4', 0.5, 2], ['F4', 0.5, 1], ['G4', 0.5, 2], ['A4', 0.5, 3], ['G4', 0.5, 2], ['E4', 0.5, 1], ['F4', 0.5, 2], ['G4', 0.5, 3],
            ['A4', 0.5, 3], ['C5', 0.5, 5], ['B4', 0.5, 4], ['A4', 0.5, 3], ['G4', 0.5, 2], ['F4', 0.5, 1], ['E4', 0.5, 2], ['D4', 0.5, 1],
            // Variation 4: Famous soaring scalar climax (16 beats)
            ['C5', 0.5, 1], ['E5', 0.5, 3], ['G5', 0.5, 5], ['F5', 0.5, 4], ['E5', 0.5, 3], ['D5', 0.5, 2], ['E5', 0.5, 3], ['C5', 0.5, 1],
            ['D5', 0.5, 4], ['C5', 0.5, 3], ['B4', 0.5, 2], ['A4', 0.5, 1], ['G4', 0.5, 2], ['F4', 0.5, 1], ['E4', 0.5, 2], ['G4', 0.5, 4],
            ['F4', 0.5, 1], ['A4', 0.5, 3], ['G4', 0.5, 2], ['F4', 0.5, 1], ['E4', 0.5, 2], ['D4', 0.5, 1], ['E4', 0.5, 2], ['C4', 0.5, 1],
            ['F4', 0.5, 1], ['A4', 0.5, 3], ['G4', 0.5, 2], ['F4', 0.5, 1], ['G4', 0.5, 2], ['B4', 0.5, 4], ['D5', 0.5, 5], ['B4', 0.5, 4],
            // Variation 5: Radiant broken-chord celebration (16 beats)
            ['C5', 0.5, 3], ['G4', 0.5, 1], ['C5', 0.5, 3], ['E5', 0.5, 5], ['B4', 0.5, 3], ['G4', 0.5, 1], ['B4', 0.5, 3], ['D5', 0.5, 5],
            ['A4', 0.5, 3], ['E4', 0.5, 1], ['A4', 0.5, 3], ['C5', 0.5, 5], ['G4', 0.5, 3], ['E4', 0.5, 1], ['G4', 0.5, 3], ['B4', 0.5, 5],
            ['F4', 0.5, 1], ['A4', 0.5, 3], ['C5', 0.5, 5], ['A4', 0.5, 3], ['E4', 0.5, 1], ['G4', 0.5, 3], ['C5', 0.5, 5], ['G4', 0.5, 3],
            ['F4', 0.5, 1], ['A4', 0.5, 3], ['C5', 0.5, 5], ['A4', 0.5, 3], ['G4', 0.5, 1], ['B4', 0.5, 3], ['D5', 0.5, 5], ['B4', 0.5, 3],
            // Variation 6: Serene closing restatement & resolution (20 beats)
            ['E5', 2, 5], ['D5', 2, 4], ['C5', 2, 3], ['B4', 2, 2],
            ['A4', 2, 1], ['G4', 2, 2], ['A4', 2, 3], ['B4', 2, 4],
            ['C5', 4, 5],
          ],
          'right',
          0
        ),
        ...seq(
          [
            ...groundBassPass,
            ...groundBassPass,
            ...groundBassPass,
            ...groundBassPass,
            ...groundBassPass,
            ...groundBassPass,
            ['C3', 4, 1],
          ],
          'left',
          0,
          0.62
        ),
      ];
    })()
  ),

  // ==========================================
  // LEVEL 3: INTERMEDIATE (Two-Hand Classics)
  // ==========================================
  buildSong(
    {
      id: 'fur-elise',
      title: 'Für Elise (Full Classic Arrangement)',
      composer: 'Ludwig van Beethoven',
      difficulty: 'intermediate',
      bpm: 112,
      timeSignature: [3, 8],
      description: 'Complete A minor classic: iconic opening theme, bright C Major response with E-octave handoffs, lyrical F Major B episode, and finale.',
    },
    (() => {
      // A1 theme: 25 beats total (1-beat pickup + 8 bars of 3 beats)
      // endingType: 'toA2' leads into C major response, 'toB' resolves for F major episode, 'final' ends the piece
      const themeA1 = (offset: number, ending: 'toA2' | 'toB' | 'final'): CompactNote[] => {
        const lastBarRh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> =
          ending === 'toA2'
            ? [['A4', 1, 1], ['R', 0.5], ['B4', 0.5, 2], ['C5', 0.5, 3], ['D5', 0.5, 4]]
            : ending === 'toB'
              ? [['A4', 2, 2], ['R', 1]]
              : [['A4', 3, 2]];

        const lastBarLh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> =
          ending === 'final'
            ? [['A2', 0.5, 5], ['E3', 0.5, 2], ['A3', 2, 1]]
            : [['A2', 0.5, 5], ['E3', 0.5, 2], ['A3', 0.5, 1], ['R', 1.5]];

        return [
          ...seq(
            [
              ['E5', 0.5, 5], ['D#5', 0.5, 4],
              ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['B4', 0.5, 2], ['D5', 0.5, 4], ['C5', 0.5, 3],
              ['A4', 1, 1], ['R', 0.5], ['C4', 0.5, 1], ['E4', 0.5, 2], ['A4', 0.5, 4],
              ['B4', 1, 5], ['R', 0.5], ['E4', 0.5, 1], ['G#4', 0.5, 2], ['B4', 0.5, 4],
              ['C5', 1, 5], ['R', 0.5], ['E4', 0.5, 1], ['E5', 0.5, 5], ['D#5', 0.5, 4],
              ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['B4', 0.5, 2], ['D5', 0.5, 4], ['C5', 0.5, 3],
              ['A4', 1, 1], ['R', 0.5], ['C4', 0.5, 1], ['E4', 0.5, 2], ['A4', 0.5, 4],
              ['B4', 1, 5], ['R', 0.5], ['E4', 0.5, 1], ['C5', 0.5, 4], ['B4', 0.5, 3],
              ...lastBarRh,
            ],
            'right',
            offset
          ),
          ...seq(
            [
              ['R', 4],
              ['A2', 0.5, 5], ['E3', 0.5, 2], ['A3', 0.5, 1], ['R', 1.5],
              ['E2', 0.5, 5], ['E3', 0.5, 2], ['G#3', 0.5, 1], ['R', 1.5],
              ['A2', 0.5, 5], ['E3', 0.5, 2], ['A3', 0.5, 1], ['R', 4.5],
              ['A2', 0.5, 5], ['E3', 0.5, 2], ['A3', 0.5, 1], ['R', 1.5],
              ['E2', 0.5, 5], ['E3', 0.5, 2], ['G#3', 0.5, 1], ['R', 1.5],
              ...lastBarLh,
            ],
            'left',
            offset,
            0.65
          ),
        ];
      };

      // A2: Bright C major response + iconic E-octave handoffs (14 beats: offset..offset+14)
      // Leaves 1 beat right before next downbeat for themeA1's E5-D#5 pickup!
      const bridgeA2 = (offset: number): CompactNote[] => [
        ...seq(
          [
            ['E5', 1.5, 5], ['G4', 0.5, 1], ['F5', 0.5, 5], ['E5', 0.5, 4],
            ['D5', 1.5, 4], ['F4', 0.5, 1], ['E5', 0.5, 5], ['D5', 0.5, 4],
            ['C5', 1.5, 4], ['E4', 0.5, 1], ['D5', 0.5, 5], ['C5', 0.5, 4],
            ['B4', 1, 3], ['R', 0.5], ['E4', 0.5, 1], ['E5', 0.5, 5], ['R', 0.5],
            ['E4', 0.5, 1], ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5],
          ],
          'right',
          offset
        ),
        ...seq(
          [
            ['C3', 0.5, 5], ['G3', 0.5, 2], ['C4', 0.5, 1], ['R', 1.5],
            ['G2', 0.5, 5], ['G3', 0.5, 2], ['B3', 0.5, 1], ['R', 1.5],
            ['A2', 0.5, 5], ['E3', 0.5, 2], ['A3', 0.5, 1], ['R', 1.5],
            ['E2', 0.5, 5], ['E3', 0.5, 2], ['E4', 0.5, 1], ['R', 3.5],
          ],
          'left',
          offset,
          0.65
        ),
      ];

      // Section B: Lyrical F Major Episode + C Major Sparkling Cascade (35 beats: offset..offset+35)
      // Next themeA1 pickup starts cleanly at offset + 35!
      const episodeB = (offset: number): CompactNote[] => {
        const lhPulses: Array<{ beat: number; notes: string[] }> = [
          { beat: 0, notes: ['F3', 'A3', 'C4'] },
          { beat: 3, notes: ['F3', 'A3', 'C4'] },
          { beat: 6, notes: ['E3', 'G3', 'C4'] },
          { beat: 9, notes: ['F3', 'A3', 'C4'] },
          { beat: 12, notes: ['G3', 'Bb3', 'C4'] },
          { beat: 15, notes: ['F3', 'A3', 'C4'] },
          { beat: 18, notes: ['G2', 'D3', 'F3'] },
          { beat: 21, notes: ['C3', 'E3', 'G3'] },
          { beat: 24, notes: ['G2', 'F3', 'G3'] },
          { beat: 27, notes: ['C3', 'E3', 'G3'] },
          { beat: 30, notes: ['E2', 'B2', 'G#3'] },
          { beat: 33, notes: ['E2', 'E3'] },
        ];

        return [
          ...seq(
            [
              // Singing F Major melody
              ['C5', 0.5, 2], ['F5', 1, 5], ['E5', 0.5, 4], ['D5', 0.5, 3], ['C5', 0.5, 2],
              ['Bb4', 1, 2], ['A4', 0.5, 1], ['G4', 0.5, 2], ['A4', 0.5, 3], ['Bb4', 0.5, 4],
              ['C5', 1.5, 5], ['D5', 0.5, 5], ['C5', 0.5, 4], ['Bb4', 0.5, 3],
              ['A4', 2, 2], ['C5', 0.5, 3], ['E5', 0.5, 5],
              ['G5', 1, 5], ['F5', 0.5, 4], ['E5', 0.5, 3], ['D5', 0.5, 2], ['C5', 0.5, 1],
              ['C5', 1.5, 3], ['A4', 0.5, 1], ['C5', 0.5, 3], ['F5', 0.5, 5],
              ['E5', 0.5, 4], ['D5', 0.5, 3], ['C5', 0.5, 2], ['B4', 0.5, 1], ['D5', 0.5, 4], ['B4', 0.5, 2],
              ['C5', 1.5, 3], ['G4', 0.5, 1], ['C5', 0.5, 3], ['E5', 0.5, 5],
              // Sparkling descending scale back to A minor!
              ['G5', 0.5, 5], ['F5', 0.5, 4], ['E5', 0.5, 3], ['D5', 0.5, 2], ['C5', 0.5, 1], ['B4', 0.5, 3],
              ['A4', 0.5, 2], ['G4', 0.5, 1], ['F4', 0.5, 3], ['E4', 0.5, 2], ['D4', 0.5, 1], ['E4', 0.5, 2],
              ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['D#5', 0.5, 4],
              ['E5', 1, 5], ['R', 1],
            ],
            'right',
            offset,
            0.8
          ),
          ...lhPulses.flatMap(({ beat, notes }) =>
            beat === 33
              ? chordAt(notes, offset + beat, 2, 'left', 0.62)
              : pulseChord(notes, offset + beat, 3, 1, 'left', 0.6)
          ),
        ];
      };

      return [
        // A1 -> A2 -> A1 (beats 0..64)
        ...themeA1(0, 'toA2'),
        ...bridgeA2(25),
        ...themeA1(39, 'toB'),
        // Section B: F Major Episode (beats 64..99)
        ...episodeB(64),
        // Final A1 -> A2 -> A1 Finale (beats 99..163)
        ...themeA1(99, 'toA2'),
        ...bridgeA2(124),
        ...themeA1(138, 'final'),
      ];
    })()
  ),

  buildSong(
    {
      id: 'minuet-in-g',
      title: 'Minuet in G Major (Complete 32 Bars)',
      composer: 'Christian Petzold / J.S. Bach',
      difficulty: 'intermediate',
      bpm: 112,
      timeSignature: [3, 4],
      description: 'Complete 32-bar Baroque masterpiece (Section A + Section B) from the Anna Magdalena Bach Notebook.',
    },
    [
      ...seq(
        [
          // SECTION A — Bars 1-8
          ['D5', 1, 5], ['G4', 0.5, 1], ['A4', 0.5, 2], ['B4', 0.5, 3], ['C5', 0.5, 4],
          ['D5', 1, 5], ['G4', 1, 1], ['G4', 1, 1],
          ['E5', 1, 5], ['C5', 0.5, 3], ['D5', 0.5, 4], ['E5', 0.5, 5], ['F#5', 0.5, 4],
          ['G5', 1, 5], ['G4', 1, 1], ['G4', 1, 1],
          ['C5', 1, 4], ['D5', 0.5, 5], ['C5', 0.5, 4], ['B4', 0.5, 3], ['A4', 0.5, 2],
          ['B4', 1, 3], ['C5', 0.5, 4], ['B4', 0.5, 3], ['A4', 0.5, 2], ['G4', 0.5, 1],
          ['F#4', 1, 2], ['G4', 0.5, 3], ['A4', 0.5, 4], ['B4', 0.5, 5], ['G4', 0.5, 1],
          ['A4', 3, 2],
          // SECTION A — Bars 9-16 (Authentic G Major cadence)
          ['D5', 1, 5], ['G4', 0.5, 1], ['A4', 0.5, 2], ['B4', 0.5, 3], ['C5', 0.5, 4],
          ['D5', 1, 5], ['G4', 1, 1], ['G4', 1, 1],
          ['E5', 1, 5], ['C5', 0.5, 3], ['D5', 0.5, 4], ['E5', 0.5, 5], ['F#5', 0.5, 4],
          ['G5', 1, 5], ['G4', 1, 1], ['G4', 1, 1],
          ['C5', 1, 4], ['D5', 0.5, 5], ['C5', 0.5, 4], ['B4', 0.5, 3], ['A4', 0.5, 2],
          ['B4', 1, 3], ['C5', 0.5, 4], ['B4', 0.5, 3], ['A4', 0.5, 2], ['G4', 0.5, 1],
          ['A4', 1, 3], ['B4', 0.5, 4], ['A4', 0.5, 3], ['G4', 0.5, 2], ['F#4', 0.5, 1],
          ['G4', 3, 2],
          // SECTION B — Bars 17-24 (High lyrical phrase to D Major)
          ['B5', 1, 5], ['G5', 0.5, 3], ['A5', 0.5, 4], ['B5', 0.5, 5], ['G5', 0.5, 3],
          ['A5', 1, 5], ['D5', 0.5, 1], ['E5', 0.5, 2], ['F#5', 0.5, 3], ['D5', 0.5, 1],
          ['G5', 1, 5], ['E5', 0.5, 3], ['F#5', 0.5, 4], ['G5', 0.5, 5], ['D5', 0.5, 2],
          ['C#5', 1, 3], ['B4', 0.5, 2], ['C#5', 0.5, 3], ['A4', 1, 1],
          ['A4', 0.5, 1], ['B4', 0.5, 2], ['C#5', 0.5, 3], ['D5', 0.5, 1], ['E5', 0.5, 2], ['F#5', 0.5, 3],
          ['G5', 1, 4], ['F#5', 1, 3], ['E5', 1, 2],
          ['F#5', 1, 4], ['A4', 1, 1], ['C#5', 1, 2],
          ['D5', 3, 3],
          // SECTION B — Bars 25-32 (Return to G Major Finale)
          ['D5', 1, 5], ['G4', 0.5, 1], ['F#4', 0.5, 2], ['G4', 1, 1],
          ['E5', 1, 5], ['G4', 0.5, 1], ['F#4', 0.5, 2], ['G4', 1, 1],
          ['D5', 1, 5], ['C5', 1, 4], ['B4', 1, 3],
          ['A4', 0.5, 2], ['G4', 0.5, 1], ['F#4', 0.5, 2], ['G4', 0.5, 1], ['A4', 1, 3],
          ['D4', 0.5, 1], ['E4', 0.5, 2], ['F#4', 0.5, 3], ['G4', 0.5, 1], ['A4', 0.5, 2], ['B4', 0.5, 3],
          ['C5', 1, 4], ['B4', 1, 3], ['A4', 1, 2],
          ['B4', 0.5, 3], ['D5', 0.5, 5], ['G4', 1, 2], ['F#4', 1, 1],
          ['G4', 3, 2],
        ],
        'right',
        0
      ),
      ...seq(
        [
          // SECTION A LH — Bars 1-8
          ['G3', 2, 2], ['A3', 1, 1],
          ['B3', 3, 1],
          ['C4', 3, 1],
          ['B3', 3, 2],
          ['A3', 3, 3],
          ['G3', 3, 4],
          ['D3', 1, 5], ['B3', 1, 1], ['G3', 1, 2],
          ['D3', 3, 5],
          // SECTION A LH — Bars 9-16
          ['B3', 2, 1], ['A3', 1, 2],
          ['G3', 2, 3], ['B3', 1, 1],
          ['C4', 3, 1],
          ['B3', 2, 2], ['G3', 1, 4],
          ['A3', 2, 3], ['F#3', 1, 4],
          ['G3', 2, 3], ['B3', 1, 1],
          ['C3', 1, 5], ['D3', 1, 4], ['D2', 1, 5],
          ['G2', 3, 5],
          // SECTION B LH — Bars 17-24
          ['G3', 3, 2],
          ['F#3', 3, 3],
          ['E3', 2, 4], ['G3', 1, 2],
          ['A3', 2, 1], ['A2', 1, 5],
          ['A3', 3, 1],
          ['B3', 1, 2], ['D4', 1, 1], ['C#4', 1, 2],
          ['D4', 1, 1], ['F#3', 1, 4], ['A3', 1, 2],
          ['D3', 1, 5], ['D4', 1, 1], ['C4', 1, 2],
          // SECTION B LH — Bars 25-32
          ['B3', 1, 2], ['D4', 1, 1], ['B3', 1, 2],
          ['C4', 1, 2], ['E4', 1, 1], ['C4', 1, 2],
          ['B3', 1, 2], ['A3', 1, 3], ['G3', 1, 4],
          ['D3', 3, 5],
          ['D3', 2, 5], ['F#3', 1, 3],
          ['E3', 1, 4], ['G3', 1, 2], ['F#3', 1, 3],
          ['G3', 1, 2], ['B2', 1, 5], ['D3', 1, 4],
          ['G2', 3, 5],
        ],
        'left',
        0,
        0.65
      ),
    ]
  ),

  buildSong(
    {
      id: 'gymnopedie-1',
      title: 'Gymnopédie No. 1 (Complete 39 Bars)',
      composer: 'Erik Satie',
      difficulty: 'intermediate',
      bpm: 76,
      timeSignature: [3, 4],
      description: 'Complete dreamy 3/4 masterpiece by Erik Satie: warm Gmaj7–Dmaj7 waltz, modal middle passage, return, and poignant Dm finale.',
    },
    (() => {
      const satieBar = (
        barIndex: number,
        bass: string,
        lhChord: string[],
        rhMel: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = []
      ): CompactNote[] => {
        const b = barIndex * 3;
        return [
          { note: bass, beat: b, len: 2.9, hand: 'left', finger: 5, vel: 0.58 },
          ...chordAt(lhChord, b + 1, 2, 'left', 0.52),
          ...(rhMel.length > 0 ? seq(rhMel, 'right', b, 0.78) : []),
        ];
      };

      const gMaj7 = ['B3', 'D4', 'F#4'];
      const dMaj7 = ['A3', 'C#4', 'F#4'];
      const fSharpM = ['A3', 'C#4', 'F#4'];
      const bMin = ['B3', 'D4', 'F#4'];
      const eMin = ['G3', 'B3', 'E4'];
      const eMin7 = ['G3', 'B3', 'D4'];
      const aMin7 = ['G3', 'C4', 'E4'];
      const d7 = ['A3', 'C4', 'F#4'];
      const dMaj = ['A3', 'D4', 'F#4'];
      const cMaj = ['G3', 'C4', 'E4'];
      const dMin = ['A3', 'D4', 'F4'];

      return [
        // Bars 1-4: Iconic hypnotic Intro
        ...satieBar(0, 'G2', gMaj7),
        ...satieBar(1, 'D2', dMaj7),
        ...satieBar(2, 'G2', gMaj7),
        ...satieBar(3, 'D2', dMaj7),
        // Bars 5-8: Floating Opening Melody
        ...satieBar(4, 'G2', gMaj7, [['R', 1], ['F#5', 1, 3], ['A5', 1, 5]]),
        ...satieBar(5, 'D2', dMaj7, [['G5', 1, 4], ['F#5', 1, 3], ['C#5', 1, 1]]),
        ...satieBar(6, 'G2', gMaj7, [['B4', 1, 2], ['C#5', 1, 3], ['D5', 1, 4]]),
        ...satieBar(7, 'D2', dMaj7, [['A4', 3, 1]]),
        // Bars 9-12: Sustained F#4 meditation
        ...satieBar(8, 'G2', gMaj7, [['F#4', 3, 1]]),
        ...satieBar(9, 'D2', dMaj7),
        ...satieBar(10, 'G2', gMaj7, [['F#4', 3, 1]]),
        ...satieBar(11, 'D2', dMaj7),
        // Bars 13-16: Second lyrical statement
        ...satieBar(12, 'G2', gMaj7, [['R', 1], ['F#5', 1, 3], ['A5', 1, 5]]),
        ...satieBar(13, 'D2', dMaj7, [['G5', 1, 4], ['F#5', 1, 3], ['C#5', 1, 1]]),
        ...satieBar(14, 'G2', gMaj7, [['B4', 1, 2], ['C#5', 1, 3], ['D5', 1, 4]]),
        ...satieBar(15, 'D2', dMaj7, [['A4', 3, 1]]),
        // Bars 17-21: Modal shift through F#m -> Bm -> Em -> D
        ...satieBar(16, 'F#2', fSharpM, [['C#5', 3, 3]]),
        ...satieBar(17, 'B2', bMin, [['F#5', 3, 5]]),
        ...satieBar(18, 'E2', eMin, [['E4', 3, 1]]),
        ...satieBar(19, 'E2', eMin7, [['E4', 1, 1], ['F#4', 1, 2], ['G4', 1, 3]]),
        ...satieBar(20, 'A2', aMin7, [['C5', 1, 5], ['B4', 1, 4], ['A4', 1, 3]]),
        // Bars 22-27: Poignant natural-minor modal passage
        ...satieBar(21, 'D2', d7, [['D5', 1, 5], ['C5', 1, 4], ['B4', 1, 3]]),
        ...satieBar(22, 'E2', eMin, [['D5', 3, 5]]),
        ...satieBar(23, 'A2', aMin7, [['D5', 1, 4], ['E5', 1, 5], ['F5', 1, 5]]),
        ...satieBar(24, 'C2', cMaj, [['G5', 1, 5], ['F5', 1, 4], ['E5', 1, 3]]),
        ...satieBar(25, 'D2', dMin, [['D5', 1, 4], ['C5', 1, 3], ['B4', 1, 2]]),
        ...satieBar(26, 'D2', dMaj, [['A4', 3, 1]]),
        // Bars 28-31: Quiet return of the Gmaj7 - Dmaj7 intro waltz
        ...satieBar(27, 'G2', gMaj7),
        ...satieBar(28, 'D2', dMaj7),
        ...satieBar(29, 'G2', gMaj7, [['R', 1], ['F#5', 1, 3], ['A5', 1, 5]]),
        ...satieBar(30, 'D2', dMaj7, [['G5', 1, 4], ['F#5', 1, 3], ['C#5', 1, 1]]),
        // Bars 32-39: Final phrase & wistful Satie D minor resolution
        ...satieBar(31, 'G2', gMaj7, [['B4', 1, 2], ['C#5', 1, 3], ['D5', 1, 4]]),
        ...satieBar(32, 'D2', dMaj7, [['A4', 3, 1]]),
        ...satieBar(33, 'F#2', fSharpM, [['C#5', 3, 3]]),
        ...satieBar(34, 'B2', bMin, [['F#5', 3, 5]]),
        ...satieBar(35, 'E2', eMin, [['E4', 1, 1], ['F#4', 1, 2], ['G4', 1, 3]]),
        ...satieBar(36, 'A2', aMin7, [['C5', 1, 5], ['B4', 1, 4], ['A4', 1, 3]]),
        ...satieBar(37, 'E2', eMin7, [['B4', 1, 3], ['A4', 1, 2], ['G4', 1, 1]]),
        ...satieBar(38, 'D2', dMin, [['F4', 3, 1]]),
      ];
    })()
  ),

  // ==========================================
  // LEVEL 4: ADVANCED (Arpeggios & Voicing)
  // ==========================================
  buildSong(
    {
      id: 'moonlight-sonata',
      title: 'Moonlight Sonata (1st Mvt Full Arrangement)',
      composer: 'Ludwig van Beethoven',
      difficulty: 'advanced',
      bpm: 60,
      timeSignature: [4, 4],
      description: 'Complete C# minor 1st movement arc: hypnotic intro, haunting G#4 theme, E Major & B minor episodes, G# pedal climb, recapitulation, and coda.',
    },
    (() => {
      type Triplet = [string, string, string];
      const tripletBar = (
        barIdx: number,
        triplets: [Triplet, Triplet, Triplet, Triplet],
        lhEvents: Array<{ notes: string[]; beatOffset: number; len: number; vel?: number }>,
        melody: Array<{ note: string; beatOffset: number; len: number; vel?: number }> = [],
        arpVel = 0.64
      ): CompactNote[] => {
        const b = barIdx * 4;
        const out: CompactNote[] = [];
        triplets.forEach((trip, tIdx) => {
          trip.forEach((n, nIdx) => {
            out.push({
              note: n,
              beat: b + tIdx + nIdx / 3,
              len: 1 / 3,
              hand: 'right',
              finger: (nIdx === 0 ? 1 : nIdx === 1 ? 2 : 3) as 1 | 2 | 3,
              vel: arpVel,
            });
          });
        });
        for (const lh of lhEvents) {
          out.push(...chordAt(lh.notes, b + lh.beatOffset, lh.len, 'left', lh.vel ?? 0.65));
        }
        for (const m of melody) {
          out.push({
            note: m.note,
            beat: b + m.beatOffset,
            len: m.len,
            hand: 'right',
            finger: 5,
            vel: m.vel ?? 0.86,
          });
        }
        return out;
      };

      const csm: Triplet = ['G#3', 'C#4', 'E4'];
      const amaj: Triplet = ['A3', 'C#4', 'E4'];
      const dmaj: Triplet = ['A3', 'D4', 'F#4'];
      const g7: Triplet = ['G#3', 'C4', 'F#4'];
      const g7b: Triplet = ['G#3', 'D#4', 'F#4'];
      const emaj: Triplet = ['G#3', 'B3', 'E4'];
      const emin: Triplet = ['G3', 'B3', 'E4'];
      const b7: Triplet = ['A3', 'B3', 'D#4'];
      const bmin: Triplet = ['F#3', 'B3', 'D4'];
      const fsh7: Triplet = ['E3', 'A#3', 'C#4'];
      const cmaj: Triplet = ['G3', 'C4', 'E4'];
      const fshm: Triplet = ['A3', 'C#4', 'F#4'];
      const dshdim: Triplet = ['A3', 'C4', 'D#4'];

      return [
        // Bars 1-4: Hypnotic Intro
        ...tripletBar(0, [csm, csm, csm, csm], [{ notes: ['C#2', 'C#3'], beatOffset: 0, len: 4 }]),
        ...tripletBar(1, [csm, csm, csm, csm], [{ notes: ['B1', 'B2'], beatOffset: 0, len: 4 }]),
        ...tripletBar(2, [amaj, amaj, dmaj, dmaj], [
          { notes: ['A1', 'A2'], beatOffset: 0, len: 2 },
          { notes: ['F#1', 'F#2'], beatOffset: 2, len: 2 },
        ]),
        ...tripletBar(3, [g7, csm, ['G#3', 'C#4', 'D#4'], ['F#3', 'C4', 'D#4']], [
          { notes: ['G#1', 'G#2'], beatOffset: 0, len: 4 },
        ]),

        // Bars 5-9: Iconic Theme A (C# minor -> E Major)
        ...tripletBar(
          4,
          [['E3', 'G#3', 'C#4'], csm, csm, csm],
          [{ notes: ['C#2', 'G#2', 'C#3'], beatOffset: 0, len: 4 }],
          [
            { note: 'G#4', beatOffset: 3, len: 0.75 },
            { note: 'G#4', beatOffset: 3.75, len: 0.25 },
          ]
        ),
        ...tripletBar(
          5,
          [g7b, g7b, g7b, g7b],
          [{ notes: ['C2', 'C3'], beatOffset: 0, len: 4 }],
          [
            { note: 'G#4', beatOffset: 0, len: 3 },
            { note: 'G#4', beatOffset: 3, len: 0.75 },
            { note: 'G#4', beatOffset: 3.75, len: 0.25 },
          ]
        ),
        ...tripletBar(
          6,
          [csm, csm, fshm, fshm],
          [
            { notes: ['C#2', 'C#3'], beatOffset: 0, len: 2 },
            { notes: ['F#1', 'F#2'], beatOffset: 2, len: 2 },
          ],
          [
            { note: 'G#4', beatOffset: 0, len: 2 },
            { note: 'A4', beatOffset: 2, len: 2 },
          ]
        ),
        ...tripletBar(
          7,
          [emaj, emaj, b7, b7],
          [{ notes: ['B1', 'B2'], beatOffset: 0, len: 4 }],
          [
            { note: 'G#4', beatOffset: 0, len: 2 },
            { note: 'F#4', beatOffset: 2, len: 2 },
          ]
        ),
        ...tripletBar(
          8,
          [emaj, emaj, emaj, emaj],
          [{ notes: ['E2', 'E3'], beatOffset: 0, len: 4 }],
          [
            { note: 'E4', beatOffset: 0, len: 3 },
            { note: 'G4', beatOffset: 3, len: 0.75 },
            { note: 'G4', beatOffset: 3.75, len: 0.25 },
          ]
        ),

        // Bars 10-15: Lyrical E minor -> B minor Episode
        ...tripletBar(
          9,
          [emin, emin, emin, emin],
          [{ notes: ['E2', 'E3'], beatOffset: 0, len: 4 }],
          [
            { note: 'G4', beatOffset: 0, len: 3 },
            { note: 'G4', beatOffset: 3, len: 0.75 },
            { note: 'G4', beatOffset: 3.75, len: 0.25 },
          ]
        ),
        ...tripletBar(
          10,
          [['G3', 'B3', 'F#4'], ['G3', 'B3', 'F#4'], ['F#3', 'B3', 'E4'], fsh7],
          [
            { notes: ['E2', 'E3'], beatOffset: 0, len: 2 },
            { notes: ['F#2', 'F#3'], beatOffset: 2, len: 2 },
          ],
          [
            { note: 'G4', beatOffset: 0, len: 2 },
            { note: 'F#4', beatOffset: 2, len: 2 },
          ]
        ),
        ...tripletBar(
          11,
          [bmin, bmin, emin, emin],
          [
            { notes: ['B1', 'B2'], beatOffset: 0, len: 2 },
            { notes: ['G1', 'G2'], beatOffset: 2, len: 2 },
          ],
          [
            { note: 'F#4', beatOffset: 0, len: 2 },
            { note: 'G4', beatOffset: 2, len: 2 },
          ]
        ),
        ...tripletBar(
          12,
          [bmin, ['E3', 'G3', 'C#4'], bmin, fsh7],
          [
            { notes: ['F#1', 'F#2'], beatOffset: 0, len: 4 },
          ],
          [
            { note: 'F#4', beatOffset: 0, len: 1 },
            { note: 'E4', beatOffset: 1, len: 1 },
            { note: 'D4', beatOffset: 2, len: 1 },
            { note: 'C#4', beatOffset: 3, len: 1 },
          ]
        ),
        ...tripletBar(
          13,
          [bmin, bmin, bmin, bmin],
          [{ notes: ['B1', 'F#2', 'B2'], beatOffset: 0, len: 4 }],
          [{ note: 'B3', beatOffset: 0, len: 4 }]
        ),

        // Bars 15-20: Development — Neapolitan C Major & Climbing G# Dominant Pedal
        ...tripletBar(
          14,
          [cmaj, cmaj, cmaj, cmaj],
          [{ notes: ['C2', 'C3'], beatOffset: 0, len: 4 }],
          [
            { note: 'G4', beatOffset: 0, len: 2 },
            { note: 'C5', beatOffset: 2, len: 2 },
          ],
          0.68
        ),
        ...tripletBar(
          15,
          [dshdim, dshdim, g7, g7],
          [
            { notes: ['F#1', 'F#2'], beatOffset: 0, len: 2 },
            { notes: ['G#1', 'G#2'], beatOffset: 2, len: 2 },
          ],
          [
            { note: 'D#5', beatOffset: 0, len: 2 },
            { note: 'C5', beatOffset: 2, len: 2 },
          ],
          0.7
        ),
        ...tripletBar(
          16,
          [csm, ['C#4', 'E4', 'G#4'], ['E4', 'G#4', 'C#5'], ['C#4', 'E4', 'G#4']],
          [{ notes: ['G#1', 'G#2'], beatOffset: 0, len: 4 }],
          [
            { note: 'C#5', beatOffset: 0, len: 2 },
            { note: 'E5', beatOffset: 2, len: 2 },
          ],
          0.72
        ),
        ...tripletBar(
          17,
          [g7b, ['D#4', 'F#4', 'G#4'], g7b, g7],
          [{ notes: ['G#1', 'G#2'], beatOffset: 0, len: 4 }],
          [
            { note: 'D#5', beatOffset: 0, len: 2 },
            { note: 'C5', beatOffset: 2, len: 1 },
            { note: 'B4', beatOffset: 3, len: 1 },
          ],
          0.72
        ),
        ...tripletBar(
          18,
          [csm, fshm, g7, g7b],
          [{ notes: ['G#1', 'G#2'], beatOffset: 0, len: 4 }],
          [
            { note: 'A4', beatOffset: 0, len: 2 },
            { note: 'G#4', beatOffset: 2, len: 1 },
            { note: 'F#4', beatOffset: 3, len: 1 },
          ],
          0.68
        ),

        // Bars 20-25: Recapitulation of Theme A in C# minor
        ...tripletBar(
          19,
          [csm, csm, csm, csm],
          [{ notes: ['C#2', 'C#3'], beatOffset: 0, len: 4 }],
          [
            { note: 'G#4', beatOffset: 3, len: 0.75 },
            { note: 'G#4', beatOffset: 3.75, len: 0.25 },
          ]
        ),
        ...tripletBar(
          20,
          [g7b, g7b, g7b, g7b],
          [{ notes: ['C2', 'C3'], beatOffset: 0, len: 4 }],
          [
            { note: 'G#4', beatOffset: 0, len: 3 },
            { note: 'G#4', beatOffset: 3, len: 0.75 },
            { note: 'G#4', beatOffset: 3.75, len: 0.25 },
          ]
        ),
        ...tripletBar(
          21,
          [csm, csm, fshm, fshm],
          [
            { notes: ['C#2', 'C#3'], beatOffset: 0, len: 2 },
            { notes: ['F#1', 'F#2'], beatOffset: 2, len: 2 },
          ],
          [
            { note: 'G#4', beatOffset: 0, len: 2 },
            { note: 'A4', beatOffset: 2, len: 2 },
          ]
        ),
        ...tripletBar(
          22,
          [csm, csm, g7, g7],
          [
            { notes: ['G#1', 'G#2'], beatOffset: 0, len: 4 },
          ],
          [
            { note: 'G#4', beatOffset: 0, len: 2 },
            { note: 'F#4', beatOffset: 2, len: 2 },
          ]
        ),
        ...tripletBar(
          23,
          [csm, csm, csm, csm],
          [{ notes: ['C#2', 'C#3'], beatOffset: 0, len: 4 }],
          [{ note: 'E4', beatOffset: 0, len: 4 }]
        ),

        // Bars 25-28: Haunting Low-Register Coda
        ...tripletBar(
          24,
          [fshm, fshm, g7, g7],
          [
            { notes: ['F#1', 'F#2'], beatOffset: 0, len: 2 },
            { notes: ['G#1', 'G#2'], beatOffset: 2, len: 2 },
          ],
          [
            { note: 'D#4', beatOffset: 0, len: 2 },
            { note: 'C4', beatOffset: 2, len: 2 },
          ],
          0.6
        ),
        ...tripletBar(
          25,
          [['E3', 'G#3', 'C#4'], ['E3', 'G#3', 'C#4'], ['C#3', 'E3', 'G#3'], ['C#3', 'E3', 'G#3']],
          [{ notes: ['C#2', 'G#2', 'C#3'], beatOffset: 0, len: 4 }],
          [{ note: 'C#4', beatOffset: 0, len: 4, vel: 0.78 }],
          0.56
        ),
        // Final solemn C# minor chords
        ...chordAt(['C#2', 'G#2', 'C#3'], 26 * 4, 4, 'left', 0.62),
        ...chordAt(['E3', 'G#3', 'C#4'], 26 * 4, 4, 'right', 0.7),
        ...chordAt(['C#2', 'G#2', 'C#3'], 27 * 4, 4, 'left', 0.58),
        ...chordAt(['E3', 'G#3', 'C#4', 'E4'], 27 * 4, 4, 'right', 0.72),
      ];
    })()
  ),
];

export const BASE_BUILTIN_SONGS: SongData[] = [
  ...CLASSIC_PIANO_SONGS,
  ...CINEMATIC_PIANO_SONGS,
  ...VIDEO_GAME_PIANO_SONGS,
  ...CORE_SONGS.map((s) => ({
    ...s,
    genre: s.genre ?? ('classical' as SongGenre),
  })),
];

const musescoreById = new Map<string, SongData>(MUSESCORE_SONGS.map((s) => [s.id, s]));
const overriddenBaseIds = new Set<string>();

export const BUILTIN_SONGS: SongData[] = [
  // Upgrade any existing built-in song in-place when an exact MuseScore arrangement shares its ID
  // (preserves catalog order, 34-Day Curriculum songId links, unique-ID invariants, and user high scores).
  // Built-in songs not yet replaced by a MuseScore import are labeled "(Improvised)" in the UI while
  // keeping BASE_BUILTIN_SONGS titles clean for MuseScore search/wishlist matching.
  ...BASE_BUILTIN_SONGS.map((baseSong) => {
    const upgraded = musescoreById.get(baseSong.id);
    if (upgraded) {
      overriddenBaseIds.add(baseSong.id);
      return upgraded;
    }
    return {
      ...baseSong,
      title: baseSong.title.endsWith('(Improvised)')
        ? baseSong.title
        : `${baseSong.title} (Improvised)`,
    };
  }),
  // Append any brand-new MuseScore songs that are not overrides of BASE_BUILTIN_SONGS
  ...MUSESCORE_SONGS.filter((s) => !overriddenBaseIds.has(s.id)),
];
