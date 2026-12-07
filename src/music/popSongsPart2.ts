import { buildCompactSong } from './classicSongs';
import type { SongData } from './midiParser';
import {
  arp68Bar,
  arp8Bar,
  broken4Bar,
  chordAt,
  concatBars,
  customBar,
  driving8thBar,
  hymnBar,
  pulseBar,
  seq,
  split2Bar,
  strideBar,
  sync332Bar,
  waltz34Bar,
} from './popArranger';

export const POP_PIANO_SONGS_PART_2: SongData[] = [
  // 26. CHRISTINA PERRI — A THOUSAND YEARS (Bb Major, 6/8, 92 BPM)
  buildCompactSong(
    {
      id: 'pop-a-thousand-years',
      title: 'A Thousand Years',
      composer: 'Christina Perri (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 92,
      timeSignature: [6, 8],
      description:
        'Romantic 6/8 piano arpeggio ballad in Bb Major (Bb–Gm7–Eb–F) with the crystalline high-register wedding-piano ostinato.',
    },
    (() => {
      const verse8 = (vel = 0.72) => [
        arp68Bar(['F4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['Bb2', 'F3'], vel, 0.58),
        arp68Bar(['F4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['Bb2', 'F3'], vel - 0.02, 0.56),
        arp68Bar(['G4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['G2', 'D3'], vel, 0.58),
        arp68Bar(['G4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['G2', 'D3'], vel - 0.02, 0.56),
        arp68Bar(['G4', 'Bb4', 'Eb5', 'G5', 'Eb5', 'Bb4'], ['Eb2', 'Bb2'], vel + 0.02, 0.6),
        arp68Bar(['G4', 'Bb4', 'Eb5', 'G5', 'Eb5', 'Bb4'], ['Eb2', 'Bb2'], vel, 0.58),
        arp68Bar(['F4', 'A4', 'C5', 'F5', 'C5', 'A4'], ['F2', 'C3'], vel, 0.58),
        arp68Bar(['F4', 'A4', 'C5', 'F5', 'C5', 'A4'], ['F2', 'C3'], vel - 0.02, 0.56),
      ];
      const chorus8 = (vel = 0.82) => [
        arp68Bar(['F4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['Bb2', 'Bb3'], vel, 0.66),
        arp68Bar(['F4', 'A4', 'C5', 'F5', 'C5', 'A4'], ['A2', 'F3'], vel, 0.66),
        arp68Bar(['G4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['G2', 'G3'], vel, 0.66),
        arp68Bar(['F4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['F2', 'D3'], vel, 0.66),
        arp68Bar(['G4', 'Bb4', 'Eb5', 'G5', 'Eb5', 'Bb4'], ['Eb2', 'Eb3'], vel + 0.02, 0.68),
        arp68Bar(['F4', 'A4', 'C5', 'F5', 'C5', 'A4'], ['F2', 'F3'], vel + 0.02, 0.68),
        arp68Bar(['F4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4'], ['Bb2', 'Bb3'], vel, 0.66),
        arp68Bar(['F4', 'A4', 'C5', 'F5', 'C5', 'A4'], ['F2', 'C3'], vel - 0.02, 0.64),
      ];
      return concatBars([
        ...verse8(0.7),
        ...chorus8(0.8),
        ...verse8(0.74),
        ...chorus8(0.84),
        hymnBar(['F4', 'Bb4', 'D5', 'F5'], ['Bb2', 'F3', 'Bb3'], 3, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 27. CHRISTINA PERRI — JAR OF HEARTS (C Minor, 4/4, 75 BPM)
  buildCompactSong(
    {
      id: 'pop-jar-of-hearts',
      title: 'Jar of Hearts',
      composer: 'Christina Perri (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 75,
      timeSignature: [4, 4],
      description:
        'Dramatic C-minor piano ballad with the repeating Cm–Eb–Bb–Fm broken-chord figure and sweeping Ab–Eb–Bb–Cm chorus.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        broken4Bar('C4', 'Eb4', 'G4', ['C2', 'G2'], vel, 0.6),
        broken4Bar('Bb3', 'Eb4', 'G4', ['Eb2', 'Bb2'], vel, 0.6),
        broken4Bar('Bb3', 'D4', 'F4', ['Bb1', 'F2'], vel, 0.6),
        broken4Bar('C4', 'F4', 'Ab4', ['F2', 'C3'], vel, 0.62),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['C4', 'Eb4', 'Ab4'], ['Ab1', 'Ab2'], 4, 1, vel, 0.68),
        pulseBar(['Bb3', 'Eb4', 'G4'], ['Eb2', 'Eb3'], 4, 1, vel, 0.68),
        pulseBar(['Bb3', 'D4', 'F4'], ['Bb1', 'Bb2'], 4, 1, vel, 0.68),
        pulseBar(['C4', 'Eb4', 'G4'], ['C2', 'C3'], 4, 1, vel + 0.02, 0.7),
      ];
      return concatBars([
        ...verse4(0.7),
        ...verse4(0.74),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...verse4(0.74),
        ...chorus4(0.86),
        hymnBar(['C4', 'Eb4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 28. LUKAS GRAHAM — 7 YEARS (G Minor, 4/4, 120 BPM)
  // Iconic crystalline high piano hook over Gm – Bb – Eb – F
  buildCompactSong(
    {
      id: 'pop-7-years',
      title: '7 Years',
      composer: 'Lukas Graham (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 120,
      timeSignature: [4, 4],
      description:
        'Nostalgic G-minor piano anthem featuring the signature high-register piano hook over Gm–Bb–Eb–F and warm anthem choruses.',
    },
    (() => {
      const hook4 = (vel = 0.78) => [
        customBar(4, (b) => [
          ...chordAt(['G2', 'D3'], b, 4, 'left', 0.62),
          ...seq([['G4', 0.5, 1], ['Bb4', 0.5, 2], ['D5', 1, 4], ['D5', 0.5, 4], ['C5', 0.5, 3], ['Bb4', 1, 2]], 'right', b, vel),
        ]),
        customBar(4, (b) => [
          ...chordAt(['Bb2', 'F3'], b, 4, 'left', 0.62),
          ...seq([['F4', 0.5, 1], ['Bb4', 0.5, 2], ['D5', 1, 4], ['F5', 1, 5], ['D5', 1, 4]], 'right', b, vel),
        ]),
        customBar(4, (b) => [
          ...chordAt(['Eb2', 'Bb2'], b, 4, 'left', 0.62),
          ...seq([['G4', 0.5, 1], ['Bb4', 0.5, 2], ['Eb5', 1, 4], ['D5', 0.5, 3], ['C5', 0.5, 2], ['Bb4', 1, 1]], 'right', b, vel),
        ]),
        customBar(4, (b) => [
          ...chordAt(['F2', 'C3'], b, 4, 'left', 0.62),
          ...seq([['A4', 1, 2], ['C5', 1, 4], ['A4', 1, 2], ['F4', 1, 1]], 'right', b, vel),
        ]),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], 4, 1, vel, 0.68),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb2', 'Bb3'], 4, 1, vel, 0.68),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, 1, vel + 0.02, 0.7),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, vel, 0.68),
      ];
      return concatBars([
        ...hook4(0.76),
        ...hook4(0.78),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...hook4(0.78),
        ...chorus4(0.86),
        hymnBar(['D4', 'G4', 'Bb4'], ['G2', 'D3', 'G3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 29. BIRDY — SKINNY LOVE (A Minor, 4/4, 76 BPM)
  buildCompactSong(
    {
      id: 'pop-skinny-love',
      title: 'Skinny Love',
      composer: 'Birdy (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 76,
      timeSignature: [4, 4],
      description:
        'Intimate, emotionally raw solo-piano indie ballad built on flowing Am–C–G–F arpeggios and dramatic dynamic swells.',
    },
    (() => {
      const arp4 = (vel = 0.74) => [
        arp8Bar(['A3', 'E4', 'A4', 'C5', 'A4', 'E4', 'A3', 'E4'], ['A2', 'E3'], vel, 0.6),
        arp8Bar(['C4', 'G4', 'C5', 'E5', 'C5', 'G4', 'C4', 'G4'], ['C2', 'G2'], vel, 0.6),
        arp8Bar(['G3', 'D4', 'G4', 'B4', 'G4', 'D4', 'G3', 'D4'], ['G2', 'D3'], vel, 0.6),
        arp8Bar(['F3', 'C4', 'F4', 'A4', 'F4', 'C4', 'F3', 'C4'], ['F2', 'C3'], vel, 0.6),
      ];
      const chorus4 = (vel = 0.84) => [
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'A3'], 4, 1, vel, 0.68),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, vel, 0.68),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'G3'], 4, 1, vel + 0.02, 0.7),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, vel, 0.68),
      ];
      return concatBars([
        ...arp4(0.7),
        ...arp4(0.74),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...arp4(0.72),
        ...chorus4(0.86),
        hymnBar(['A3', 'C4', 'E4', 'A4'], ['A2', 'E3', 'A3'], 4, false, 0.7, 0.56),
      ]);
    })()
  ),

  // 30. SARA BAREILLES — LOVE SONG (G Minor, 4/4, 123 BPM)
  buildCompactSong(
    {
      id: 'pop-love-song',
      title: 'Love Song',
      composer: 'Sara Bareilles (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 123,
      timeSignature: [4, 4],
      description:
        'Punchy, high-energy piano-pop anthem driven by syncopated Gm–Bb–C–Eb hook chords and a bold Bb–F–Gm–Eb chorus.',
    },
    (() => {
      const riff4 = (vel = 0.82) => [
        sync332Bar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], vel, 0.66),
        sync332Bar(['D4', 'F4', 'Bb4'], ['Bb2', 'F3'], vel, 0.66),
        sync332Bar(['E4', 'G4', 'C5'], ['C2', 'G2'], vel, 0.66),
        sync332Bar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], vel + 0.02, 0.68),
      ];
      const chorus4 = (vel = 0.86) => [
        driving8thBar(['D4', 'F4', 'Bb4'], ['Bb2', 'Bb3'], 4, vel, 0.7),
        driving8thBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, vel, 0.7),
        driving8thBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], 4, vel + 0.02, 0.72),
        driving8thBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], 4, vel, 0.7),
      ];
      return concatBars([
        ...riff4(0.78),
        ...riff4(0.82),
        ...riff4(0.84),
        ...chorus4(0.86),
        ...chorus4(0.88),
        ...riff4(0.82),
        ...chorus4(0.88),
        hymnBar(['D4', 'G4', 'Bb4'], ['G2', 'D3', 'G3'], 4, false, 0.8, 0.66),
      ]);
    })()
  ),

  // 31. ED SHEERAN — PERFECT (Ab Major, 6/8, 95 BPM)
  buildCompactSong(
    {
      id: 'pop-perfect',
      title: 'Perfect',
      composer: 'Ed Sheeran (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 95,
      timeSignature: [6, 8],
      description:
        'Tender 6/8 slow-dance piano arpeggios in Ab Major: Ab–Fm–Db–Eb verses flowing into the romantic Fm–Db–Ab–Eb chorus.',
    },
    (() => {
      const verse8 = (vel = 0.72) => [
        arp68Bar(['C4', 'Eb4', 'Ab4', 'C5', 'Ab4', 'Eb4'], ['Ab2', 'Eb3'], vel, 0.58),
        arp68Bar(['C4', 'Eb4', 'Ab4', 'C5', 'Ab4', 'Eb4'], ['Ab2', 'Eb3'], vel - 0.02, 0.56),
        arp68Bar(['C4', 'F4', 'Ab4', 'C5', 'Ab4', 'F4'], ['F2', 'C3'], vel, 0.58),
        arp68Bar(['C4', 'F4', 'Ab4', 'C5', 'Ab4', 'F4'], ['F2', 'C3'], vel - 0.02, 0.56),
        arp68Bar(['Db4', 'F4', 'Ab4', 'Db5', 'Ab4', 'F4'], ['Db2', 'Ab2'], vel + 0.02, 0.6),
        arp68Bar(['Db4', 'F4', 'Ab4', 'Db5', 'Ab4', 'F4'], ['Db2', 'Ab2'], vel, 0.58),
        arp68Bar(['Eb4', 'G4', 'Bb4', 'Eb5', 'Bb4', 'G4'], ['Eb2', 'Bb2'], vel, 0.58),
        arp68Bar(['Eb4', 'G4', 'Bb4', 'Eb5', 'Bb4', 'G4'], ['Eb2', 'Bb2'], vel - 0.02, 0.56),
      ];
      const chorus8 = (vel = 0.82) => [
        arp68Bar(['C4', 'F4', 'Ab4', 'C5', 'Ab4', 'F4'], ['F2', 'F3'], vel, 0.66),
        arp68Bar(['Db4', 'F4', 'Ab4', 'Db5', 'Ab4', 'F4'], ['Db2', 'Db3'], vel, 0.66),
        arp68Bar(['C4', 'Eb4', 'Ab4', 'C5', 'Ab4', 'Eb4'], ['Ab2', 'Ab3'], vel + 0.02, 0.68),
        arp68Bar(['Eb4', 'G4', 'Bb4', 'Eb5', 'Bb4', 'G4'], ['Eb2', 'Eb3'], vel, 0.66),
        arp68Bar(['C4', 'F4', 'Ab4', 'C5', 'Ab4', 'F4'], ['F2', 'F3'], vel + 0.02, 0.68),
        arp68Bar(['Db4', 'F4', 'Ab4', 'Db5', 'Ab4', 'F4'], ['Db2', 'Db3'], vel + 0.02, 0.68),
        arp68Bar(['C4', 'Eb4', 'Ab4', 'C5', 'Ab4', 'Eb4'], ['Ab2', 'Ab3'], vel, 0.66),
        arp68Bar(['Eb4', 'G4', 'Bb4', 'Eb5', 'Bb4', 'G4'], ['Eb2', 'Bb2'], vel - 0.02, 0.64),
      ];
      return concatBars([
        ...verse8(0.7),
        ...chorus8(0.8),
        ...verse8(0.74),
        ...chorus8(0.84),
        hymnBar(['C4', 'Eb4', 'Ab4', 'C5'], ['Ab2', 'Eb3', 'Ab3'], 3, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 32. ED SHEERAN — THINKING OUT LOUD (D Major, 4/4, 79 BPM)
  // Signature 2+2 walking soul bass: D -> D/F# -> G -> A
  buildCompactSong(
    {
      id: 'pop-thinking-out-loud',
      title: 'Thinking Out Loud',
      composer: 'Ed Sheeran (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 79,
      timeSignature: [4, 4],
      description:
        'Warm soul-ballad piano groove built on the signature D–D/F#–G–A walking bass progression and romantic Em–A–Bm chorus.',
    },
    (() => {
      const groove4 = (vel = 0.76) => [
        split2Bar(['D4', 'F#4', 'A4'], ['D2', 'A2'], ['D4', 'F#4', 'A4'], ['F#2', 'D3'], vel, 0.64),
        split2Bar(['D4', 'G4', 'B4'], ['G2', 'D3'], ['C#4', 'E4', 'A4'], ['A2', 'E3'], vel, 0.64),
        split2Bar(['D4', 'F#4', 'A4'], ['D2', 'A2'], ['D4', 'F#4', 'A4'], ['F#2', 'D3'], vel, 0.64),
        split2Bar(['D4', 'G4', 'B4'], ['G2', 'D3'], ['C#4', 'E4', 'A4'], ['A2', 'E3'], vel + 0.02, 0.64),
      ];
      const chorus4 = (vel = 0.82) => [
        split2Bar(['D4', 'F#4', 'B4'], ['B2', 'F#3'], ['C#4', 'E4', 'A4'], ['A2', 'E3'], vel, 0.68),
        split2Bar(['D4', 'G4', 'B4'], ['G2', 'D3'], ['D4', 'F#4', 'A4'], ['F#2', 'D3'], vel, 0.68),
        split2Bar(['E4', 'G4', 'B4'], ['E2', 'B2'], ['C#4', 'E4', 'A4'], ['A2', 'E3'], vel, 0.68),
        pulseBar(['D4', 'F#4', 'A4'], ['D2', 'D3'], 4, 1, vel + 0.02, 0.68),
      ];
      return concatBars([
        ...groove4(0.74),
        ...groove4(0.76),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...groove4(0.76),
        ...chorus4(0.84),
        hymnBar(['D4', 'F#4', 'A4', 'D5'], ['D2', 'A2', 'D3'], 4, false, 0.74, 0.6),
      ]);
    })()
  ),

  // 33. ED SHEERAN — PHOTOGRAPH (E Major, 4/4, 108 BPM)
  buildCompactSong(
    {
      id: 'pop-photograph',
      title: 'Photograph',
      composer: 'Ed Sheeran (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 108,
      timeSignature: [4, 4],
      description:
        'Nostalgic E–C#m–B–A ballad chords with smooth voice-leading, C#m–A–E–B pre-chorus, and warm anthem choruses.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        pulseBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], 4, 1, vel, 0.62),
        pulseBar(['C#4', 'E4', 'G#4'], ['C#2', 'G#2'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'D#4', 'F#4'], ['B1', 'F#2'], 4, 1, vel, 0.62),
        pulseBar(['C#4', 'E4', 'A4'], ['A1', 'E2'], 4, 1, vel, 0.62),
      ];
      const chorus4 = (vel = 0.84) => [
        driving8thBar(['B3', 'E4', 'G#4'], ['E2', 'E3'], 4, vel, 0.68),
        driving8thBar(['B3', 'D#4', 'F#4'], ['B1', 'B2'], 4, vel, 0.68),
        driving8thBar(['C#4', 'E4', 'G#4'], ['C#2', 'C#3'], 4, vel + 0.02, 0.7),
        driving8thBar(['C#4', 'E4', 'A4'], ['A1', 'A2'], 4, vel, 0.68),
      ];
      return concatBars([
        ...verse4(0.7),
        ...verse4(0.74),
        ...verse4(0.76),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...verse4(0.74),
        ...chorus4(0.86),
        hymnBar(['B3', 'E4', 'G#4', 'B4'], ['E2', 'B2', 'E3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 34. BILLIE EILISH — WHAT WAS I MADE FOR? (C Major, 4/4, 78 BPM)
  // Signature delicate 2+2+4 breathing chords: C -> Em -> F
  buildCompactSong(
    {
      id: 'pop-what-was-i-made-for',
      title: 'What Was I Made For?',
      composer: 'Billie Eilish & FINNEAS (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 78,
      timeSignature: [4, 4],
      description:
        'Delicate, whisper-quiet C-major piano ballad built on the signature C–Em–F breathing chord progression and tender Dm7–G–C bridge.',
    },
    (() => {
      const cycle4 = (vel = 0.68) => [
        split2Bar(['C4', 'E4', 'G4'], ['C3'], ['B3', 'E4', 'G4'], ['E2', 'B2'], vel, 0.54),
        hymnBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, true, vel, 0.54),
        split2Bar(['C4', 'E4', 'G4'], ['C3'], ['B3', 'E4', 'G4'], ['E2', 'B2'], vel, 0.54),
        hymnBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, true, vel - 0.02, 0.52),
      ];
      const bridge4 = [
        hymnBar(['D4', 'F4', 'A4', 'C5'], ['D2', 'A2'], 4, true, 0.74, 0.58),
        hymnBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, true, 0.74, 0.58),
        hymnBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, true, 0.74, 0.58),
        hymnBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, true, 0.72, 0.56),
      ];
      return concatBars([
        ...cycle4(0.64),
        ...cycle4(0.68),
        ...cycle4(0.72),
        ...bridge4,
        ...cycle4(0.74),
        ...bridge4,
        hymnBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, false, 0.66, 0.5),
      ]);
    })()
  ),

  // 35. BILLIE EILISH & KHALID — LOVELY (E Minor, 4/4, 115 BPM)
  buildCompactSong(
    {
      id: 'pop-billie-lovely',
      title: 'lovely',
      composer: 'Billie Eilish & Khalid (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 115,
      timeSignature: [4, 4],
      description:
        'Haunting chamber-pop piano ostinato in E minor driven by rolling C–Em–Bm–Em arpeggios and sweeping emotional swells.',
    },
    (() => {
      const ostinato4 = (vel = 0.74) => [
        arp8Bar(['C4', 'E4', 'G4', 'B4', 'G4', 'E4', 'C4', 'E4'], ['C2', 'G2'], vel, 0.6),
        arp8Bar(['B3', 'E4', 'G4', 'B4', 'G4', 'E4', 'B3', 'E4'], ['E2', 'B2'], vel, 0.6),
        arp8Bar(['B3', 'D4', 'F#4', 'B4', 'F#4', 'D4', 'B3', 'D4'], ['B1', 'F#2'], vel, 0.6),
        arp8Bar(['B3', 'E4', 'G4', 'B4', 'G4', 'E4', 'B3', 'E4'], ['E2', 'B2'], vel, 0.6),
      ];
      const swell4 = (vel = 0.82) => [
        pulseBar(['C4', 'E4', 'G4', 'B4'], ['C2', 'C3'], 4, 1, vel, 0.68),
        pulseBar(['B3', 'E4', 'G4', 'B4'], ['E2', 'E3'], 4, 1, vel, 0.68),
        pulseBar(['B3', 'D4', 'F#4', 'B4'], ['B1', 'B2'], 4, 1, vel + 0.02, 0.68),
        pulseBar(['B3', 'E4', 'G4', 'B4'], ['E2', 'E3'], 4, 1, vel, 0.68),
      ];
      return concatBars([
        ...ostinato4(0.7),
        ...ostinato4(0.74),
        ...swell4(0.82),
        ...swell4(0.84),
        ...ostinato4(0.74),
        ...swell4(0.84),
        hymnBar(['B3', 'E4', 'G4', 'B4'], ['E2', 'B2', 'E3'], 4, false, 0.7, 0.56),
      ]);
    })()
  ),

  // 36. BILLIE EILISH — WHEN THE PARTY'S OVER (A Major, 4/4, 83 BPM)
  buildCompactSong(
    {
      id: 'pop-when-the-partys-over',
      title: "when the party's over",
      composer: 'Billie Eilish & FINNEAS (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 83,
      timeSignature: [4, 4],
      description:
        'Serene, hymn-like A-major piano ballad built on luminous F#m–A–E–Bm harmonies and warm choir-style voicings.',
    },
    (() => {
      const verse4 = (vel = 0.7) => [
        hymnBar(['C#4', 'F#4', 'A4'], ['F#2', 'C#3'], 4, true, vel, 0.56),
        hymnBar(['C#4', 'E4', 'A4'], ['A2', 'E3'], 4, true, vel, 0.56),
        hymnBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], 4, true, vel, 0.56),
        hymnBar(['D4', 'F#4', 'B4'], ['B1', 'F#2'], 4, true, vel, 0.56),
      ];
      const chorus4 = (vel = 0.78) => [
        pulseBar(['D4', 'F#4', 'A4'], ['D2', 'A2'], 4, 2, vel, 0.62),
        pulseBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], 4, 2, vel, 0.62),
        pulseBar(['C#4', 'F#4', 'A4'], ['F#2', 'C#3'], 4, 2, vel + 0.02, 0.64),
        pulseBar(['C#4', 'E4', 'A4'], ['A2', 'E3'], 4, 2, vel, 0.62),
      ];
      return concatBars([
        ...verse4(0.66),
        ...verse4(0.7),
        ...chorus4(0.78),
        ...chorus4(0.8),
        ...verse4(0.7),
        ...chorus4(0.8),
        hymnBar(['C#4', 'E4', 'A4'], ['A2', 'E3', 'A3'], 4, false, 0.68, 0.54),
      ]);
    })()
  ),

  // 37. TAYLOR SWIFT — ALL TOO WELL (C Major, 4/4, 93 BPM)
  buildCompactSong(
    {
      id: 'pop-all-too-well',
      title: 'All Too Well',
      composer: 'Taylor Swift (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 93,
      timeSignature: [4, 4],
      description:
        'Storytelling C–G–Am–F pop-rock piano ballad building from intimate confession into the driving eighth-note bridge.',
    },
    (() => {
      const verse4 = (vel = 0.74) => [
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'G2'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'D3'], 4, 1, vel, 0.62),
        pulseBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, vel, 0.62),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, 1, vel, 0.62),
      ];
      const bridge4 = (vel = 0.86) => [
        driving8thBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'C3'], 4, vel, 0.72),
        driving8thBar(['B3', 'D4', 'G4', 'B4'], ['G2', 'G3'], 4, vel, 0.72),
        driving8thBar(['C4', 'E4', 'A4', 'C5'], ['A2', 'A3'], 4, vel + 0.02, 0.74),
        driving8thBar(['C4', 'F4', 'A4', 'C5'], ['F2', 'F3'], 4, vel + 0.02, 0.74),
      ];
      return concatBars([
        ...verse4(0.7),
        ...verse4(0.74),
        ...verse4(0.78),
        ...bridge4(0.84),
        ...bridge4(0.88),
        ...verse4(0.72),
        hymnBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 38. TAYLOR SWIFT — LOVER (G Major, 6/8, 103 BPM)
  buildCompactSong(
    {
      id: 'pop-taylor-lover',
      title: 'Lover',
      composer: 'Taylor Swift (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 103,
      timeSignature: [6, 8],
      description:
        'Dreamy vintage 6/8 slow-dance piano waltz in G Major (G–D–C–C) with warm bridge bass descent (G–D/F#–Em–D–C).',
    },
    (() => {
      const waltz8 = (vel = 0.74) => [
        waltz34Bar(['D4', 'G4', 'B4'], ['G2', 'D3'], vel, 0.6),
        waltz34Bar(['D4', 'G4', 'B4'], ['G2', 'D3'], vel - 0.02, 0.58),
        waltz34Bar(['D4', 'F#4', 'A4'], ['D2', 'A2'], vel, 0.6),
        waltz34Bar(['D4', 'F#4', 'A4'], ['D2', 'A2'], vel - 0.02, 0.58),
        waltz34Bar(['E4', 'G4', 'C5'], ['C2', 'G2'], vel + 0.02, 0.62),
        waltz34Bar(['E4', 'G4', 'C5'], ['C2', 'G2'], vel, 0.6),
        waltz34Bar(['E4', 'G4', 'C5'], ['C2', 'G2'], vel, 0.6),
        waltz34Bar(['D4', 'F#4', 'A4'], ['D2', 'A2'], vel, 0.6),
      ];
      const bridge8 = [
        arp68Bar(['D4', 'G4', 'B4', 'D5', 'B4', 'G4'], ['G2', 'D3'], 0.8, 0.66),
        arp68Bar(['D4', 'F#4', 'A4', 'D5', 'A4', 'F#4'], ['F#2', 'D3'], 0.8, 0.66),
        arp68Bar(['E4', 'G4', 'B4', 'E5', 'B4', 'G4'], ['E2', 'B2'], 0.82, 0.68),
        arp68Bar(['D4', 'F#4', 'A4', 'D5', 'A4', 'F#4'], ['D2', 'A2'], 0.82, 0.68),
        arp68Bar(['E4', 'G4', 'C5', 'E5', 'C5', 'G4'], ['C2', 'G2'], 0.84, 0.68),
        arp68Bar(['E4', 'G4', 'C5', 'E5', 'C5', 'G4'], ['C2', 'G2'], 0.82, 0.66),
        arp68Bar(['D4', 'G4', 'B4', 'D5', 'B4', 'G4'], ['G2', 'D3'], 0.8, 0.66),
        arp68Bar(['D4', 'F#4', 'A4', 'D5', 'A4', 'F#4'], ['D2', 'A2'], 0.8, 0.66),
      ];
      return concatBars([
        ...waltz8(0.72),
        ...waltz8(0.76),
        ...bridge8,
        ...waltz8(0.8),
        hymnBar(['D4', 'G4', 'B4', 'D5'], ['G2', 'D3', 'G3'], 3, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 39. TAYLOR SWIFT — CARDIGAN (Eb Major, 4/4, 130 BPM)
  buildCompactSong(
    {
      id: 'pop-cardigan',
      title: 'cardigan',
      composer: 'Taylor Swift (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 130,
      timeSignature: [4, 4],
      description:
        'Crisp, moody indie-pop piano pulse in Eb Major featuring Cm–Bb–Ab–Eb verses and bittersweet Ab–Bb–Cm–Eb choruses.',
    },
    (() => {
      const verse4 = (vel = 0.76) => [
        pulseBar(['Eb4', 'G4', 'C5'], ['C2', 'G2'], 4, 1, vel, 0.64),
        pulseBar(['D4', 'F4', 'Bb4'], ['Bb1', 'F2'], 4, 1, vel, 0.64),
        pulseBar(['Eb4', 'Ab4', 'C5'], ['Ab1', 'Eb2'], 4, 1, vel, 0.64),
        pulseBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2'], 4, 1, vel, 0.64),
      ];
      const chorus4 = (vel = 0.84) => [
        sync332Bar(['Eb4', 'Ab4', 'C5'], ['Ab1', 'Ab2'], vel, 0.68),
        sync332Bar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], vel, 0.68),
        sync332Bar(['Eb4', 'G4', 'C5'], ['C2', 'C3'], vel + 0.02, 0.7),
        sync332Bar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], vel, 0.68),
      ];
      return concatBars([
        ...verse4(0.72),
        ...verse4(0.76),
        ...chorus4(0.82),
        ...chorus4(0.84),
        ...verse4(0.76),
        ...chorus4(0.86),
        hymnBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Bb2', 'Eb3'], 4, false, 0.74, 0.6),
      ]);
    })()
  ),

  // 40. ALICIA KEYS — IF I AIN'T GOT YOU (G Major, 6/8, 118 BPM)
  // Signature descending 7th-chord 6/8 intro: Gmaj7 -> F#m7 -> Em7 -> Dmaj7 -> Cmaj7 -> Bm7 -> Am7 -> D7!
  buildCompactSong(
    {
      id: 'pop-if-i-aint-got-you',
      title: "If I Ain't Got You",
      composer: 'Alicia Keys (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 118,
      timeSignature: [6, 8],
      description:
        'Iconic R&B solo-piano showcase in 6/8 featuring the famous cascading seventh-chord intro (Gmaj7 down to D7) and lush soulful choruses.',
    },
    (() => {
      const iconicIntro8 = [
        arp68Bar(['F#5', 'D5', 'B4', 'G4', 'B4', 'D5'], ['G2', 'D3'], 0.8, 0.62),
        arp68Bar(['E5', 'C#5', 'A4', 'F#4', 'A4', 'C#5'], ['F#2', 'C#3'], 0.78, 0.62),
        arp68Bar(['D5', 'B4', 'G4', 'E4', 'G4', 'B4'], ['E2', 'B2'], 0.78, 0.62),
        arp68Bar(['C#5', 'A4', 'F#4', 'D4', 'F#4', 'A4'], ['D2', 'A2'], 0.76, 0.62),
        arp68Bar(['B4', 'G4', 'E4', 'C4', 'E4', 'G4'], ['C2', 'G2'], 0.78, 0.62),
        arp68Bar(['A4', 'F#4', 'D4', 'B3', 'D4', 'F#4'], ['B1', 'F#2'], 0.76, 0.62),
        arp68Bar(['G4', 'E4', 'C4', 'A3', 'C4', 'E4'], ['A1', 'E2'], 0.78, 0.64),
        arp68Bar(['F#4', 'D4', 'C4', 'A3', 'C4', 'F#4'], ['D2', 'A2'], 0.8, 0.66),
      ];
      const verse8 = (vel = 0.76) => [
        arp68Bar(['G4', 'B4', 'D5', 'F#5', 'D5', 'B4'], ['G2', 'D3'], vel, 0.62),
        arp68Bar(['E4', 'G4', 'B4', 'D5', 'B4', 'G4'], ['E2', 'B2'], vel, 0.62),
        arp68Bar(['A4', 'C5', 'E5', 'G5', 'E5', 'C5'], ['A2', 'E3'], vel, 0.62),
        arp68Bar(['F#4', 'A4', 'C5', 'D5', 'C5', 'A4'], ['D2', 'A2'], vel, 0.62),
        arp68Bar(['G4', 'B4', 'D5', 'F#5', 'D5', 'B4'], ['G2', 'D3'], vel, 0.62),
        arp68Bar(['E4', 'G4', 'B4', 'D5', 'B4', 'G4'], ['E2', 'B2'], vel, 0.62),
        arp68Bar(['A4', 'C5', 'E5', 'G5', 'E5', 'C5'], ['A2', 'E3'], vel, 0.62),
        arp68Bar(['F#4', 'A4', 'C5', 'D5', 'C5', 'A4'], ['D2', 'A2'], vel + 0.02, 0.64),
      ];
      const chorus8 = (vel = 0.84) => [
        waltz34Bar(['E4', 'G4', 'B4', 'C5'], ['C2', 'C3'], vel, 0.68),
        waltz34Bar(['D4', 'F#4', 'A4', 'B4'], ['B1', 'B2'], vel, 0.68),
        waltz34Bar(['C4', 'E4', 'G4', 'A4'], ['A1', 'A2'], vel, 0.68),
        waltz34Bar(['D4', 'F#4', 'G4', 'B4'], ['G2', 'G3'], vel + 0.02, 0.7),
        waltz34Bar(['E4', 'G4', 'B4', 'C5'], ['C2', 'C3'], vel, 0.68),
        waltz34Bar(['D4', 'F#4', 'A4', 'B4'], ['B1', 'B2'], vel, 0.68),
        waltz34Bar(['C4', 'E4', 'G4', 'A4'], ['A1', 'A2'], vel, 0.68),
        waltz34Bar(['C4', 'F#4', 'A4', 'D5'], ['D2', 'D3'], vel + 0.02, 0.7),
      ];
      return concatBars([
        ...iconicIntro8,
        ...verse8(0.76),
        ...chorus8(0.84),
        ...iconicIntro8,
        ...chorus8(0.86),
        hymnBar(['D4', 'F#4', 'G4', 'B4'], ['G2', 'D3', 'G3'], 3, false, 0.76, 0.62),
      ]);
    })()
  ),

  // 41. ALICIA KEYS — FALLIN' (E Minor, 6/8, 96 BPM)
  buildCompactSong(
    {
      id: 'pop-alicia-fallin',
      title: "Fallin'",
      composer: 'Alicia Keys (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 96,
      timeSignature: [6, 8],
      description:
        'Dramatic gospel-R&B 6/8 piano classic powered by the hypnotic Em–Bm7 oscillation and passionate dynamic swells.',
    },
    (() => {
      const groove4 = (vel = 0.78, big = false) => [
        arp68Bar(['E4', 'G4', 'B4', 'E5', 'B4', 'G4'], big ? ['E2', 'E3'] : ['E2', 'B2'], vel, 0.66),
        arp68Bar(['D4', 'F#4', 'A4', 'B4', 'A4', 'F#4'], big ? ['B1', 'B2'] : ['B1', 'F#2'], vel, 0.64),
        arp68Bar(['E4', 'G4', 'B4', 'E5', 'B4', 'G4'], big ? ['E2', 'E3'] : ['E2', 'B2'], vel, 0.66),
        arp68Bar(['D4', 'F#4', 'A4', 'B4', 'A4', 'F#4'], big ? ['B1', 'B2'] : ['B1', 'F#2'], vel, 0.64),
      ];
      const chorus4 = (vel = 0.86) => [
        waltz34Bar(['E4', 'G4', 'B4', 'E5'], ['E2', 'E3'], vel, 0.72),
        waltz34Bar(['D4', 'F#4', 'A4', 'B4'], ['B1', 'B2'], vel, 0.7),
        waltz34Bar(['E4', 'G4', 'B4', 'E5'], ['E2', 'E3'], vel + 0.02, 0.72),
        waltz34Bar(['D4', 'F#4', 'A4', 'B4'], ['B1', 'B2'], vel, 0.7),
      ];
      return concatBars([
        ...groove4(0.74, false),
        ...groove4(0.78, false),
        ...chorus4(0.84),
        ...chorus4(0.86),
        ...groove4(0.8, true),
        ...chorus4(0.88),
        hymnBar(['E4', 'G4', 'B4', 'E5'], ['E2', 'B2', 'E3'], 3, false, 0.78, 0.64),
      ]);
    })()
  ),

  // 42. ALICIA KEYS — NO ONE (E Major, 4/4, 90 BPM)
  buildCompactSong(
    {
      id: 'pop-alicia-no-one',
      title: 'No One',
      composer: 'Alicia Keys (Arr. PianoRain)',
      difficulty: 'early',
      genre: 'pop',
      bpm: 90,
      timeSignature: [4, 4],
      description:
        'Uplifting gospel-soul piano anthem built on bold E–B–C#m–A block chords and resonant octave choruses.',
    },
    (() => {
      const cycle4 = (vel = 0.78, oct = false) => [
        pulseBar(['B3', 'E4', 'G#4'], oct ? ['E2', 'E3'] : ['E2', 'B2'], 4, 1, vel, 0.66),
        pulseBar(['B3', 'D#4', 'F#4'], oct ? ['B1', 'B2'] : ['B1', 'F#2'], 4, 1, vel, 0.66),
        pulseBar(['C#4', 'E4', 'G#4'], oct ? ['C#2', 'C#3'] : ['C#2', 'G#2'], 4, 1, vel + 0.02, 0.66),
        pulseBar(['C#4', 'E4', 'A4'], oct ? ['A1', 'A2'] : ['A1', 'E2'], 4, 1, vel + 0.02, 0.66),
      ];
      return concatBars([
        ...cycle4(0.72, false),
        ...cycle4(0.76, false),
        ...cycle4(0.82, true),
        ...cycle4(0.84, true),
        ...cycle4(0.76, false),
        ...cycle4(0.86, true),
        hymnBar(['B3', 'E4', 'G#4', 'B4'], ['E2', 'B2', 'E3'], 4, false, 0.76, 0.62),
      ]);
    })()
  ),

  // 43. BILLY JOEL — VIENNA (Bb Major, 4/4, 124 BPM)
  buildCompactSong(
    {
      id: 'pop-billy-joel-vienna',
      title: 'Vienna',
      composer: 'Billy Joel (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 124,
      timeSignature: [4, 4],
      description:
        'Beloved European-cafe piano ballad in Bb Major featuring warm stride accompaniment, descending Gm–Bb/F–C/E–Eb bass, and classic chorus.',
    },
    (() => {
      const verse8 = (vel = 0.78) => [
        strideBar(['D4', 'G4', 'Bb4'], ['G2'], ['D3', 'G3'], vel, 0.64),
        strideBar(['D4', 'F4', 'Bb4'], ['F2'], ['D3', 'F3'], vel, 0.64),
        strideBar(['E4', 'G4', 'C5'], ['E2'], ['C3', 'G3'], vel, 0.64),
        strideBar(['Eb4', 'G4', 'Bb4'], ['Eb2'], ['Bb2', 'Eb3'], vel, 0.64),
        strideBar(['D4', 'F4', 'Bb4'], ['Bb2'], ['F3', 'Bb3'], vel, 0.64),
        strideBar(['C4', 'F4', 'A4'], ['F2'], ['C3', 'F3'], vel, 0.64),
        strideBar(['Eb4', 'G4', 'Bb4'], ['Eb2'], ['Bb2', 'Eb3'], vel, 0.64),
        strideBar(['C4', 'F4', 'A4'], ['F2'], ['C3', 'F3'], vel + 0.02, 0.66),
      ];
      const chorus8 = (vel = 0.84) => [
        strideBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], ['Bb2', 'Eb3'], vel, 0.68),
        strideBar(['C4', 'F4', 'A4'], ['F2', 'F3'], ['C3', 'F3'], vel, 0.68),
        strideBar(['D4', 'F4', 'Bb4'], ['Bb2'], ['F3', 'Bb3'], vel, 0.68),
        strideBar(['D4', 'F4', 'A4'], ['D2'], ['A2', 'D3'], vel, 0.68),
        strideBar(['D4', 'G4', 'Bb4'], ['G2'], ['D3', 'G3'], vel, 0.68),
        strideBar(['E4', 'G4', 'Bb4', 'C5'], ['C2'], ['G2', 'C3'], vel + 0.02, 0.7),
        strideBar(['Eb4', 'G4', 'Bb4'], ['Eb2'], ['Bb2', 'Eb3'], vel, 0.68),
        strideBar(['C4', 'F4', 'A4'], ['F2'], ['C3', 'F3'], vel, 0.68),
      ];
      return concatBars([
        ...verse8(0.76),
        ...chorus8(0.84),
        ...verse8(0.78),
        ...chorus8(0.86),
        hymnBar(['D4', 'F4', 'Bb4', 'D5'], ['Bb2', 'F3', 'Bb3'], 4, false, 0.78, 0.64),
      ]);
    })()
  ),

  // 44. QUEEN — DON'T STOP ME NOW (F Major, 4/4, 156 BPM)
  buildCompactSong(
    {
      id: 'pop-dont-stop-me-now',
      title: "Don't Stop Me Now",
      composer: 'Queen (Arr. PianoRain)',
      difficulty: 'advanced',
      genre: 'pop',
      bpm: 156,
      timeSignature: [4, 4],
      description:
        'Theatrical F-major ballad opening exploding into high-octane Queen stride rock-piano (F–Am–Dm–Gm–C) and soaring chorus.',
    },
    (() => {
      const slowIntro4 = [
        hymnBar(['C4', 'F4', 'A4'], ['F2', 'C3'], 4, true, 0.72, 0.6),
        hymnBar(['C4', 'E4', 'A4'], ['A2', 'E3'], 4, true, 0.74, 0.62),
        hymnBar(['D4', 'F4', 'A4'], ['D2', 'A2'], 4, true, 0.76, 0.62),
        split2Bar(['D4', 'G4', 'Bb4'], ['G2', 'D3'], ['C4', 'E4', 'G4'], ['C2', 'G2'], 0.8, 0.66),
      ];
      const rockVerse8 = (vel = 0.84) => [
        strideBar(['C4', 'F4', 'A4'], ['F2', 'F3'], ['C3', 'F3'], vel, 0.7),
        strideBar(['C4', 'E4', 'A4'], ['A2', 'A3'], ['E3', 'A3'], vel, 0.7),
        strideBar(['D4', 'F4', 'A4'], ['D2', 'D3'], ['A2', 'D3'], vel, 0.7),
        strideBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], ['D3', 'G3'], vel, 0.7),
        strideBar(['C4', 'E4', 'G4'], ['C2', 'C3'], ['G2', 'C3'], vel + 0.02, 0.72),
        strideBar(['C4', 'F4', 'A4'], ['F2', 'F3'], ['C3', 'F3'], vel, 0.7),
        strideBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], ['F2', 'Bb2'], vel + 0.02, 0.72),
        strideBar(['C4', 'E4', 'G4'], ['C2', 'C3'], ['G2', 'C3'], vel + 0.02, 0.72),
      ];
      const chorus8 = (vel = 0.88) => [
        driving8thBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, vel, 0.74),
        driving8thBar(['D4', 'F4', 'A4'], ['D2', 'D3'], 4, vel, 0.74),
        driving8thBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], 4, vel, 0.74),
        driving8thBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, vel + 0.02, 0.74),
        driving8thBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, vel, 0.74),
        driving8thBar(['C4', 'E4', 'A4'], ['A2', 'A3'], 4, vel, 0.74),
        driving8thBar(['D4', 'F4', 'Bb4'], ['Bb1', 'Bb2'], 4, vel + 0.02, 0.76),
        driving8thBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, vel + 0.02, 0.76),
      ];
      return concatBars([
        ...slowIntro4,
        ...rockVerse8(0.84),
        ...chorus8(0.88),
        ...rockVerse8(0.86),
        ...chorus8(0.9),
        hymnBar(['C4', 'F4', 'A4', 'C5'], ['F2', 'C3', 'F3'], 4, false, 0.86, 0.74),
      ]);
    })()
  ),

  // 45. ELTON JOHN — BENNIE AND THE JETS (G Major, 4/4, 67 BPM)
  // Signature heavy stomping jazz-pop chord slams: Gmaj7 -> Am7 -> D9 -> Gmaj7
  buildCompactSong(
    {
      id: 'pop-bennie-and-the-jets',
      title: 'Bennie and the Jets',
      composer: 'Elton John (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 67,
      timeSignature: [4, 4],
      description:
        'Unmistakable heavy stomping jazz-pop piano slams built on rich Gmaj7–Am7–D9–Em7 chord voicings.',
    },
    (() => {
      const stomp4 = (vel = 0.84) => [
        pulseBar(['F#4', 'G4', 'B4', 'D5'], ['G2', 'D3'], 4, 1, vel, 0.72),
        pulseBar(['G4', 'A4', 'C5', 'E5'], ['A2', 'E3'], 4, 1, vel, 0.72),
        pulseBar(['F#4', 'A4', 'C5', 'E5'], ['D2', 'A2'], 4, 1, vel + 0.02, 0.74),
        pulseBar(['F#4', 'G4', 'B4', 'D5'], ['G2', 'D3'], 4, 1, vel, 0.72),
      ];
      const chorus4 = (vel = 0.86) => [
        pulseBar(['G4', 'B4', 'D5', 'E5'], ['E2', 'B2'], 4, 1, vel, 0.74),
        pulseBar(['G4', 'A4', 'C5', 'E5'], ['A2', 'E3'], 4, 1, vel, 0.74),
        pulseBar(['F#4', 'A4', 'C5', 'E5'], ['D2', 'A2'], 4, 1, vel + 0.02, 0.76),
        pulseBar(['F#4', 'G4', 'B4', 'D5'], ['G2', 'G3'], 4, 1, vel, 0.74),
      ];
      return concatBars([
        ...stomp4(0.8),
        ...stomp4(0.84),
        ...chorus4(0.86),
        ...stomp4(0.84),
        ...chorus4(0.88),
        hymnBar(['F#4', 'G4', 'B4', 'D5'], ['G2', 'D3', 'G3'], 4, false, 0.82, 0.7),
      ]);
    })()
  ),

  // 46. ELTON JOHN — I'M STILL STANDING (Bb Minor / Bb Major, 4/4, 176 BPM)
  buildCompactSong(
    {
      id: 'pop-im-still-standing',
      title: "I'm Still Standing",
      composer: 'Elton John (Arr. PianoRain)',
      difficulty: 'advanced',
      genre: 'pop',
      bpm: 176,
      timeSignature: [4, 4],
      description:
        'High-energy rock-and-roll piano showcase with unstoppable stride bounce in Bb minor bursting into a triumphant Bb major chorus.',
    },
    (() => {
      const verse8 = (vel = 0.84) => [
        strideBar(['Db4', 'F4', 'Bb4'], ['Bb2'], ['F3', 'Bb3'], vel, 0.7),
        strideBar(['Db4', 'F4', 'Bb4'], ['Bb2'], ['F3', 'Bb3'], vel, 0.68),
        strideBar(['Eb4', 'Gb4', 'Bb4'], ['Eb2'], ['Bb2', 'Eb3'], vel, 0.7),
        strideBar(['Eb4', 'Gb4', 'Bb4'], ['Eb2'], ['Bb2', 'Eb3'], vel, 0.68),
        strideBar(['C4', 'F4', 'A4'], ['F2'], ['C3', 'F3'], vel + 0.02, 0.72),
        strideBar(['C4', 'F4', 'A4'], ['F2'], ['C3', 'F3'], vel, 0.7),
        strideBar(['Db4', 'F4', 'Bb4'], ['Bb2'], ['F3', 'Bb3'], vel, 0.7),
        strideBar(['C4', 'F4', 'A4'], ['F2'], ['C3', 'F3'], vel + 0.02, 0.72),
      ];
      const chorus8 = (vel = 0.88) => [
        strideBar(['D4', 'F4', 'Bb4'], ['Bb2', 'Bb3'], ['F3', 'Bb3'], vel, 0.74),
        strideBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], ['Bb2', 'Eb3'], vel, 0.74),
        strideBar(['C4', 'F4', 'A4'], ['F2', 'F3'], ['C3', 'F3'], vel + 0.02, 0.74),
        strideBar(['D4', 'G4', 'Bb4'], ['G2', 'G3'], ['D3', 'G3'], vel, 0.74),
        strideBar(['Eb4', 'G4', 'Bb4'], ['Eb2', 'Eb3'], ['Bb2', 'Eb3'], vel, 0.74),
        strideBar(['C4', 'F4', 'A4'], ['F2', 'F3'], ['C3', 'F3'], vel + 0.02, 0.74),
        strideBar(['D4', 'F4', 'Bb4'], ['Bb2', 'Bb3'], ['F3', 'Bb3'], vel, 0.74),
        strideBar(['D4', 'F4', 'Bb4'], ['Bb2', 'Bb3'], ['F3', 'Bb3'], vel, 0.72),
      ];
      return concatBars([
        ...verse8(0.82),
        ...chorus8(0.88),
        ...verse8(0.84),
        ...chorus8(0.9),
        hymnBar(['D4', 'F4', 'Bb4', 'D5'], ['Bb2', 'F3', 'Bb3'], 4, false, 0.88, 0.76),
      ]);
    })()
  ),

  // 47. BILL WITHERS — LEAN ON ME (C Major, 4/4, 76 BPM)
  // EXACT iconic parallel stepwise triad piano riff: C - C - Dm - Em - F | F - F - Em - Dm - C | C - C - Dm - Em - Em - Dm ...
  buildCompactSong(
    {
      id: 'pop-lean-on-me',
      title: 'Lean on Me',
      composer: 'Bill Withers (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 76,
      timeSignature: [4, 4],
      description:
        'The unmistakable stepwise C–Dm–Em–F soul-piano riff — exact parallel chord walk-up/walk-down with warm bass roots.',
    },
    (() => {
      const leanPhrase8 = (vel = 0.78, fullerBass = false) => [
        // Bar 1: C (1.5) C (0.5) Dm (0.5) Em (0.5) F (1)
        customBar(4, (b) => [
          ...chordAt(fullerBass ? ['C2', 'C3'] : ['C3'], b, 1.4, 'left', 0.64),
          ...chordAt(['C4', 'E4', 'G4'], b, 1.4, 'right', vel),
          ...chordAt(['C3'], b + 1.5, 0.45, 'left', 0.6),
          ...chordAt(['C4', 'E4', 'G4'], b + 1.5, 0.45, 'right', vel - 0.04),
          ...chordAt(['D3'], b + 2.0, 0.45, 'left', 0.62),
          ...chordAt(['D4', 'F4', 'A4'], b + 2.0, 0.45, 'right', vel - 0.02),
          ...chordAt(['E3'], b + 2.5, 0.45, 'left', 0.62),
          ...chordAt(['E4', 'G4', 'B4'], b + 2.5, 0.45, 'right', vel),
          ...chordAt(fullerBass ? ['F2', 'F3'] : ['F3'], b + 3.0, 0.95, 'left', 0.66),
          ...chordAt(['F4', 'A4', 'C5'], b + 3.0, 0.95, 'right', vel + 0.03),
        ]),
        // Bar 2: F (1.5) F (0.5) Em (0.5) Dm (0.5) C (1)
        customBar(4, (b) => [
          ...chordAt(fullerBass ? ['F2', 'F3'] : ['F3'], b, 1.4, 'left', 0.64),
          ...chordAt(['F4', 'A4', 'C5'], b, 1.4, 'right', vel),
          ...chordAt(['F3'], b + 1.5, 0.45, 'left', 0.6),
          ...chordAt(['F4', 'A4', 'C5'], b + 1.5, 0.45, 'right', vel - 0.04),
          ...chordAt(['E3'], b + 2.0, 0.45, 'left', 0.62),
          ...chordAt(['E4', 'G4', 'B4'], b + 2.0, 0.45, 'right', vel - 0.02),
          ...chordAt(['D3'], b + 2.5, 0.45, 'left', 0.62),
          ...chordAt(['D4', 'F4', 'A4'], b + 2.5, 0.45, 'right', vel),
          ...chordAt(fullerBass ? ['C2', 'C3'] : ['C3'], b + 3.0, 0.95, 'left', 0.66),
          ...chordAt(['C4', 'E4', 'G4'], b + 3.0, 0.95, 'right', vel + 0.02),
        ]),
        // Bar 3: C (1.5) C (0.5) Dm (0.5) Em (0.5) Em (1)
        customBar(4, (b) => [
          ...chordAt(fullerBass ? ['C2', 'C3'] : ['C3'], b, 1.4, 'left', 0.64),
          ...chordAt(['C4', 'E4', 'G4'], b, 1.4, 'right', vel),
          ...chordAt(['C3'], b + 1.5, 0.45, 'left', 0.6),
          ...chordAt(['C4', 'E4', 'G4'], b + 1.5, 0.45, 'right', vel - 0.04),
          ...chordAt(['D3'], b + 2.0, 0.45, 'left', 0.62),
          ...chordAt(['D4', 'F4', 'A4'], b + 2.0, 0.45, 'right', vel - 0.02),
          ...chordAt(['E3'], b + 2.5, 0.45, 'left', 0.62),
          ...chordAt(['E4', 'G4', 'B4'], b + 2.5, 0.45, 'right', vel),
          ...chordAt(['E3'], b + 3.0, 0.95, 'left', 0.64),
          ...chordAt(['E4', 'G4', 'B4'], b + 3.0, 0.95, 'right', vel),
        ]),
        // Bar 4: G7sus / Dm -> G resolution
        pulseBar(['D4', 'F4', 'G4', 'B4'], fullerBass ? ['G2', 'G3'] : ['G2', 'D3'], 4, 2, vel - 0.02, 0.62),
        // Bar 5-6: Repeat C -> F -> C walk
        customBar(4, (b) => [
          ...chordAt(fullerBass ? ['C2', 'C3'] : ['C3'], b, 1.4, 'left', 0.64),
          ...chordAt(['C4', 'E4', 'G4'], b, 1.4, 'right', vel),
          ...chordAt(['C3'], b + 1.5, 0.45, 'left', 0.6),
          ...chordAt(['C4', 'E4', 'G4'], b + 1.5, 0.45, 'right', vel - 0.04),
          ...chordAt(['D3'], b + 2.0, 0.45, 'left', 0.62),
          ...chordAt(['D4', 'F4', 'A4'], b + 2.0, 0.45, 'right', vel - 0.02),
          ...chordAt(['E3'], b + 2.5, 0.45, 'left', 0.62),
          ...chordAt(['E4', 'G4', 'B4'], b + 2.5, 0.45, 'right', vel),
          ...chordAt(fullerBass ? ['F2', 'F3'] : ['F3'], b + 3.0, 0.95, 'left', 0.66),
          ...chordAt(['F4', 'A4', 'C5'], b + 3.0, 0.95, 'right', vel + 0.03),
        ]),
        customBar(4, (b) => [
          ...chordAt(fullerBass ? ['F2', 'F3'] : ['F3'], b, 1.4, 'left', 0.64),
          ...chordAt(['F4', 'A4', 'C5'], b, 1.4, 'right', vel),
          ...chordAt(['F3'], b + 1.5, 0.45, 'left', 0.6),
          ...chordAt(['F4', 'A4', 'C5'], b + 1.5, 0.45, 'right', vel - 0.04),
          ...chordAt(['E3'], b + 2.0, 0.45, 'left', 0.62),
          ...chordAt(['E4', 'G4', 'B4'], b + 2.0, 0.45, 'right', vel - 0.02),
          ...chordAt(['D3'], b + 2.5, 0.45, 'left', 0.62),
          ...chordAt(['D4', 'F4', 'A4'], b + 2.5, 0.45, 'right', vel),
          ...chordAt(fullerBass ? ['C2', 'C3'] : ['C3'], b + 3.0, 0.95, 'left', 0.66),
          ...chordAt(['C4', 'E4', 'G4'], b + 3.0, 0.95, 'right', vel + 0.02),
        ]),
        // Bar 7-8: Iconic cadence C -> G/B -> C!
        split2Bar(['C4', 'E4', 'G4'], ['C3'], ['B3', 'D4', 'G4'], ['G2', 'D3'], vel, 0.64),
        hymnBar(['C4', 'E4', 'G4'], fullerBass ? ['C2', 'G2', 'C3'] : ['C2', 'G2'], 4, true, vel, 0.64),
      ];

      return concatBars([
        ...leanPhrase8(0.76, false),
        ...leanPhrase8(0.8, true),
        // Chorus ("Lean on me, when you're not strong...")
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.82, 0.68),
        pulseBar(['C4', 'F4', 'A4'], ['F2', 'F3'], 4, 1, 0.84, 0.68),
        pulseBar(['C4', 'E4', 'G4'], ['C2', 'C3'], 4, 1, 0.82, 0.68),
        pulseBar(['B3', 'D4', 'G4'], ['G2', 'G3'], 4, 1, 0.82, 0.68),
        ...leanPhrase8(0.84, true),
        hymnBar(['C4', 'E4', 'G4', 'C5'], ['C2', 'G2', 'C3'], 4, false, 0.78, 0.64),
      ]);
    })()
  ),

  // 48. BEN E. KING — STAND BY ME (A Major, 4/4, 118 BPM)
  // EXACT iconic syncopated bassline (A–A–G#–F# | F#–F#–E–D | D–E–E | A–A–G#–A) + soul piano chops
  buildCompactSong(
    {
      id: 'pop-stand-by-me',
      title: 'Stand by Me',
      composer: 'Ben E. King (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 118,
      timeSignature: [4, 4],
      description:
        'Exact iconic syncopated Stand by Me bassline in A Major (A–F#m–D–E–A) paired with crisp classic soul-piano right-hand chops.',
    },
    (() => {
      const standByMe8 = (vel = 0.78) => [
        // Bars 1-2: A major with iconic A2 (1.5) -> A2 (1.5) -> G#2 (0.5) -> F#2 (0.5) pickup!
        customBar(8, (b) => [
          ...seq([['A2', 1.5], ['A2', 1.5], ['G#2', 1], ['A2', 1.5], ['A2', 1.5], ['G#2', 0.5], ['F#2', 0.5]], 'left', b, 0.72),
          ...chordAt(['C#4', 'E4', 'A4'], b + 1, 0.8, 'right', vel),
          ...chordAt(['C#4', 'E4', 'A4'], b + 3, 0.8, 'right', vel - 0.04),
          ...chordAt(['C#4', 'E4', 'A4'], b + 5, 0.8, 'right', vel),
          ...chordAt(['C#4', 'E4', 'A4'], b + 7, 0.8, 'right', vel - 0.04),
        ]),
        // Bars 3-4: F#m with F#2 -> F#2 -> E2 -> D2 walkdown!
        customBar(8, (b) => [
          ...seq([['F#2', 1.5], ['F#2', 1.5], ['E2', 1], ['F#2', 1.5], ['F#2', 1.5], ['E2', 0.5], ['D2', 0.5]], 'left', b, 0.72),
          ...chordAt(['C#4', 'F#4', 'A4'], b + 1, 0.8, 'right', vel),
          ...chordAt(['C#4', 'F#4', 'A4'], b + 3, 0.8, 'right', vel - 0.04),
          ...chordAt(['C#4', 'F#4', 'A4'], b + 5, 0.8, 'right', vel),
          ...chordAt(['C#4', 'F#4', 'A4'], b + 7, 0.8, 'right', vel - 0.04),
        ]),
        // Bars 5-6: D -> E
        customBar(8, (b) => [
          ...seq([['D2', 1.5], ['D2', 1.5], ['D2', 1], ['E2', 1.5], ['E2', 1.5], ['G#2', 1]], 'left', b, 0.72),
          ...chordAt(['D4', 'F#4', 'A4'], b + 1, 0.8, 'right', vel),
          ...chordAt(['D4', 'F#4', 'A4'], b + 3, 0.8, 'right', vel - 0.04),
          ...chordAt(['B3', 'E4', 'G#4'], b + 5, 0.8, 'right', vel + 0.02),
          ...chordAt(['B3', 'E4', 'G#4'], b + 7, 0.8, 'right', vel),
        ]),
        // Bars 7-8: A major home resolution
        customBar(8, (b) => [
          ...seq([['A2', 1.5], ['A2', 1.5], ['E2', 1], ['A2', 1.5], ['A2', 1.5], ['G#2', 0.5], ['A2', 0.5]], 'left', b, 0.72),
          ...chordAt(['C#4', 'E4', 'A4'], b + 1, 0.8, 'right', vel),
          ...chordAt(['C#4', 'E4', 'A4'], b + 3, 0.8, 'right', vel - 0.04),
          ...chordAt(['C#4', 'E4', 'A4'], b + 5, 0.8, 'right', vel),
          ...chordAt(['C#4', 'E4', 'A4'], b + 7, 0.8, 'right', vel - 0.04),
        ]),
      ];

      return concatBars([
        ...standByMe8(0.74),
        ...standByMe8(0.8),
        ...standByMe8(0.84),
        ...standByMe8(0.86),
        hymnBar(['C#4', 'E4', 'A4'], ['A2', 'E3', 'A3'], 4, false, 0.78, 0.66),
      ]);
    })()
  ),

  // 49. ELVIS PRESLEY — CAN'T HELP FALLING IN LOVE (F Major, 6/8, 100 BPM)
  // EXACT recognizable melody ("Wise men say...") + warm 6/8 arpeggios!
  buildCompactSong(
    {
      id: 'pop-cant-help-falling-in-love',
      title: "Can't Help Falling in Love",
      composer: 'Elvis Presley (Arr. PianoRain)',
      difficulty: 'beginner',
      genre: 'pop',
      bpm: 100,
      timeSignature: [6, 8],
      description:
        'Timeless 6/8 romantic ballad in F Major featuring the unmistakable "Wise men say" melody over gentle F–Am–Dm–Bb–C arpeggios.',
    },
    (() => {
      const aSection16 = (vel = 0.8) => [
        // "Wise men say" (F -> Am -> Dm)
        customBar(6, (b) => [
          ...arp68Bar(['A3', 'C4', 'F4', 'A3', 'C4', 'F4'], ['F2', 'C3'], 0.6, 0.56).build(b),
          ...arp68Bar(['A3', 'C4', 'E4', 'A3', 'C4', 'E4'], ['A2', 'E3'], 0.6, 0.56).build(b + 3),
          ...seq([['F4', 3, 1], ['C5', 3, 5]], 'right', b, vel),
        ]),
        customBar(6, (b) => [
          ...arp68Bar(['A3', 'D4', 'F4', 'A3', 'D4', 'F4'], ['D2', 'A2'], 0.6, 0.56).build(b),
          ...arp68Bar(['A3', 'D4', 'F4', 'A3', 'D4', 'F4'], ['D2', 'A2'], 0.6, 0.54).build(b + 3),
          ...seq([['F4', 2, 1], ['G4', 1, 2], ['A4', 3, 3]], 'right', b, vel),
        ]),
        // "Only fools rush in" (Bb -> F -> C)
        customBar(6, (b) => [
          ...arp68Bar(['Bb3', 'D4', 'F4', 'Bb3', 'D4', 'F4'], ['Bb1', 'F2'], 0.6, 0.56).build(b),
          ...arp68Bar(['A3', 'C4', 'F4', 'A3', 'C4', 'F4'], ['F2', 'C3'], 0.6, 0.56).build(b + 3),
          ...seq([['Bb4', 2, 4], ['A4', 1, 3], ['G4', 3, 2]], 'right', b, vel),
        ]),
        customBar(6, (b) => [
          ...arp68Bar(['G3', 'C4', 'E4', 'G3', 'C4', 'E4'], ['C2', 'G2'], 0.6, 0.56).build(b),
          ...arp68Bar(['G3', 'C4', 'E4', 'G3', 'C4', 'E4'], ['C2', 'G2'], 0.6, 0.54).build(b + 3),
          ...seq([['G4', 3, 2], ['R', 1], ['C4', 1, 1], ['D4', 1, 2]], 'right', b, vel),
        ]),
        // "But I can't help falling in love with you" (Bb -> C -> Dm -> Bb -> F -> C -> F)
        customBar(6, (b) => [
          ...arp68Bar(['Bb3', 'D4', 'F4', 'Bb3', 'D4', 'F4'], ['Bb1', 'F2'], 0.62, 0.58).build(b),
          ...arp68Bar(['G3', 'C4', 'E4', 'G3', 'C4', 'E4'], ['C2', 'G2'], 0.62, 0.58).build(b + 3),
          ...seq([['F4', 2, 2], ['G4', 1, 3], ['A4', 3, 4]], 'right', b, vel + 0.02),
        ]),
        customBar(6, (b) => [
          ...arp68Bar(['A3', 'D4', 'F4', 'A3', 'D4', 'F4'], ['D2', 'A2'], 0.62, 0.58).build(b),
          ...arp68Bar(['Bb3', 'D4', 'F4', 'Bb3', 'D4', 'F4'], ['Bb1', 'F2'], 0.62, 0.58).build(b + 3),
          ...seq([['Bb4', 2, 5], ['A4', 1, 4], ['G4', 2, 3], ['F4', 1, 2]], 'right', b, vel + 0.02),
        ]),
        customBar(6, (b) => [
          ...arp68Bar(['A3', 'C4', 'F4', 'A3', 'C4', 'F4'], ['F2', 'C3'], 0.6, 0.56).build(b),
          ...arp68Bar(['G3', 'C4', 'E4', 'G3', 'C4', 'E4'], ['C2', 'G2'], 0.6, 0.56).build(b + 3),
          ...seq([['A4', 2, 4], ['G4', 1, 3], ['G4', 3, 3]], 'right', b, vel),
        ]),
        customBar(6, (b) => [
          ...arp68Bar(['A3', 'C4', 'F4', 'A3', 'C4', 'F4'], ['F2', 'C3'], 0.6, 0.56).build(b),
          ...arp68Bar(['A3', 'C4', 'F4', 'A3', 'C4', 'F4'], ['F2', 'C3'], 0.58, 0.54).build(b + 3),
          ...seq([['F4', 6, 2]], 'right', b, vel),
        ]),
      ];

      // Bridge ("Like a river flows...") Am -> E7 -> Am -> E7 -> Am -> D7 -> Gm -> C7
      const bridge8 = [
        arp68Bar(['A3', 'C4', 'E4', 'A4', 'E4', 'C4'], ['A2', 'E3'], 0.72, 0.6),
        arp68Bar(['G#3', 'B3', 'E4', 'G#4', 'E4', 'B3'], ['E2', 'B2'], 0.72, 0.6),
        arp68Bar(['A3', 'C4', 'E4', 'A4', 'E4', 'C4'], ['A2', 'E3'], 0.74, 0.6),
        arp68Bar(['G#3', 'B3', 'E4', 'G#4', 'E4', 'B3'], ['E2', 'B2'], 0.74, 0.6),
        arp68Bar(['A3', 'C4', 'E4', 'A4', 'E4', 'C4'], ['A2', 'E3'], 0.74, 0.6),
        arp68Bar(['A3', 'C4', 'F#4', 'A4', 'F#4', 'C4'], ['D2', 'A2'], 0.76, 0.62),
        arp68Bar(['Bb3', 'D4', 'G4', 'Bb4', 'G4', 'D4'], ['G2', 'D3'], 0.76, 0.62),
        arp68Bar(['Bb3', 'C4', 'E4', 'G4', 'E4', 'C4'], ['C2', 'G2'], 0.78, 0.64),
      ];

      return concatBars([
        ...aSection16(0.8),
        ...bridge8,
        ...aSection16(0.84),
        hymnBar(['A3', 'C4', 'F4', 'A4'], ['F2', 'C3', 'F3'], 3, false, 0.72, 0.58),
      ]);
    })()
  ),

  // 50. COLDPLAY — A SKY FULL OF STARS (F# Minor / A Major, 4/4, 125 BPM)
  buildCompactSong(
    {
      id: 'pop-sky-full-of-stars',
      title: 'A Sky Full of Stars',
      composer: 'Coldplay (Arr. PianoRain)',
      difficulty: 'intermediate',
      genre: 'pop',
      bpm: 125,
      timeSignature: [4, 4],
      description:
        'Euphoric festival-pop piano anthem on Dmaj7–F#m7–A–E building from warm ballad chords into a soaring syncopated drop.',
    },
    (() => {
      const quiet4 = (vel = 0.74) => [
        pulseBar(['D4', 'F#4', 'A4', 'C#5'], ['D2', 'A2'], 4, 1, vel, 0.62),
        pulseBar(['C#4', 'F#4', 'A4', 'E5'], ['F#2', 'C#3'], 4, 1, vel, 0.62),
        pulseBar(['C#4', 'E4', 'A4'], ['A2', 'E3'], 4, 1, vel, 0.62),
        pulseBar(['B3', 'E4', 'G#4'], ['E2', 'B2'], 4, 1, vel, 0.62),
      ];
      const drop4 = (vel = 0.86) => [
        sync332Bar(['D4', 'F#4', 'A4', 'C#5'], ['D2', 'D3'], vel, 0.72),
        sync332Bar(['C#4', 'F#4', 'A4', 'E5'], ['F#2', 'F#3'], vel + 0.02, 0.72),
        sync332Bar(['C#4', 'E4', 'A4', 'C#5'], ['A2', 'A3'], vel + 0.02, 0.72),
        sync332Bar(['B3', 'E4', 'G#4', 'B4'], ['E2', 'E3'], vel, 0.7),
      ];
      return concatBars([
        ...quiet4(0.72),
        ...quiet4(0.76),
        ...drop4(0.84),
        ...drop4(0.86),
        ...quiet4(0.76),
        ...drop4(0.88),
        ...drop4(0.9),
        hymnBar(['D4', 'F#4', 'A4', 'C#5'], ['D2', 'A2', 'D3'], 4, false, 0.78, 0.64),
      ]);
    })()
  ),
];
