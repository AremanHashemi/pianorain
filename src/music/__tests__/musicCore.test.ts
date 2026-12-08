import { describe, expect, it } from 'vitest';
import {
  frequencyToMidiCents,
  getKeyLayout,
  midiToFrequency,
  midiToNoteName,
  midiToStaffPosition,
  noteNameToMidi,
} from '../notes';
import { buildChord, detectChord } from '../chords';
import { buildScaleSequence, getScaleFingering } from '../scales';
import { Midi } from '@tonejs/midi';
import { exportNotesToMidiArray } from '../midiParser';
import { BASE_BUILTIN_SONGS, BUILTIN_SONGS } from '../songLibrary';
import { MUSESCORE_SONGS } from '../musescoreSongs';

describe('music/notes', () => {
  it('converts between MIDI and note names accurately', () => {
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(69)).toBe('A4');
    expect(midiToNoteName(61, true)).toBe('Db4');
    expect(noteNameToMidi('C4')).toBe(60);
    expect(noteNameToMidi('F#5')).toBe(78);
    expect(noteNameToMidi('Bb3')).toBe(58);
  });

  it('converts between MIDI and frequency with custom A4 tuning', () => {
    expect(midiToFrequency(69, 440)).toBeCloseTo(440, 4);
    expect(midiToFrequency(60, 440)).toBeCloseTo(261.6256, 3);
    const parsed = frequencyToMidiCents(440, 440);
    expect(parsed.midi).toBe(69);
    expect(parsed.cents).toBe(0);
  });

  it('computes normalized keyboard geometry covering [0..1]', () => {
    const layout = getKeyLayout(48, 84); // 37 keys
    expect(layout.length).toBe(37);
    const whites = layout.filter((k) => !k.isBlack);
    expect(whites[0].x).toBeCloseTo(0, 6);
    const lastWhite = whites[whites.length - 1];
    expect(lastWhite.x + lastWhite.width).toBeCloseTo(1, 6);
  });

  it('computes treble and bass staff positions and ledger lines', () => {
    // Middle C (C4) on Treble clef is 2 steps below E4 (bottom line = 0), needing ledger line at -2
    const c4Treble = midiToStaffPosition(60, 'treble', 'C');
    expect(c4Treble.clefStep).toBe(-2);
    expect(c4Treble.ledgerLines).toEqual([-2]);

    // Middle C (C4) on Bass clef is 2 steps above A3 (top line = 8), needing ledger line at +10
    const c4Bass = midiToStaffPosition(60, 'bass', 'C');
    expect(c4Bass.clefStep).toBe(10);
    expect(c4Bass.ledgerLines).toEqual([10]);

    // F#4 in G major needs NO explicit accidental because F# is in the key signature
    const fSharpInG = midiToStaffPosition(66, 'treble', 'G');
    expect(fSharpInG.displayedAccidental).toBe('none');

    // F4 natural in G major needs a natural sign
    const fNatInG = midiToStaffPosition(65, 'treble', 'G');
    expect(fNatInG.displayedAccidental).toBe('natural');
  });
});

describe('music/chords', () => {
  it('builds root and inverted chords correctly', () => {
    const cMaj = buildChord(0, 'maj', 4, 0);
    expect(cMaj.symbol).toBe('C');
    expect(cMaj.midiNotes).toEqual([60, 64, 67]);

    const cMaj1st = buildChord(0, 'maj', 4, 1);
    expect(cMaj1st.symbol).toBe('C/E');
    expect(cMaj1st.midiNotes).toEqual([64, 67, 72]);
  });

  it('detects triads, 7ths, and slash inversions accurately', () => {
    expect(detectChord([60, 64, 67])?.symbol).toBe('C');
    expect(detectChord([57, 60, 64])?.symbol).toBe('Am');
    expect(detectChord([64, 67, 72])?.symbol).toBe('C/E');
    expect(detectChord([53, 57, 60, 64])?.symbol).toBe('Fmaj7');
    expect(detectChord([55, 59, 62, 65])?.symbol).toBe('G7');
    expect(detectChord([60])).toBeNull();
  });
});

describe('music/scales', () => {
  it('applies authentic piano fingerings including F Major RH exception', () => {
    expect(getScaleFingering(0, 'major', 'right', 1)).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
    expect(getScaleFingering(5, 'major', 'right', 1)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(getScaleFingering(11, 'major', 'left', 1)).toEqual([4, 3, 2, 1, 4, 3, 2, 1]);
  });

  it('builds ascending and descending scale sequences', () => {
    const cMaj = buildScaleSequence(0, 'major', 4, 1, true);
    expect(cMaj.length).toBe(15); // 8 up + 7 down
    expect(cMaj[0].midi).toBe(60);
    expect(cMaj[7].midi).toBe(72);
    expect(cMaj[14].midi).toBe(60);
  });
});

describe('music/midiParser & songLibrary', () => {
  it('exports recorded notes into a valid two-track Standard MIDI file', () => {
    const sampleNotes = [
      { midi: 60, startTime: 0, duration: 0.5, velocity: 0.8 },
      { midi: 64, startTime: 0.5, duration: 0.5, velocity: 0.8 },
      { midi: 48, startTime: 0, duration: 1.0, velocity: 0.7 },
    ];
    const bytes = exportNotesToMidiArray(sampleNotes, 120, 'Test Etude');
    const parsed = new Midi(bytes);

    expect(Math.round(parsed.header.tempos[0]?.bpm ?? 0)).toBe(120);
    expect(parsed.tracks.length).toBe(2);
    expect(parsed.tracks[0].notes.map((n) => n.midi)).toEqual([60, 64]);
    expect(parsed.tracks[1].notes.map((n) => n.midi)).toEqual([48]);
  });

  it('provides valid full-length built-in songs with clean timing, range, and both-hand parts', () => {
    expect(BUILTIN_SONGS.length).toBeGreaterThanOrEqual(46);
    const uniqueIds = new Set(BUILTIN_SONGS.map((s) => s.id));
    expect(uniqueIds.size).toBe(BUILTIN_SONGS.length);
    const classics = BUILTIN_SONGS.filter((s) => s.genre === 'classic-rock');
    const cinematicSongs = BUILTIN_SONGS.filter((s) => s.genre === 'cinematic');
    const videoGameSongs = BUILTIN_SONGS.filter((s) => s.genre === 'video-game');
    const popSongs = BUILTIN_SONGS.filter((s) => s.genre === 'pop');
    expect(classics.length).toBeGreaterThanOrEqual(9);
    expect(cinematicSongs.length).toBeGreaterThanOrEqual(8);
    expect(videoGameSongs.length).toBeGreaterThanOrEqual(8);
    expect(popSongs.length).toBeGreaterThanOrEqual(9);
    expect(BUILTIN_SONGS.some((s) => s.id === 'classic-piano-man')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'pop-love-song')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'rodrigo-honeybee')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'pop-sign-of-the-times')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'cinematic-interstellar')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'cinematic-river-flows-in-you')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-zeldas-lullaby')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-song-of-storms')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-zelda-overworld')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-minecraft-sweden')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-super-mario-overworld')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-to-zanarkand')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-megalovania')).toBe(true);
    expect(BUILTIN_SONGS.some((s) => s.id === 'vgm-dearly-beloved')).toBe(true);

    for (const song of BUILTIN_SONGS) {
      expect(song.notes.length, `${song.id} note count`).toBeGreaterThanOrEqual(60);
      expect(song.duration, `${song.id} duration`).toBeGreaterThanOrEqual(30);

      let prevStart = -Infinity;
      let hasLeft = false;
      let hasRight = false;
      for (const n of song.notes) {
        expect(Number.isFinite(n.midi), `${song.id} finite midi`).toBe(true);
        expect(n.midi, `${song.id} midi min`).toBeGreaterThanOrEqual(21);
        expect(n.midi, `${song.id} midi max`).toBeLessThanOrEqual(108);
        expect(n.startTime, `${song.id} non-negative start`).toBeGreaterThanOrEqual(0);
        expect(n.startTime, `${song.id} monotonic start`).toBeGreaterThanOrEqual(prevStart);
        expect(n.duration, `${song.id} positive duration`).toBeGreaterThan(0);
        expect(n.velocity, `${song.id} velocity range`).toBeGreaterThan(0);
        expect(n.velocity, `${song.id} velocity max`).toBeLessThanOrEqual(1);
        prevStart = n.startTime;
        if (n.hand === 'left') hasLeft = true;
        if (n.hand === 'right') hasRight = true;
      }
      expect(hasLeft, `${song.id} has left hand`).toBe(true);
      expect(hasRight, `${song.id} has right hand`).toBe(true);
    }

    // Verify key complete classical arrangements
    const byId = new Map(BUILTIN_SONGS.map((s) => [s.id, s]));
    expect(byId.get('classical-bach-prelude-c')!.notes.length).toBeGreaterThanOrEqual(540);
    expect(byId.get('minuet-in-g')!.duration).toBeGreaterThanOrEqual(50);
    expect(byId.get('gymnopedie-1')!.duration).toBeGreaterThanOrEqual(90);
    expect(byId.get('moonlight-sonata')!.duration).toBeGreaterThanOrEqual(105);
    expect(byId.get('fur-elise')!.duration).toBeGreaterThanOrEqual(80);
    expect(byId.get('jingle-bells')!.duration).toBeGreaterThanOrEqual(60);
  });

  it('marks un-upgraded built-in songs as (Improvised) while keeping MuseScore songs and BASE_BUILTIN_SONGS clean', () => {
    const musescoreIds = new Set(MUSESCORE_SONGS.map((s) => s.id));

    for (const baseSong of BASE_BUILTIN_SONGS) {
      expect(baseSong.title.includes('(Improvised)'), `BASE_BUILTIN_SONGS ${baseSong.id}`).toBe(false);
    }

    for (const song of BUILTIN_SONGS) {
      if (musescoreIds.has(song.id)) {
        expect(song.title.includes('(Improvised)'), `MuseScore song ${song.id}`).toBe(false);
      } else {
        expect(song.title.endsWith(' (Improvised)'), `Improvised song ${song.id}`).toBe(true);
      }
    }
  });
});
