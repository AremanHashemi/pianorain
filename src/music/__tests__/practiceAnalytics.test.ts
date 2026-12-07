import { describe, expect, it } from 'vitest';
import {
  analyzeSongChords,
  computeNextLadderTempo,
  detectTroubleSpots,
  evaluateNoteTiming,
  type PracticeFrictionEvent,
} from '../practiceAnalytics';
import { BUILTIN_SONGS } from '../songLibrary';
import type { SongData } from '../midiParser';

describe('music/practiceAnalytics', () => {
  it('classifies Flow Mode timing precision into perfect, good, early, and late grades', () => {
    const perfectCenter = evaluateNoteTiming(2.0, 2.02);
    expect(perfectCenter.grade).toBe('perfect');
    expect(perfectCenter.deltaMs).toBe(20);

    const perfectBoundary = evaluateNoteTiming(2.0, 1.935);
    expect(perfectBoundary.grade).toBe('perfect');

    const goodEarly = evaluateNoteTiming(2.0, 1.89);
    expect(goodEarly.grade).toBe('good');
    expect(goodEarly.deltaMs).toBe(-110);
    expect(goodEarly.label).toContain('early');

    const goodLate = evaluateNoteTiming(2.0, 2.13);
    expect(goodLate.grade).toBe('good');
    expect(goodLate.deltaMs).toBe(130);
    expect(goodLate.label).toContain('late');

    const early = evaluateNoteTiming(2.0, 1.75);
    expect(early.grade).toBe('early');
    expect(early.deltaMs).toBe(-250);

    const late = evaluateNoteTiming(2.0, 2.26);
    expect(late.grade).toBe('late');
    expect(late.deltaMs).toBe(260);
  });

  it('detects and ranks non-overlapping trouble-spot 4-bar windows by friction score', () => {
    const song: SongData = {
      id: 'test-song',
      title: 'Test Song',
      composer: 'Test',
      difficulty: 'beginner',
      bpm: 120, // 0.5s/beat, 2.0s per 4/4 bar
      timeSignature: [4, 4],
      duration: 32, // 16 bars
      notes: [],
    };

    const events: PracticeFrictionEvent[] = [
      // Heavy friction in bars 9-12 (16s..24s)
      { timeSec: 17.0, weight: 2.0, kind: 'miss' },
      { timeSec: 18.2, weight: 2.0, kind: 'miss' },
      { timeSec: 21.5, weight: 1.5, kind: 'hesitation' },
      { timeSec: 22.1, weight: 1.0, kind: 'wrong-key' },
      // Moderate friction in bars 1-4 (0s..8s)
      { timeSec: 2.5, weight: 2.0, kind: 'miss' },
      { timeSec: 4.0, weight: 1.0, kind: 'wrong-key' },
    ];

    const spots = detectTroubleSpots(song, events, 4, 2);
    expect(spots.length).toBe(2);
    expect(spots[0].score).toBeGreaterThan(spots[1].score);
    expect(spots[0].startSec).toBeGreaterThanOrEqual(14);
    expect(spots[0].endSec).toBeLessThanOrEqual(24.5);
    expect(spots[1].startBar).toBe(1);
    expect(detectTroubleSpots(song, [], 4, 3)).toEqual([]);
  });

  it('steps Tempo Ladder up on >=90%, holds on 70-89%, steps down on <70%, and clamps to bounds', () => {
    const up = computeNextLadderTempo(0.75, 95, 1.0, 0.4);
    expect(up.direction).toBe('up');
    expect(up.nextTempo).toBe(0.8);

    const capped = computeNextLadderTempo(1.0, 98, 1.0, 0.4);
    expect(capped.direction).toBe('hold');
    expect(capped.nextTempo).toBe(1.0);

    const hold = computeNextLadderTempo(0.75, 82, 1.0, 0.4);
    expect(hold.direction).toBe('hold');
    expect(hold.nextTempo).toBe(0.75);

    const down = computeNextLadderTempo(0.75, 55, 1.0, 0.4);
    expect(down.direction).toBe('down');
    expect(down.nextTempo).toBe(0.7);

    const floored = computeNextLadderTempo(0.4, 40, 1.0, 0.4);
    expect(floored.direction).toBe('hold');
    expect(floored.nextTempo).toBe(0.4);
  });

  it('extracts timed harmonic chord spans from polyphonic song arrangements', () => {
    const syntheticSong: SongData = {
      id: 'chord-test',
      title: 'Chord Test',
      composer: 'Test',
      difficulty: 'beginner',
      bpm: 120,
      timeSignature: [4, 4],
      duration: 4,
      notes: [
        // Bar 1 (0..2s): C Major
        { id: '1', midi: 60, startTime: 0, duration: 1.9, velocity: 0.8, hand: 'right' },
        { id: '2', midi: 64, startTime: 0, duration: 1.9, velocity: 0.8, hand: 'right' },
        { id: '3', midi: 67, startTime: 0, duration: 1.9, velocity: 0.8, hand: 'right' },
        // Bar 2 (2..4s): G Major
        { id: '4', midi: 55, startTime: 2, duration: 1.9, velocity: 0.8, hand: 'left' },
        { id: '5', midi: 59, startTime: 2, duration: 1.9, velocity: 0.8, hand: 'left' },
        { id: '6', midi: 62, startTime: 2, duration: 1.9, velocity: 0.8, hand: 'left' },
      ],
    };

    const spans = analyzeSongChords(syntheticSong);
    expect(spans.length).toBe(2);
    expect(spans[0].symbol).toBe('C');
    expect(spans[0].fullName).toContain('Major');
    expect(spans[1].symbol).toBe('G');

    // Also verify real built-in songs produce valid non-empty harmonic spans
    const driversLicense = BUILTIN_SONGS.find((s) => s.id === 'drivers-license') ?? BUILTIN_SONGS[0];
    const realSpans = analyzeSongChords(driversLicense);
    expect(realSpans.length).toBeGreaterThan(0);
    expect(realSpans[0].endTime).toBeGreaterThan(realSpans[0].startTime);
  });
});
