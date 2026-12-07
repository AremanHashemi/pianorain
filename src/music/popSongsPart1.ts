import { buildCompactSong } from './classicSongs';
import type { SongData } from './midiParser';
import {
  arp8Bar,
  broken4Bar,
  chordAt,
  concatBars,
  customBar,
  driving8thBar,
  hymnBar,
  oscillateBar,
  pulseBar,
  split2Bar,
  sync332Bar,
  waltz34Bar,
} from './popArranger';

export const POP_PIANO_SONGS_PART_1: SongData[] = [
  // 1. SNOW PATROL — CHASING CARS (A Major, 4/4, 104 BPM)
  // Iconic 2-bar-per-chord oscillating riff: A -> E/G# -> D -> A
  buildCompactSong(
    {
      id: 'pop-chasing-cars',
      title: 'Chasing Cars',
      composer: 'Snow Patrol (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 104,
      timeSignature: [4, 4],
      description:
        'Authentic Snow Patrol arrangement: signature 2-bar oscillating A–E/G#–D–A riff building from a quiet intro into full anthem chorus chords.',
    },
    (() => {
      const riff8 = (vel = 0.72, bassOct = false) => [
        oscillateBar('A4', 'E5', bassOct ? ['A2', 'A3'] : ['A2'], 4, vel, 0.56),
        oscillateBar('A4', 'E5', bassOct ? ['A2', 'A3'] : ['A2'], 4, vel, 0.54),
        oscillateBar('G#4', 'E5', bassOct ? ['G#2', 'G#3'] : ['G#2'], 4, vel, 0.56),
        oscillateBar('G#4', 'E5', bassOct ? ['G#2', 'G#3'] : ['G#2'], 4, vel, 0.54),
        oscillateBar('D4', 'E5', bassOct ? ['D2', 'D3'] : ['D2'], 4, vel, 0.56),
        oscillateBar('D4', 'E5', bassOct ? ['D2', 'D3'] : ['D2'], 4, vel, 0.54),
        oscillateBar('A4', 'E5', bassOct ? ['A2', 'A3'] : ['A2'], 4, vel, 0.56),
        oscillateBar('A4', 'E5', bassOct ? ['A2', 'A3'] : ['A2'], 4, vel, 0.54),
      ];
      const chorus8 = (vel = 0.82, driving = false) => {
        const fn = driving ? driving8thBar : pulseBar;
        return [
          fn(['A4', 'C#5', 'E5'], ['A2', 'E3'], 4, vel, 0.68),
          fn(['A4', 'C#5', 'E5'], ['A2', 'E3'], 4, vel, 0.66),
          fn(['G#4', 'B4', 'E5'], ['G#2', 'E3'], 4, vel, 0.68),
          fn(['G#4', 'B4', 'E5'], ['G#2', 'E3'], 4, vel, 0.66),
          fn(['A4', 'D5', 'F#5'], ['D2', 'A2'], 4, vel + 0.02, 0.7),
          fn(['A4', 'D5', 'E5'], ['D2', 'A2'], 4, vel + 0.02, 0.68),
          fn(['A4', 'C#5', 'E5'], ['A2', 'E3'], 4, vel, 0.68),
          fn(['A4', 'C#5', 'E5'], ['A2', 'E3'], 4, vel - 0.02, 0.66),
        ];
      };
      return concatBars([
        // Intro + Verse 1 (iconic pure oscillating riff)
        ...riff8(0.68, false),
        ...riff8(0.74, true),
        // Chorus 1: "If I lay here..."
        ...chorus8(0.8, false),
        // Climactic Chorus 2 (driving 8th-note stadium build)
        ...chorus8(0.84, true),
        // Tender outro returning to the signature A-E shimmer
        oscillateBar('A4', 'E5', ['A2'], 4, 0.66, 0.5),
        hymnBar(['A4', 'C#5', 'E5'], ['A2', 'E3', 'A3'], 4, false, 0.68, 0.56),
      ]);
    })()
  ),

  // 2. COLDPLAY — FIX YOU (Eb Major, 4/4, 70 BPM)
  // Hushed Eb – Gm7 – Cm7 – Bb6 hymn chords -> Ab – Eb – Bb chorus -> driving 8th-note climax
  buildCompactSong(
    {
      id: 'pop-fix-you',
      title: 'Fix You',
      composer: 'Coldplay (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 70,
      timeSignature: [4, 4],
      description:
        'Authentic Eb Major hymn-style organ/piano voicings (Eb–Gm7–Cm7–Bb6), warm Ab–Eb–Bb chorus, and the uplifting eighth-note finale.',
    },
    (() => {
      const verse4 = (reStrike: boolean, vel = 0.72) => [
        hymnBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Bb2'], 4, reStrike, vel, 0.58),
        hymnBar(['Bb3', 'D4', 'G4'], ['G2', 'D3'], 4, reStrike, vel, 0.58),
        hymnBar(['Bb3', 'Eb4', 'G4'], ['C2', 'G2'], 4, reStrike, vel, 0.58),
        hymnBar(['Bb3', 'D4', 'F4'], ['Bb1', 'F2'], 4, reStrike, vel, 0.58),
      ];
      const chorus4 = (vel = 0.8) => [
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Eb3'], 4, 1, vel, 0.66),
        pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Bb2'], 4, 1, vel, 0.66),
        pulseBar(['Bb3', 'D4', 'F4'], ['Bb1', 'F2'], 4, 1, vel, 0.66),
        pulseBar(['Bb3', 'D4', 'F4'], ['Bb1', 'F2'], 4, 1, vel - 0.02, 0.64),
      ];
      return concatBars([
        // Intro (4 bars) + Verse 1 (8 bars)
        ...verse4(false, 0.66),
        ...verse4(true, 0.72),
        ...verse4(true, 0.75),
        // Chorus 1: "Lights will guide you home..."
        ...chorus4(0.8),
        ...chorus4(0.82),
        // Iconic Driving Climax (Eb -> Ab -> Eb -> Bb -> Cm -> Ab -> Eb -> Bb)
        driving8thBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 0.84, 0.7),
        driving8thBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Ab3'], 4, 0.86, 0.72),
        driving8thBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 0.84, 0.7),
        driving8thBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 0.84, 0.7),
        driving8thBar(['Eb4', 'G4', 'C5'], ['C2', 'C3'], 4, 0.86, 0.72),
        driving8thBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Ab3'], 4, 0.88, 0.74),
        driving8thBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 0.84, 0.7),
        driving8thBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 0.82, 0.68),
        // Quiet final hymn resolution
        ...verse4(false, 0.64),
        hymnBar(['Bb3', 'Eb4', 'G4', 'Eb5'], ['Eb2', 'Bb2', 'Eb3'], 4, false, 0.68, 0.56),
      ]);
    })()
  ),

  // 3. COLDPLAY — VIVA LA VIDA (Ab Major, 4/4, 138 BPM)
  // Signature syncopated string-piano rhythm: Db -> Eb (anticipated on beat 4&) -> Ab -> Fm (anticipated on 4&)
  buildCompactSong(
    {
      id: 'pop-viva-la-vida',
      title: 'Viva la Vida',
      composer: 'Coldplay (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 138,
      timeSignature: [4, 4],
      description:
        'Iconic Coldplay syncopated string-piano rhythm on Db–Eb–Ab–Fm where chords anticipate the barline on the "and" of beat 4.',
    },
    (() => {
      const vivaCycle4 = (vel = 0.8, octaves = false) => [
        // Bar 1-2: Db (beats 0, 1, 2, 3) -> Eb anticipates on 3.5 and pulses through bar 2!
        customBar(8, (b) => [
          ...chordAt(octaves ? ['Db2', 'Db3'] : ['Db2', 'Ab2'], b, 3.4, 'left', 0.68),
          ...chordAt(['Db4', 'F4', 'Ab4'], b + 0, 0.85, 'right', vel),
          ...chordAt(['Db4', 'F4', 'Ab4'], b + 1, 0.85, 'right', vel - 0.04),
          ...chordAt(['Db4', 'F4', 'Ab4'], b + 2, 0.85, 'right', vel - 0.02),
          ...chordAt(['Db4', 'F4', 'Ab4'], b + 3, 0.45, 'right', vel - 0.04),
          // Anticipated Eb on beat 3.5!
          ...chordAt(octaves ? ['Eb2', 'Eb3'] : ['Eb2', 'Bb2'], b + 3.5, 4.4, 'left', 0.7),
          ...chordAt(['Eb4', 'G4', 'Bb4'], b + 3.5, 0.9, 'right', vel + 0.04),
          ...chordAt(['Eb4', 'G4', 'Bb4'], b + 4.5, 0.9, 'right', vel),
          ...chordAt(['Eb4', 'G4', 'Bb4'], b + 5.5, 0.9, 'right', vel - 0.02),
          ...chordAt(['Eb4', 'G4', 'Bb4'], b + 6.5, 0.7, 'right', vel - 0.04),
          ...chordAt(['Eb4', 'G4', 'Bb4'], b + 7.25, 0.65, 'right', vel - 0.04),
        ]),
        // Bar 3-4: Ab (beats 0, 1, 2, 3) -> Fm anticipates on 3.5 and pulses through bar 4!
        customBar(8, (b) => [
          ...chordAt(octaves ? ['Ab2', 'Ab3'] : ['Ab2', 'Eb3'], b, 3.4, 'left', 0.68),
          ...chordAt(['C4', 'Eb4', 'Ab4'], b + 0, 0.85, 'right', vel),
          ...chordAt(['C4', 'Eb4', 'Ab4'], b + 1, 0.85, 'right', vel - 0.04),
          ...chordAt(['C4', 'Eb4', 'Ab4'], b + 2, 0.85, 'right', vel - 0.02),
          ...chordAt(['C4', 'Eb4', 'Ab4'], b + 3, 0.45, 'right', vel - 0.04),
          // Anticipated Fm on beat 3.5!
          ...chordAt(octaves ? ['F2', 'F3'] : ['F2', 'C3'], b + 3.5, 4.4, 'left', 0.7),
          ...chordAt(['C4', 'F4', 'Ab4'], b + 3.5, 0.9, 'right', vel + 0.04),
          ...chordAt(['C4', 'F4', 'Ab4'], b + 4.5, 0.9, 'right', vel),
          ...chordAt(['C4', 'F4', 'Ab4'], b + 5.5, 0.9, 'right', vel - 0.02),
          ...chordAt(['C4', 'F4', 'Ab4'], b + 6.5, 0.7, 'right', vel - 0.04),
          ...chordAt(['C4', 'F4', 'Ab4'], b + 7.25, 0.65, 'right', vel - 0.04),
        ]),
      ];

      return concatBars([
        // Intro (4 bars)
        ...vivaCycle4(0.76, false),
        // Verse 1 (8 bars)
        ...vivaCycle4(0.78, false),
        ...vivaCycle4(0.8, false),
        // Chorus 1: "I hear Jerusalem bells a-ringing..." (8 bars, fuller octaves)
        ...vivaCycle4(0.84, true),
        ...vivaCycle4(0.86, true),
        // Oh-oh-oh Chant Bridge (4 bars)
        ...vivaCycle4(0.82, true),
        // Final Chorus + Resolution
        ...vivaCycle4(0.88, true),
        hymnBar(['C4', 'Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3', 'Ab3'], 4, false, 0.8, 0.68),
      ]);
    })()
  ),

  // 4. COLDPLAY — YELLOW (B Major, 4/4, 86 BPM)
  buildCompactSong(
    {
      id: 'pop-yellow',
      title: 'Yellow',
      composer: 'Coldplay (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 86,
      timeSignature: [4, 4],
      description:
        'Warm B-major anthem (B – F# – E – B) with gentle pulsing chords, soaring E–G#m–F# chorus, and shimmering acoustic-piano voicings.',
    },
    (() => {
      const verse8 = (vel = 0.76) => [
        pulseBar(['B3', 'D#4', 'F#4'], ['B2', 'F#3'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'D#4', 'F#4'], ['B2', 'F#3'], 4, 1, vel - 0.02, 0.6),
        pulseBar(['A#3', 'C#4', 'F#4'], ['F#2', 'C#3'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'C#4', 'F#4'], ['F#2', 'C#3'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], 4, 1, vel + 0.02, 0.64),
        pulseBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'D#4', 'F#4'], ['B2', 'F#3'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'D#4', 'F#4'], ['B2', 'F#3'], 4, 1, vel - 0.02, 0.6),
      ];
      const chorus8 = (vel = 0.84) => [
        driving8thBar(['B3', 'E4', 'G#4'], ['E2', 'E3'], 4, vel, 0.68),
        driving8thBar(['B3', 'D#4', 'G#4'], ['G#2', 'G#3'], 4, vel, 0.68),
        driving8thBar(['A#3', 'C#4', 'F#4'], ['F#2', 'F#3'], 4, vel, 0.68),
        driving8thBar(['B3', 'E4', 'G#4'], ['E2', 'E3'], 4, vel, 0.68),
        driving8thBar(['B3', 'E4', 'G#4'], ['E2', 'E3'], 4, vel + 0.02, 0.7),
        driving8thBar(['B3', 'D#4', 'G#4'], ['G#2', 'G#3'], 4, vel + 0.02, 0.7),
        driving8thBar(['A#3', 'C#4', 'F#4'], ['F#2', 'F#3'], 4, vel, 0.68),
        hymnBar(['B3', 'D#4', 'F#4'], ['B2', 'F#3'], 4, true, vel - 0.06, 0.62),
      ];
      return concatBars([
        ...verse8(0.74),
        ...chorus8(0.82),
        ...verse8(0.78),
        ...chorus8(0.84),
        hymnBar(['B3', 'D#4', 'F#4', 'B4'], ['B2', 'F#3', 'B3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 5. KEANE — SOMEWHERE ONLY WE KNOW (A Major, 4/4, 86 BPM)
  // Signature driving eighth-note piano riff in A Major (A -> A/G# -> Bm7 -> E)
  buildCompactSong(
    {
      id: 'pop-somewhere-only-we-know',
      title: 'Somewhere Only We Know',
      composer: 'Keane (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 86,
      timeSignature: [4, 4],
      description:
        'Iconic British piano-pop groove driven by steady eighth-note chords on A–A/G#–Bm7–E with the famous top-note turnaround and soaring F#m–C#m–D–E chorus.',
    },
    (() => {
      const keaneVerse4 = (vel = 0.76) => [
        // A major with signature B4-A4 8th-note flicker on beat 4
        customBar(4, (b) => [
          ...chordAt(['A2', 'E3'], b, 4, 'left', 0.64),
          ...chordAt(['C#4', 'E4', 'A4'], b + 0, 0.45, 'right', vel),
          ...chordAt(['C#4', 'E4', 'A4'], b + 0.5, 0.45, 'right', vel - 0.08),
          ...chordAt(['C#4', 'E4', 'A4'], b + 1.0, 0.45, 'right', vel - 0.03),
          ...chordAt(['C#4', 'E4', 'A4'], b + 1.5, 0.45, 'right', vel - 0.08),
          ...chordAt(['C#4', 'E4', 'A4'], b + 2.0, 0.45, 'right', vel),
          ...chordAt(['C#4', 'E4', 'A4'], b + 2.5, 0.45, 'right', vel - 0.08),
          ...chordAt(['C#4', 'E4', 'B4'], b + 3.0, 0.45, 'right', vel + 0.02),
          ...chordAt(['C#4', 'E4', 'A4'], b + 3.5, 0.45, 'right', vel - 0.04),
        ]),
        // A/G# (E/G#)
        driving8thBar(['B3', 'E4', 'G#4'], ['G#2', 'E3'], 4, vel, 0.64),
        // Bm7
        driving8thBar(['D4', 'F#4', 'A4'], ['B2', 'F#3'], 4, vel, 0.64),
        // E with sus4 -> E resolution
        customBar(4, (b) => [
          ...chordAt(['E2', 'B2'], b, 4, 'left', 0.64),
          ...chordAt(['B3', 'E4', 'A4'], b + 0, 0.45, 'right', vel),
          ...chordAt(['B3', 'E4', 'A4'], b + 0.5, 0.45, 'right', vel - 0.08),
          ...chordAt(['B3', 'E4', 'G#4'], b + 1.0, 0.45, 'right', vel),
          ...chordAt(['B3', 'E4', 'G#4'], b + 1.5, 0.45, 'right', vel - 0.08),
          ...chordAt(['B3', 'E4', 'G#4'], b + 2.0, 0.45, 'right', vel),
          ...chordAt(['B3', 'E4', 'G#4'], b + 2.5, 0.45, 'right', vel - 0.08),
          ...chordAt(['B3', 'E4', 'G#4'], b + 3.0, 0.45, 'right', vel - 0.02),
          ...chordAt(['B3', 'E4', 'G#4'], b + 3.5, 0.45, 'right', vel - 0.06),
        ]),
      ];
      const chorus4 = (vel = 0.84) => [
        driving8thBar(['C#4', 'F#4', 'A4'], ['F#2', 'F#3'], 4, vel, 0.7),
        driving8thBar(['C#4', 'E4', 'G#4'], ['C#2', 'C#3'], 4, vel, 0.68),
        driving8thBar(['D4', 'F#4', 'A4'], ['D2', 'D3'], 4, vel + 0.02, 0.7),
        driving8thBar(['B3', 'E4', 'G#4'], ['E2', 'E3'], 4, vel + 0.02, 0.7),
      ];
      return concatBars([
        ...keaneVerse4(0.72),
        ...keaneVerse4(0.76),
        ...keaneVerse4(0.78),
        ...chorus4(0.84),
        ...chorus4(0.86),
        ...keaneVerse4(0.76),
        ...chorus4(0.86),
        hymnBar(['C#4', 'E4', 'A4'], ['A2', 'E3', 'A3'], 4, false, 0.74, 0.62),
      ]);
    })()
  ),

  // 6. THE FRAY — HOW TO SAVE A LIFE (Bb Major, 4/4, 122 BPM)
  buildCompactSong(
    {
      id: 'pop-how-to-save-a-life',
      title: 'How to Save a Life',
      composer: 'The Fray (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 122,
      timeSignature: [4, 4],
      description:
        'Iconic Bb Major piano-rock hook (Bb–F/A–Gm7–F) with crisp syncopated rhythms and soaring Eb–F–Bb–Gm chorus.',
    },
    (() => {
      const verse4 = (vel = 0.78) => [
        sync332Bar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], vel, 0.64),
        sync332Bar(['C4', 'F4', 'A4'], ['A2', 'F3'], vel, 0.64),
        sync332Bar(['D4', 'F4', 'Bb4'], ['G2', 'D3'], vel, 0.64),
        sync332Bar(['C4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.64),
      ];
      const chorus4 = (vel = 0.84) => [
        driving8thBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, vel, 0.7),
        driving8thBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, vel, 0.7),
        split2Bar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], ['C4', 'F4', 'A4'], ['A2', 'F3'], vel, 0.68),
        driving8thBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], 4, vel, 0.7),
      ];
      return concatBars([
        ...verse4(0.74),
        ...verse4(0.78),
        ...verse4(0.8),
        ...chorus4(0.84),
        ...chorus4(0.86),
        // Bridge (Eb -> F -> Gm -> F)
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, 0.82, 0.66),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, 0.82, 0.66),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, 0.84, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, 0.84, 0.68),
        ...chorus4(0.86),
        hymnBar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3', 'Bb3'], 4, false, 0.76, 0.64),
      ]);
    })()
  ),

  // 7. THE FRAY — YOU FOUND ME (B Minor, 4/4, 76 BPM)
  buildCompactSong(
    {
      id: 'pop-you-found-me',
      title: 'You Found Me',
      composer: 'The Fray (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 76,
      timeSignature: [4, 4],
      description:
        'Urgent B-minor piano hook over Bm–G–D–A building into an emotional, full-voiced D–A–Bm–G chorus.',
    },
    (() => {
      const verse4 = (vel = 0.76) => [
        broken4Bar('B3', 'D4', 'F#4', ['B2', 'F#3'], vel, 0.62),
        broken4Bar('B3', 'D4', 'G4', ['G2', 'D3'], vel, 0.62),
        broken4Bar('A3', 'D4', 'F#4', ['D2', 'A2'], vel, 0.62),
        broken4Bar('A3', 'C#4', 'E4', ['A2', 'E3'], vel, 0.62),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['D4', 'F#4', 'A4'], ['D2', 'D3'], 4, 1, vel, 0.7),
        pulseBar(['C#4', 'E4', 'A4'], ['A2', 'A3'], 4, 1, vel, 0.68),
        pulseBar(['D4', 'F#4', 'B4'], ['B2', 'B3'], 4, 1, vel + 0.02, 0.7),
        pulseBar(['D4', 'G4', 'B4'], ['G2', 'G3'], 4, 1, vel + 0.02, 0.7),
      ];
      return concatBars([
        ...verse4(0.72),
        ...verse4(0.76),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...verse4(0.76),
        ...chorus4(0.86),
        hymnBar(['B3', 'D4', 'F#4', 'B4'], ['B2', 'F#3'], 4, false, 0.72, 0.6),
      ]);
    })()
  ),

  // 8. A GREAT BIG WORLD — SAY SOMETHING (D Major, 3/4, 72 BPM)
  buildCompactSong(
    {
      id: 'pop-say-something',
      title: 'Say Something',
      composer: 'A Great Big World (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 72,
      timeSignature: [3, 4],
      description:
        'Fragile, deeply expressive 3/4 piano waltz on Bm–G–D–A with delicate chord swells and spacious phrasing.',
    },
    (() => {
      const waltz8 = (vel = 0.72, fuller = false) => [
        waltz34Bar(['D4', 'F#4', 'B4'], fuller ? ['B1', 'B2'] : ['B2'], vel, 0.58),
        waltz34Bar(['D4', 'F#4', 'B4'], ['B2'], vel - 0.04, 0.54),
        waltz34Bar(['D4', 'G4', 'B4'], fuller ? ['G1', 'G2'] : ['G2'], vel, 0.58),
        waltz34Bar(['D4', 'G4', 'B4'], ['G2'], vel - 0.04, 0.54),
        waltz34Bar(['D4', 'F#4', 'A4'], fuller ? ['D2', 'D3'] : ['D2'], vel + 0.02, 0.6),
        waltz34Bar(['D4', 'F#4', 'A4'], ['D2'], vel - 0.03, 0.56),
        waltz34Bar(['C#4', 'E4', 'A4'], fuller ? ['A1', 'A2'] : ['A2'], vel, 0.58),
        waltz34Bar(['C#4', 'E4', 'A4'], ['A2'], vel - 0.04, 0.54),
      ];
      return concatBars([
        ...waltz8(0.66, false),
        ...waltz8(0.74, false),
        ...waltz8(0.82, true),
        ...waltz8(0.84, true),
        hymnBar(['D4', 'F#4', 'A4'], ['D2', 'A2'], 3, false, 0.66, 0.52),
      ]);
    })()
  ),

  // 9. LEWIS CAPALDI — SOMEONE YOU LOVED (Db Major, 4/4, 110 BPM)
  // Signature rolling broken-chord 1-5-3-5 pattern: Db -> Ab -> Bbm -> Gb
  buildCompactSong(
    {
      id: 'pop-someone-you-loved',
      title: 'Someone You Loved',
      composer: 'Lewis Capaldi (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 110,
      timeSignature: [4, 4],
      description:
        'Authentic Db Major piano-ballad staple built on the signature rolling Db–Ab–Bbm–Gb broken-chord pattern and Ebm7–Bbm–Ab bridge.',
    },
    (() => {
      const broken4 = (vel = 0.74, bassOct = false) => [
        broken4Bar('Db4', 'F4', 'Ab4', bassOct ? ['Db2', 'Db3'] : ['Db2', 'Ab2'], vel, 0.62),
        broken4Bar('C4', 'Eb4', 'Ab4', bassOct ? ['Ab2', 'Ab3'] : ['Ab2', 'Eb3'], vel, 0.62),
        broken4Bar('Db4', 'F4', 'Bb4', bassOct ? ['Bb2', 'Bb3'] : ['Bb2', 'F3'], vel, 0.62),
        broken4Bar('Db4', 'Gb4', 'Bb4', bassOct ? ['Gb2', 'Gb3'] : ['Gb2', 'Db3'], vel + 0.02, 0.64),
      ];
      const chorus4 = (vel = 0.82) => [
        pulseBar(['Db4', 'F4', 'Ab4'], ['Db2', 'Db3'], 4, 1, vel, 0.68),
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Ab3'], 4, 1, vel, 0.68),
        pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'Bb3'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['Db4', 'Gb4', 'Bb4'], ['Gb2', 'Gb3'], 4, 1, vel + 0.02, 0.68),
      ];
      const bridge4 = [
        pulseBar(['Eb4', 'Gb4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, 0.82, 0.66),
        pulseBar(['Db4', 'F4', 'Bb4'], ['Bb2', 'F3'], 4, 1, 0.82, 0.66),
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab2', 'Eb3'], 4, 1, 0.82, 0.66),
        pulseBar(['C4', 'F4', 'Ab4'], ['F2', 'C3'], 4, 1, 0.84, 0.68),
      ];
      return concatBars([
        ...broken4(0.7, false),
        ...broken4(0.74, false),
        ...broken4(0.76, true),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...bridge4,
        ...chorus4(0.86),
        broken4Bar('Db4', 'F4', 'Ab4', ['Db2', 'Ab2'], 0.68, 0.56),
        hymnBar(['Db4', 'F4', 'Ab4'], ['Db2', 'Ab2', 'Db3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 10. LEWIS CAPALDI — BEFORE YOU GO (Eb Major, 4/4, 112 BPM)
  buildCompactSong(
    {
      id: 'pop-before-you-go',
      title: 'Before You Go',
      composer: 'Lewis Capaldi (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 112,
      timeSignature: [4, 4],
      description:
        'Heartfelt Eb Major ballad featuring smooth Eb–Cm7–Ab–Bb verses, Fm7–Eb/G–Ab–Bb pre-chorus, and driving anthemic choruses.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, vel, 0.62),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 4, 1, vel, 0.62),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 4, 1, vel, 0.62),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], 4, 1, vel, 0.62),
      ];
      const pre4 = [
        pulseBar(['F4', 'Ab4', 'C5'], ['F2', 'C3'], 4, 1, 0.78, 0.64),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, 0.78, 0.64),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 4, 1, 0.8, 0.66),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, 1, 0.82, 0.68),
      ];
      const chorus4 = (vel = 0.84) => [
        driving8thBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, vel, 0.7),
        driving8thBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, vel, 0.68),
        driving8thBar(['Eb4', 'G4', 'C5'], ['C2', 'C3'], 4, vel + 0.02, 0.7),
        driving8thBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Ab3'], 4, vel + 0.02, 0.7),
      ];
      return concatBars([
        ...verse4(0.72),
        ...verse4(0.75),
        ...pre4,
        ...chorus4(0.84),
        ...chorus4(0.86),
        ...pre4,
        ...chorus4(0.86),
        hymnBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2', 'Eb3'], 4, false, 0.74, 0.6),
      ]);
    })()
  ),

  // 11. PASSENGER — LET HER GO (G Major, 4/4, 75 BPM)
  buildCompactSong(
    {
      id: 'pop-let-her-go',
      title: 'Let Her Go',
      composer: 'Passenger (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 75,
      timeSignature: [4, 4],
      description:
        'Sparkling fingerstyle folk-pop arrangement in G Major (C–G–D–Em) with flowing broken chords and bright lyrical chorus.',
    },
    (() => {
      const arp4 = (vel = 0.74) => [
        arp8Bar(['E4', 'G4', 'C5', 'G4', 'E4', 'G4', 'C5', 'G4'], ['C2', 'G2'], vel, 0.6),
        arp8Bar(['D4', 'G4', 'B4', 'G4', 'D4', 'G4', 'B4', 'G4'], ['G2', 'D3'], vel, 0.6),
        arp8Bar(['F#4', 'A4', 'D5', 'A4', 'F#4', 'A4', 'D5', 'A4'], ['D2', 'A2'], vel, 0.6),
        arp8Bar(['G4', 'B4', 'E5', 'B4', 'G4', 'B4', 'D5', 'B4'], ['E2', 'B2'], vel, 0.6),
      ];
      const chorus4 = (vel = 0.82) => [
        pulseBar(['E4', 'G4', 'C5'], ['C2', 'C3'], 4, 1, vel, 0.66),
        pulseBar(['D4', 'G4', 'B4'], ['G2', 'G3'], 4, 1, vel, 0.66),
        pulseBar(['F#4', 'A4', 'D5'], ['D2', 'D3'], 4, 1, vel, 0.66),
        pulseBar(['E4', 'G4', 'B4'], ['E2', 'E3'], 4, 1, vel, 0.66),
      ];
      return concatBars([
        ...arp4(0.7),
        ...arp4(0.74),
        ...chorus4(0.8),
        ...chorus4(0.82),
        ...arp4(0.75),
        ...chorus4(0.84),
        hymnBar(['D4', 'G4', 'B4'], ['G2', 'D3', 'G3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 12. ONEREPUBLIC — APOLOGIZE (C Minor, 4/4, 118 BPM)
  buildCompactSong(
    {
      id: 'pop-apologize',
      title: 'Apologize',
      composer: 'OneRepublic (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 118,
      timeSignature: [4, 4],
      description:
        'Moody, crisp C-minor piano hook (Cm–Ab–Eb–Bb) with the iconic descending upper-voice motif and dramatic chorus swells.',
    },
    (() => {
      const hook4 = (vel = 0.76, full = false) => [
        pulseBar(['G4', 'C5', 'Eb5'], full ? ['C2', 'C3'] : ['C2', 'G2'], 4, 1, vel, 0.64),
        pulseBar(['Ab4', 'C5', 'Eb5'], full ? ['Ab1', 'Ab2'] : ['Ab1', 'Eb2'], 4, 1, vel, 0.64),
        pulseBar(['G4', 'Bb4', 'Eb5'], full ? ['Eb2', 'Eb3'] : ['Eb2', 'Bb2'], 4, 1, vel + 0.02, 0.64),
        pulseBar(['F4', 'Bb4', 'D5'], full ? ['Bb1', 'Bb2'] : ['Bb1', 'F2'], 4, 1, vel, 0.64),
      ];
      const chorus4 = (vel = 0.84) => [
        sync332Bar(['G4', 'C5', 'Eb5'], ['C2', 'C3'], vel, 0.68),
        sync332Bar(['Ab4', 'C5', 'Eb5'], ['Ab1', 'Ab2'], vel, 0.68),
        sync332Bar(['G4', 'Bb4', 'Eb5'], ['Eb2', 'Eb3'], vel + 0.02, 0.68),
        sync332Bar(['F4', 'Bb4', 'D5'], ['Bb1', 'Bb2'], vel, 0.68),
      ];
      return concatBars([
        ...hook4(0.72, false),
        ...hook4(0.76, false),
        ...hook4(0.78, true),
        ...chorus4(0.84),
        ...chorus4(0.86),
        ...hook4(0.74, false),
        ...chorus4(0.86),
        hymnBar(['G4', 'C5', 'Eb5'], ['C2', 'G2', 'C3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 13. ONEREPUBLIC — COUNTING STARS (C# Minor, 4/4, 122 BPM)
  buildCompactSong(
    {
      id: 'pop-counting-stars',
      title: 'Counting Stars',
      composer: 'OneRepublic (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 122,
      timeSignature: [4, 4],
      description:
        'Energetic C# minor pop-rock piano groove (C#m–E–B–A) with driving syncopated chords and acoustic-pop propulsion.',
    },
    (() => {
      const groove4 = (vel = 0.8, driving = false) => {
        const fn = driving ? sync332Bar : (r: string[], l: string[], v: number, lv: number) => pulseBar(r, l, 4, 1, v, lv);
        return [
          fn(['G#4', 'C#5', 'E5'], ['C#2', 'G#2'], vel, 0.66),
          fn(['G#4', 'B4', 'E5'], ['E2', 'B2'], vel, 0.66),
          fn(['F#4', 'B4', 'D#5'], ['B1', 'F#2'], vel, 0.66),
          fn(['E4', 'A4', 'C#5'], ['A1', 'E2'], vel + 0.02, 0.66),
        ];
      };
      return concatBars([
        ...groove4(0.74, false),
        ...groove4(0.78, true),
        ...groove4(0.82, true),
        ...groove4(0.86, true),
        ...groove4(0.86, true),
        // Bridge breakdown (F#m -> A -> E -> B)
        pulseBar(['F#4', 'A4', 'C#5'], ['F#2', 'C#3'], 4, 1, 0.78, 0.64),
        pulseBar(['E4', 'A4', 'C#5'], ['A1', 'E2'], 4, 1, 0.8, 0.66),
        pulseBar(['G#4', 'B4', 'E5'], ['E2', 'B2'], 4, 1, 0.82, 0.66),
        pulseBar(['F#4', 'B4', 'D#5'], ['B1', 'F#2'], 4, 1, 0.84, 0.68),
        ...groove4(0.88, true),
        hymnBar(['G#4', 'C#5', 'E5'], ['C#2', 'G#2', 'C#3'], 4, false, 0.78, 0.66),
      ]);
    })()
  ),

  // 14. IMAGINE DRAGONS — DEMONS (Eb Major, 4/4, 90 BPM)
  buildCompactSong(
    {
      id: 'pop-demons',
      title: 'Demons',
      composer: 'Imagine Dragons (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 90,
      timeSignature: [4, 4],
      description:
        'Spacious Eb–Bb–Cm–Ab rock-pop anthem moving from delicate held chords into powerful driving octave choruses.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        hymnBar(['G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2'], 4, true, vel, 0.6),
        hymnBar(['F4', 'Bb4', 'D5'], ['Bb1', 'F2'], 4, true, vel, 0.6),
        hymnBar(['G4', 'C5', 'Eb5'], ['C2', 'G2'], 4, true, vel, 0.6),
        hymnBar(['Ab4', 'C5', 'Eb5'], ['Ab1', 'Eb2'], 4, true, vel, 0.6),
      ];
      const chorus4 = (vel = 0.84) => [
        driving8thBar(['G4', 'Bb4', 'Eb5'], ['Eb2', 'Eb3'], 4, vel, 0.7),
        driving8thBar(['F4', 'Bb4', 'D5'], ['Bb1', 'Bb2'], 4, vel, 0.7),
        driving8thBar(['G4', 'C5', 'Eb5'], ['C2', 'C3'], 4, vel + 0.02, 0.7),
        driving8thBar(['Ab4', 'C5', 'Eb5'], ['Ab1', 'Ab2'], 4, vel + 0.02, 0.7),
      ];
      return concatBars([
        ...verse4(0.68),
        ...verse4(0.74),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...verse4(0.74),
        ...chorus4(0.86),
        hymnBar(['G4', 'Bb4', 'Eb5'], ['Eb2', 'Bb2', 'Eb3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 15. GARY JULES — MAD WORLD (F Minor, 4/4, 88 BPM)
  // Signature hypnotic Fm–Ab–Eb–Bb broken-chord piano motif + Fm–Bb Dorian chorus
  buildCompactSong(
    {
      id: 'pop-mad-world',
      title: 'Mad World',
      composer: 'Gary Jules (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 88,
      timeSignature: [4, 4],
      description:
        'Iconic minimalist F-minor piano ostinato on Fm–Ab–Eb–Bb followed by the unmistakable Dorian Fm–Bb chorus.',
    },
    (() => {
      const verse4 = (vel = 0.72) => [
        arp8Bar(['Ab4', 'C5', 'F4', 'Ab4', 'G4', 'F4', 'Ab4', 'C5'], ['F2', 'C3'], vel, 0.58),
        arp8Bar(['Ab4', 'C5', 'Eb5', 'C5', 'Ab4', 'C5', 'Eb5', 'C5'], ['Ab2', 'Eb3'], vel, 0.58),
        arp8Bar(['G4', 'Bb4', 'Eb5', 'Bb4', 'G4', 'Bb4', 'Eb5', 'Bb4'], ['Eb2', 'Bb2'], vel, 0.58),
        arp8Bar(['F4', 'Bb4', 'D5', 'Bb4', 'F4', 'Bb4', 'D5', 'Bb4'], ['Bb2', 'F3'], vel, 0.58),
      ];
      const chorus4 = (vel = 0.78) => [
        pulseBar(['F4', 'Ab4', 'C5'], ['F2', 'C3'], 4, 1, vel, 0.62),
        pulseBar(['F4', 'Bb4', 'D5'], ['Bb2', 'F3'], 4, 1, vel, 0.62),
        pulseBar(['F4', 'Ab4', 'C5'], ['F2', 'C3'], 4, 1, vel, 0.62),
        pulseBar(['F4', 'Bb4', 'D5'], ['Bb2', 'F3'], 4, 1, vel, 0.62),
      ];
      return concatBars([
        ...verse4(0.68),
        ...verse4(0.72),
        ...verse4(0.74),
        ...chorus4(0.78),
        ...chorus4(0.8),
        ...verse4(0.72),
        ...chorus4(0.78),
        hymnBar(['F4', 'Ab4', 'C5'], ['F2', 'C3', 'F3'], 4, false, 0.66, 0.52),
      ]);
    })()
  ),

  // 16. ADELE — HELLO (F Minor, 4/4, 79 BPM)
  buildCompactSong(
    {
      id: 'pop-adele-hello',
      title: 'Hello',
      composer: 'Adele (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 79,
      timeSignature: [4, 4],
      description:
        'Sweeping F-minor piano ballad: sparse Fm–Ab–Eb–Db verses, Cm–Db pre-chorus build, and towering Fm–Db–Ab–Eb choruses.',
    },
    (() => {
      const verse4 = (vel = 0.72) => [
        hymnBar(['F4', 'Ab4', 'C5'], ['F2', 'C3'], 4, true, vel, 0.6),
        hymnBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3'], 4, true, vel, 0.6),
        hymnBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, true, vel, 0.6),
        hymnBar(['F4', 'Ab4', 'Db5'], ['Db2', 'Ab2'], 4, true, vel, 0.6),
      ];
      const pre4 = [
        pulseBar(['F4', 'Ab4', 'C5'], ['F2', 'C3'], 4, 2, 0.76, 0.62),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 2, 0.76, 0.62),
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 4, 2, 0.78, 0.64),
        pulseBar(['F4', 'Ab4', 'Db5'], ['Db2', 'Ab2'], 4, 1, 0.82, 0.66),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['F4', 'Ab4', 'C5'], ['F2', 'F3'], 4, 1, vel, 0.7),
        pulseBar(['F4', 'Ab4', 'Db5'], ['Db2', 'Db3'], 4, 1, vel + 0.02, 0.7),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab2', 'Ab3'], 4, 1, vel + 0.02, 0.7),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 1, vel, 0.68),
      ];
      return concatBars([
        ...verse4(0.68),
        ...verse4(0.74),
        ...pre4,
        ...chorus4(0.84),
        ...chorus4(0.86),
        ...pre4,
        ...chorus4(0.88),
        hymnBar(['F4', 'Ab4', 'C5'], ['F2', 'C3', 'F3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 17. ADELE — EASY ON ME (F Major, 4/4, 71 BPM)
  buildCompactSong(
    {
      id: 'pop-easy-on-me',
      title: 'Easy On Me',
      composer: 'Adele (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 71,
      timeSignature: [4, 4],
      description:
        'Warm, soulful F-major solo piano ballad featuring gospel-inflected F–Dm7–Am7–Bb chords and tender rocking pulse.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, vel, 0.6),
        pulseBar(['C4', 'F4', 'A4'], ['D2', 'A2'], 4, 1, vel, 0.6),
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, vel, 0.6),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], 4, 1, vel + 0.02, 0.62),
      ];
      const chorus4 = (vel = 0.82) => [
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, vel, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['D2', 'D3'], 4, 1, vel, 0.68),
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'A3'], 4, 1, vel, 0.68),
        split2Bar(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], ['C4', 'E4', 'G4'], ['C2', 'G2'], vel, 0.66),
      ];
      return concatBars([
        ...verse4(0.7),
        ...verse4(0.74),
        ...chorus4(0.8),
        ...chorus4(0.84),
        ...verse4(0.74),
        ...chorus4(0.84),
        hymnBar(['C4', 'F4', 'A4', 'C5'], ['F2', 'C3', 'F3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 18. ADELE — SET FIRE TO THE RAIN (D Minor, 4/4, 108 BPM)
  buildCompactSong(
    {
      id: 'pop-set-fire-to-the-rain',
      title: 'Set Fire to the Rain',
      composer: 'Adele (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 108,
      timeSignature: [4, 4],
      description:
        'Dramatic D-minor piano anthem with insistent Dm–F–C–Gm verse pulse, Bb–C pre-chorus tension, and powerhouse Dm–Bb–F–C chorus.',
    },
    (() => {
      const verse4 = (vel = 0.78) => [
        pulseBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 4, 1, vel, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, vel, 0.64),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, vel, 0.64),
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], 4, 1, vel, 0.64),
      ];
      const chorus4 = (vel = 0.86) => [
        driving8thBar(['D4', 'F4', 'A4'], ['D2', 'D3'], 4, vel, 0.72),
        driving8thBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, vel, 0.7),
        driving8thBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, vel + 0.02, 0.72),
        driving8thBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, vel, 0.7),
      ];
      return concatBars([
        ...verse4(0.74),
        ...verse4(0.78),
        // Pre-chorus (Bb -> C -> Dm -> C)
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], 4, 1, 0.8, 0.66),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, 0.82, 0.68),
        ...chorus4(0.84),
        ...chorus4(0.86),
        ...verse4(0.78),
        ...chorus4(0.88),
        hymnBar(['D4', 'F4', 'A4', 'D5'], ['D2', 'A2', 'D3'], 4, false, 0.8, 0.66),
      ]);
    })()
  ),

  // 19. BRUNO MARS — WHEN I WAS YOUR MAN (C Major, 4/4, 73 BPM)
  // Iconic solo piano ballad: Dm–F–C–G intro, Am–C–D7–F–Fm verse, F–G–C–G/B–Am–Dm–G–C chorus
  buildCompactSong(
    {
      id: 'pop-when-i-was-your-man',
      title: 'When I Was Your Man',
      composer: 'Bruno Mars (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 73,
      timeSignature: [4, 4],
      description:
        'Pure solo-piano heartbreak classic in C Major: Dm–F–C–G intro, soulful Am–C–D7–F–Fm verse, and the unforgettable F–G–C–G/B–Am chorus.',
    },
    (() => {
      const intro4 = [
        pulseBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 4, 1, 0.74, 0.6),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, 0.76, 0.62),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, 0.74, 0.6),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, 0.74, 0.6),
      ];
      const verse8 = [
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, 0.74, 0.6),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, 0.74, 0.6),
        pulseBar(['C4', 'F#4', 'A4'], ['D2', 'A2'], 4, 1, 0.76, 0.62),
        split2Bar(['C4', 'F4', 'A4'], ['F2', 'C3'], ['C4', 'F4', 'Ab4'], ['F2', 'C3'], 0.78, 0.64),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, 0.76, 0.62),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, 0.76, 0.62),
        pulseBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 4, 1, 0.78, 0.64),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'G3'], 4, 1, 0.8, 0.66),
      ];
      const chorus8 = (vel = 0.84) => [
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, vel, 0.68),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'G3'], 4, 1, vel, 0.68),
        split2Bar(['C4', 'E4', 'G4'], ['C2', 'G2'], ['B3', 'D4', 'G4'], ['B1', 'G2'], vel, 0.68),
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, vel, 0.68),
        pulseBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 4, 1, vel, 0.68),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'G3'], 4, 1, vel + 0.02, 0.7),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, vel, 0.68),
        split2Bar(['C4', 'F4', 'A4'], ['F2', 'C3'], ['C4', 'F4', 'Ab4'], ['F2', 'C3'], vel - 0.02, 0.66),
      ];
      return concatBars([
        ...intro4,
        ...verse8,
        ...chorus8(0.82),
        ...chorus8(0.86),
        hymnBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, false, 0.74, 0.6),
      ]);
    })()
  ),

  // 20. BRUNO MARS — JUST THE WAY YOU ARE (F Major, 4/4, 109 BPM)
  buildCompactSong(
    {
      id: 'pop-just-the-way-you-are',
      title: 'Just the Way You Are',
      composer: 'Bruno Mars (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 109,
      timeSignature: [4, 4],
      description:
        'Bright, uplifting F–Dm–Bb–F pop piano chord loop (2 bars per chord) with smooth voice-leading and buoyant rhythm.',
    },
    (() => {
      const cycle8 = (vel = 0.78, sync = false) => {
        const fn = sync ? sync332Bar : (r: string[], l: string[], v: number, lv: number) => pulseBar(r, l, 4, 1, v, lv);
        return [
          fn(['C4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.64),
          fn(['C4', 'F4', 'A4'], ['F2', 'C3'], vel - 0.02, 0.62),
          fn(['D4', 'F4', 'A4'], ['D2', 'A2'], vel, 0.64),
          fn(['D4', 'F4', 'A4'], ['D2', 'A2'], vel - 0.02, 0.62),
          fn(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], vel + 0.02, 0.66),
          fn(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], vel, 0.64),
          fn(['C4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.64),
          fn(['C4', 'F4', 'A4'], ['F2', 'C3'], vel - 0.02, 0.62),
        ];
      };
      return concatBars([
        ...cycle8(0.74, false),
        ...cycle8(0.8, true),
        ...cycle8(0.84, true),
        ...cycle8(0.86, true),
        hymnBar(['C4', 'F4', 'A4', 'C5'], ['F2', 'C3', 'F3'], 4, false, 0.76, 0.62),
      ]);
    })()
  ),

  // 21. BRUNO MARS — TALKING TO THE MOON (E Major, 4/4, 73 BPM)
  buildCompactSong(
    {
      id: 'pop-talking-to-the-moon',
      title: 'Talking to the Moon',
      composer: 'Bruno Mars (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 73,
      timeSignature: [4, 4],
      description:
        'Lush romantic E-major piano ballad featuring the signature E–G#7–C#m–B–A chromatic progression and rolling arpeggios.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        arp8Bar(['B3', 'E4', 'G#4', 'B4', 'G#4', 'E4', 'B3', 'E4'], ['E2', 'B2'], vel, 0.6),
        arp8Bar(['C4', 'D#4', 'G#4', 'C5', 'G#4', 'D#4', 'C4', 'D#4'], ['G#2', 'D#3'], vel, 0.6),
        arp8Bar(['C#4', 'E4', 'G#4', 'C#5', 'G#4', 'E4', 'C#4', 'E4'], ['C#2', 'G#2'], vel, 0.6),
        split2Bar(['B3', 'D#4', 'F#4'], ['B1', 'F#2'], ['C#4', 'E4', 'A4'], ['A1', 'E2'], vel, 0.62),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['C#4', 'E4', 'A4'], ['A1', 'A2'], 4, 1, vel, 0.68),
        pulseBar(['B3', 'D#4', 'F#4'], ['B1', 'B2'], 4, 1, vel, 0.68),
        split2Bar(['B3', 'E4', 'G#4'], ['E2', 'B2'], ['B3', 'D#4', 'F#4'], ['D#2', 'B2'], vel, 0.68),
        pulseBar(['C#4', 'E4', 'G#4'], ['C#2', 'C#3'], 4, 1, vel + 0.02, 0.68),
      ];
      return concatBars([
        ...verse4(0.72),
        ...verse4(0.75),
        // Pre-chorus (F#m -> B)
        pulseBar(['C#4', 'F#4', 'A4'], ['F#2', 'C#3'], 4, 1, 0.78, 0.64),
        pulseBar(['B3', 'D#4', 'F#4'], ['B1', 'B2'], 4, 1, 0.82, 0.66),
        ...chorus4(0.84),
        ...chorus4(0.86),
        ...verse4(0.74),
        ...chorus4(0.86),
        hymnBar(['B3', 'E4', 'G#4', 'B4'], ['E2', 'B2', 'E3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 22. LADY GAGA & BRADLEY COOPER — SHALLOW (G Major, 4/4, 96 BPM)
  // Authentic Em7–D/F#–G (2+2+4) -> C–G–D (4+2+2) verse and Am–D–G–D/F#–Em chorus!
  buildCompactSong(
    {
      id: 'pop-shallow',
      title: 'Shallow',
      composer: 'Lady Gaga & Bradley Cooper (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 96,
      timeSignature: [4, 4],
      description:
        'Authentic Em7–D/F#–G–C–G–D acoustic-piano progression building into the powerhouse Am–D–G–D/F#–Em chorus.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        split2Bar(['D4', 'G4', 'B4'], ['E2', 'B2'], ['D4', 'F#4', 'A4'], ['F#2', 'D3'], vel, 0.62),
        arp8Bar(['D4', 'G4', 'B4', 'D5', 'B4', 'G4', 'D4', 'G4'], ['G2', 'D3'], vel, 0.6),
        arp8Bar(['E4', 'G4', 'C5', 'G4', 'E4', 'G4', 'C5', 'G4'], ['C2', 'G2'], vel, 0.6),
        split2Bar(['D4', 'G4', 'B4'], ['G2', 'D3'], ['D4', 'F#4', 'A4'], ['D2', 'A2'], vel, 0.62),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'A3'], 4, 1, vel, 0.68),
        pulseBar(['D4', 'F#4', 'A4'], ['D2', 'D3'], 4, 1, vel, 0.68),
        split2Bar(['D4', 'G4', 'B4'], ['G2', 'D3'], ['D4', 'F#4', 'A4'], ['F#2', 'D3'], vel + 0.02, 0.7),
        pulseBar(['E4', 'G4', 'B4'], ['E2', 'E3'], 4, 1, vel + 0.02, 0.7),
      ];
      const bridge4 = [
        driving8thBar(['D4', 'F#4', 'B4'], ['B2', 'F#3'], 4, 0.84, 0.68),
        driving8thBar(['D4', 'F#4', 'A4'], ['D2', 'A2'], 4, 0.84, 0.68),
        driving8thBar(['C#4', 'E4', 'A4'], ['A2', 'E3'], 4, 0.86, 0.7),
        driving8thBar(['E4', 'G4', 'B4'], ['E2', 'B2'], 4, 0.86, 0.7),
      ];
      return concatBars([
        ...verse4(0.72),
        ...verse4(0.76),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...bridge4,
        ...chorus4(0.88),
        hymnBar(['D4', 'G4', 'B4'], ['G2', 'D3', 'G3'], 4, false, 0.74, 0.6),
      ]);
    })()
  ),

  // 23. LADY GAGA — ALWAYS REMEMBER US THIS WAY (A Minor, 4/4, 65 BPM)
  buildCompactSong(
    {
      id: 'pop-always-remember-us-this-way',
      title: 'Always Remember Us This Way',
      composer: 'Lady Gaga (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 65,
      timeSignature: [4, 4],
      description:
        'Soulful solo-piano ballad: rich Am–F–C–G gospel-rock verses opening into soaring F–C–G–Am choruses.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, vel, 0.62),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, vel, 0.62),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, vel, 0.62),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['C4', 'F4', 'A4', 'C5'], ['F2', 'F3'], 4, 1, vel, 0.7),
        pulseBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'C3'], 4, 1, vel, 0.7),
        pulseBar(['B3', 'D4', 'G4', 'B4'], ['G2', 'G3'], 4, 1, vel + 0.02, 0.7),
        pulseBar(['C4', 'E4', 'A4', 'C5'], ['A2', 'A3'], 4, 1, vel, 0.7),
      ];
      return concatBars([
        ...verse4(0.7),
        ...verse4(0.75),
        ...chorus4(0.82),
        ...chorus4(0.86),
        ...verse4(0.74),
        ...chorus4(0.86),
        hymnBar(['C4', 'E4', 'A4'], ['A2', 'E3', 'A3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 24. SAM SMITH — STAY WITH ME (A Minor, 4/4, 84 BPM)
  // Authentic 2+2+4 gospel ballad loop: Am (2) -> F (2) -> C (4)
  buildCompactSong(
    {
      id: 'pop-stay-with-me',
      title: 'Stay With Me',
      composer: 'Sam Smith (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 84,
      timeSignature: [4, 4],
      description:
        'Classic gospel-ballad piano loop (Am–F–C with 2+2+4 beat phrasing) — warm, soulful, and ideal for expressive chord control.',
    },
    (() => {
      const gospel4 = (vel = 0.76, full = false) => [
        split2Bar(['C4', 'E4', 'A4'], ['A2', 'E3'], ['C4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.64),
        pulseBar(['C4', 'E4', 'G4'], full ? ['C2', 'C3'] : ['C2', 'G2'], 4, 1, vel, 0.64),
        split2Bar(['C4', 'E4', 'A4'], ['A2', 'E3'], ['C4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.64),
        split2Bar(['C4', 'E4', 'G4'], ['C2', 'G2'], ['B3', 'D4', 'G4'], ['G2', 'D3'], vel, 0.64),
      ];
      return concatBars([
        ...gospel4(0.7, false),
        ...gospel4(0.74, false),
        ...gospel4(0.82, true),
        ...gospel4(0.84, true),
        ...gospel4(0.76, false),
        ...gospel4(0.86, true),
        hymnBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 25. SAM SMITH — I'M NOT THE ONLY ONE (F Major, 4/4, 82 BPM)
  // Iconic soul groove: F–A7–Dm–Bb (2+2+2+2) -> F–C–F
  buildCompactSong(
    {
      id: 'pop-im-not-the-only-one',
      title: "I'm Not the Only One",
      composer: 'Sam Smith (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 82,
      timeSignature: [4, 4],
      description:
        'Laid-back soulful F–A7–Dm–Bb–F–C–F piano groove with classic R&B secondary-dominant color.',
    },
    (() => {
      const verse4 = (vel = 0.76) => [
        split2Bar(['C4', 'F4', 'A4'], ['F2', 'C3'], ['C#4', 'E4', 'G4', 'A4'], ['A2', 'E3'], vel, 0.64),
        split2Bar(['D4', 'F4', 'A4'], ['D2', 'A2'], ['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], vel, 0.64),
        split2Bar(['C4', 'F4', 'A4'], ['F2', 'C3'], ['C4', 'E4', 'G4'], ['C2', 'G2'], vel, 0.64),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, vel, 0.62),
      ];
      const chorus4 = (vel = 0.82) => [
        split2Bar(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], ['C4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.68),
        split2Bar(['C#4', 'E4', 'G4', 'A4'], ['A2', 'E3'], ['D4', 'F4', 'A4'], ['D2', 'A2'], vel, 0.68),
        split2Bar(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], ['C4', 'F4', 'A4'], ['F2', 'C3'], vel, 0.68),
        split2Bar(['C4', 'E4', 'G4'], ['C2', 'G2'], ['C4', 'F4', 'A4'], ['F2', 'C3'], vel + 0.02, 0.68),
      ];
      return concatBars([
        ...verse4(0.74),
        ...verse4(0.76),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...verse4(0.76),
        ...chorus4(0.84),
        hymnBar(['C4', 'F4', 'A4'], ['F2', 'C3', 'F3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),
];
