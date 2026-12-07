import { buildCompactSong, type CompactNote } from './classicSongs';
import type { SongData, SongDifficulty } from './midiParser';
import { midiToNoteName, noteNameToMidi } from './notes';

type PopGroove =
  | 'oscillate'      // Shimmering 2-note pedal riff (e.g. Chasing Cars, Mad World)
  | 'ballad-pulse'   // Warm quarter/half-note piano ballad pulse (e.g. Hello, Fix You, Stay With Me)
  | 'rolling-arp'    // Flowing 8th-note broken chord arpeggios (e.g. Someone You Loved, Let Her Go)
  | 'syncopated-332' // Driving 3-3-2 pop-rock rhythm (e.g. Viva la Vida, How to Save a Life)
  | 'waltz-34'       // Intimate 3/4 ballad waltz (e.g. Say Something)
  | 'sway-68'        // Romantic 6/8 arpeggio sway (e.g. Perfect, A Thousand Years, If I Ain't Got You)
  | 'stride'         // Upbeat rhythmic piano-pop bounce (e.g. Vienna, Don't Stop Me Now, Stand by Me)
  | 'staccato-pop';  // Crisp rhythmic hook (e.g. Apologize, Love Song, 7 Years, Counting Stars)

interface BarChord {
  bass: string;
  lh: string[];
  rh: string[];
}

interface PopSongSpec {
  id: string;
  title: string;
  composer: string;
  difficulty: SongDifficulty;
  bpm: number;
  timeSignature: [number, number];
  groove: PopGroove;
  description: string;
  /** 4-bar verse progression */
  verseChords: [BarChord, BarChord, BarChord, BarChord];
  /** 4-bar chorus progression (defaults to verseChords if omitted) */
  chorusChords?: [BarChord, BarChord, BarChord, BarChord];
  /** 4-bar bridge progression (defaults to reordered chords if omitted) */
  bridgeChords?: [BarChord, BarChord, BarChord, BarChord];
  /** Handcrafted right-hand verse melody phrase (1 bar = timeSignature[0] beats, or 3 beats for 6/8) */
  verseMelody: Array<[string, number]>;
  /** Handcrafted right-hand chorus melody phrase */
  chorusMelody: Array<[string, number]>;
  /** Optional distinctive intro hook (plays over intro bars) */
  introHook?: Array<[string, number]>;
  /** Optional bridge melody (auto-derived lifting motif if omitted) */
  bridgeMelody?: Array<[string, number]>;
}

function shiftOctave(note: string, octaves: number): string {
  if (note === 'R') return 'R';
  const midi = noteNameToMidi(note);
  const clamped = Math.max(24, Math.min(96, midi + octaves * 12));
  return midiToNoteName(clamped);
}

function addMelodyPhrase(
  notes: CompactNote[],
  phrase: Array<[string, number]>,
  startBeat: number,
  vel: number,
  addHarmonyInterval?: number
): number {
  let b = startBeat;
  for (let i = 0; i < phrase.length; i++) {
    const [note, len] = phrase[i];
    if (note !== 'R') {
      const finger = (([1, 2, 3, 4, 5] as const)[i % 5]);
      notes.push({
        note,
        beat: b,
        len: Math.max(0.2, len * 0.94),
        hand: 'right',
        finger,
        vel: Math.min(0.95, vel),
      });
      if (addHarmonyInterval !== undefined && len >= 1.0) {
        const harmMidi = noteNameToMidi(note) + addHarmonyInterval;
        if (harmMidi >= 48 && harmMidi <= 92) {
          notes.push({
            note: midiToNoteName(harmMidi),
            beat: b,
            len: Math.max(0.2, len * 0.9),
            hand: 'right',
            vel: Math.max(0.45, vel - 0.14),
          });
        }
      }
    }
    b += len;
  }
  return b;
}

function addAccompanimentBar(
  notes: CompactNote[],
  chord: BarChord,
  startBeat: number,
  beatsPerBar: number,
  groove: PopGroove,
  intensity: 0 | 1 | 2, // 0 = sparse intro/outro, 1 = verse, 2 = full chorus
  includeRhComp = true
): void {
  const lhVel = intensity === 0 ? 0.52 : intensity === 1 ? 0.62 : 0.72;
  const rhVel = intensity === 0 ? 0.56 : intensity === 1 ? 0.62 : 0.70;
  const bassLow = shiftOctave(chord.bass, -1);
  const bassOct = intensity === 2 && noteNameToMidi(bassLow) >= 28 ? [bassLow, chord.bass] : [chord.bass];

  if (groove === 'waltz-34' || beatsPerBar === 3) {
    // 3/4 or 6/8 (3 dotted-quarter / 6 eighth feel)
    if (groove === 'sway-68') {
      const roll = [
        chord.bass,
        chord.lh[0] ?? chord.bass,
        chord.lh[1] ?? chord.rh[0],
        chord.rh[0],
        chord.lh[1] ?? chord.rh[0],
        chord.lh[0] ?? chord.bass,
      ];
      for (let i = 0; i < 6; i++) {
        notes.push({
          note: roll[i],
          beat: startBeat + i * 0.5,
          len: i === 0 ? 1.4 : 0.65,
          hand: 'left',
          vel: i === 0 ? lhVel + 0.06 : i === 3 ? lhVel : lhVel - 0.06,
        });
      }
      if (intensity === 2 && noteNameToMidi(bassLow) >= 28) {
        notes.push({ note: bassLow, beat: startBeat, len: 2.8, hand: 'left', vel: lhVel });
      }
    } else {
      // Classic 3/4 waltz bar
      for (const bn of bassOct) {
        notes.push({ note: bn, beat: startBeat, len: 1.0, hand: 'left', vel: lhVel + 0.04 });
      }
      const waltzMid = chord.lh.length >= 2 ? chord.lh : chord.rh.slice(0, 2);
      for (const n of waltzMid) {
        notes.push({ note: n, beat: startBeat + 1, len: 0.85, hand: 'left', vel: lhVel - 0.06 });
        notes.push({ note: n, beat: startBeat + 2, len: 0.85, hand: 'left', vel: lhVel - 0.08 });
      }
    }
    return;
  }

  // 4/4 grooves
  switch (groove) {
    case 'oscillate': {
      // Alternating 8th-note shimmer (e.g. Chasing Cars / Mad World) + steady warm bass
      for (const bn of bassOct) {
        notes.push({ note: bn, beat: startBeat, len: intensity === 2 ? 1.9 : 3.8, hand: 'left', vel: lhVel });
        if (intensity === 2) {
          notes.push({ note: bn, beat: startBeat + 2, len: 1.9, hand: 'left', vel: lhVel - 0.04 });
        }
      }
      const lo = chord.lh[0] ?? chord.rh[0];
      const hi = chord.lh[1] ?? chord.rh[1] ?? chord.rh[0];
      for (let i = 0; i < 8; i++) {
        if (intensity === 0 && i % 2 === 1) continue;
        notes.push({
          note: i % 2 === 0 ? lo : hi,
          beat: startBeat + i * 0.5,
          len: 0.48,
          hand: 'left',
          vel: i % 2 === 0 ? lhVel - 0.02 : lhVel - 0.08,
        });
      }
      break;
    }

    case 'rolling-arp': {
      // Smooth 8th-note rolling arpeggio across 4 beats
      const pattern = [
        chord.bass,
        chord.lh[0] ?? chord.bass,
        chord.lh[1] ?? chord.rh[0],
        chord.lh[0] ?? chord.bass,
        chord.lh[1] ?? chord.rh[0],
        chord.lh[0] ?? chord.bass,
        chord.lh[1] ?? chord.rh[0],
        chord.lh[0] ?? chord.bass,
      ];
      const step = intensity === 0 ? 1.0 : 0.5;
      const count = intensity === 0 ? 4 : 8;
      for (let i = 0; i < count; i++) {
        notes.push({
          note: pattern[i % pattern.length],
          beat: startBeat + i * step,
          len: step * 1.3,
          hand: 'left',
          vel: i === 0 ? lhVel + 0.05 : i % 2 === 0 ? lhVel - 0.03 : lhVel - 0.08,
        });
      }
      if (intensity === 2 && noteNameToMidi(bassLow) >= 28) {
        notes.push({ note: bassLow, beat: startBeat, len: 3.6, hand: 'left', vel: lhVel });
      }
      break;
    }

    case 'syncopated-332': {
      // Signature 3-3-2 pop-rock pulse (beats 0, 1.5, 3.0)
      const hits: Array<[number, number]> = [
        [0, 1.4],
        [1.5, 1.4],
        [3.0, 0.95],
      ];
      for (const [offset, len] of hits) {
        for (const bn of bassOct) {
          notes.push({ note: bn, beat: startBeat + offset, len, hand: 'left', vel: offset === 0 ? lhVel + 0.05 : lhVel });
        }
        if (includeRhComp && intensity >= 1) {
          for (const n of chord.lh) {
            notes.push({ note: n, beat: startBeat + offset, len: len * 0.9, hand: 'left', vel: lhVel - 0.06 });
          }
        }
      }
      break;
    }

    case 'stride': {
      // Crisp beat 1/3 bass + beat 2/4 chord bounce
      const mid = chord.lh.length >= 2 ? chord.lh : chord.rh.slice(0, 2);
      for (const bn of bassOct) {
        notes.push({ note: bn, beat: startBeat, len: 0.9, hand: 'left', vel: lhVel + 0.05 });
        notes.push({ note: bn, beat: startBeat + 2, len: 0.9, hand: 'left', vel: lhVel });
      }
      for (const n of mid) {
        notes.push({ note: n, beat: startBeat + 1, len: 0.85, hand: 'left', vel: lhVel - 0.05 });
        notes.push({ note: n, beat: startBeat + 3, len: 0.85, hand: 'left', vel: lhVel - 0.05 });
      }
      break;
    }

    case 'staccato-pop': {
      // Driving quarter-note pop-piano comp with crisp articulation
      const pulses = intensity === 0 ? 2 : 4;
      const step = 4 / pulses;
      for (let i = 0; i < pulses; i++) {
        const beat = startBeat + i * step;
        notes.push({
          note: i === 0 && intensity === 2 && noteNameToMidi(bassLow) >= 28 ? bassLow : chord.bass,
          beat,
          len: step * 0.72,
          hand: 'left',
          vel: i % 2 === 0 ? lhVel + 0.04 : lhVel - 0.06,
        });
        if (intensity >= 1) {
          for (const n of chord.lh) {
            notes.push({ note: n, beat, len: step * 0.68, hand: 'left', vel: lhVel - 0.08 });
          }
        }
      }
      break;
    }

    case 'ballad-pulse':
    default: {
      // Classic resonant ballad piano pulse (whole/half notes in intro, quarter-note warmth in chorus)
      for (const bn of bassOct) {
        notes.push({ note: bn, beat: startBeat, len: intensity === 2 ? 1.95 : 3.8, hand: 'left', vel: lhVel + 0.04 });
        if (intensity === 2) {
          notes.push({ note: bn, beat: startBeat + 2, len: 1.95, hand: 'left', vel: lhVel });
        }
      }
      const mid = chord.lh.length >= 1 ? chord.lh : chord.rh.slice(0, 2);
      if (intensity === 0) {
        for (const n of mid) {
          notes.push({ note: n, beat: startBeat + 2, len: 1.8, hand: 'left', vel: rhVel - 0.08 });
        }
      } else {
        const pulseCount = intensity === 2 ? 4 : 2;
        const step = 4 / pulseCount;
        for (let i = 0; i < pulseCount; i++) {
          for (const n of mid) {
            notes.push({
              note: n,
              beat: startBeat + i * step,
              len: step * 0.9,
              hand: 'left',
              vel: i === 0 ? lhVel - 0.02 : lhVel - 0.09,
            });
          }
        }
      }
      break;
    }
  }
}

function buildPopSong(spec: PopSongSpec): SongData {
  const notes: CompactNote[] = [];
  const beatsPerBar = spec.timeSignature[0] === 6 ? 3 : spec.timeSignature[0];
  const verseChords = spec.verseChords;
  const chorusChords = spec.chorusChords ?? spec.verseChords;
  const bridgeChords: [BarChord, BarChord, BarChord, BarChord] = spec.bridgeChords ?? [
    chorusChords[2],
    chorusChords[3],
    chorusChords[0],
    chorusChords[1],
  ];

  let b = 0;

  // 1. Intro (4 bars): signature hook or atmospheric chord arpeggio preview
  for (let i = 0; i < 4; i++) {
    addAccompanimentBar(notes, verseChords[i], b + i * beatsPerBar, beatsPerBar, spec.groove, 0);
  }
  if (spec.introHook) {
    addMelodyPhrase(notes, spec.introHook, b, 0.76);
  } else {
    // Sparkling chord-tone intro motif derived from each bar's right-hand voicing
    for (let i = 0; i < 4; i++) {
      const ch = verseChords[i];
      const barB = b + i * beatsPerBar;
      if (beatsPerBar === 3) {
        notes.push(
          { note: ch.rh[0], beat: barB, len: 0.9, hand: 'right', finger: 1, vel: 0.68 },
          { note: ch.rh[1] ?? ch.rh[0], beat: barB + 1, len: 0.9, hand: 'right', finger: 3, vel: 0.72 },
          { note: ch.rh[2] ?? ch.rh[0], beat: barB + 2, len: 0.95, hand: 'right', finger: 5, vel: 0.76 }
        );
      } else {
        notes.push(
          { note: ch.rh[0], beat: barB, len: 1.0, hand: 'right', finger: 1, vel: 0.68 },
          { note: ch.rh[1] ?? ch.rh[0], beat: barB + 1, len: 1.0, hand: 'right', finger: 2, vel: 0.72 },
          { note: ch.rh[2] ?? ch.rh[1] ?? ch.rh[0], beat: barB + 2, len: 1.8, hand: 'right', finger: 5, vel: 0.76 }
        );
      }
    }
  }
  b += 4 * beatsPerBar;

  // 2. Verse 1 (8 bars = 2 cycles of verse progression + verse melody)
  for (let rep = 0; rep < 2; rep++) {
    for (let i = 0; i < 4; i++) {
      addAccompanimentBar(notes, verseChords[i], b + i * beatsPerBar, beatsPerBar, spec.groove, 1);
    }
    addMelodyPhrase(notes, spec.verseMelody, b, rep === 0 ? 0.78 : 0.82);
    b += 4 * beatsPerBar;
  }

  // 3. Chorus 1 (8 bars = 2 cycles of chorus progression + fuller accompaniment + chorus melody)
  for (let rep = 0; rep < 2; rep++) {
    for (let i = 0; i < 4; i++) {
      addAccompanimentBar(notes, chorusChords[i], b + i * beatsPerBar, beatsPerBar, spec.groove, 2);
    }
    addMelodyPhrase(notes, spec.chorusMelody, b, rep === 0 ? 0.85 : 0.90, rep === 1 ? -12 : undefined);
    b += 4 * beatsPerBar;
  }

  // 4. Bridge (4 bars)
  for (let i = 0; i < 4; i++) {
    addAccompanimentBar(notes, bridgeChords[i], b + i * beatsPerBar, beatsPerBar, spec.groove, 1);
  }
  if (spec.bridgeMelody) {
    addMelodyPhrase(notes, spec.bridgeMelody, b, 0.84);
  } else {
    // Expressive soaring bridge built from each bridge chord's upper tones
    for (let i = 0; i < 4; i++) {
      const ch = bridgeChords[i];
      const top = ch.rh[ch.rh.length - 1] ?? ch.rh[0];
      const mid = ch.rh[Math.max(0, ch.rh.length - 2)] ?? ch.rh[0];
      const barB = b + i * beatsPerBar;
      if (beatsPerBar === 3) {
        addMelodyPhrase(notes, [[top, 1.5], [mid, 0.5], [top, 1.0]], barB, 0.84);
      } else {
        addMelodyPhrase(notes, [[top, 1.5], [mid, 0.5], [top, 1.0], [mid, 1.0]], barB, 0.84);
      }
    }
  }
  b += 4 * beatsPerBar;

  // 5. Final Anthem Chorus (4 bars, full dynamics)
  for (let i = 0; i < 4; i++) {
    addAccompanimentBar(notes, chorusChords[i], b + i * beatsPerBar, beatsPerBar, spec.groove, 2);
  }
  addMelodyPhrase(notes, spec.chorusMelody, b, 0.90, -12);
  b += 4 * beatsPerBar;

  // 6. Gentle Resolution Outro (2 bars)
  addAccompanimentBar(notes, verseChords[0], b, beatsPerBar, spec.groove, 0);
  notes.push({ note: verseChords[0].bass, beat: b + beatsPerBar, len: beatsPerBar, hand: 'left', vel: 0.52 });
  for (const n of verseChords[0].rh) {
    notes.push({ note: n, beat: b + beatsPerBar, len: beatsPerBar, hand: 'right', vel: 0.62 });
  }

  return buildCompactSong(
    {
      id: spec.id,
      title: spec.title,
      composer: `${spec.composer} (Arr. PianoRain)`,
      difficulty: spec.difficulty,
      genre: 'pop',
      bpm: spec.bpm,
      timeSignature: spec.timeSignature,
      description: spec.description,
    },
    notes
  );
}

// ============================================================================
// 50 POPULAR PIANO POP SONGS
// ============================================================================
const POP_SONG_SPECS: PopSongSpec[] = [
  // 1. Snow Patrol — Chasing Cars (A Major, 4/4, 104 BPM)
  {
    id: 'pop-chasing-cars',
    title: 'Chasing Cars',
    composer: 'Snow Patrol',
    difficulty: 'beginner',
    bpm: 104,
    timeSignature: [4, 4],
    groove: 'oscillate',
    description:
      'Iconic A–E/G#–D–A shimmering two-note oscillating riff that grows from an intimate intro into a stadium-sized piano chorus.',
    verseChords: [
      { bass: 'A2', lh: ['A3', 'E4'], rh: ['A4', 'C#5', 'E5'] },
      { bass: 'G#2', lh: ['G#3', 'E4'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'D2', lh: ['D3', 'A3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'A2', lh: ['A3', 'E4'], rh: ['A4', 'C#5', 'E5'] },
    ],
    introHook: [
      ['A4', 0.5], ['E5', 0.5], ['A4', 0.5], ['E5', 0.5], ['A4', 0.5], ['E5', 0.5], ['A4', 0.5], ['E5', 0.5],
      ['G#4', 0.5], ['E5', 0.5], ['G#4', 0.5], ['E5', 0.5], ['G#4', 0.5], ['E5', 0.5], ['G#4', 0.5], ['E5', 0.5],
      ['D4', 0.5], ['E5', 0.5], ['D4', 0.5], ['E5', 0.5], ['D4', 0.5], ['E5', 0.5], ['D4', 0.5], ['E5', 0.5],
      ['A4', 0.5], ['E5', 0.5], ['A4', 0.5], ['E5', 0.5], ['A4', 0.5], ['E5', 0.5], ['A4', 0.5], ['E5', 0.5],
    ],
    verseMelody: [
      ['C#5', 1], ['C#5', 0.5], ['B4', 0.5], ['A4', 1], ['E4', 1],
      ['B4', 1], ['B4', 0.5], ['A4', 0.5], ['G#4', 1.5], ['E4', 0.5],
      ['A4', 1], ['A4', 0.5], ['B4', 0.5], ['A4', 1], ['F#4', 1],
      ['E4', 2.5], ['R', 1.5],
    ],
    chorusMelody: [
      ['C#5', 1], ['C#5', 1], ['C#5', 0.5], ['B4', 0.5], ['A4', 1],
      ['B4', 1], ['B4', 1], ['B4', 0.5], ['A4', 0.5], ['G#4', 1],
      ['A4', 1], ['A4', 0.5], ['B4', 0.5], ['C#5', 1], ['B4', 1],
      ['A4', 3], ['R', 1],
    ],
  },

  // 2. Coldplay — Fix You (Eb Major, 4/4, 70 BPM)
  {
    id: 'pop-fix-you',
    title: 'Fix You',
    composer: 'Coldplay',
    difficulty: 'beginner',
    bpm: 70,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Hymn-like Eb Major organ-style piano ballad opening into an uplifting, resonant octave chorus.',
    verseChords: [
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'G2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'Eb5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    chorusChords: [
      { bass: 'Ab2', lh: ['Eb3', 'Ab3'], rh: ['C5', 'Eb5', 'Ab5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['Eb4', 1], ['G4', 1], ['Bb4', 1.5], ['G4', 0.5],
      ['Bb4', 1], ['G4', 1], ['F4', 2],
      ['Eb4', 1], ['G4', 1], ['C5', 1.5], ['Bb4', 0.5],
      ['Bb4', 3], ['R', 1],
    ],
    chorusMelody: [
      ['C5', 1.5], ['Bb4', 0.5], ['Ab4', 1], ['G4', 1],
      ['Bb4', 2], ['G4', 2],
      ['F4', 1.5], ['G4', 0.5], ['Ab4', 1], ['G4', 1],
      ['F4', 3], ['R', 1],
    ],
  },

  // 3. Coldplay — Viva la Vida (Ab Major, 4/4, 138 BPM)
  {
    id: 'pop-viva-la-vida',
    title: 'Viva la Vida',
    composer: 'Coldplay',
    difficulty: 'early',
    bpm: 138,
    timeSignature: [4, 4],
    groove: 'syncopated-332',
    description:
      'Infectious 3-3-2 orchestral pop-piano anthem built on the iconic Db–Eb–Ab–Fm chord drive.',
    verseChords: [
      { bass: 'Db2', lh: ['Ab2', 'Db3'], rh: ['F4', 'Ab4', 'Db5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'Ab2', lh: ['Eb3', 'Ab3'], rh: ['Ab4', 'C5', 'Eb5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['Ab4', 'C5', 'F5'] },
    ],
    verseMelody: [
      ['Ab4', 0.5], ['Ab4', 0.5], ['Ab4', 1], ['F4', 1], ['Eb4', 1],
      ['G4', 0.5], ['G4', 0.5], ['G4', 1], ['Bb4', 1], ['Eb4', 1],
      ['C5', 1], ['C5', 0.5], ['Bb4', 0.5], ['Ab4', 1.5], ['Eb4', 0.5],
      ['Ab4', 2], ['F4', 2],
    ],
    chorusMelody: [
      ['Db5', 1], ['C5', 0.5], ['Db5', 0.5], ['Eb5', 1], ['C5', 1],
      ['Bb4', 1.5], ['Ab4', 0.5], ['G4', 2],
      ['C5', 1], ['Bb4', 0.5], ['C5', 0.5], ['Eb5', 1.5], ['C5', 0.5],
      ['Ab4', 3], ['R', 1],
    ],
  },

  // 4. Coldplay — Yellow (B Major, 4/4, 86 BPM)
  {
    id: 'pop-yellow',
    title: 'Yellow',
    composer: 'Coldplay',
    difficulty: 'early',
    bpm: 86,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Warm B-major indie piano anthem with open fifth voicings and soaring, emotional chorus phrasing.',
    verseChords: [
      { bass: 'B2', lh: ['F#3', 'B3'], rh: ['B4', 'D#5', 'F#5'] },
      { bass: 'F#2', lh: ['C#3', 'F#3'], rh: ['A#4', 'C#5', 'F#5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'B2', lh: ['F#3', 'B3'], rh: ['B4', 'D#5', 'F#5'] },
    ],
    chorusChords: [
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'G#2', lh: ['D#3', 'G#3'], rh: ['G#4', 'B4', 'D#5'] },
      { bass: 'F#2', lh: ['C#3', 'F#3'], rh: ['A#4', 'C#5', 'F#5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['F#4', 1], ['B4', 1], ['D#5', 1.5], ['C#5', 0.5],
      ['C#5', 1.5], ['B4', 0.5], ['A#4', 2],
      ['G#4', 1], ['B4', 1], ['E5', 1.5], ['D#5', 0.5],
      ['B4', 3], ['R', 1],
    ],
    chorusMelody: [
      ['E5', 1.5], ['D#5', 0.5], ['C#5', 1], ['B4', 1],
      ['D#5', 2], ['B4', 2],
      ['C#5', 1.5], ['B4', 0.5], ['A#4', 1], ['F#4', 1],
      ['G#4', 3], ['R', 1],
    ],
  },

  // 5. Keane — Somewhere Only We Know (A Major, 4/4, 86 BPM)
  {
    id: 'pop-somewhere-only-we-know',
    title: 'Somewhere Only We Know',
    composer: 'Keane',
    difficulty: 'beginner',
    bpm: 86,
    timeSignature: [4, 4],
    groove: 'staccato-pop',
    description:
      'Quintessential British piano-pop classic driven by steady pulsing A–A/G#–Bm–E chords and an unforgettable vocal melody.',
    verseChords: [
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
      { bass: 'G#2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
      { bass: 'B2', lh: ['F#3', 'B3'], rh: ['F#4', 'B4', 'D5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
    ],
    chorusChords: [
      { bass: 'F#2', lh: ['C#3', 'F#3'], rh: ['A4', 'C#5', 'F#5'] },
      { bass: 'C#2', lh: ['G#2', 'C#3'], rh: ['G#4', 'C#5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['C#5', 0.5], ['D5', 0.5], ['E5', 1], ['C#5', 1], ['A4', 1],
      ['B4', 0.5], ['C#5', 0.5], ['D5', 1], ['C#5', 1], ['B4', 1],
      ['B4', 1], ['A4', 0.5], ['B4', 0.5], ['D5', 1], ['C#5', 1],
      ['B4', 3], ['R', 1],
    ],
    chorusMelody: [
      ['F#5', 1], ['E5', 0.5], ['D5', 0.5], ['C#5', 1], ['A4', 1],
      ['E5', 1], ['D5', 0.5], ['C#5', 0.5], ['B4', 2],
      ['D5', 1], ['C#5', 0.5], ['B4', 0.5], ['A4', 1], ['F#4', 1],
      ['B4', 3], ['R', 1],
    ],
  },

  // 6. The Fray — How to Save a Life (Bb Major, 4/4, 122 BPM)
  {
    id: 'pop-how-to-save-a-life',
    title: 'How to Save a Life',
    composer: 'The Fray',
    difficulty: 'early',
    bpm: 122,
    timeSignature: [4, 4],
    groove: 'syncopated-332',
    description:
      'Instantly recognizable Bb-major piano-rock anthem with crisp syncopated chords and an emotional rising chorus.',
    verseChords: [
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['Bb4', 'D5', 'F5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['Bb4', 'D5', 'G5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
    ],
    chorusChords: [
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['Bb4', 'D5', 'F5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['Bb4', 'D5', 'G5'] },
    ],
    verseMelody: [
      ['F4', 0.5], ['Bb4', 0.5], ['D5', 1], ['C5', 1], ['Bb4', 1],
      ['A4', 1], ['C5', 1], ['F4', 2],
      ['G4', 0.5], ['Bb4', 0.5], ['D5', 1], ['C5', 1], ['Bb4', 1],
      ['A4', 3], ['R', 1],
    ],
    chorusMelody: [
      ['G5', 1.5], ['F5', 0.5], ['Eb5', 1], ['D5', 1],
      ['F5', 1.5], ['Eb5', 0.5], ['C5', 2],
      ['D5', 1], ['C5', 0.5], ['Bb4', 0.5], ['F5', 1.5], ['D5', 0.5],
      ['D5', 3], ['R', 1],
    ],
  },

  // 7. The Fray — You Found Me (B Minor, 4/4, 76 BPM)
  {
    id: 'pop-you-found-me',
    title: 'You Found Me',
    composer: 'The Fray',
    difficulty: 'early',
    bpm: 76,
    timeSignature: [4, 4],
    groove: 'oscillate',
    description:
      'Urgent repeating right-hand piano hook over dramatic Bm–G–D–A harmonies.',
    verseChords: [
      { bass: 'B2', lh: ['F#3', 'B3'], rh: ['B4', 'D5', 'F#5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['B4', 'D5', 'G5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F#5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
    ],
    verseMelody: [
      ['F#5', 0.5], ['D5', 0.5], ['B4', 1], ['D5', 1], ['F#5', 1],
      ['G5', 0.5], ['D5', 0.5], ['B4', 1], ['D5', 1], ['G5', 1],
      ['F#5', 1], ['E5', 0.5], ['D5', 0.5], ['A4', 2],
      ['E5', 1.5], ['C#5', 0.5], ['A4', 2],
    ],
    chorusMelody: [
      ['B5', 1], ['A5', 0.5], ['F#5', 0.5], ['D5', 1], ['F#5', 1],
      ['G5', 1.5], ['F#5', 0.5], ['D5', 2],
      ['F#5', 1], ['E5', 0.5], ['D5', 0.5], ['A4', 1], ['D5', 1],
      ['E5', 3], ['R', 1],
    ],
  },

  // 8. A Great Big World — Say Something (D Major, 3/4, 72 BPM)
  {
    id: 'pop-say-something',
    title: 'Say Something',
    composer: 'A Great Big World',
    difficulty: 'beginner',
    bpm: 72,
    timeSignature: [3, 4],
    groove: 'waltz-34',
    description:
      'Minimalist, deeply expressive 3/4 piano waltz on Bm–G–D–A — ideal for practicing touch and phrasing.',
    verseChords: [
      { bass: 'B2', lh: ['F#3', 'B3'], rh: ['D4', 'F#4', 'B4'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['D4', 'G4', 'B4'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['D4', 'F#4', 'A4'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['C#4', 'E4', 'A4'] },
    ],
    verseMelody: [
      ['F#4', 1.5], ['E4', 0.5], ['D4', 1],
      ['G4', 2], ['D4', 1],
      ['F#4', 1.5], ['E4', 0.5], ['D4', 1],
      ['E4', 3],
    ],
    chorusMelody: [
      ['B4', 1.5], ['A4', 0.5], ['F#4', 1],
      ['G4', 1.5], ['A4', 0.5], ['B4', 1],
      ['A4', 2], ['F#4', 1],
      ['E4', 3],
    ],
  },

  // 9. Lewis Capaldi — Someone You Loved (Db Major, 4/4, 110 BPM)
  {
    id: 'pop-someone-you-loved',
    title: 'Someone You Loved',
    composer: 'Lewis Capaldi',
    difficulty: 'early',
    bpm: 110,
    timeSignature: [4, 4],
    groove: 'rolling-arp',
    description:
      'Modern piano-ballad staple built on rolling broken chords (Db–Ab–Bbm–Gb) with a soaring vocal hook.',
    verseChords: [
      { bass: 'Db2', lh: ['Ab2', 'Db3'], rh: ['F4', 'Ab4', 'Db5'] },
      { bass: 'Ab2', lh: ['Eb3', 'Ab3'], rh: ['Eb4', 'Ab4', 'C5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['F4', 'Bb4', 'Db5'] },
      { bass: 'Gb2', lh: ['Db3', 'Gb3'], rh: ['Gb4', 'Bb4', 'Db5'] },
    ],
    verseMelody: [
      ['F4', 1], ['Ab4', 1], ['Db5', 1], ['C5', 1],
      ['C5', 1], ['Ab4', 1], ['Eb4', 2],
      ['F4', 1], ['Bb4', 1], ['Db5', 1], ['C5', 1],
      ['Bb4', 2], ['Gb4', 2],
    ],
    chorusMelody: [
      ['F5', 1.5], ['Eb5', 0.5], ['Db5', 1], ['Ab4', 1],
      ['Eb5', 1.5], ['Db5', 0.5], ['C5', 2],
      ['Db5', 1], ['C5', 0.5], ['Bb4', 0.5], ['F4', 1], ['Bb4', 1],
      ['Gb4', 2], ['Ab4', 2],
    ],
  },

  // 10. Lewis Capaldi — Before You Go (Eb Major, 4/4, 112 BPM)
  {
    id: 'pop-before-you-go',
    title: 'Before You Go',
    composer: 'Lewis Capaldi',
    difficulty: 'early',
    bpm: 112,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Heartfelt Eb-major piano ballad with steady eighth-note drive and sweeping chorus melodies.',
    verseChords: [
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'Eb5'] },
      { bass: 'Ab2', lh: ['Eb3', 'Ab3'], rh: ['Ab4', 'C5', 'Eb5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['G4', 1], ['Bb4', 0.5], ['C5', 0.5], ['Bb4', 1], ['G4', 1],
      ['Eb5', 1.5], ['D5', 0.5], ['C5', 2],
      ['C5', 1], ['Bb4', 0.5], ['Ab4', 0.5], ['G4', 1], ['Ab4', 1],
      ['F4', 3], ['R', 1],
    ],
    chorusMelody: [
      ['Eb5', 1], ['F5', 0.5], ['G5', 0.5], ['F5', 1], ['Eb5', 1],
      ['C5', 1.5], ['Bb4', 0.5], ['G4', 2],
      ['Ab4', 1], ['C5', 1], ['Eb5', 1.5], ['D5', 0.5],
      ['Bb4', 3], ['R', 1],
    ],
  },

  // 11. Passenger — Let Her Go (G Major, 4/4, 75 BPM)
  {
    id: 'pop-let-her-go',
    title: 'Let Her Go',
    composer: 'Passenger',
    difficulty: 'beginner',
    bpm: 75,
    timeSignature: [4, 4],
    groove: 'rolling-arp',
    description:
      'Sparkling acoustic folk-pop progression (C–G–D–Em) arranged for flowing two-hand piano arpeggios.',
    verseChords: [
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['E4', 'G4', 'C5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['D4', 'G4', 'B4'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['E5', 0.5], ['D5', 0.5], ['C5', 1], ['G4', 1], ['E4', 1],
      ['D5', 0.5], ['C5', 0.5], ['B4', 1], ['G4', 2],
      ['A4', 1], ['B4', 0.5], ['C5', 0.5], ['D5', 1], ['A4', 1],
      ['B4', 2], ['G4', 2],
    ],
    chorusMelody: [
      ['G5', 1], ['E5', 0.5], ['C5', 0.5], ['E5', 1], ['G5', 1],
      ['G5', 1], ['D5', 0.5], ['B4', 0.5], ['D5', 2],
      ['F#5', 1], ['D5', 0.5], ['A4', 0.5], ['D5', 1], ['F#5', 1],
      ['E5', 3], ['R', 1],
    ],
  },

  // 12. OneRepublic — Apologize (C Minor, 4/4, 118 BPM)
  {
    id: 'pop-apologize',
    title: 'Apologize',
    composer: 'OneRepublic',
    difficulty: 'beginner',
    bpm: 118,
    timeSignature: [4, 4],
    groove: 'staccato-pop',
    description:
      'Moody, instantly recognizable C-minor staccato piano hook (Cm–Ab–Eb–Bb) with crisp rhythmic feel.',
    verseChords: [
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'Eb5'] },
      { bass: 'Ab1', lh: ['Eb2', 'Ab2'], rh: ['Ab4', 'C5', 'Eb5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['G4', 1], ['C5', 1], ['Eb5', 1], ['D5', 1],
      ['C5', 1.5], ['Bb4', 0.5], ['Ab4', 2],
      ['G4', 1], ['Bb4', 1], ['Eb5', 1], ['D5', 1],
      ['D5', 2], ['Bb4', 2],
    ],
    chorusMelody: [
      ['G5', 1.5], ['F5', 0.5], ['Eb5', 1], ['C5', 1],
      ['Eb5', 1.5], ['D5', 0.5], ['C5', 2],
      ['Bb4', 1], ['C5', 0.5], ['D5', 0.5], ['Eb5', 1.5], ['D5', 0.5],
      ['Bb4', 3], ['R', 1],
    ],
  },

  // 13. OneRepublic — Counting Stars (C# Minor, 4/4, 122 BPM)
  {
    id: 'pop-counting-stars',
    title: 'Counting Stars',
    composer: 'OneRepublic',
    difficulty: 'intermediate',
    bpm: 122,
    timeSignature: [4, 4],
    groove: 'staccato-pop',
    description:
      'Driving C# minor pop-rock anthem (C#m–E–B–A) with energetic rhythmic comping and soaring hooks.',
    verseChords: [
      { bass: 'C#2', lh: ['G#2', 'C#3'], rh: ['G#4', 'C#5', 'E5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'B1', lh: ['F#2', 'B2'], rh: ['F#4', 'B4', 'D#5'] },
      { bass: 'A1', lh: ['E2', 'A2'], rh: ['E4', 'A4', 'C#5'] },
    ],
    verseMelody: [
      ['G#4', 0.5], ['C#5', 0.5], ['E5', 1], ['D#5', 0.5], ['C#5', 0.5], ['G#4', 1],
      ['B4', 1], ['E5', 1], ['D#5', 1], ['B4', 1],
      ['F#4', 0.5], ['B4', 0.5], ['D#5', 1], ['C#5', 1], ['B4', 1],
      ['A4', 2], ['C#5', 2],
    ],
    chorusMelody: [
      ['E5', 1], ['E5', 0.5], ['D#5', 0.5], ['C#5', 1], ['G#4', 1],
      ['G#5', 1], ['F#5', 0.5], ['E5', 0.5], ['B4', 2],
      ['F#5', 1], ['E5', 0.5], ['D#5', 0.5], ['B4', 1], ['D#5', 1],
      ['C#5', 3], ['R', 1],
    ],
  },

  // 14. Imagine Dragons — Demons (Eb Major, 4/4, 90 BPM)
  {
    id: 'pop-demons',
    title: 'Demons',
    composer: 'Imagine Dragons',
    difficulty: 'beginner',
    bpm: 90,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Spacious, anthemic Eb–Bb–Cm–Ab pop-rock ballad with powerful low octaves and memorable chorus lines.',
    verseChords: [
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'Eb5'] },
      { bass: 'Ab1', lh: ['Eb2', 'Ab2'], rh: ['Ab4', 'C5', 'Eb5'] },
    ],
    verseMelody: [
      ['Bb4', 1], ['G4', 0.5], ['Bb4', 0.5], ['Eb5', 1], ['Bb4', 1],
      ['D5', 1], ['Bb4', 0.5], ['D5', 0.5], ['F5', 1], ['D5', 1],
      ['Eb5', 1], ['C5', 0.5], ['Eb5', 0.5], ['G5', 1], ['Eb5', 1],
      ['C5', 2], ['Ab4', 2],
    ],
    chorusMelody: [
      ['G5', 1.5], ['F5', 0.5], ['Eb5', 1], ['Bb4', 1],
      ['F5', 1.5], ['Eb5', 0.5], ['D5', 2],
      ['Eb5', 1.5], ['D5', 0.5], ['C5', 1], ['G4', 1],
      ['Ab4', 2], ['Bb4', 2],
    ],
  },

  // 15. Gary Jules — Mad World (F Minor, 4/4, 88 BPM)
  {
    id: 'pop-mad-world',
    title: 'Mad World',
    composer: 'Gary Jules (Roland Orzabal)',
    difficulty: 'beginner',
    bpm: 88,
    timeSignature: [4, 4],
    groove: 'oscillate',
    description:
      'Hauntingly iconic minimalist piano ballad with a hypnotic Fm–Ab–Eb–Bb verse and Dorian Bb major lift.',
    verseChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['Ab4', 'C5', 'F5'] },
      { bass: 'Ab2', lh: ['Eb3', 'Ab3'], rh: ['Ab4', 'C5', 'Eb5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    chorusChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['Ab4', 'C5', 'F5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['Ab4', 'C5', 'F5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['Ab4', 0.5], ['C5', 0.5], ['F4', 0.5], ['Ab4', 0.5], ['G4', 1], ['F4', 1],
      ['Ab4', 0.5], ['C5', 0.5], ['Eb5', 1], ['C5', 1], ['Ab4', 1],
      ['G4', 0.5], ['Bb4', 0.5], ['Eb5', 1], ['Bb4', 1], ['G4', 1],
      ['F4', 2], ['D4', 2],
    ],
    chorusMelody: [
      ['C5', 1], ['Ab4', 1], ['F4', 1], ['Ab4', 1],
      ['D5', 1.5], ['C5', 0.5], ['Bb4', 2],
      ['C5', 1], ['Ab4', 1], ['F4', 1], ['G4', 1],
      ['F4', 3], ['R', 1],
    ],
  },

  // 16. Adele — Hello (F Minor, 4/4, 79 BPM)
  {
    id: 'pop-adele-hello',
    title: 'Hello',
    composer: 'Adele',
    difficulty: 'early',
    bpm: 79,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Sweeping F-minor vocal showcase built on dramatic Fm–Ab–Eb–Db chords and soaring octave choruses.',
    verseChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['Ab4', 'C5', 'F5'] },
      { bass: 'Ab2', lh: ['Eb3', 'Ab3'], rh: ['Ab4', 'C5', 'Eb5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'Db2', lh: ['Ab2', 'Db3'], rh: ['F4', 'Ab4', 'Db5'] },
    ],
    verseMelody: [
      ['Ab4', 1.5], ['G4', 0.5], ['F4', 2],
      ['C5', 1.5], ['Bb4', 0.5], ['Ab4', 2],
      ['G4', 1], ['Bb4', 1], ['Eb5', 1.5], ['C5', 0.5],
      ['Ab4', 3], ['R', 1],
    ],
    chorusMelody: [
      ['F5', 1.5], ['Eb5', 0.5], ['C5', 1], ['Ab4', 1],
      ['Eb5', 1.5], ['C5', 0.5], ['Ab4', 2],
      ['G4', 1], ['Bb4', 1], ['Eb5', 1.5], ['Db5', 0.5],
      ['Db5', 2], ['C5', 2],
    ],
  },

  // 17. Adele — Easy On Me (F Major, 4/4, 71 BPM)
  {
    id: 'pop-easy-on-me',
    title: 'Easy On Me',
    composer: 'Adele',
    difficulty: 'beginner',
    bpm: 71,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Soulful, warm F-major solo piano ballad featuring gentle gospel voicings (F–Dm–Am–Bb) and tender phrasing.',
    verseChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['A4', 1], ['C5', 1], ['F5', 1.5], ['E5', 0.5],
      ['D5', 2], ['A4', 2],
      ['C5', 1.5], ['A4', 0.5], ['G4', 1], ['A4', 1],
      ['Bb4', 3], ['R', 1],
    ],
    chorusMelody: [
      ['F5', 1.5], ['E5', 0.5], ['C5', 1], ['A4', 1],
      ['D5', 1.5], ['C5', 0.5], ['A4', 2],
      ['E5', 1.5], ['D5', 0.5], ['C5', 1], ['A4', 1],
      ['D5', 2], ['C5', 2],
    ],
  },

  // 18. Adele — Set Fire to the Rain (D Minor, 4/4, 108 BPM)
  {
    id: 'pop-set-fire-to-the-rain',
    title: 'Set Fire to the Rain',
    composer: 'Adele',
    difficulty: 'intermediate',
    bpm: 108,
    timeSignature: [4, 4],
    groove: 'syncopated-332',
    description:
      'Dramatic D-minor piano powerhouse with insistent rhythmic chords (Dm–F–C–Gm) and an explosive chorus.',
    verseChords: [
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F4', 'A4', 'D5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['D4', 0.5], ['F4', 0.5], ['A4', 1], ['G4', 1], ['F4', 1],
      ['A4', 1], ['C5', 1], ['A4', 2],
      ['G4', 0.5], ['C5', 0.5], ['E5', 1], ['D5', 1], ['C5', 1],
      ['Bb4', 2], ['G4', 2],
    ],
    chorusMelody: [
      ['D5', 1], ['F5', 0.5], ['E5', 0.5], ['D5', 1], ['A4', 1],
      ['F5', 1.5], ['E5', 0.5], ['C5', 2],
      ['E5', 1], ['D5', 0.5], ['C5', 0.5], ['G4', 1], ['C5', 1],
      ['D5', 3], ['R', 1],
    ],
  },

  // 19. Bruno Mars — When I Was Your Man (C Major, 4/4, 73 BPM)
  {
    id: 'pop-when-i-was-your-man',
    title: 'When I Was Your Man',
    composer: 'Bruno Mars',
    difficulty: 'intermediate',
    bpm: 73,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Pure solo-piano heartbreak masterpiece in C Major featuring rich Dm–F–C–G progressions and gospel-soul suspensions.',
    verseChords: [
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F4', 'A4', 'D5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
    ],
    chorusChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
    ],
    verseMelody: [
      ['A4', 1], ['F4', 0.5], ['A4', 0.5], ['D5', 1.5], ['C5', 0.5],
      ['C5', 1], ['A4', 1], ['F4', 2],
      ['E4', 1], ['G4', 1], ['C5', 1.5], ['B4', 0.5],
      ['B4', 2], ['G4', 2],
    ],
    chorusMelody: [
      ['A4', 0.5], ['C5', 0.5], ['F5', 1.5], ['E5', 0.5], ['D5', 1],
      ['D5', 1], ['B4', 0.5], ['D5', 0.5], ['G5', 2],
      ['E5', 1.5], ['D5', 0.5], ['C5', 1], ['G4', 1],
      ['A4', 2], ['C5', 2],
    ],
  },

  // 20. Bruno Mars — Just the Way You Are (F Major, 4/4, 109 BPM)
  {
    id: 'pop-just-the-way-you-are',
    title: 'Just the Way You Are',
    composer: 'Bruno Mars',
    difficulty: 'early',
    bpm: 109,
    timeSignature: [4, 4],
    groove: 'staccato-pop',
    description:
      'Bright, upbeat F–Dm–Bb–F pop piano groove with sparkling chords and feel-good melodic hooks.',
    verseChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
    ],
    verseMelody: [
      ['A4', 0.5], ['C5', 0.5], ['F5', 1], ['E5', 1], ['C5', 1],
      ['D5', 1], ['A4', 0.5], ['C5', 0.5], ['D5', 2],
      ['Bb4', 0.5], ['D5', 0.5], ['F5', 1], ['D5', 1], ['Bb4', 1],
      ['A4', 2], ['C5', 2],
    ],
    chorusMelody: [
      ['F5', 1], ['F5', 0.5], ['E5', 0.5], ['C5', 1], ['A4', 1],
      ['D5', 1], ['D5', 0.5], ['C5', 0.5], ['A4', 2],
      ['D5', 1], ['F5', 0.5], ['D5', 0.5], ['C5', 1], ['Bb4', 1],
      ['A4', 3], ['R', 1],
    ],
  },

  // 21. Bruno Mars — Talking to the Moon (E Major, 4/4, 73 BPM)
  {
    id: 'pop-talking-to-the-moon',
    title: 'Talking to the Moon',
    composer: 'Bruno Mars',
    difficulty: 'early',
    bpm: 73,
    timeSignature: [4, 4],
    groove: 'rolling-arp',
    description:
      'Lush romantic E-major piano ballad featuring the dramatic E–G#7–C#m–B–A chromatic lift.',
    verseChords: [
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'G#2', lh: ['D#3', 'F#3'], rh: ['G#4', 'C5', 'D#5'] },
      { bass: 'C#2', lh: ['G#2', 'C#3'], rh: ['G#4', 'C#5', 'E5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
    ],
    verseMelody: [
      ['B4', 1], ['G#4', 0.5], ['B4', 0.5], ['E5', 1.5], ['B4', 0.5],
      ['D#5', 1.5], ['C5', 0.5], ['G#4', 2],
      ['C#5', 1], ['E5', 1], ['G#5', 1.5], ['E5', 0.5],
      ['C#5', 2], ['A4', 2],
    ],
    chorusMelody: [
      ['E5', 1.5], ['D#5', 0.5], ['B4', 1], ['G#4', 1],
      ['D#5', 1.5], ['C#5', 0.5], ['C5', 2],
      ['C#5', 1], ['E5', 1], ['F#5', 1.5], ['E5', 0.5],
      ['E5', 3], ['R', 1],
    ],
  },

  // 22. Lady Gaga & Bradley Cooper — Shallow (G Major, 4/4, 96 BPM)
  {
    id: 'pop-shallow',
    title: 'Shallow',
    composer: 'Lady Gaga & Bradley Cooper',
    difficulty: 'early',
    bpm: 96,
    timeSignature: [4, 4],
    groove: 'rolling-arp',
    description:
      'Iconic Em7–D/F#–G acoustic ballad intro swelling into the anthemic Am–D–G–Em chorus.',
    verseChords: [
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'F#2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['E4', 'G4', 'C5'] },
    ],
    chorusChords: [
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['B4', 1], ['G4', 0.5], ['A4', 0.5], ['B4', 1], ['D5', 1],
      ['A4', 1.5], ['G4', 0.5], ['F#4', 2],
      ['G4', 1], ['B4', 1], ['D5', 1.5], ['B4', 0.5],
      ['C5', 2], ['G4', 2],
    ],
    chorusMelody: [
      ['E5', 1.5], ['D5', 0.5], ['C5', 1], ['A4', 1],
      ['F#5', 1.5], ['E5', 0.5], ['D5', 2],
      ['G5', 1], ['F#5', 0.5], ['D5', 0.5], ['B4', 1], ['D5', 1],
      ['E5', 3], ['R', 1],
    ],
  },

  // 23. Lady Gaga — Always Remember Us This Way (A Minor, 4/4, 65 BPM)
  {
    id: 'pop-always-remember-us-this-way',
    title: 'Always Remember Us This Way',
    composer: 'Lady Gaga',
    difficulty: 'intermediate',
    bpm: 65,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Rich soulful country-pop piano showcase on Am–F–C–G with expressive suspensions and big chorus octaves.',
    verseChords: [
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
    ],
    verseMelody: [
      ['E4', 0.5], ['A4', 0.5], ['C5', 1], ['B4', 1], ['A4', 1],
      ['A4', 1], ['F4', 0.5], ['A4', 0.5], ['C5', 2],
      ['G4', 1], ['C5', 1], ['E5', 1.5], ['D5', 0.5],
      ['D5', 2], ['B4', 2],
    ],
    chorusMelody: [
      ['E5', 1], ['G5', 0.5], ['E5', 0.5], ['C5', 1], ['A4', 1],
      ['F5', 1.5], ['E5', 0.5], ['C5', 2],
      ['E5', 1.5], ['D5', 0.5], ['C5', 1], ['G4', 1],
      ['D5', 3], ['R', 1],
    ],
  },

  // 24. Sam Smith — Stay With Me (A Minor, 4/4, 84 BPM)
  {
    id: 'pop-stay-with-me',
    title: 'Stay With Me',
    composer: 'Sam Smith',
    difficulty: 'beginner',
    bpm: 84,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Gospel-infused Am–F–C–G piano ballad — one of the best beginner-friendly pop songs for rich chord voicing.',
    verseChords: [
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
    ],
    verseMelody: [
      ['C5', 1.5], ['B4', 0.5], ['A4', 2],
      ['C5', 1.5], ['A4', 0.5], ['F4', 2],
      ['G4', 1], ['C5', 1], ['E5', 1], ['D5', 1],
      ['C5', 2], ['B4', 2],
    ],
    chorusMelody: [
      ['E5', 1.5], ['D5', 0.5], ['C5', 1], ['A4', 1],
      ['F5', 1.5], ['E5', 0.5], ['C5', 2],
      ['G5', 1.5], ['E5', 0.5], ['C5', 1], ['D5', 1],
      ['C5', 3], ['R', 1],
    ],
  },

  // 25. Sam Smith — I'm Not the Only One (F Major, 4/4, 82 BPM)
  {
    id: 'pop-im-not-the-only-one',
    title: "I'm Not the Only One",
    composer: 'Sam Smith',
    difficulty: 'early',
    bpm: 82,
    timeSignature: [4, 4],
    groove: 'stride',
    description:
      'Soulful, relaxed F–A7–Dm–Bb piano groove with classic R&B secondary dominant color.',
    verseChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'A2', lh: ['E3', 'G3'], rh: ['A4', 'C#5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['A4', 1], ['C5', 1], ['F5', 1.5], ['C5', 0.5],
      ['E5', 1.5], ['C#5', 0.5], ['A4', 2],
      ['D5', 1], ['F5', 1], ['A5', 1.5], ['F5', 0.5],
      ['D5', 2], ['Bb4', 2],
    ],
    chorusMelody: [
      ['F5', 1], ['G5', 0.5], ['A5', 0.5], ['F5', 1], ['C5', 1],
      ['E5', 1.5], ['D5', 0.5], ['C#5', 2],
      ['D5', 1], ['E5', 0.5], ['F5', 0.5], ['D5', 1], ['A4', 1],
      ['Bb4', 2], ['C5', 2],
    ],
  },

  // 26. Christina Perri — A Thousand Years (Bb Major, 6/8, 92 BPM)
  {
    id: 'pop-a-thousand-years',
    title: 'A Thousand Years',
    composer: 'Christina Perri',
    difficulty: 'beginner',
    bpm: 92,
    timeSignature: [6, 8],
    groove: 'sway-68',
    description:
      'Romantic 6/8 piano arpeggio ballad in Bb Major (Bb–Gm–Eb–F) beloved for weddings and lyrical touch.',
    verseChords: [
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['D4', 'F4', 'Bb4'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['D4', 'G4', 'Bb4'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['Eb4', 'G4', 'Bb4'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
    ],
    verseMelody: [
      ['F4', 1], ['Bb4', 0.5], ['D5', 1], ['C5', 0.5],
      ['Bb4', 1.5], ['G4', 1.5],
      ['Eb4', 1], ['G4', 0.5], ['Bb4', 1], ['A4', 0.5],
      ['F4', 3],
    ],
    chorusMelody: [
      ['D5', 1], ['F5', 0.5], ['Bb5', 1], ['F5', 0.5],
      ['D5', 1.5], ['Bb4', 1.5],
      ['G4', 1], ['Bb4', 0.5], ['Eb5', 1], ['D5', 0.5],
      ['C5', 2], ['A4', 1],
    ],
  },

  // 27. Christina Perri — Jar of Hearts (C Minor, 4/4, 75 BPM)
  {
    id: 'pop-jar-of-hearts',
    title: 'Jar of Hearts',
    composer: 'Christina Perri',
    difficulty: 'early',
    bpm: 75,
    timeSignature: [4, 4],
    groove: 'rolling-arp',
    description:
      'Dramatic, driving C-minor piano ballad with an unmistakable broken-chord motif (Cm–Eb–Bb–Fm).',
    verseChords: [
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'Eb5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['Ab4', 'C5', 'F5'] },
    ],
    verseMelody: [
      ['G4', 0.5], ['C5', 0.5], ['Eb5', 1], ['D5', 1], ['C5', 1],
      ['Bb4', 1], ['Eb5', 1], ['G5', 1.5], ['Eb5', 0.5],
      ['F5', 1], ['D5', 1], ['Bb4', 2],
      ['C5', 1.5], ['Ab4', 0.5], ['F4', 2],
    ],
    chorusMelody: [
      ['Eb5', 1], ['F5', 0.5], ['G5', 0.5], ['Eb5', 1], ['C5', 1],
      ['G5', 1.5], ['F5', 0.5], ['Eb5', 2],
      ['F5', 1], ['Eb5', 0.5], ['D5', 0.5], ['Bb4', 1], ['D5', 1],
      ['C5', 3], ['R', 1],
    ],
  },

  // 28. Lukas Graham — 7 Years (G Minor, 4/4, 120 BPM)
  {
    id: 'pop-7-years',
    title: '7 Years',
    composer: 'Lukas Graham',
    difficulty: 'early',
    bpm: 120,
    timeSignature: [4, 4],
    groove: 'staccato-pop',
    description:
      'Iconic nostalgic piano-pop anthem in G minor (Gm–Bb–Eb–F) with a crisp crystalline upper-register hook.',
    verseChords: [
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'Bb4', 'D5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
    ],
    introHook: [
      ['D5', 0.5], ['G5', 0.5], ['F5', 1], ['D5', 1], ['Bb4', 1],
      ['F5', 0.5], ['D5', 0.5], ['Bb4', 1], ['D5', 1], ['F5', 1],
      ['Eb5', 0.5], ['G5', 0.5], ['F5', 1], ['Eb5', 1], ['Bb4', 1],
      ['C5', 1], ['A4', 1], ['F4', 2],
    ],
    verseMelody: [
      ['G4', 0.5], ['Bb4', 0.5], ['D5', 1], ['C5', 1], ['Bb4', 1],
      ['F4', 0.5], ['Bb4', 0.5], ['D5', 1], ['F5', 2],
      ['Eb5', 1], ['D5', 0.5], ['C5', 0.5], ['Bb4', 1], ['G4', 1],
      ['A4', 2], ['F4', 2],
    ],
    chorusMelody: [
      ['G5', 1], ['F5', 0.5], ['D5', 0.5], ['Bb4', 1], ['D5', 1],
      ['F5', 1.5], ['D5', 0.5], ['Bb4', 2],
      ['G5', 1], ['F5', 0.5], ['Eb5', 0.5], ['Bb4', 1], ['Eb5', 1],
      ['F5', 3], ['R', 1],
    ],
  },

  // 29. Birdy — Skinny Love (A Minor, 4/4, 76 BPM)
  {
    id: 'pop-skinny-love',
    title: 'Skinny Love',
    composer: 'Birdy (Justin Vernon)',
    difficulty: 'early',
    bpm: 76,
    timeSignature: [4, 4],
    groove: 'rolling-arp',
    description:
      'Delicate, emotionally charged solo-piano indie ballad built on flowing Am–C–G–F arpeggios.',
    verseChords: [
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
    ],
    verseMelody: [
      ['E5', 1], ['C5', 0.5], ['A4', 0.5], ['C5', 1], ['E5', 1],
      ['G5', 1.5], ['E5', 0.5], ['C5', 2],
      ['D5', 1], ['B4', 0.5], ['G4', 0.5], ['B4', 1], ['D5', 1],
      ['C5', 2], ['A4', 2],
    ],
    chorusMelody: [
      ['A5', 1.5], ['G5', 0.5], ['E5', 1], ['C5', 1],
      ['G5', 1.5], ['E5', 0.5], ['C5', 2],
      ['G5', 1], ['F5', 0.5], ['D5', 0.5], ['B4', 1], ['D5', 1],
      ['C5', 3], ['R', 1],
    ],
  },

  // 30. Sara Bareilles — Love Song (G Minor, 4/4, 123 BPM)
  {
    id: 'pop-love-song',
    title: 'Love Song',
    composer: 'Sara Bareilles',
    difficulty: 'intermediate',
    bpm: 123,
    timeSignature: [4, 4],
    groove: 'syncopated-332',
    description:
      'Punchy, high-energy piano-pop anthem driven by syncopated Gm–Bb–C–Eb chords and playful melody.',
    verseChords: [
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'Bb4', 'D5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
    ],
    verseMelody: [
      ['G4', 0.5], ['Bb4', 0.5], ['D5', 1], ['Bb4', 0.5], ['G4', 0.5], ['D5', 1],
      ['F5', 1], ['D5', 0.5], ['Bb4', 0.5], ['F4', 2],
      ['G4', 0.5], ['C5', 0.5], ['E5', 1], ['D5', 1], ['C5', 1],
      ['Bb4', 2], ['G4', 2],
    ],
    chorusMelody: [
      ['G5', 1], ['F5', 0.5], ['D5', 0.5], ['Bb4', 1], ['D5', 1],
      ['F5', 1], ['D5', 0.5], ['C5', 0.5], ['Bb4', 2],
      ['E5', 1], ['D5', 0.5], ['C5', 0.5], ['G4', 1], ['C5', 1],
      ['Eb5', 2], ['D5', 2],
    ],
  },

  // 31. Ed Sheeran — Perfect (Ab Major, 6/8, 95 BPM)
  {
    id: 'pop-perfect',
    title: 'Perfect',
    composer: 'Ed Sheeran',
    difficulty: 'beginner',
    bpm: 95,
    timeSignature: [6, 8],
    groove: 'sway-68',
    description:
      'Tender 6/8 slow-dance piano ballad in Ab Major (Ab–Fm–Db–Eb) with warm swaying arpeggios.',
    verseChords: [
      { bass: 'Ab2', lh: ['Eb3', 'Ab3'], rh: ['C4', 'Eb4', 'Ab4'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['C4', 'F4', 'Ab4'] },
      { bass: 'Db2', lh: ['Ab2', 'Db3'], rh: ['Db4', 'F4', 'Ab4'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['Eb4', 'G4', 'Bb4'] },
    ],
    verseMelody: [
      ['Eb4', 0.5], ['Ab4', 1], ['Bb4', 0.5], ['C5', 1],
      ['C5', 1], ['Ab4', 0.5], ['F4', 1.5],
      ['Db4', 0.5], ['F4', 1], ['Ab4', 0.5], ['Bb4', 1],
      ['G4', 2], ['Eb4', 1],
    ],
    chorusMelody: [
      ['Eb5', 1], ['C5', 0.5], ['Ab4', 1], ['C5', 0.5],
      ['F5', 1], ['Eb5', 0.5], ['C5', 1.5],
      ['Db5', 1], ['C5', 0.5], ['Bb4', 1], ['Ab4', 0.5],
      ['Bb4', 2], ['Eb4', 1],
    ],
  },

  // 32. Ed Sheeran — Thinking Out Loud (D Major, 4/4, 79 BPM)
  {
    id: 'pop-thinking-out-loud',
    title: 'Thinking Out Loud',
    composer: 'Ed Sheeran',
    difficulty: 'early',
    bpm: 79,
    timeSignature: [4, 4],
    groove: 'stride',
    description:
      'Warm soul-ballad piano groove built on the signature D–D/F#–G–A walking bass progression.',
    verseChords: [
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'F#2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
    ],
    verseMelody: [
      ['F#4', 1], ['A4', 0.5], ['B4', 0.5], ['A4', 1], ['F#4', 1],
      ['D5', 1.5], ['B4', 0.5], ['A4', 2],
      ['G4', 1], ['B4', 1], ['D5', 1.5], ['B4', 0.5],
      ['A4', 2], ['E4', 2],
    ],
    chorusMelody: [
      ['F#5', 1.5], ['E5', 0.5], ['D5', 1], ['A4', 1],
      ['F#5', 1.5], ['E5', 0.5], ['D5', 2],
      ['G5', 1], ['F#5', 0.5], ['D5', 0.5], ['B4', 1], ['D5', 1],
      ['E5', 3], ['R', 1],
    ],
  },

  // 33. Ed Sheeran — Photograph (E Major, 4/4, 108 BPM)
  {
    id: 'pop-photograph',
    title: 'Photograph',
    composer: 'Ed Sheeran',
    difficulty: 'beginner',
    bpm: 108,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Nostalgic E–C#m–B–A piano ballad with crystal-clear chords and an emotional sing-along chorus.',
    verseChords: [
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'C#2', lh: ['G#2', 'C#3'], rh: ['G#4', 'C#5', 'E5'] },
      { bass: 'B1', lh: ['F#2', 'B2'], rh: ['F#4', 'B4', 'D#5'] },
      { bass: 'A1', lh: ['E2', 'A2'], rh: ['E4', 'A4', 'C#5'] },
    ],
    verseMelody: [
      ['G#4', 1], ['B4', 1], ['E5', 1], ['B4', 1],
      ['C#5', 1], ['G#4', 1], ['E4', 2],
      ['F#4', 1], ['B4', 1], ['D#5', 1], ['B4', 1],
      ['C#5', 2], ['A4', 2],
    ],
    chorusMelody: [
      ['E5', 1.5], ['F#5', 0.5], ['G#5', 1], ['E5', 1],
      ['G#5', 1.5], ['F#5', 0.5], ['E5', 2],
      ['F#5', 1], ['E5', 0.5], ['D#5', 0.5], ['B4', 1], ['D#5', 1],
      ['E5', 3], ['R', 1],
    ],
  },

  // 34. Billie Eilish — What Was I Made For? (C Major, 4/4, 78 BPM)
  {
    id: 'pop-what-was-i-made-for',
    title: 'What Was I Made For?',
    composer: 'Billie Eilish & FINNEAS',
    difficulty: 'beginner',
    bpm: 78,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Delicate, whisper-quiet C-major piano ballad built on luminous C–Em–F–G voicings and tender melodic leaps.',
    verseChords: [
      { bass: 'C3', lh: ['G3', 'C4'], rh: ['E4', 'G4', 'C5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['E4', 'G4', 'B4'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
    ],
    verseMelody: [
      ['E4', 1], ['G4', 1], ['C5', 1.5], ['B4', 0.5],
      ['B4', 2], ['G4', 2],
      ['A4', 1.5], ['G4', 0.5], ['F4', 2],
      ['F4', 2], ['E4', 2],
    ],
    chorusMelody: [
      ['C5', 1.5], ['B4', 0.5], ['G4', 1], ['E4', 1],
      ['B4', 1.5], ['A4', 0.5], ['G4', 2],
      ['A4', 1], ['C5', 1], ['E5', 1.5], ['D5', 0.5],
      ['C5', 3], ['R', 1],
    ],
  },

  // 35. Billie Eilish & Khalid — lovely (E Minor, 4/4, 115 BPM)
  {
    id: 'pop-billie-lovely',
    title: 'lovely',
    composer: 'Billie Eilish & Khalid',
    difficulty: 'early',
    bpm: 115,
    timeSignature: [4, 4],
    groove: 'rolling-arp',
    description:
      'Haunting chamber-pop piano piece in E minor driven by cinematic C–Em–Bm–Em broken chords.',
    verseChords: [
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['E4', 'G4', 'C5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G4', 'B4', 'E5'] },
      { bass: 'B1', lh: ['F#2', 'B2'], rh: ['F#4', 'B4', 'D5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['G4', 1], ['C5', 1], ['B4', 1], ['G4', 1],
      ['E5', 1.5], ['B4', 0.5], ['G4', 2],
      ['F#4', 1], ['B4', 1], ['D5', 1], ['B4', 1],
      ['E5', 2], ['B4', 2],
    ],
    chorusMelody: [
      ['E5', 1.5], ['D5', 0.5], ['C5', 1], ['G4', 1],
      ['G5', 1.5], ['F#5', 0.5], ['E5', 2],
      ['F#5', 1], ['D5', 1], ['B4', 2],
      ['E5', 3], ['R', 1],
    ],
  },

  // 36. Billie Eilish — when the party's over (A Major, 4/4, 83 BPM)
  {
    id: 'pop-when-the-partys-over',
    title: "when the party's over",
    composer: 'Billie Eilish & FINNEAS',
    difficulty: 'beginner',
    bpm: 83,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Serene, atmospheric A-major piano hymn featuring luminous F#m–A–E–Bm chords and crystal-clear vocal phrasing.',
    verseChords: [
      { bass: 'F#2', lh: ['C#3', 'F#3'], rh: ['A4', 'C#5', 'F#5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'B2', lh: ['F#3', 'B3'], rh: ['F#4', 'B4', 'D5'] },
    ],
    verseMelody: [
      ['C#5', 1.5], ['B4', 0.5], ['A4', 2],
      ['C#5', 1.5], ['E5', 0.5], ['C#5', 2],
      ['B4', 1.5], ['A4', 0.5], ['G#4', 2],
      ['A4', 2], ['F#4', 2],
    ],
    chorusMelody: [
      ['F#5', 1.5], ['E5', 0.5], ['C#5', 1], ['A4', 1],
      ['E5', 1.5], ['C#5', 0.5], ['A4', 2],
      ['E5', 1.5], ['D5', 0.5], ['B4', 2],
      ['B4', 2], ['A4', 2],
    ],
  },

  // 37. Taylor Swift — All Too Well (C Major, 4/4, 93 BPM)
  {
    id: 'pop-all-too-well',
    title: 'All Too Well',
    composer: 'Taylor Swift',
    difficulty: 'early',
    bpm: 93,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Storytelling C–G–Am–F pop-rock piano masterpiece that swells from quiet confession to anthemic bridge.',
    verseChords: [
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
    ],
    verseMelody: [
      ['E4', 0.5], ['G4', 0.5], ['C5', 1], ['C5', 1], ['G4', 1],
      ['B4', 1], ['D5', 1], ['B4', 1], ['G4', 1],
      ['C5', 1], ['E5', 1], ['C5', 1], ['A4', 1],
      ['A4', 2], ['F4', 2],
    ],
    chorusMelody: [
      ['E5', 1], ['E5', 0.5], ['D5', 0.5], ['C5', 1], ['G4', 1],
      ['D5', 1], ['D5', 0.5], ['C5', 0.5], ['B4', 2],
      ['E5', 1], ['D5', 0.5], ['C5', 0.5], ['A4', 1], ['C5', 1],
      ['F5', 1.5], ['E5', 0.5], ['C5', 2],
    ],
  },

  // 38. Taylor Swift — Lover (G Major, 6/8, 103 BPM)
  {
    id: 'pop-taylor-lover',
    title: 'Lover',
    composer: 'Taylor Swift',
    difficulty: 'early',
    bpm: 103,
    timeSignature: [6, 8],
    groove: 'sway-68',
    description:
      'Dreamy vintage 6/8 slow-dance piano waltz in G Major (G–D–C–G) with gentle swaying arpeggios.',
    verseChords: [
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'B4', 'D5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['E4', 'G4', 'C5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['E4', 'G4', 'C5'] },
    ],
    verseMelody: [
      ['B4', 1], ['D5', 0.5], ['G5', 1], ['D5', 0.5],
      ['F#5', 1], ['D5', 0.5], ['A4', 1.5],
      ['E5', 1], ['D5', 0.5], ['C5', 1], ['G4', 0.5],
      ['C5', 2], ['B4', 1],
    ],
    chorusMelody: [
      ['G5', 1.5], ['D5', 0.5], ['B4', 1],
      ['F#5', 1.5], ['D5', 0.5], ['A4', 1],
      ['E5', 1], ['D5', 0.5], ['C5', 1], ['G4', 0.5],
      ['G4', 2], ['D4', 1],
    ],
  },

  // 39. Taylor Swift — cardigan (Eb Major, 4/4, 130 BPM)
  {
    id: 'pop-cardigan',
    title: 'cardigan',
    composer: 'Taylor Swift',
    difficulty: 'intermediate',
    bpm: 130,
    timeSignature: [4, 4],
    groove: 'staccato-pop',
    description:
      'Crisp, moody indie-pop piano pulse in Eb Major (Cm–Bb–Ab–Eb) with bittersweet melodic syncopation.',
    verseChords: [
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'Eb5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'Ab1', lh: ['Eb2', 'Ab2'], rh: ['Ab4', 'C5', 'Eb5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
    ],
    verseMelody: [
      ['Eb5', 1], ['D5', 0.5], ['C5', 0.5], ['G4', 1], ['C5', 1],
      ['D5', 1], ['C5', 0.5], ['Bb4', 0.5], ['F4', 2],
      ['C5', 1], ['Bb4', 0.5], ['Ab4', 0.5], ['Eb4', 1], ['Ab4', 1],
      ['G4', 2], ['Bb4', 2],
    ],
    chorusMelody: [
      ['G5', 1], ['F5', 0.5], ['Eb5', 0.5], ['C5', 1], ['Eb5', 1],
      ['F5', 1.5], ['D5', 0.5], ['Bb4', 2],
      ['Eb5', 1], ['D5', 0.5], ['C5', 0.5], ['Ab4', 1], ['C5', 1],
      ['Bb4', 3], ['R', 1],
    ],
  },

  // 40. Alicia Keys — If I Ain't Got You (G Major, 6/8, 118 BPM)
  {
    id: 'pop-if-i-aint-got-you',
    title: "If I Ain't Got You",
    composer: 'Alicia Keys',
    difficulty: 'intermediate',
    bpm: 118,
    timeSignature: [6, 8],
    groove: 'sway-68',
    description:
      'Iconic R&B solo-piano showcase in 6/8 with cascading seventh-chord arpeggios (Gmaj7–Em7–Am7–D7).',
    verseChords: [
      { bass: 'G2', lh: ['D3', 'F#3'], rh: ['G4', 'B4', 'F#5'] },
      { bass: 'E2', lh: ['B2', 'D3'], rh: ['G4', 'B4', 'E5'] },
      { bass: 'A2', lh: ['E3', 'G3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'C3'], rh: ['F#4', 'A4', 'D5'] },
    ],
    introHook: [
      ['F#5', 0.5], ['D5', 0.5], ['B4', 0.5], ['G4', 0.5], ['B4', 0.5], ['D5', 0.5],
      ['E5', 0.5], ['B4', 0.5], ['G4', 0.5], ['E4', 0.5], ['G4', 0.5], ['B4', 0.5],
      ['C5', 0.5], ['A4', 0.5], ['E4', 0.5], ['G4', 0.5], ['A4', 0.5], ['C5', 0.5],
      ['D5', 0.5], ['A4', 0.5], ['F#4', 0.5], ['D4', 1.5],
    ],
    verseMelody: [
      ['B4', 1], ['D5', 0.5], ['F#5', 1], ['E5', 0.5],
      ['E5', 1], ['D5', 0.5], ['B4', 1.5],
      ['C5', 1], ['A4', 0.5], ['E4', 1], ['G4', 0.5],
      ['A4', 2], ['F#4', 1],
    ],
    chorusMelody: [
      ['G5', 1], ['F#5', 0.5], ['D5', 1], ['B4', 0.5],
      ['E5', 1], ['D5', 0.5], ['B4', 1.5],
      ['C5', 1], ['B4', 0.5], ['A4', 1], ['E4', 0.5],
      ['F#4', 2], ['D4', 1],
    ],
  },

  // 41. Alicia Keys — Fallin' (E Minor, 6/8, 96 BPM)
  {
    id: 'pop-alicia-fallin',
    title: "Fallin'",
    composer: 'Alicia Keys',
    difficulty: 'intermediate',
    bpm: 96,
    timeSignature: [6, 8],
    groove: 'sway-68',
    description:
      'Dramatic gospel-R&B 6/8 piano classic powered by the hypnotic Em–Bm7 groove and soaring vocal lines.',
    verseChords: [
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G4', 'B4', 'E5'] },
      { bass: 'B1', lh: ['F#2', 'A2'], rh: ['F#4', 'B4', 'D5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G4', 'B4', 'E5'] },
      { bass: 'B1', lh: ['F#2', 'A2'], rh: ['F#4', 'B4', 'D5'] },
    ],
    verseMelody: [
      ['B4', 1], ['E5', 0.5], ['G5', 1], ['F#5', 0.5],
      ['F#5', 1], ['D5', 0.5], ['B4', 1.5],
      ['E5', 1], ['D5', 0.5], ['B4', 1], ['G4', 0.5],
      ['F#4', 2], ['B4', 1],
    ],
    chorusMelody: [
      ['G5', 1], ['F#5', 0.5], ['E5', 1], ['B4', 0.5],
      ['D5', 1], ['B4', 0.5], ['F#4', 1.5],
      ['E5', 1], ['G5', 0.5], ['B5', 1], ['G5', 0.5],
      ['F#5', 2], ['D5', 1],
    ],
  },

  // 42. Alicia Keys — No One (E Major, 4/4, 90 BPM)
  {
    id: 'pop-alicia-no-one',
    title: 'No One',
    composer: 'Alicia Keys',
    difficulty: 'early',
    bpm: 90,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'Soaring, uplifting E–B–C#m–A pop-soul piano ballad with bold gospel block chords.',
    verseChords: [
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
      { bass: 'B1', lh: ['F#2', 'B2'], rh: ['F#4', 'B4', 'D#5'] },
      { bass: 'C#2', lh: ['G#2', 'C#3'], rh: ['G#4', 'C#5', 'E5'] },
      { bass: 'A1', lh: ['E2', 'A2'], rh: ['E4', 'A4', 'C#5'] },
    ],
    verseMelody: [
      ['B4', 1], ['G#4', 0.5], ['E4', 0.5], ['G#4', 1], ['B4', 1],
      ['D#5', 1], ['B4', 0.5], ['F#4', 0.5], ['B4', 2],
      ['C#5', 1], ['E5', 1], ['C#5', 1], ['G#4', 1],
      ['A4', 2], ['E4', 2],
    ],
    chorusMelody: [
      ['E5', 1], ['G#5', 1], ['F#5', 1], ['E5', 1],
      ['F#5', 1.5], ['D#5', 0.5], ['B4', 2],
      ['E5', 1], ['C#5', 0.5], ['E5', 0.5], ['G#5', 1.5], ['E5', 0.5],
      ['C#5', 2], ['A4', 2],
    ],
  },

  // 43. Billy Joel — Vienna (Bb Major, 4/4, 124 BPM)
  {
    id: 'pop-billy-joel-vienna',
    title: 'Vienna',
    composer: 'Billy Joel',
    difficulty: 'intermediate',
    bpm: 124,
    timeSignature: [4, 4],
    groove: 'stride',
    description:
      'Beloved European-cafe piano classic in Bb Major with warm stride accompaniment and rich descending bass lines.',
    verseChords: [
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'Bb4', 'D5'] },
      { bass: 'F2', lh: ['D3', 'F3'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
    ],
    chorusChords: [
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'Bb4', 'D5'] },
    ],
    verseMelody: [
      ['D5', 1], ['C5', 0.5], ['Bb4', 0.5], ['G4', 1], ['Bb4', 1],
      ['D5', 1], ['C5', 0.5], ['Bb4', 0.5], ['F4', 2],
      ['G4', 1], ['Bb4', 1], ['Eb5', 1.5], ['D5', 0.5],
      ['C5', 2], ['A4', 2],
    ],
    chorusMelody: [
      ['G5', 1.5], ['F5', 0.5], ['Eb5', 1], ['Bb4', 1],
      ['F5', 1.5], ['Eb5', 0.5], ['C5', 2],
      ['D5', 1], ['C5', 0.5], ['Bb4', 0.5], ['F5', 1.5], ['D5', 0.5],
      ['D5', 3], ['R', 1],
    ],
  },

  // 44. Queen — Don't Stop Me Now (F Major, 4/4, 156 BPM)
  {
    id: 'pop-dont-stop-me-now',
    title: "Don't Stop Me Now",
    composer: 'Queen (Freddie Mercury)',
    difficulty: 'advanced',
    bpm: 156,
    timeSignature: [4, 4],
    groove: 'stride',
    description:
      'High-energy rock-piano tour de force in F Major with exuberant stride bass and celebratory melodies.',
    verseChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['G4', 'Bb4', 'D5'] },
    ],
    chorusChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
    ],
    verseMelody: [
      ['F4', 0.5], ['A4', 0.5], ['C5', 1], ['D5', 0.5], ['C5', 0.5], ['A4', 1],
      ['C5', 1], ['E5', 1], ['C5', 1], ['A4', 1],
      ['D5', 1], ['F5', 1], ['D5', 1], ['A4', 1],
      ['Bb4', 1.5], ['A4', 0.5], ['G4', 2],
    ],
    chorusMelody: [
      ['F5', 0.5], ['F5', 0.5], ['G5', 1], ['A5', 1], ['F5', 1],
      ['F5', 0.5], ['E5', 0.5], ['D5', 1], ['A4', 2],
      ['D5', 0.5], ['D5', 0.5], ['F5', 1], ['D5', 1], ['Bb4', 1],
      ['C5', 2], ['G5', 2],
    ],
  },

  // 45. Elton John — Bennie and the Jets (G Major, 4/4, 67 BPM)
  {
    id: 'pop-bennie-and-the-jets',
    title: 'Bennie and the Jets',
    composer: 'Elton John',
    difficulty: 'intermediate',
    bpm: 67,
    timeSignature: [4, 4],
    groove: 'staccato-pop',
    description:
      'Unmistakable heavy stomping jazz-pop piano groove built on lush Gmaj7–Am7–D9 chord slams.',
    verseChords: [
      { bass: 'A2', lh: ['E3', 'G3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'C3'], rh: ['F#4', 'A4', 'E5'] },
      { bass: 'G2', lh: ['D3', 'F#3'], rh: ['G4', 'B4', 'F#5'] },
      { bass: 'E2', lh: ['B2', 'D3'], rh: ['G4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['G4', 0.5], ['A4', 0.5], ['C5', 1], ['A4', 1], ['G4', 1],
      ['F#4', 1], ['A4', 1], ['E5', 1.5], ['D5', 0.5],
      ['B4', 1], ['D5', 1], ['F#5', 1], ['D5', 1],
      ['E5', 2], ['B4', 2],
    ],
    chorusMelody: [
      ['C5', 1], ['E5', 1], ['G5', 1], ['E5', 1],
      ['F#5', 1.5], ['E5', 0.5], ['D5', 2],
      ['G5', 1], ['F#5', 0.5], ['D5', 0.5], ['B4', 1], ['D5', 1],
      ['E5', 3], ['R', 1],
    ],
  },

  // 46. Elton John — I'm Still Standing (Bb Minor, 4/4, 176 BPM)
  {
    id: 'pop-im-still-standing',
    title: "I'm Still Standing",
    composer: 'Elton John',
    difficulty: 'advanced',
    bpm: 176,
    timeSignature: [4, 4],
    groove: 'stride',
    description:
      'High-octane rock-and-roll piano showcase with unstoppable upbeat bounce and triumphant chorus chords.',
    verseChords: [
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['Bb4', 'Db5', 'F5'] },
      { bass: 'Eb2', lh: ['Bb2', 'Eb3'], rh: ['G4', 'Bb4', 'Eb5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'Bb2', lh: ['F3', 'Bb3'], rh: ['Bb4', 'Db5', 'F5'] },
    ],
    verseMelody: [
      ['Bb4', 1], ['Db5', 1], ['F5', 1], ['Db5', 1],
      ['Eb5', 1], ['G5', 1], ['Eb5', 1], ['Bb4', 1],
      ['F5', 1], ['Eb5', 1], ['C5', 1], ['A4', 1],
      ['Bb4', 2], ['F4', 2],
    ],
    chorusMelody: [
      ['F5', 1], ['F5', 1], ['Ab5', 1], ['F5', 1],
      ['G5', 1], ['Eb5', 1], ['Bb4', 2],
      ['F5', 1], ['Eb5', 1], ['C5', 1], ['A4', 1],
      ['Bb4', 3], ['R', 1],
    ],
  },

  // 47. Bill Withers — Lean on Me (C Major, 4/4, 76 BPM)
  {
    id: 'pop-lean-on-me',
    title: 'Lean on Me',
    composer: 'Bill Withers',
    difficulty: 'beginner',
    bpm: 76,
    timeSignature: [4, 4],
    groove: 'ballad-pulse',
    description:
      'One of the all-time greatest beginner piano grooves — warm stepwise C–Dm–Em–F soul chords and joyful chorus.',
    verseChords: [
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['E4', 'G4', 'C5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['F4', 'A4', 'C5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['E4', 'G4', 'C5'] },
      { bass: 'G2', lh: ['D3', 'G3'], rh: ['D4', 'G4', 'B4'] },
    ],
    introHook: [
      ['C5', 1.5], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['F5', 1],
      ['F5', 1.5], ['F5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 1],
      ['C5', 1.5], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['E5', 1],
      ['D5', 2], ['G4', 2],
    ],
    verseMelody: [
      ['E4', 0.5], ['G4', 0.5], ['C5', 1], ['D5', 0.5], ['E5', 0.5], ['C5', 1],
      ['F5', 1.5], ['E5', 0.5], ['D5', 1], ['C5', 1],
      ['E5', 1], ['D5', 0.5], ['C5', 0.5], ['G4', 2],
      ['D5', 2], ['B4', 2],
    ],
    chorusMelody: [
      ['G5', 1], ['E5', 1], ['C5', 2],
      ['F5', 1], ['A5', 1], ['F5', 2],
      ['E5', 1], ['D5', 0.5], ['C5', 0.5], ['G4', 2],
      ['D5', 2], ['C5', 2],
    ],
  },

  // 48. Ben E. King — Stand by Me (A Major, 4/4, 118 BPM)
  {
    id: 'pop-stand-by-me',
    title: 'Stand by Me',
    composer: 'Ben E. King',
    difficulty: 'beginner',
    bpm: 118,
    timeSignature: [4, 4],
    groove: 'syncopated-332',
    description:
      'Timeless classic soul-pop progression (A–F#m–D–E) with the iconic syncopated bass groove.',
    verseChords: [
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
      { bass: 'F#2', lh: ['C#3', 'F#3'], rh: ['A4', 'C#5', 'F#5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['A4', 1], ['C#5', 1], ['E5', 1.5], ['C#5', 0.5],
      ['C#5', 1.5], ['A4', 0.5], ['F#4', 2],
      ['F#4', 1], ['A4', 1], ['D5', 1.5], ['B4', 0.5],
      ['B4', 2], ['G#4', 2],
    ],
    chorusMelody: [
      ['E5', 1.5], ['C#5', 0.5], ['A4', 2],
      ['F#5', 1.5], ['C#5', 0.5], ['A4', 2],
      ['D5', 1], ['C#5', 0.5], ['B4', 0.5], ['A4', 1], ['F#4', 1],
      ['B4', 2], ['A4', 2],
    ],
  },

  // 49. Elvis Presley — Can't Help Falling in Love (F Major, 6/8, 100 BPM)
  {
    id: 'pop-cant-help-falling-in-love',
    title: "Can't Help Falling in Love",
    composer: 'Elvis Presley',
    difficulty: 'beginner',
    bpm: 100,
    timeSignature: [6, 8],
    groove: 'sway-68',
    description:
      'Timeless tender 6/8 piano arpeggio ballad in F Major (F–Am–Dm–Bb–C) — effortless and lyrical.',
    verseChords: [
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F5'] },
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
    ],
    chorusChords: [
      { bass: 'Bb1', lh: ['F2', 'Bb2'], rh: ['F4', 'Bb4', 'D5'] },
      { bass: 'C2', lh: ['G2', 'C3'], rh: ['G4', 'C5', 'E5'] },
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['A4', 'D5', 'F5'] },
      { bass: 'F2', lh: ['C3', 'F3'], rh: ['A4', 'C5', 'F5'] },
    ],
    verseMelody: [
      ['F4', 1.5], ['C5', 1.5],
      ['F4', 1], ['G4', 0.5], ['A4', 1.5],
      ['Bb4', 1], ['A4', 0.5], ['G4', 1.5],
      ['D4', 1.5], ['F4', 1.5],
    ],
    chorusMelody: [
      ['Bb4', 1], ['C5', 0.5], ['D5', 1.5],
      ['C5', 1], ['Bb4', 0.5], ['G4', 1.5],
      ['A4', 1], ['G4', 0.5], ['F4', 1.5],
      ['F4', 3],
    ],
  },

  // 50. Coldplay — A Sky Full of Stars (F# Minor, 4/4, 125 BPM)
  {
    id: 'pop-sky-full-of-stars',
    title: 'A Sky Full of Stars',
    composer: 'Coldplay',
    difficulty: 'intermediate',
    bpm: 125,
    timeSignature: [4, 4],
    groove: 'syncopated-332',
    description:
      'Euphoric dance-pop piano anthem driven by shimmering D–F#m–A–E syncopated chords and ecstatic hooks.',
    verseChords: [
      { bass: 'D2', lh: ['A2', 'D3'], rh: ['F#4', 'A4', 'D5'] },
      { bass: 'F#2', lh: ['C#3', 'F#3'], rh: ['A4', 'C#5', 'F#5'] },
      { bass: 'A2', lh: ['E3', 'A3'], rh: ['A4', 'C#5', 'E5'] },
      { bass: 'E2', lh: ['B2', 'E3'], rh: ['G#4', 'B4', 'E5'] },
    ],
    verseMelody: [
      ['F#4', 1], ['A4', 1], ['D5', 1], ['C#5', 1],
      ['C#5', 1], ['A4', 1], ['F#4', 2],
      ['A4', 1], ['C#5', 1], ['E5', 1], ['D5', 1],
      ['B4', 2], ['G#4', 2],
    ],
    chorusMelody: [
      ['F#5', 1], ['F#5', 0.5], ['E5', 0.5], ['D5', 1], ['A4', 1],
      ['F#5', 1], ['F#5', 0.5], ['E5', 0.5], ['C#5', 2],
      ['E5', 1], ['E5', 0.5], ['D5', 0.5], ['C#5', 1], ['A4', 1],
      ['B4', 3], ['R', 1],
    ],
  },
];

export const POP_PIANO_SONGS: SongData[] = POP_SONG_SPECS.map(buildPopSong);
