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

function arpeggioPattern(
  notes: string[],
  startBeat: number,
  stepBeats: number,
  hand: 'left' | 'right',
  vel = 0.64,
  sustainFactor = 1.15
): CompactNote[] {
  return notes.map((note, idx) => ({
    note,
    beat: startBeat + idx * stepBeats,
    len: stepBeats * sustainFactor,
    hand,
    vel: idx === 0 ? Math.min(0.95, vel + 0.08) : vel,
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
// 1. INTERSTELLAR — CORNFIELD CHASE / MAIN THEME (Hans Zimmer, A Minor, 3/4)
// ============================================================================
function buildInterstellar(): SongData {
  const notes: CompactNote[] = [];
  // 4-bar harmonic cycle in 3/4 (12 beats per cycle): Fmaj7 -> G -> Am -> G/B (or Em7)
  // Signature oscillating high E5 pedal motif with rising inner voice A4 -> B4 -> C5 -> D5
  const oscBar = (
    lowNote: string,
    pedalNote: string,
    startBeat: number,
    vel = 0.74
  ): CompactNote[] => {
    const out: CompactNote[] = [];
    for (let i = 0; i < 6; i++) {
      const n = i % 2 === 0 ? lowNote : pedalNote;
      const finger: 1 | 5 = i % 2 === 0 ? 1 : 5;
      out.push({
        note: n,
        beat: startBeat + i * 0.5,
        len: 0.48,
        hand: 'right',
        finger,
        vel: i % 2 === 0 ? vel : vel - 0.08,
      });
    }
    return out;
  };

  let b = 0;

  // Section A (Bars 1-8): Delicate crystalline intro — pure oscillating motif + sparse bass roots
  const introCycle = [
    { rh: 'A4', bass: ['F2', 'F3'] },
    { rh: 'B4', bass: ['G2', 'G3'] },
    { rh: 'C5', bass: ['A2', 'A3'] },
    { rh: 'B4', bass: ['G2', 'G3'] },
  ];
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of introCycle) {
      notes.push(...oscBar(bar.rh, 'E5', b, rep === 0 ? 0.66 : 0.74));
      notes.push(...chordAt(rep === 0 ? [bar.bass[1]] : bar.bass, b, 2.9, 'left', 0.55));
      b += 3;
    }
  }

  // Section B (Bars 9-16): Rolling left-hand arpeggios + rising melodic apex (A4 -> B4 -> C5 -> D5)
  const buildCycle = [
    { rh: 'A4', lh: ['F2', 'C3', 'F3', 'A3', 'C4', 'A3'] },
    { rh: 'B4', lh: ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'] },
    { rh: 'C5', lh: ['A2', 'E3', 'A3', 'C4', 'E4', 'C4'] },
    { rh: 'D5', lh: ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'] },
  ];
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of buildCycle) {
      notes.push(...oscBar(bar.rh, 'E5', b, 0.78 + rep * 0.05));
      notes.push(...arpeggioPattern(bar.lh, b, 0.5, 'left', 0.62 + rep * 0.05, 1.3));
      b += 3;
    }
  }

  // Section C (Bars 17-24): Soaring emotional climax — octave melody + full pulsing organ-like piano chords
  const climaxBars: Array<{ rhTop: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>; lh: string[]; bass: string }> = [
    { rhTop: [['A5', 1.5, 5], ['E5', 0.5, 2], ['A5', 1, 5]], lh: ['F2', 'C3', 'F3', 'A3', 'C4', 'F4'], bass: 'F2' },
    { rhTop: [['B5', 1.5, 5], ['E5', 0.5, 2], ['B5', 1, 5]], lh: ['G2', 'D3', 'G3', 'B3', 'D4', 'G4'], bass: 'G2' },
    { rhTop: [['C6', 1.5, 5], ['E5', 0.5, 1], ['C6', 1, 5]], lh: ['A2', 'E3', 'A3', 'C4', 'E4', 'A4'], bass: 'A2' },
    { rhTop: [['D6', 1, 5], ['C6', 1, 4], ['B5', 1, 3]], lh: ['G2', 'D3', 'G3', 'B3', 'D4', 'G4'], bass: 'G2' },
  ];
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of climaxBars) {
      notes.push(...seq(bar.rhTop, 'right', b, 0.9));
      // Inner harmonic pulse on beats 1, 2, 3
      notes.push(...chordAt(['E5'], b + 0.5, 0.45, 'right', 0.68));
      notes.push(...chordAt(['E5'], b + 2.5, 0.45, 'right', 0.68));
      notes.push(...arpeggioPattern(bar.lh, b, 0.5, 'left', 0.74, 1.35));
      b += 3;
    }
  }

  // Section D (Bars 25-29): Quiet cosmic fadeout returning to A minor stillness
  const outroCycle = [
    { rh: 'A4', bass: ['F2', 'C3', 'A3'] },
    { rh: 'B4', bass: ['G2', 'D3', 'B3'] },
    { rh: 'C5', bass: ['A2', 'E3', 'C4'] },
    { rh: 'B4', bass: ['E2', 'B2', 'G3'] },
  ];
  for (const bar of outroCycle) {
    notes.push(...oscBar(bar.rh, 'E5', b, 0.62));
    notes.push(...chordAt(bar.bass, b, 2.9, 'left', 0.52));
    b += 3;
  }
  notes.push(...chordAt(['A4', 'C5', 'E5'], b, 4, 'right', 0.58));
  notes.push(...chordAt(['A2', 'E3', 'A3'], b, 4, 'left', 0.52));

  return buildCompactSong(
    {
      id: 'cinematic-interstellar',
      title: 'Interstellar — Cornfield Chase (Main Theme)',
      composer: 'Hans Zimmer (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'cinematic',
      bpm: 96,
      timeSignature: [3, 4],
      description:
        'Iconic 3/4 A-minor oscillating E5 pedal motif building from crystalline minimalism into rolling arpeggios and a soaring octave climax.',
    },
    notes
  );
}

// ============================================================================
// 2. RIVER FLOWS IN YOU (Yiruma, A Major / F# Minor, 4/4)
// ============================================================================
function buildRiverFlowsInYou(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Classic F#m -> D -> A -> E rolling 8th-note left hand
  const lhBar = (root: string, fifth: string, oct: string, start: number, vel = 0.58): CompactNote[] =>
    arpeggioPattern([root, fifth, oct, fifth], start, 0.5, 'left', vel, 1.5);

  const lhHalfBar = (root: string, fifth: string, oct: string, start: number, vel = 0.58): CompactNote[] => [
    ...arpeggioPattern([root, fifth, oct], start, 0.5, 'left', vel, 1.6),
    { note: fifth, beat: start + 1.5, len: 0.5, hand: 'left', vel: vel - 0.06 },
  ];

  // Section A (Bars 1-8): Iconic opening motif (A5-G#5-A5-G#5-A5-E5-A5-D5)
  for (let rep = 0; rep < 2; rep++) {
    // Bar 1 (F#m -> D): beats 0..4
    notes.push(...lhBar('F#2', 'C#3', 'F#3', b, 0.56));
    notes.push(...lhBar('D2', 'A2', 'D3', b + 2, 0.56));
    notes.push(
      ...seq(
        [
          ['A5', 0.5, 5],
          ['G#5', 0.5, 4],
          ['A5', 0.5, 5],
          ['G#5', 0.5, 4],
          ['A5', 0.5, 5],
          ['E5', 0.5, 2],
          ['A5', 0.5, 5],
          ['D5', 0.5, 1],
        ],
        'right',
        b,
        0.78
      )
    );
    b += 4;

    // Bar 2 (A -> E): C#5 hold + gentle pickup A4-B4-C#5
    notes.push(...lhBar('A2', 'E3', 'A3', b, 0.56));
    notes.push(...lhBar('E2', 'B2', 'E3', b + 2, 0.56));
    notes.push(
      ...seq(
        [
          ['C#5', 1.5, 3],
          ['A4', 0.5, 1],
          ['B4', 0.5, 2],
          ['C#5', 0.5, 3],
          ['D5', 0.5, 4],
          ['E5', 0.5, 5],
        ],
        'right',
        b,
        0.74
      )
    );
    b += 4;

    // Bar 3 (F#m -> D): Second statement with tender rise
    notes.push(...lhBar('F#2', 'C#3', 'F#3', b, 0.58));
    notes.push(...lhBar('D2', 'A2', 'D3', b + 2, 0.58));
    notes.push(
      ...seq(
        [
          ['A5', 0.5, 5],
          ['G#5', 0.5, 4],
          ['A5', 0.5, 5],
          ['G#5', 0.5, 4],
          ['A5', 0.5, 5],
          ['E5', 0.5, 2],
          ['A5', 0.5, 5],
          ['D5', 0.5, 1],
        ],
        'right',
        b,
        0.8
      )
    );
    b += 4;

    // Bar 4 (A -> E): Warm cadence
    notes.push(...lhBar('A2', 'E3', 'A3', b, 0.56));
    notes.push(...lhBar('E2', 'B2', 'E3', b + 2, 0.56));
    notes.push(
      ...seq(
        [
          ['C#5', 1.5, 3],
          ['B4', 0.5, 2],
          ['A4', 1, 1],
          ['G#4', 1, 2],
        ],
        'right',
        b,
        0.74
      )
    );
    b += 4;
  }

  // Section B (Bars 9-16): Flowing cascade section — expressive melodic climb
  for (let rep = 0; rep < 2; rep++) {
    notes.push(...lhHalfBar('F#2', 'C#3', 'F#3', b, 0.62));
    notes.push(...lhHalfBar('D2', 'A2', 'D3', b + 2, 0.62));
    notes.push(
      ...seq(
        [
          ['A4', 0.5, 1],
          ['B4', 0.5, 2],
          ['C#5', 0.5, 3],
          ['A5', 0.5, 5],
          ['G#5', 0.5, 4],
          ['F#5', 0.5, 3],
          ['E5', 0.5, 2],
          ['D5', 0.5, 1],
        ],
        'right',
        b,
        0.82
      )
    );
    b += 4;

    notes.push(...lhHalfBar('A2', 'E3', 'A3', b, 0.62));
    notes.push(...lhHalfBar('E2', 'B2', 'E3', b + 2, 0.62));
    notes.push(
      ...seq(
        [
          ['C#5', 0.5, 2],
          ['E5', 0.5, 3],
          ['A5', 0.5, 5],
          ['E5', 0.5, 3],
          ['B5', 0.5, 5],
          ['G#5', 0.5, 4],
          ['E5', 0.5, 2],
          ['B4', 0.5, 1],
        ],
        'right',
        b,
        0.84
      )
    );
    b += 4;

    notes.push(...lhHalfBar('F#2', 'C#3', 'F#3', b, 0.64));
    notes.push(...lhHalfBar('D2', 'A2', 'D3', b + 2, 0.64));
    notes.push(
      ...seq(
        [
          ['A5', 0.25, 5],
          ['B5', 0.25, 5],
          ['A5', 0.25, 4],
          ['G#5', 0.25, 3],
          ['A5', 0.5, 4],
          ['E5', 0.5, 2],
          ['F#5', 0.5, 3],
          ['G#5', 0.5, 4],
          ['A5', 0.5, 5],
          ['D5', 0.5, 1],
        ],
        'right',
        b,
        0.85
      )
    );
    b += 4;

    notes.push(...lhHalfBar('A2', 'E3', 'A3', b, 0.6));
    notes.push(...lhHalfBar('E2', 'B2', 'E3', b + 2, 0.6));
    notes.push(
      ...seq(
        [
          ['C#5', 1, 3],
          ['E5', 0.5, 5],
          ['D5', 0.5, 4],
          ['C#5', 0.5, 3],
          ['B4', 0.5, 2],
          ['A4', 1, 1],
        ],
        'right',
        b,
        0.78
      )
    );
    b += 4;
  }

  // Final serene resolution (A major)
  notes.push(...arpeggioPattern(['A2', 'E3', 'A3', 'C#4'], b, 0.5, 'left', 0.54, 2.2));
  notes.push(...chordAt(['A4', 'C#5', 'E5', 'A5'], b + 1.5, 2.5, 'right', 0.68));

  return buildCompactSong(
    {
      id: 'cinematic-river-flows-in-you',
      title: 'River Flows in You (Full Piano Arrangement)',
      composer: 'Yiruma (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'cinematic',
      bpm: 72,
      timeSignature: [4, 4],
      description:
        'Beloved A-major romantic solo piano piece featuring the signature A5–G#5 motif, lush F#m–D–A–E rolling bass arpeggios, and flowing cascade variation.',
    },
    notes
  );
}

// ============================================================================
// 3. NUVOLE BIANCHE (Ludovico Einaudi, F Minor / Ab Major, 4/4)
// ============================================================================
function buildNuvoleBianche(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Authentic Fm -> Db -> Ab -> Eb left-hand rolling 8th-note patterns
  const lhFm = (s: number, v = 0.58) => arpeggioPattern(['F2', 'C3', 'F3', 'Ab3', 'C4', 'Ab3', 'F3', 'C3'], s, 0.5, 'left', v, 1.3);
  const lhDb = (s: number, v = 0.58) => arpeggioPattern(['Db2', 'Ab2', 'Db3', 'F3', 'Ab3', 'F3', 'Db3', 'Ab2'], s, 0.5, 'left', v, 1.3);
  const lhAb = (s: number, v = 0.58) => arpeggioPattern(['Ab2', 'Eb3', 'Ab3', 'C4', 'Eb4', 'C4', 'Ab3', 'Eb3'], s, 0.5, 'left', v, 1.3);
  const lhEb = (s: number, v = 0.58) => arpeggioPattern(['Eb2', 'Bb2', 'Eb3', 'G3', 'Bb3', 'G3', 'Eb3', 'Bb2'], s, 0.5, 'left', v, 1.3);

  // Section A (Bars 1-8): Gentle cloud-like main theme
  for (let rep = 0; rep < 2; rep++) {
    notes.push(...lhFm(b, 0.56));
    notes.push(
      ...seq(
        [
          ['C5', 1.5, 3],
          ['Db5', 0.5, 4],
          ['C5', 1, 3],
          ['Bb4', 1, 2],
        ],
        'right',
        b,
        0.74
      )
    );
    b += 4;

    notes.push(...lhDb(b, 0.56));
    notes.push(
      ...seq(
        [
          ['Ab4', 2, 1],
          ['Bb4', 1, 2],
          ['C5', 1, 3],
        ],
        'right',
        b,
        0.74
      )
    );
    b += 4;

    notes.push(...lhAb(b, 0.56));
    notes.push(
      ...seq(
        [
          ['Eb5', 1.5, 5],
          ['F5', 0.5, 5],
          ['Eb5', 1, 4],
          ['Db5', 1, 3],
        ],
        'right',
        b,
        0.78
      )
    );
    b += 4;

    notes.push(...lhEb(b, 0.56));
    notes.push(
      ...seq(
        [
          ['C5', 1.5, 3],
          ['Bb4', 0.5, 2],
          ['G4', 2, 1],
        ],
        'right',
        b,
        0.72
      )
    );
    b += 4;
  }

  // Section B (Bars 9-16): Emotional soaring lift (octave reach + shimmering rhythm)
  for (let rep = 0; rep < 2; rep++) {
    notes.push(...lhFm(b, 0.64));
    notes.push(
      ...seq(
        [
          ['F5', 0.5, 4],
          ['Eb5', 0.5, 3],
          ['F5', 0.5, 4],
          ['Ab5', 0.5, 5],
          ['G5', 1, 4],
          ['F5', 0.5, 3],
          ['Eb5', 0.5, 2],
        ],
        'right',
        b,
        0.84
      )
    );
    b += 4;

    notes.push(...lhDb(b, 0.64));
    notes.push(
      ...seq(
        [
          ['F5', 1.5, 4],
          ['Eb5', 0.5, 3],
          ['Db5', 1, 2],
          ['C5', 1, 1],
        ],
        'right',
        b,
        0.82
      )
    );
    b += 4;

    notes.push(...lhAb(b, 0.64));
    notes.push(
      ...seq(
        [
          ['Eb5', 0.5, 3],
          ['F5', 0.5, 4],
          ['Ab5', 1, 5],
          ['G5', 0.5, 4],
          ['F5', 0.5, 3],
          ['Eb5', 1, 2],
        ],
        'right',
        b,
        0.86
      )
    );
    b += 4;

    notes.push(...lhEb(b, 0.62));
    notes.push(
      ...seq(
        [
          ['Db5', 0.5, 3],
          ['C5', 0.5, 2],
          ['Bb4', 1.5, 1],
          ['Ab4', 0.5, 1],
          ['G4', 1, 2],
        ],
        'right',
        b,
        0.78
      )
    );
    b += 4;
  }

  // Final hushed Fm cadence
  notes.push(...chordAt(['F2', 'C3', 'F3'], b, 4, 'left', 0.52));
  notes.push(...chordAt(['Ab4', 'C5', 'F5'], b, 4, 'right', 0.62));

  return buildCompactSong(
    {
      id: 'cinematic-nuvole-bianche',
      title: 'Nuvole Bianche (Full Solo Arrangement)',
      composer: 'Ludovico Einaudi (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'cinematic',
      bpm: 68,
      timeSignature: [4, 4],
      description:
        'Dreamy F-minor modern classical favorite with sweeping Fm–Db–Ab–Eb left-hand arpeggios and a deeply expressive singing melody.',
    },
    notes
  );
}

// ============================================================================
// 4. COMPTINE D'UN AUTRE ÉTÉ — AMÉLIE (Yann Tiersen, E Minor, 4/4)
// ============================================================================
function buildAmelieComptine(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Signature hypnotic left hand: Em -> G -> Bm -> D
  const lhEm = (s: number, v = 0.6) => arpeggioPattern(['E3', 'G3', 'B3', 'G3', 'E3', 'G3', 'B3', 'G3'], s, 0.5, 'left', v, 1.15);
  const lhG  = (s: number, v = 0.6) => arpeggioPattern(['D3', 'G3', 'B3', 'G3', 'D3', 'G3', 'B3', 'G3'], s, 0.5, 'left', v, 1.15);
  const lhBm = (s: number, v = 0.6) => arpeggioPattern(['D3', 'F#3', 'B3', 'F#3', 'D3', 'F#3', 'B3', 'F#3'], s, 0.5, 'left', v, 1.15);
  const lhD  = (s: number, v = 0.6) => arpeggioPattern(['D3', 'F#3', 'A3', 'F#3', 'D3', 'F#3', 'A3', 'F#3'], s, 0.5, 'left', v, 1.15);

  // Section A (Bars 1-8): Delicate Parisian melody
  for (let rep = 0; rep < 2; rep++) {
    notes.push(...lhEm(b, 0.58));
    notes.push(
      ...seq(
        [
          ['B4', 1.5, 2],
          ['C5', 0.5, 3],
          ['B4', 1, 2],
          ['G4', 1, 1],
        ],
        'right',
        b,
        0.78
      )
    );
    b += 4;

    notes.push(...lhG(b, 0.58));
    notes.push(
      ...seq(
        [
          ['D5', 1.5, 4],
          ['E5', 0.5, 5],
          ['D5', 1, 4],
          ['B4', 1, 2],
        ],
        'right',
        b,
        0.8
      )
    );
    b += 4;

    notes.push(...lhBm(b, 0.58));
    notes.push(
      ...seq(
        [
          ['F#5', 1.5, 5],
          ['E5', 0.5, 4],
          ['D5', 1, 3],
          ['B4', 1, 1],
        ],
        'right',
        b,
        0.8
      )
    );
    b += 4;

    notes.push(...lhD(b, 0.58));
    notes.push(
      ...seq(
        [
          ['A4', 2, 1],
          ['B4', 1, 2],
          ['A4', 1, 1],
        ],
        'right',
        b,
        0.74
      )
    );
    b += 4;
  }

  // Section B (Bars 9-16): Sparkling upper-register music-box variation
  for (let rep = 0; rep < 2; rep++) {
    notes.push(...lhEm(b, 0.62));
    notes.push(
      ...seq(
        [
          ['E5', 0.5, 2],
          ['G5', 0.5, 3],
          ['B5', 0.5, 5],
          ['G5', 0.5, 3],
          ['E5', 0.5, 2],
          ['B5', 0.5, 5],
          ['G5', 0.5, 3],
          ['E5', 0.5, 2],
        ],
        'right',
        b,
        0.82
      )
    );
    b += 4;

    notes.push(...lhG(b, 0.62));
    notes.push(
      ...seq(
        [
          ['D5', 0.5, 1],
          ['G5', 0.5, 3],
          ['B5', 0.5, 5],
          ['G5', 0.5, 3],
          ['D5', 0.5, 1],
          ['B5', 0.5, 5],
          ['G5', 0.5, 3],
          ['D5', 0.5, 1],
        ],
        'right',
        b,
        0.84
      )
    );
    b += 4;

    notes.push(...lhBm(b, 0.62));
    notes.push(
      ...seq(
        [
          ['F#5', 0.5, 2],
          ['B5', 0.5, 5],
          ['F#5', 0.5, 2],
          ['D5', 0.5, 1],
          ['F#5', 0.5, 2],
          ['B5', 0.5, 5],
          ['A5', 0.5, 4],
          ['F#5', 0.5, 2],
        ],
        'right',
        b,
        0.84
      )
    );
    b += 4;

    notes.push(...lhD(b, 0.6));
    notes.push(
      ...seq(
        [
          ['F#5', 0.5, 3],
          ['A5', 0.5, 5],
          ['F#5', 0.5, 3],
          ['D5', 0.5, 1],
          ['E5', 1, 2],
          ['D5', 1, 1],
        ],
        'right',
        b,
        0.8
      )
    );
    b += 4;
  }

  // Tender Em resolution
  notes.push(...chordAt(['E3', 'G3', 'B3'], b, 4, 'left', 0.55));
  notes.push(...chordAt(['E5', 'G5', 'B5'], b, 4, 'right', 0.68));

  return buildCompactSong(
    {
      id: 'cinematic-amelie-comptine',
      title: "Comptine d'un autre été (Amélie)",
      composer: 'Yann Tiersen (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'cinematic',
      bpm: 100,
      timeSignature: [4, 4],
      description:
        'Iconic Parisian E-minor film theme combining the hypnotic Em–G–Bm–D left-hand rocking pattern with its sparkling high music-box variation.',
    },
    notes
  );
}

// ============================================================================
// 5. MERRY-GO-ROUND OF LIFE — HOWL'S MOVING CASTLE (Joe Hisaishi, G Minor, 3/4)
// ============================================================================
function buildHowlsMovingCastle(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Section A (Bars 1-16): Classic sweeping G minor waltz
  const waltzA: Array<{
    lh: CompactNote[];
    rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>;
  }> = [
    { lh: waltzBar('G2', ['Bb3', 'D4'], 0), rh: [['D4', 1, 1], ['G4', 1, 2], ['Bb4', 1, 3]] },
    { lh: waltzBar('G2', ['Bb3', 'D4'], 0), rh: [['D5', 2, 5], ['C5', 1, 4]] },
    { lh: waltzBar('C3', ['Eb3', 'G3'], 0), rh: [['Bb4', 1, 3], ['A4', 1, 2], ['Bb4', 1, 3]] },
    { lh: waltzBar('C3', ['Eb3', 'G3'], 0), rh: [['G4', 3, 1]] },
    { lh: waltzBar('D2', ['F#3', 'C4'], 0), rh: [['D4', 1, 1], ['A4', 1, 2], ['C5', 1, 4]] },
    { lh: waltzBar('D2', ['F#3', 'C4'], 0), rh: [['Eb5', 2, 5], ['D5', 1, 4]] },
    { lh: waltzBar('G2', ['Bb3', 'D4'], 0), rh: [['C5', 1, 3], ['Bb4', 1, 2], ['A4', 1, 1]] },
    { lh: waltzBar('G2', ['Bb3', 'D4'], 0), rh: [['Bb4', 3, 2]] },
    { lh: waltzBar('Eb2', ['G3', 'Bb3'], 0), rh: [['G4', 1, 1], ['Bb4', 1, 2], ['Eb5', 1, 4]] },
    { lh: waltzBar('F2', ['A3', 'C4'], 0), rh: [['G5', 2, 5], ['F5', 1, 4]] },
    { lh: waltzBar('Bb2', ['D3', 'F3'], 0), rh: [['Eb5', 1, 3], ['D5', 1, 2], ['C5', 1, 1]] },
    { lh: waltzBar('G2', ['Bb3', 'D4'], 0), rh: [['D5', 3, 3]] },
    { lh: waltzBar('C3', ['Eb3', 'G3'], 0), rh: [['C5', 1, 3], ['Bb4', 1, 2], ['A4', 1, 1]] },
    { lh: waltzBar('D2', ['F#3', 'C4'], 0), rh: [['Bb4', 1, 2], ['A4', 1, 1], ['F#4', 1, 2]] },
    { lh: waltzBar('G2', ['Bb3', 'D4'], 0), rh: [['G4', 3, 1]] },
    { lh: waltzBar('D2', ['F#3', 'A3'], 0), rh: [['R', 2], ['D4', 1, 1]] },
  ];

  // Play full 16-bar waltz twice (second time an octave richer & brighter)
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of waltzA) {
      // Shift LH startBeat by b
      for (const n of bar.lh) {
        notes.push({ ...n, beat: n.beat + b, vel: (n.vel ?? 0.6) + rep * 0.05 });
      }
      notes.push(...seq(bar.rh, 'right', b, 0.78 + rep * 0.08));
      b += 3;
    }
  }

  // Final romantic G minor cadence
  notes.push(...chordAt(['G2', 'D3', 'G3'], b, 3, 'left', 0.6));
  notes.push(...chordAt(['G4', 'Bb4', 'D5', 'G5'], b, 3, 'right', 0.76));

  return buildCompactSong(
    {
      id: 'cinematic-howls-moving-castle',
      title: "Merry-Go-Round of Life (Howl's Moving Castle)",
      composer: 'Joe Hisaishi (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'cinematic',
      bpm: 132,
      timeSignature: [3, 4],
      description:
        'Whimsical, sweeping Studio Ghibli G-minor waltz with classic oom-pah-pah left-hand leaps and soaring romantic right-hand phrasing.',
    },
    notes
  );
}

// ============================================================================
// 6. EXPERIENCE (Ludovico Einaudi, F# Minor / A Major, 4/4)
// ============================================================================
function buildExperience(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Driving 4-bar chord cycle: D -> A -> E -> F#m
  const cycle = [
    { lh: ['D2', 'A2', 'D3', 'F#3'], rhPulse: ['A4', 'D5', 'F#5'], lead: ['F#5', 'E5', 'D5', 'F#5'] },
    { lh: ['A2', 'E3', 'A3', 'C#4'], rhPulse: ['A4', 'C#5', 'E5'], lead: ['E5', 'C#5', 'A4', 'E5'] },
    { lh: ['E2', 'B2', 'E3', 'G#3'], rhPulse: ['G#4', 'B4', 'E5'], lead: ['E5', 'D5', 'C#5', 'B4'] },
    { lh: ['F#2', 'C#3', 'F#3', 'A3'], rhPulse: ['A4', 'C#5', 'F#5'], lead: ['C#5', 'A4', 'F#4', 'C#5'] },
  ];

  // Phase 1 (Bars 1-8): Minimalist insistent 8th-note ostinato
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of cycle) {
      notes.push(...arpeggioPattern([...bar.lh, ...bar.lh], b, 0.5, 'left', 0.58 + rep * 0.05, 1.15));
      for (let i = 0; i < 8; i++) {
        const pitch = bar.rhPulse[i % bar.rhPulse.length];
        notes.push({
          note: pitch,
          beat: b + i * 0.5,
          len: 0.45,
          hand: 'right',
          finger: ((i % 3) + 1) as 1 | 2 | 3,
          vel: 0.68 + rep * 0.06,
        });
      }
      b += 4;
    }
  }

  // Phase 2 (Bars 9-16): Surging orchestral-piano crescendo with soaring top melody
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of cycle) {
      notes.push(...arpeggioPattern([...bar.lh, ...bar.lh], b, 0.5, 'left', 0.72 + rep * 0.06, 1.25));
      for (let i = 0; i < 4; i++) {
        // Melody note on every beat + harmonic pulse on off-beat
        notes.push({
          note: bar.lead[i],
          beat: b + i,
          len: 0.88,
          hand: 'right',
          finger: 5,
          vel: 0.86 + rep * 0.05,
        });
        notes.push(...chordAt(bar.rhPulse.slice(0, 2), b + i + 0.5, 0.42, 'right', 0.68));
      }
      b += 4;
    }
  }

  // Triumphant final F#m / A cadence
  notes.push(...chordAt(['F#2', 'C#3', 'F#3'], b, 4, 'left', 0.72));
  notes.push(...chordAt(['A4', 'C#5', 'F#5'], b, 4, 'right', 0.8));

  return buildCompactSong(
    {
      id: 'cinematic-experience',
      title: 'Experience (Crescendo Piano Solo)',
      composer: 'Ludovico Einaudi (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'cinematic',
      bpm: 92,
      timeSignature: [4, 4],
      description:
        'Viral modern classical showpiece built on an insistent D–A–E–F#m ostinato that swells into a thrilling, emotional crescendo.',
    },
    notes
  );
}

// ============================================================================
// 7. MIA & SEBASTIAN'S THEME — LA LA LAND (Justin Hurwitz, F# Minor, 3/4)
// ============================================================================
function buildLaLaLand(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Tender 3/4 waltz motif (Dmaj7 -> C#7 -> F#m -> F#m)
  const themeBars: Array<{
    lh: CompactNote[];
    rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>;
  }> = [
    { lh: waltzBar('D2', ['A3', 'C#4'], 0), rh: [['C#4', 0.5, 1], ['F#4', 0.5, 2], ['A4', 0.5, 3], ['C#5', 0.5, 5], ['B4', 0.5, 4], ['A4', 0.5, 3]] },
    { lh: waltzBar('C#2', ['G#3', 'B3'], 0), rh: [['G#4', 2, 2], ['B4', 1, 4]] },
    { lh: waltzBar('F#2', ['A3', 'C#4'], 0), rh: [['A4', 1.5, 3], ['G#4', 0.5, 2], ['F#4', 1, 1]] },
    { lh: waltzBar('F#2', ['A3', 'C#4'], 0), rh: [['C#4', 3, 1]] },
    { lh: waltzBar('D2', ['F#3', 'A3'], 0), rh: [['D4', 0.5, 1], ['F#4', 0.5, 2], ['A4', 0.5, 3], ['D5', 0.5, 5], ['C#5', 0.5, 4], ['B4', 0.5, 3]] },
    { lh: waltzBar('E2', ['G#3', 'B3'], 0), rh: [['B4', 1.5, 3], ['A4', 0.5, 2], ['G#4', 1, 1]] },
    { lh: waltzBar('A2', ['C#3', 'E3'], 0), rh: [['A4', 2, 2], ['E5', 1, 5]] },
    { lh: waltzBar('C#2', ['G#3', 'B3'], 0), rh: [['C#5', 2, 4], ['B4', 1, 3]] },
  ];

  // Play delicate opening statement + expressive sweeping second statement
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of themeBars) {
      for (const n of bar.lh) {
        notes.push({ ...n, beat: n.beat + b, vel: (n.vel ?? 0.58) + rep * 0.06 });
      }
      notes.push(...seq(bar.rh, 'right', b, 0.74 + rep * 0.08));
      b += 3;
    }
  }

  // Sweeping emotional bridge (Dmaj7 -> E -> F#m -> C#m)
  const bridgeBars: Array<{
    lh: CompactNote[];
    rh: Array<[string, number, (1 | 2 | 3 | 4 | 5)?]>;
  }> = [
    { lh: waltzBar('D2', ['F#3', 'A3', 'C#4'], 0), rh: [['F#5', 1.5, 5], ['E5', 0.5, 4], ['D5', 1, 3]] },
    { lh: waltzBar('E2', ['G#3', 'B3'], 0), rh: [['E5', 1.5, 4], ['D5', 0.5, 3], ['C#5', 1, 2]] },
    { lh: waltzBar('F#2', ['A3', 'C#4'], 0), rh: [['A4', 1, 1], ['C#5', 1, 3], ['F#5', 1, 5]] },
    { lh: waltzBar('C#2', ['G#3', 'B3'], 0), rh: [['E#5', 2, 4], ['C#5', 1, 2]] },
    { lh: waltzBar('D2', ['A3', 'C#4'], 0), rh: [['C#5', 1, 4], ['B4', 1, 3], ['A4', 1, 2]] },
    { lh: waltzBar('C#2', ['G#3', 'B3'], 0), rh: [['G#4', 2, 2], ['F#4', 1, 1]] },
    { lh: waltzBar('F#2', ['A3', 'C#4'], 0), rh: [['F#4', 3, 1]] },
  ];
  for (const bar of bridgeBars) {
    for (const n of bar.lh) {
      notes.push({ ...n, beat: n.beat + b, vel: 0.64 });
    }
    notes.push(...seq(bar.rh, 'right', b, 0.8));
    b += 3;
  }

  // Final bittersweet F#m resolution
  notes.push(...chordAt(['F#2', 'C#3', 'A3'], b, 3, 'left', 0.52));
  notes.push(...chordAt(['F#4', 'A4', 'C#5'], b, 3, 'right', 0.62));

  return buildCompactSong(
    {
      id: 'cinematic-la-la-land',
      title: "Mia & Sebastian's Theme (La La Land)",
      composer: 'Justin Hurwitz (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'cinematic',
      bpm: 118,
      timeSignature: [3, 4],
      description:
        'Bittersweet Hollywood 3/4 jazz-inflected piano waltz in F# minor with tender Dmaj7–C#7–F#m voicings and a lyrical climax.',
    },
    notes
  );
}

// ============================================================================
// 8. TIME — INCEPTION (Hans Zimmer, E Minor / A Minor, 4/4)
// ============================================================================
function buildInceptionTime(): SongData {
  const notes: CompactNote[] = [];
  let b = 0;

  // Iconic slow-burn progression: Am -> Em -> G -> D (each chord 4 beats)
  const prog = [
    { bass: ['A2', 'A3'], mid: ['C4', 'E4'], top: ['E5', 'C5', 'A4', 'E5'] },
    { bass: ['E2', 'E3'], mid: ['B3', 'E4'], top: ['G5', 'E5', 'B4', 'G5'] },
    { bass: ['G2', 'G3'], mid: ['B3', 'D4'], top: ['D5', 'B4', 'G4', 'D5'] },
    { bass: ['D2', 'D3'], mid: ['A3', 'D4'], top: ['F#5', 'D5', 'A4', 'F#5'] },
  ];

  // Cycle 1: Minimal solitary piano chords (beginner-friendly meditative start)
  for (const ch of prog) {
    notes.push(...chordAt([ch.bass[1]], b, 3.8, 'left', 0.55));
    notes.push(...chordAt(ch.mid, b, 1.9, 'right', 0.62));
    notes.push(...chordAt(ch.mid, b + 2, 1.9, 'right', 0.58));
    b += 4;
  }

  // Cycle 2: Steadily pulsing quarter-note chords + deep bass octaves
  for (const ch of prog) {
    notes.push(...chordAt(ch.bass, b, 3.8, 'left', 0.66));
    for (let i = 0; i < 4; i++) {
      notes.push(...chordAt([...ch.mid, ch.top[0]], b + i, 0.9, 'right', 0.68 + i * 0.02));
    }
    b += 4;
  }

  // Cycle 3: Emotional climax with sweeping melodic arpeggios & resonant octaves
  for (const ch of prog) {
    notes.push(...chordAt(ch.bass, b, 2, 'left', 0.78));
    notes.push(...chordAt(ch.bass, b + 2, 2, 'left', 0.76));
    for (let i = 0; i < 4; i++) {
      notes.push({
        note: ch.top[i],
        beat: b + i,
        len: 0.92,
        hand: 'right',
        finger: i === 0 || i === 3 ? 5 : 3,
        vel: 0.86,
      });
      notes.push(...chordAt(ch.mid, b + i + 0.5, 0.45, 'right', 0.68));
    }
    b += 4;
  }

  // Cycle 4: Iconic lone-piano quiet fadeout
  for (const ch of prog) {
    notes.push(...chordAt([ch.bass[1]], b, 3.8, 'left', 0.48));
    notes.push(...chordAt(ch.mid, b, 3.8, 'right', 0.54));
    b += 4;
  }

  return buildCompactSong(
    {
      id: 'cinematic-inception-time',
      title: 'Time — Inception (Full Piano Build)',
      composer: 'Hans Zimmer (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'cinematic',
      bpm: 62,
      timeSignature: [4, 4],
      description:
        'Unforgettable slow-burn Am–Em–G–D film theme that grows from solitary meditative chords into resonant octaves and fades back to stillness.',
    },
    notes
  );
}

export const CINEMATIC_PIANO_SONGS: SongData[] = [
  buildInterstellar(),
  buildRiverFlowsInYou(),
  buildNuvoleBianche(),
  buildAmelieComptine(),
  buildHowlsMovingCastle(),
  buildExperience(),
  buildLaLaLand(),
  buildInceptionTime(),
];
