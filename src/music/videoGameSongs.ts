import { buildCompactSong, type CompactNote } from './classicSongs';
import type { SongData } from './midiParser';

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

function chordAt(
  notes: string[],
  beat: number,
  len: number,
  hand: 'left' | 'right',
  vel = 0.66
): CompactNote[] {
  return notes.map((note) => ({ note, beat, len, hand, vel }));
}

function arp(
  notes: string[],
  startBeat: number,
  stepBeats: number,
  hand: 'left' | 'right',
  vel = 0.62,
  sustainFactor = 1.2
): CompactNote[] {
  return notes.map((note, idx) => ({
    note,
    beat: startBeat + idx * stepBeats,
    len: stepBeats * sustainFactor,
    hand,
    vel: idx === 0 ? Math.min(0.92, vel + 0.06) : vel,
  }));
}

function waltzBar(
  bassNote: string | string[],
  chordNotes: string[],
  startBeat: number,
  vel = 0.62
): CompactNote[] {
  const bass = Array.isArray(bassNote) ? bassNote : [bassNote];
  return [
    ...chordAt(bass, startBeat, 1, 'left', vel + 0.06),
    ...chordAt(chordNotes, startBeat + 1, 0.9, 'left', vel - 0.05),
    ...chordAt(chordNotes, startBeat + 2, 0.9, 'left', vel - 0.07),
  ];
}

// ============================================================================
// 1. ZELDA'S LULLABY — THE LEGEND OF ZELDA: OCARINA OF TIME (G Major, 3/4)
// ============================================================================
function buildZeldasLullaby(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // 4-bar harp intro in G Major (Gmaj7 -> D/F# -> Em7 -> D)
  const introHarp: string[][] = [
    ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'],
    ['F#2', 'D3', 'F#3', 'A3', 'D4', 'A3'],
    ['E2', 'B2', 'E3', 'G3', 'B3', 'G3'],
    ['D2', 'A2', 'D3', 'F#3', 'A3', 'F#3'],
  ];
  for (const bar of introHarp) {
    notes.push(...arp(bar, b, 0.5, 'left', 0.54, 1.35));
    b += 3;
  }

  // Helper for the iconic 8-bar A theme: B4 - D5 - A4 | G4 - A4 - B4 - D5 - A4
  const addSectionA = (start: number, richHarp: boolean, vel: number): number => {
    const rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      // Bars 1-4: B4 (2) D5 (1) | A4 (2) G4 (0.5) A4 (0.5) | B4 (2) D5 (1) | A4 (3)
      ['B4', 2, 2], ['D5', 1, 4],
      ['A4', 2, 1], ['G4', 0.5, 1], ['A4', 0.5, 2],
      ['B4', 2, 3], ['D5', 1, 5],
      ['A4', 3, 2],
      // Bars 5-8: B4 (2) D5 (1) | A5 (2) G5 (1) | D5 (2) C5 (0.5) B4 (0.5) | A4 (3)
      ['B4', 2, 1], ['D5', 1, 2],
      ['A5', 2, 5], ['G5', 1, 4],
      ['D5', 2, 3], ['C5', 0.5, 2], ['B4', 0.5, 1],
      ['A4', 3, 2],
    ];
    notes.push(...seq(rh, 'right', start, vel));

    const lhBars: Array<{ bass: string; triad: string[]; roll: string[] }> = [
      { bass: 'C3', triad: ['G3', 'B3'], roll: ['C3', 'G3', 'B3', 'E4', 'B3', 'G3'] },
      { bass: 'D3', triad: ['F#3', 'A3'], roll: ['D3', 'A3', 'C4', 'F#4', 'C4', 'A3'] },
      { bass: 'C3', triad: ['G3', 'B3'], roll: ['C3', 'G3', 'B3', 'E4', 'B3', 'G3'] },
      { bass: 'D3', triad: ['F#3', 'A3'], roll: ['D3', 'A3', 'D4', 'F#4', 'D4', 'A3'] },
      { bass: 'C3', triad: ['G3', 'B3'], roll: ['C3', 'G3', 'B3', 'E4', 'B3', 'G3'] },
      { bass: 'B2', triad: ['F#3', 'B3'], roll: ['B2', 'F#3', 'B3', 'D4', 'B3', 'F#3'] },
      { bass: 'A2', triad: ['E3', 'A3'], roll: ['A2', 'E3', 'G3', 'C4', 'G3', 'E3'] },
      { bass: 'D2', triad: ['A2', 'F#3'], roll: ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'] },
    ];
    lhBars.forEach((ch, idx) => {
      if (richHarp) {
        notes.push(...arp(ch.roll, start + idx * 3, 0.5, 'left', 0.58, 1.3));
      } else {
        notes.push(...waltzBar(ch.bass, ch.triad, start + idx * 3, 0.56));
      }
    });
    return start + 24;
  };

  // Section A1 (gentle waltz)
  b = addSectionA(b, false, 0.78);

  // Section B (Bridge: soaring lyrical lift — D5 - C5 - B4 - A4 - G4 - F#4 -> resolution)
  const sectionBRh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
    ['D5', 1.5, 4], ['C5', 0.5, 3], ['B4', 1, 2],
    ['C5', 1.5, 3], ['B4', 0.5, 2], ['A4', 1, 1],
    ['B4', 1.5, 2], ['A4', 0.5, 1], ['G4', 1, 1],
    ['A4', 2, 2], ['D4', 1, 1],
    ['E4', 1, 1], ['G4', 1, 2], ['B4', 1, 3],
    ['A4', 1, 2], ['C5', 1, 4], ['E5', 1, 5],
    ['D5', 2, 4], ['C5', 0.5, 3], ['B4', 0.5, 2],
    ['A4', 3, 1],
  ];
  notes.push(...seq(sectionBRh, 'right', b, 0.8));
  const sectionBLh: string[][] = [
    ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'],
    ['F#2', 'D3', 'F#3', 'A3', 'D4', 'A3'],
    ['E2', 'B2', 'E3', 'G3', 'B3', 'G3'],
    ['D2', 'A2', 'D3', 'F#3', 'A3', 'F#3'],
    ['C2', 'G2', 'C3', 'E3', 'G3', 'C4'],
    ['A2', 'E3', 'A3', 'C4', 'E4', 'C4'],
    ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'],
    ['D2', 'A2', 'D3', 'F#3', 'A3', 'C4'],
  ];
  sectionBLh.forEach((roll, idx) => {
    notes.push(...arp(roll, b + idx * 3, 0.5, 'left', 0.6, 1.3));
  });
  b += 24;

  // Section A2 (Full sweeping harp arpeggio reprise)
  b = addSectionA(b, true, 0.84);

  // Serene Gmaj9 resolution coda
  notes.push(...seq([['B4', 2, 2], ['D5', 1, 4], ['G5', 3, 5]], 'right', b, 0.72));
  notes.push(...arp(['G2', 'D3', 'G3', 'B3', 'D4', 'F#4'], b, 0.5, 'left', 0.52, 1.5));
  notes.push(...chordAt(['G2', 'D3', 'G3', 'B3'], b + 3, 3, 'left', 0.5));
  b += 6;

  return buildCompactSong(
    {
      id: 'vgm-zeldas-lullaby',
      title: "Zelda's Lullaby — The Legend of Zelda",
      composer: 'Koji Kondo (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'video-game',
      bpm: 92,
      timeSignature: [3, 4],
      description:
        'Beloved royal Hyrule lullaby in 3/4 time with gentle waltz chords that blossom into flowing harp-like left-hand arpeggios.',
    },
    notes
  );
}

// ============================================================================
// 2. SONG OF STORMS — THE LEGEND OF ZELDA: OCARINA OF TIME (D Minor, 3/4)
// ============================================================================
function buildSongOfStorms(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // 4-bar Windmill Hut music-box intro (Dm - Bb - C - Dm)
  const introWaltz: Array<[string, string[]]> = [
    ['D3', ['F3', 'A3']],
    ['Bb2', ['D3', 'F3']],
    ['C3', ['E3', 'G3']],
    ['D3', ['F3', 'A3']],
  ];
  for (const [bass, triad] of introWaltz) {
    notes.push(...waltzBar(bass, triad, b, 0.56));
    b += 3;
  }

  // Iconic 8-bar Song of Storms phrase helper
  const addStormsCycle = (start: number, octaves: boolean, vel: number): number => {
    const rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      // Bars 1-2: D4 F4 D5 | D4 F4 D5
      ['D4', 0.5, 1], ['F4', 0.5, 2], ['D5', 2, 5],
      ['D4', 0.5, 1], ['F4', 0.5, 2], ['D5', 2, 5],
      // Bars 3-4: E5 (1.5) F5 (0.5) E5 (0.5) F5 (0.5) | E5 (0.5) C5 (0.5) A4 (2)
      ['E5', 1.5, 4], ['F5', 0.5, 5], ['E5', 0.5, 4], ['F5', 0.5, 5],
      ['E5', 0.5, 4], ['C5', 0.5, 2], ['A4', 2, 1],
      // Bars 5-6: A4 (1) D4 (1) F4 (0.5) G4 (0.5) | A4 (3)
      ['A4', 1, 3], ['D4', 1, 1], ['F4', 0.5, 2], ['G4', 0.5, 3],
      ['A4', 3, 4],
      // Bars 7-8: A4 (1) D4 (1) F4 (0.5) G4 (0.5) | E4 (3)
      ['A4', 1, 4], ['D4', 1, 1], ['F4', 0.5, 2], ['G4', 0.5, 3],
      ['E4', 3, 2],
    ];
    notes.push(...seq(rh, 'right', start, vel));

    // Second half of the 16-bar full theme (Bars 9-16 resolving to D4)
    const rh2: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      ['D4', 0.5, 1], ['F4', 0.5, 2], ['D5', 2, 5],
      ['D4', 0.5, 1], ['F4', 0.5, 2], ['D5', 2, 5],
      ['E5', 1.5, 4], ['F5', 0.5, 5], ['E5', 0.5, 4], ['F5', 0.5, 5],
      ['E5', 0.5, 4], ['C5', 0.5, 2], ['A4', 2, 1],
      ['A4', 1, 3], ['D4', 1, 1], ['F4', 0.5, 2], ['G4', 0.5, 3],
      ['A4', 2, 4], ['A4', 1, 4],
      ['D4', 3, 1],
      ['D4', 2, 1], ['R', 1],
    ];
    notes.push(...seq(rh2, 'right', start + 24, vel + 0.04));

    const lh16: Array<[string[], string[]]> = [
      [['D2', 'D3'], ['F3', 'A3']],
      [['Bb2'], ['D3', 'F3']],
      [['C2', 'C3'], ['E3', 'G3']],
      [['A2'], ['C#3', 'E3']],
      [['D2', 'D3'], ['F3', 'A3']],
      [['Bb2'], ['D3', 'F3']],
      [['G2'], ['Bb2', 'D3']],
      [['A2'], ['C#3', 'E3']],
      [['D2', 'D3'], ['F3', 'A3']],
      [['Bb2'], ['D3', 'F3']],
      [['C2', 'C3'], ['E3', 'G3']],
      [['A2'], ['E3', 'A3']],
      [['D2', 'D3'], ['F3', 'A3']],
      [['Bb2'], ['D3', 'F3']],
      [['A2'], ['C#3', 'E3', 'G3']],
      [['D2', 'D3'], ['F3', 'A3']],
    ];

    lh16.forEach(([bass, triad], idx) => {
      const bassNotes = octaves ? bass : [bass[bass.length - 1]];
      notes.push(...waltzBar(bassNotes, triad, start + idx * 3, octaves ? 0.72 : 0.6));
    });

    if (octaves) {
      // Add dramatic high octave accents on the peak D5 / E5 downbeats
      notes.push(
        { note: 'D6', beat: start + 1, len: 1.8, hand: 'right', vel: 0.78 },
        { note: 'D6', beat: start + 4, len: 1.8, hand: 'right', vel: 0.8 },
        { note: 'E6', beat: start + 6, len: 1.4, hand: 'right', vel: 0.82 },
        { note: 'D6', beat: start + 25, len: 1.8, hand: 'right', vel: 0.82 },
        { note: 'E6', beat: start + 30, len: 1.4, hand: 'right', vel: 0.84 }
      );
    }

    return start + 48;
  };

  // Cycle 1: Classic Windmill Hut waltz
  b = addStormsCycle(b, false, 0.78);

  // Cycle 2: Thunderous full-power reprise with octaves
  b = addStormsCycle(b, true, 0.86);

  // Dramatic Dm ending chord
  notes.push(...chordAt(['D2', 'A2', 'D3'], b, 3, 'left', 0.78));
  notes.push(...chordAt(['D4', 'F4', 'A4', 'D5'], b, 3, 'right', 0.86));

  return buildCompactSong(
    {
      id: 'vgm-song-of-storms',
      title: 'Song of Storms — The Legend of Zelda',
      composer: 'Koji Kondo (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'video-game',
      bpm: 138,
      timeSignature: [3, 4],
      description:
        'The unforgettable swirling 3/4 Windmill Hut waltz in D minor, building from a crisp music-box groove into a stormy octave climax.',
    },
    notes
  );
}

// ============================================================================
// 3. THE LEGEND OF ZELDA — OVERWORLD THEME (Bb Major, 4/4)
// ============================================================================
function buildZeldaOverworld(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Iconic Heroic Fanfare Intro (2 bars)
  notes.push(
    ...seq(
      [
        ['Bb4', 1.5, 4], ['F4', 0.5, 1], ['F4', 0.5, 1], ['Bb4', 0.5, 4], ['Ab4', 0.5, 3], ['Gb4', 0.5, 2],
        ['Ab4', 2, 3], ['R', 1], ['F4', 0.5, 1], ['F4', 0.5, 1],
      ],
      'right',
      b,
      0.84
    )
  );
  notes.push(...chordAt(['Bb2', 'F3', 'Bb3'], b, 2, 'left', 0.72));
  notes.push(...chordAt(['Ab2', 'Eb3', 'Ab3'], b + 2, 2, 'left', 0.7));
  notes.push(...chordAt(['Gb2', 'Db3', 'Gb3'], b + 4, 2, 'left', 0.72));
  notes.push(...chordAt(['F2', 'C3', 'F3'], b + 6, 2, 'left', 0.74));
  b += 8;

  // Main Adventure Theme A (8 bars, played twice: crisp march -> full heroic chords)
  const addOverworldA = (start: number, fuller: boolean): number => {
    const rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      // Bar 1: Bb4 (1) F4 (1.5) Bb4 (0.5) Bb4 (0.25) C5 (0.25) D5 (0.25) Eb5 (0.25)
      ['Bb4', 1, 2], ['F4', 1.5, 1], ['Bb4', 0.5, 2], ['C5', 0.33, 3], ['D5', 0.33, 4], ['Eb5', 0.34, 5],
      // Bar 2: F5 (2) R (0.5) F5 (0.5) Gb5 (0.5) Ab5 (0.5)
      ['F5', 2, 4], ['R', 0.5], ['F5', 0.5, 3], ['Gb5', 0.5, 4], ['Ab5', 0.5, 5],
      // Bar 3: Bb5 (2) R (0.5) Bb5 (0.5) Ab5 (0.5) Gb5 (0.5)
      ['Bb5', 2, 5], ['R', 0.5], ['Bb5', 0.5, 5], ['Ab5', 0.5, 4], ['Gb5', 0.5, 3],
      // Bar 4: Ab5 (1.5) Gb5 (0.5) F5 (2)
      ['Ab5', 1.5, 4], ['Gb5', 0.5, 3], ['F5', 2, 2],
      // Bar 5: Eb5 (1) Eb5 (0.5) F5 (0.5) Gb5 (1.5) F5 (0.5)
      ['Eb5', 1, 2], ['Eb5', 0.5, 2], ['F5', 0.5, 3], ['Gb5', 1.5, 4], ['F5', 0.5, 3],
      // Bar 6: Eb5 (1) Db5 (0.5) Eb5 (0.5) F5 (1.5) Eb5 (0.5)
      ['Eb5', 1, 3], ['Db5', 0.5, 2], ['Eb5', 0.5, 3], ['F5', 1.5, 4], ['Eb5', 0.5, 3],
      // Bar 7: Db5 (1) C5 (0.5) D5 (0.5) E5 (1.5) G5 (0.5)
      ['Db5', 1, 2], ['C5', 0.5, 1], ['D5', 0.5, 2], ['E5', 1.5, 3], ['G5', 0.5, 5],
      // Bar 8: F5 (2.5) F4 (0.5) F4 (0.5) F4 (0.5)
      ['F5', 2.5, 4], ['F4', 0.5, 1], ['F4', 0.5, 1], ['F4', 0.5, 1],
    ];
    notes.push(...seq(rh, 'right', start, fuller ? 0.88 : 0.82));

    const lhProg: Array<[string, string[]]> = [
      ['Bb2', ['D3', 'F3']],
      ['Ab2', ['C3', 'Eb3']],
      ['Gb2', ['Bb2', 'Db3']],
      ['F2', ['A2', 'C3']],
      ['Eb2', ['Gb2', 'Bb2']],
      ['Db2', ['F2', 'Ab2']],
      ['C2', ['E2', 'G2', 'Bb2']],
      ['F2', ['A2', 'C3', 'Eb3']],
    ];

    lhProg.forEach(([bass, chord], idx) => {
      const barStart = start + idx * 4;
      // Crisp heroic march beat (1, 2, 3, 4)
      notes.push(...chordAt(fuller ? [bass, ...chord] : [bass], barStart, 0.9, 'left', 0.72));
      notes.push(...chordAt(chord, barStart + 1, 0.8, 'left', 0.6));
      notes.push(...chordAt([bass], barStart + 2, 0.9, 'left', 0.68));
      notes.push(...chordAt(chord, barStart + 3, 0.8, 'left', 0.62));
    });

    return start + 32;
  };

  b = addOverworldA(b, false);

  // B Section (Hyrule Field Quest Bridge — 8 bars)
  const bridgeRh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
    ['Bb4', 1.5, 2], ['C5', 0.5, 3], ['D5', 1, 4], ['F5', 1, 5],
    ['Eb5', 1.5, 4], ['D5', 0.5, 3], ['C5', 2, 2],
    ['C5', 1.5, 2], ['D5', 0.5, 3], ['Eb5', 1, 4], ['G5', 1, 5],
    ['F5', 1.5, 4], ['Eb5', 0.5, 3], ['D5', 2, 2],
    ['Bb5', 1.5, 5], ['A5', 0.5, 4], ['G5', 1, 3], ['F5', 1, 2],
    ['Eb5', 1, 3], ['D5', 1, 2], ['C5', 1, 1], ['Bb4', 1, 2],
    ['C5', 2, 3], ['Eb5', 2, 5],
    ['F5', 3, 5], ['F4', 1, 1],
  ];
  notes.push(...seq(bridgeRh, 'right', b, 0.84));
  const bridgeLh: Array<[string, string[]]> = [
    ['Bb2', ['D3', 'F3']],
    ['Eb2', ['G2', 'Bb2']],
    ['C2', ['Eb2', 'G2']],
    ['Bb2', ['D3', 'F3']],
    ['G2', ['Bb2', 'D3']],
    ['Eb2', ['G2', 'Bb2']],
    ['C2', ['Eb2', 'G2']],
    ['F2', ['A2', 'C3']],
  ];
  bridgeLh.forEach(([bass, chord], idx) => {
    const barStart = b + idx * 4;
    notes.push(...chordAt([bass], barStart, 1, 'left', 0.7));
    notes.push(...chordAt(chord, barStart + 1, 1, 'left', 0.6));
    notes.push(...chordAt([bass], barStart + 2, 1, 'left', 0.68));
    notes.push(...chordAt(chord, barStart + 3, 1, 'left', 0.6));
  });
  b += 32;

  // Full Heroic Reprise
  b = addOverworldA(b, true);

  // Triumphant Bb Major Fanfare Finale
  notes.push(...seq([['Bb4', 0.5, 1], ['D5', 0.5, 2], ['F5', 1, 3], ['Bb5', 2, 5]], 'right', b, 0.9));
  notes.push(...chordAt(['Bb1', 'F2', 'Bb2'], b, 2, 'left', 0.78));
  notes.push(...chordAt(['Bb1', 'F2', 'Bb2', 'D3'], b + 2, 2, 'left', 0.84));

  return buildCompactSong(
    {
      id: 'vgm-zelda-overworld',
      title: 'Overworld Theme — The Legend of Zelda',
      composer: 'Koji Kondo (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'video-game',
      bpm: 126,
      timeSignature: [4, 4],
      description:
        'Iconic Hyrule adventure march in Bb Major with bold fanfare chords, rhythmic left-hand march accompaniment, and heroic bridge.',
    },
    notes
  );
}

// ============================================================================
// 4. SWEDEN (CALM 3) — MINECRAFT (C418, D Major, 4/4)
// ============================================================================
function buildMinecraftSweden(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Peaceful 4-bar chord palette: Dmaj7 -> Bm7 -> F#m -> A
  const addAmbientIntro = (start: number): number => {
    // Cycle 1: Minimalist warm chord swells + sparse top melody notes
    const chords: Array<{ lh: string[]; rh: string[]; mel: Array<[string, number]> }> = [
      { lh: ['D2', 'A2'], rh: ['F#3', 'A3', 'C#4'], mel: [['A4', 2], ['F#4', 2]] },
      { lh: ['B1', 'F#2'], rh: ['D3', 'A3', 'B3'], mel: [['D5', 2], ['B4', 2]] },
      { lh: ['F#2', 'C#3'], rh: ['A3', 'C#4'], mel: [['C#5', 2], ['A4', 2]] },
      { lh: ['A1', 'E2'], rh: ['C#3', 'E3', 'A3'], mel: [['E5', 2], ['C#5', 2]] },
    ];
    chords.forEach((ch, idx) => {
      const bar = start + idx * 4;
      notes.push(...chordAt(ch.lh, bar, 3.8, 'left', 0.5));
      notes.push(...chordAt(ch.rh, bar + 0.5, 3.3, 'left', 0.45));
      notes.push(...seq(ch.mel, 'right', bar + 1, 0.66));
    });
    return start + 16;
  };

  b = addAmbientIntro(b);

  // Main Nostalgic Theme (8 bars, lyrical piano drops + warm rolling bass)
  const addSwedenTheme = (start: number, fuller: boolean): number => {
    const rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      // Bar 1 (D): F#4 - A4 - D5 - E5
      ['F#4', 1, 1], ['A4', 1, 2], ['D5', 1, 4], ['E5', 1, 5],
      // Bar 2 (Bm): F#5 (2) E5 (1) D5 (1)
      ['F#5', 2, 5], ['E5', 1, 4], ['D5', 1, 3],
      // Bar 3 (F#m): C#5 (2) A4 (1) B4 (1)
      ['C#5', 2, 3], ['A4', 1, 1], ['B4', 1, 2],
      // Bar 4 (A): A4 (3) R (1)
      ['A4', 3, 1], ['R', 1],
      // Bar 5 (Gmaj7): B4 (1) D5 (1) G5 (1.5) F#5 (0.5)
      ['B4', 1, 1], ['D5', 1, 2], ['G5', 1.5, 5], ['F#5', 0.5, 4],
      // Bar 6 (D/F#): E5 (1.5) D5 (0.5) A4 (2)
      ['E5', 1.5, 3], ['D5', 0.5, 2], ['A4', 2, 1],
      // Bar 7 (Em7): B4 (1) C#5 (1) D5 (1) E5 (1)
      ['B4', 1, 1], ['C#5', 1, 2], ['D5', 1, 3], ['E5', 1, 4],
      // Bar 8 (A): D5 (2) C#5 (2)
      ['D5', 2, 3], ['C#5', 2, 2],
    ];
    notes.push(...seq(rh, 'right', start, fuller ? 0.78 : 0.72));

    const lhRolls: string[][] = [
      ['D2', 'A2', 'D3', 'F#3'],
      ['B1', 'F#2', 'B2', 'D3'],
      ['F#2', 'C#3', 'F#3', 'A3'],
      ['A1', 'E2', 'A2', 'C#3'],
      ['G2', 'D3', 'G3', 'B3'],
      ['F#2', 'D3', 'F#3', 'A3'],
      ['E2', 'B2', 'E3', 'G3'],
      ['A1', 'E2', 'A2', 'C#3'],
    ];
    lhRolls.forEach((roll, idx) => {
      notes.push(...arp(roll, start + idx * 4, 1, 'left', fuller ? 0.58 : 0.52, 1.8));
      if (fuller) {
        notes.push(...chordAt([roll[2], roll[3]], start + idx * 4 + 2.5, 1.3, 'left', 0.46));
      }
    });
    return start + 32;
  };

  b = addSwedenTheme(b, false);
  b = addSwedenTheme(b, true);

  // Quiet Sunrise Outro (Dmaj9 -> Gmaj7 -> D)
  notes.push(...chordAt(['D2', 'A2', 'F#3'], b, 4, 'left', 0.5));
  notes.push(...seq([['A4', 1.5, 2], ['F#4', 1.5, 1], ['E4', 1, 1]], 'right', b, 0.62));
  b += 4;
  notes.push(...chordAt(['G2', 'D3', 'B3'], b, 4, 'left', 0.48));
  notes.push(...seq([['D5', 2, 4], ['B4', 2, 2]], 'right', b, 0.58));
  b += 4;
  notes.push(...chordAt(['D2', 'A2', 'D3', 'F#3'], b, 4, 'left', 0.48));
  notes.push(...chordAt(['A4', 'D5', 'F#5'], b, 4, 'right', 0.56));

  return buildCompactSong(
    {
      id: 'vgm-minecraft-sweden',
      title: 'Sweden (Calm 3) — Minecraft',
      composer: 'C418 (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'video-game',
      bpm: 74,
      timeSignature: [4, 4],
      description:
        'Peaceful, nostalgic D-major piano meditation with open fifths, gentle arpeggiated harmonies, and unhurried melodic phrasing.',
    },
    notes
  );
}

// ============================================================================
// 5. SUPER MARIO BROS. — GROUND THEME (OVERWORLD) (Koji Kondo, C Major, 4/4)
// ============================================================================
function buildSuperMarioOverworld(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Iconic 2-bar intro: E5 E5 - E5 - C5 E5 | G5 - G4 -
  notes.push(
    ...seq(
      [
        ['E5', 0.5, 3], ['E5', 0.5, 3], ['R', 0.5], ['E5', 0.5, 3], ['R', 0.5], ['C5', 0.5, 1], ['E5', 1, 3],
        ['G5', 1, 5], ['R', 1], ['G4', 1, 1], ['R', 1],
      ],
      'right',
      b,
      0.86
    )
  );
  notes.push(
    ...seq(
      [
        ['D3', 0.5], ['D3', 0.5], ['R', 0.5], ['D3', 0.5], ['R', 0.5], ['D3', 0.5], ['D3', 1],
        ['G2', 1], ['R', 1], ['G2', 1], ['R', 1],
      ],
      'left',
      b,
      0.7
    )
  );
  b += 8;

  // Section A (4-bar bouncy theme, played twice)
  const addMarioA = (start: number): number => {
    const rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      // Bar 1: C5 (1.5) G4 (1.5) E4 (1)
      ['C5', 1.5, 4], ['G4', 1.5, 2], ['E4', 1, 1],
      // Bar 2: R (0.5) A4 (1) B4 (1) Bb4 (0.5) A4 (1)
      ['R', 0.5], ['A4', 1, 2], ['B4', 1, 3], ['Bb4', 0.5, 3], ['A4', 1, 2],
      // Bar 3: G4 (0.67) E5 (0.67) G5 (0.66) A5 (1) F5 (0.5) G5 (0.5)
      ['G4', 0.67, 1], ['E5', 0.67, 3], ['G5', 0.66, 4], ['A5', 1, 5], ['F5', 0.5, 3], ['G5', 0.5, 4],
      // Bar 4: R (0.5) E5 (1) C5 (0.5) D5 (0.5) B4 (1.5)
      ['R', 0.5], ['E5', 1, 3], ['C5', 0.5, 1], ['D5', 0.5, 2], ['B4', 1.5, 1],
    ];
    notes.push(...seq(rh, 'right', start, 0.84));

    const lh: Array<[string, string[]]> = [
      ['G2', ['C3', 'E3']],
      ['F2', ['A2', 'C3']],
      ['C3', ['E3', 'G3']],
      ['G2', ['B2', 'D3']],
    ];
    lh.forEach(([bass, chord], idx) => {
      const bar = start + idx * 4;
      notes.push(...chordAt([bass], bar, 0.8, 'left', 0.68));
      notes.push(...chordAt(chord, bar + 1, 0.7, 'left', 0.58));
      notes.push(...chordAt([bass], bar + 2, 0.8, 'left', 0.66));
      notes.push(...chordAt(chord, bar + 3, 0.7, 'left', 0.58));
    });
    return start + 16;
  };

  b = addMarioA(b);
  b = addMarioA(b);

  // Section B (Chromatic ragtime flourish: G5 F#5 F5 D#5 E5 ...) — 8 bars
  const addMarioB = (start: number): number => {
    const rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      ['R', 1], ['G5', 0.5, 5], ['F#5', 0.5, 4], ['F5', 0.5, 3], ['D#5', 1, 2], ['E5', 0.5, 3],
      ['R', 0.5], ['G#4', 0.5, 1], ['A4', 0.5, 2], ['C5', 0.5, 3], ['R', 0.5], ['A4', 0.5, 1], ['C5', 0.5, 2], ['D5', 0.5, 3],
      ['R', 1], ['G5', 0.5, 5], ['F#5', 0.5, 4], ['F5', 0.5, 3], ['D#5', 1, 2], ['E5', 0.5, 3],
      ['R', 0.5], ['C6', 1, 5], ['C6', 0.5, 5], ['C6', 1.5, 5], ['R', 0.5],
      ['R', 1], ['G5', 0.5, 5], ['F#5', 0.5, 4], ['F5', 0.5, 3], ['D#5', 1, 2], ['E5', 0.5, 3],
      ['R', 0.5], ['G#4', 0.5, 1], ['A4', 0.5, 2], ['C5', 0.5, 3], ['R', 0.5], ['A4', 0.5, 1], ['C5', 0.5, 2], ['D5', 0.5, 3],
      ['R', 1], ['Eb5', 1.5, 4], ['D5', 1.5, 3],
      ['C5', 2, 2], ['R', 2],
    ];
    notes.push(...seq(rh, 'right', start, 0.85));

    const lhBars: Array<[string, string[]]> = [
      ['C3', ['E3', 'G3']],
      ['F2', ['A2', 'C3']],
      ['C3', ['E3', 'G3']],
      ['G2', ['B2', 'D3', 'F3']],
      ['C3', ['E3', 'G3']],
      ['F2', ['A2', 'C3']],
      ['Ab2', ['C3', 'Eb3']],
      ['C3', ['E3', 'G3']],
    ];
    lhBars.forEach(([bass, chord], idx) => {
      const bar = start + idx * 4;
      notes.push(...chordAt([bass], bar, 0.8, 'left', 0.7));
      notes.push(...chordAt(chord, bar + 1, 0.7, 'left', 0.58));
      notes.push(...chordAt([bass], bar + 2, 0.8, 'left', 0.68));
      notes.push(...chordAt(chord, bar + 3, 0.7, 'left', 0.58));
    });
    return start + 32;
  };

  b = addMarioB(b);

  // Reprise Section A + Classic Ragtime Ending Stinger
  b = addMarioA(b);
  notes.push(...seq([['C5', 0.5, 1], ['E5', 0.5, 2], ['G5', 0.5, 3], ['C6', 2.5, 5]], 'right', b, 0.9));
  notes.push(...chordAt(['C2', 'G2', 'C3'], b, 1.5, 'left', 0.74));
  notes.push(...chordAt(['C2', 'G2', 'C3', 'E3'], b + 1.5, 2.5, 'left', 0.8));

  return buildCompactSong(
    {
      id: 'vgm-super-mario-overworld',
      title: 'Overworld Theme — Super Mario Bros.',
      composer: 'Koji Kondo (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'video-game',
      bpm: 132,
      timeSignature: [4, 4],
      description:
        'Playful, syncopated C-major ragtime video game classic featuring the iconic opening riff, bouncy stride bass, and chromatic B-section.',
    },
    notes
  );
}

// ============================================================================
// 6. TO ZANARKAND — FINAL FANTASY X (Nobuo Uematsu, E Minor, 3/4)
// ============================================================================
function buildToZanarkand(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Section A: Iconic solo-piano opening motif (E4-G4-B4-E5-F#5-G5 ...) — 8 bars
  const addZanarkandOpening = (start: number, withBass: boolean): number => {
    const rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      // Bar 1 (Em): E4 G4 B4 E5 F#5 G5 (eighth notes) -> F#5 (2) E5 (1) -> D5 (3)
      ['E5', 0.5, 2], ['G5', 0.5, 3], ['B5', 0.5, 5], ['A5', 0.5, 4], ['G5', 0.5, 3], ['F#5', 0.5, 2],
      ['F#5', 2, 3], ['E5', 1, 2],
      ['D5', 0.5, 2], ['F#5', 0.5, 3], ['A5', 0.5, 5], ['G5', 0.5, 4], ['F#5', 0.5, 3], ['E5', 0.5, 2],
      ['E5', 2, 3], ['D5', 1, 2],
      // Bar 5-8: Cmaj7 -> Bm7 -> Am7 -> B7
      ['C5', 0.5, 1], ['E5', 0.5, 2], ['G5', 0.5, 4], ['F#5', 0.5, 3], ['E5', 0.5, 2], ['D5', 0.5, 1],
      ['D5', 2, 3], ['B4', 1, 1],
      ['A4', 1, 1], ['C5', 1, 3], ['E5', 1, 5],
      ['D#5', 2, 4], ['B4', 1, 2],
    ];
    notes.push(...seq(rh, 'right', start, withBass ? 0.8 : 0.72));

    const lhRolls: string[][] = [
      ['E2', 'B2', 'E3', 'G3', 'B3', 'G3'],
      ['E2', 'B2', 'E3', 'G3', 'B3', 'G3'],
      ['D2', 'A2', 'D3', 'F#3', 'A3', 'F#3'],
      ['D2', 'A2', 'D3', 'F#3', 'A3', 'F#3'],
      ['C2', 'G2', 'C3', 'E3', 'G3', 'E3'],
      ['B1', 'F#2', 'B2', 'D3', 'F#3', 'D3'],
      ['A1', 'E2', 'A2', 'C3', 'E3', 'C3'],
      ['B1', 'F#2', 'B2', 'D#3', 'F#3', 'A3'],
    ];
    lhRolls.forEach((roll, idx) => {
      if (withBass) {
        notes.push(...arp(roll, start + idx * 3, 0.5, 'left', 0.58, 1.4));
      } else {
        notes.push(...chordAt([roll[0], roll[1], roll[3]], start + idx * 3, 2.8, 'left', 0.5));
      }
    });
    return start + 24;
  };

  b = addZanarkandOpening(b, false);
  b = addZanarkandOpening(b, true);

  // Section B: Soaring emotional climax (G Major -> D/F# -> Em -> C -> Am -> B7)
  const climaxRh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
    ['G5', 2, 4], ['F#5', 0.5, 3], ['G5', 0.5, 4],
    ['A5', 2, 5], ['D5', 1, 1],
    ['B5', 1.5, 5], ['A5', 0.5, 4], ['G5', 1, 3],
    ['F#5', 2, 2], ['E5', 1, 1],
    ['E5', 1.5, 2], ['F#5', 0.5, 3], ['G5', 1, 4],
    ['A5', 1.5, 5], ['G5', 0.5, 4], ['F#5', 1, 3],
    ['E5', 2, 2], ['D#5', 1, 1],
    ['E5', 3, 2],
  ];
  notes.push(...seq(climaxRh, 'right', b, 0.86));
  const climaxLh: string[][] = [
    ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'],
    ['F#2', 'D3', 'F#3', 'A3', 'D4', 'A3'],
    ['E2', 'B2', 'E3', 'G3', 'B3', 'G3'],
    ['D2', 'A2', 'D3', 'F#3', 'A3', 'F#3'],
    ['C2', 'G2', 'C3', 'E3', 'G3', 'C4'],
    ['A1', 'E2', 'A2', 'C3', 'E3', 'A3'],
    ['B1', 'F#2', 'B2', 'D#3', 'F#3', 'A3'],
    ['E2', 'B2', 'E3', 'G3', 'B3', 'E4'],
  ];
  climaxLh.forEach((roll, idx) => {
    notes.push(...arp(roll, b + idx * 3, 0.5, 'left', 0.66, 1.35));
  });
  b += 24;

  // Quiet bittersweet return & final Em9 resolution
  notes.push(
    ...seq(
      [
        ['E5', 0.5, 2], ['G5', 0.5, 3], ['B5', 0.5, 5], ['A5', 0.5, 4], ['G5', 0.5, 3], ['F#5', 0.5, 2],
        ['E5', 3, 2],
      ],
      'right',
      b,
      0.66
    )
  );
  notes.push(...arp(['E2', 'B2', 'E3', 'G3', 'B3', 'F#4'], b, 0.5, 'left', 0.5, 1.5));
  notes.push(...chordAt(['E2', 'B2', 'E3', 'G3'], b + 3, 3, 'left', 0.48));

  return buildCompactSong(
    {
      id: 'vgm-to-zanarkand',
      title: 'To Zanarkand — Final Fantasy X',
      composer: 'Nobuo Uematsu (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'video-game',
      bpm: 90,
      timeSignature: [3, 4],
      description:
        'Expressive E-minor concert piano elegy featuring crystalline cascading eighth-note motifs, flowing arpeggios, and an emotional climax.',
    },
    notes
  );
}

// ============================================================================
// 7. MEGALOVANIA — UNDERTALE (Toby Fox, D Minor, 4/4)
// ============================================================================
function buildMegalovania(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Signature 1-bar riff with changing root note (D4 -> C4 -> B3 -> Bb3)
  const addRiffBar = (rootNote: string, start: number, lhBass: string[] | null, vel = 0.84): void => {
    notes.push(
      ...seq(
        [
          [rootNote, 0.25, 1], [rootNote, 0.25, 1], ['D5', 0.5, 5], ['A4', 0.75, 3],
          ['G#4', 0.5, 3], ['G4', 0.5, 2], ['F4', 0.5, 1], ['D4', 0.25, 1], ['F4', 0.25, 2], ['G4', 0.25, 3],
        ],
        'right',
        start,
        vel
      )
    );
    if (lhBass) {
      notes.push(...chordAt(lhBass, start, 0.75, 'left', 0.74));
      notes.push(...chordAt(lhBass, start + 1.5, 0.5, 'left', 0.68));
      notes.push(...chordAt(lhBass, start + 2.5, 0.75, 'left', 0.74));
      notes.push(...chordAt(lhBass, start + 3.5, 0.45, 'left', 0.7));
    }
  };

  const riffRoots: Array<{ rhRoot: string; lh: string[] }> = [
    { rhRoot: 'D4', lh: ['D2', 'A2', 'D3'] },
    { rhRoot: 'C4', lh: ['C2', 'G2', 'C3'] },
    { rhRoot: 'B3', lh: ['B1', 'F#2', 'B2'] },
    { rhRoot: 'Bb3', lh: ['Bb1', 'F2', 'Bb2'] },
  ];

  // Cycle 1: Solo riff intro + light bass roots
  riffRoots.forEach((r) => {
    addRiffBar(r.rhRoot, b, [r.lh[2]], 0.8);
    b += 4;
  });

  // Cycle 2: Full-power driving bass octaves
  riffRoots.forEach((r) => {
    addRiffBar(r.rhRoot, b, r.lh, 0.88);
    b += 4;
  });

  // Section B: High-energy boss lead melody over Dm - Bb - C - Dm power chords (8 bars)
  const bossRh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
    ['F5', 0.5, 3], ['F5', 0.5, 3], ['F5', 0.5, 3], ['F5', 0.5, 3], ['D5', 0.5, 1], ['D5', 1.5, 1],
    ['F5', 0.5, 3], ['F5', 0.5, 3], ['F5', 0.5, 3], ['G5', 0.5, 4], ['G#5', 0.5, 5], ['G5', 0.5, 4], ['F5', 0.5, 3], ['D5', 0.5, 1],
    ['F5', 0.5, 3], ['G5', 0.5, 4], ['A5', 1, 5], ['G5', 0.5, 4], ['F5', 0.5, 3], ['E5', 1, 2],
    ['D5', 1, 1], ['A4', 1, 1], ['D5', 1, 2], ['F5', 1, 3],
    ['A5', 0.75, 5], ['G5', 0.75, 4], ['F5', 0.5, 3], ['E5', 0.5, 2], ['F5', 0.5, 3], ['G5', 1, 4],
    ['F5', 0.75, 3], ['E5', 0.75, 2], ['D5', 0.5, 1], ['C5', 0.5, 1], ['D5', 0.5, 2], ['E5', 1, 3],
    ['F5', 1, 3], ['G5', 1, 4], ['A5', 1, 5], ['Bb5', 1, 5],
    ['A5', 2, 5], ['G5', 1, 4], ['E5', 1, 2],
  ];
  notes.push(...seq(bossRh, 'right', b, 0.88));

  const bossLh: string[][] = [
    ['D2', 'A2', 'D3'],
    ['Bb1', 'F2', 'Bb2'],
    ['C2', 'G2', 'C3'],
    ['A1', 'E2', 'A2'],
    ['D2', 'A2', 'D3'],
    ['Bb1', 'F2', 'Bb2'],
    ['G1', 'D2', 'G2'],
    ['A1', 'E2', 'A2'],
  ];
  bossLh.forEach((ch, idx) => {
    const bar = b + idx * 4;
    for (let step = 0; step < 4; step++) {
      notes.push(...chordAt(ch, bar + step, 0.85, 'left', step % 2 === 0 ? 0.76 : 0.66));
    }
  });
  b += 32;

  // Final Reprise of the Iconic Riff + Punchy Dm Power Finish
  riffRoots.forEach((r) => {
    addRiffBar(r.rhRoot, b, r.lh, 0.9);
    b += 4;
  });
  notes.push(...chordAt(['D2', 'A2', 'D3'], b, 2, 'left', 0.86));
  notes.push(...chordAt(['D4', 'F4', 'A4', 'D5'], b, 2, 'right', 0.92));

  return buildCompactSong(
    {
      id: 'vgm-megalovania',
      title: 'Megalovania — Undertale',
      composer: 'Toby Fox (Arr. PianoRain)',
      difficulty: 'advanced',
      genre: 'video-game',
      bpm: 120,
      timeSignature: [4, 4],
      description:
        'High-energy D-minor boss anthem driven by the signature chromatic descending-bass riff, syncopated rhythms, and soaring lead.',
    },
    notes
  );
}

// ============================================================================
// 8. DEARLY BELOVED — KINGDOM HEARTS (Yoko Shimomura, C Major / A Minor, 4/4)
// ============================================================================
function buildDearlyBeloved(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Signature sparkling high piano ostinato pattern (4 bars: C -> G/B -> Am -> Em/G)
  const addOstinatoCycle = (start: number, withDuet: boolean, vel: number): number => {
    const rhOstinato: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
      // Bar 1 (Fmaj7): C5 B4 G4 D5 | C5 B4 G4 E5
      ['C5', 0.5, 2], ['B4', 0.5, 1], ['G4', 0.5, 1], ['D5', 0.5, 4],
      ['C5', 0.5, 2], ['B4', 0.5, 1], ['G4', 0.5, 1], ['E5', 0.5, 5],
      // Bar 2 (Em7): C5 B4 G4 D5 | C5 B4 G4 A4
      ['C5', 0.5, 2], ['B4', 0.5, 1], ['G4', 0.5, 1], ['D5', 0.5, 4],
      ['C5', 0.5, 2], ['B4', 0.5, 1], ['G4', 0.5, 1], ['A4', 0.5, 2],
      // Bar 3 (Dm7): C5 B4 G4 D5 | C5 B4 G4 E5
      ['C5', 0.5, 2], ['B4', 0.5, 1], ['G4', 0.5, 1], ['D5', 0.5, 4],
      ['C5', 0.5, 2], ['B4', 0.5, 1], ['G4', 0.5, 1], ['E5', 0.5, 5],
      // Bar 4 (G): G5 F5 E5 D5 | C5 B4 G4 A4
      ['G5', 0.5, 5], ['F5', 0.5, 4], ['E5', 0.5, 3], ['D5', 0.5, 2],
      ['C5', 0.5, 1], ['B4', 0.5, 1], ['G4', 0.5, 1], ['A4', 0.5, 2],
    ];
    notes.push(...seq(rhOstinato, 'right', start, vel));

    const lhProg: string[][] = [
      ['F2', 'C3', 'F3', 'A3'],
      ['E2', 'B2', 'E3', 'G3'],
      ['D2', 'A2', 'D3', 'F3'],
      ['G2', 'D3', 'G3', 'B3'],
    ];
    lhProg.forEach((roll, idx) => {
      notes.push(...arp(roll, start + idx * 4, 1, 'left', withDuet ? 0.62 : 0.54, 1.7));
    });

    if (withDuet) {
      // Singing upper melody soaring above the ostinato
      notes.push(
        ...seq(
          [
            ['E5', 2, 5], ['D5', 2, 4],
            ['C5', 2, 3], ['B4', 2, 2],
            ['A4', 2, 1], ['C5', 2, 3],
            ['D5', 3, 4], ['E5', 1, 5],
          ],
          'right',
          start,
          vel + 0.08
        )
      );
    }

    return start + 16;
  };

  // Cycle 1: Pure shimmering title-screen ostinato
  b = addOstinatoCycle(b, false, 0.72);

  // Cycle 2: Warm lyrical upper melody joins in
  b = addOstinatoCycle(b, true, 0.76);

  // Emotional Bridge (Am7 -> Em7 -> Fmaj7 -> G -> Cmaj7) — 4 bars
  const bridgeRh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]> = [
    ['A5', 1.5, 5], ['G5', 0.5, 4], ['E5', 1, 2], ['D5', 1, 1],
    ['G5', 1.5, 4], ['E5', 0.5, 3], ['D5', 1, 2], ['C5', 1, 1],
    ['F5', 1.5, 4], ['E5', 0.5, 3], ['C5', 1, 1], ['D5', 1, 2],
    ['E5', 2, 3], ['D5', 2, 2],
  ];
  notes.push(...seq(bridgeRh, 'right', b, 0.84));
  const bridgeLh: string[][] = [
    ['A2', 'E3', 'A3', 'C4'],
    ['E2', 'B2', 'E3', 'G3'],
    ['F2', 'C3', 'F3', 'A3'],
    ['G2', 'D3', 'G3', 'B3'],
  ];
  bridgeLh.forEach((roll, idx) => {
    notes.push(...arp(roll, b + idx * 4, 1, 'left', 0.64, 1.6));
  });
  b += 16;

  // Cycle 3: Gentle return + sparkling Cmaj9 ending
  b = addOstinatoCycle(b, false, 0.68);
  notes.push(...chordAt(['C2', 'G2', 'C3', 'E3'], b, 4, 'left', 0.5));
  notes.push(...chordAt(['G4', 'B4', 'D5', 'E5'], b, 4, 'right', 0.58));

  return buildCompactSong(
    {
      id: 'vgm-dearly-beloved',
      title: 'Dearly Beloved — Kingdom Hearts',
      composer: 'Yoko Shimomura (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'video-game',
      bpm: 84,
      timeSignature: [4, 4],
      description:
        'Dreamy, crystalline piano theme anchored by a shimmering eighth-note ostinato over warm descending major-7th harmonies.',
    },
    notes
  );
}

export const VIDEO_GAME_PIANO_SONGS: SongData[] = [
  buildZeldasLullaby(),
  buildSongOfStorms(),
  buildZeldaOverworld(),
  buildMinecraftSweden(),
  buildSuperMarioOverworld(),
  buildToZanarkand(),
  buildMegalovania(),
  buildDearlyBeloved(),
];
