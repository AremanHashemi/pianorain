import { describe, expect, it } from 'vitest';
import { CHORD_PROGRESSIONS } from '../chords';
import {
  CIRCLE_OF_FIFTHS,
  formatCommonTones,
  getCircleKeyByRootPc,
  getDiatonicChords,
  getIntervalNameForSemitones,
  getKeyRelationshipSummary,
  optimizeVoiceLeading,
} from '../musicTheory';

describe('music/musicTheory', () => {
  it('defines all 12 Circle of Fifths keys with unique pitch classes and accurate fifth relationships', () => {
    expect(CIRCLE_OF_FIFTHS.length).toBe(12);
    const pcs = new Set(CIRCLE_OF_FIFTHS.map((k) => k.rootPc));
    expect(pcs.size).toBe(12);

    // Adjacent clockwise entries ascend by a perfect fifth (+7 semitones mod 12)
    for (let i = 0; i < 12; i++) {
      const cur = CIRCLE_OF_FIFTHS[i];
      const next = CIRCLE_OF_FIFTHS[(i + 1) % 12];
      expect((cur.rootPc + 7) % 12).toBe(next.rootPc);
    }

    const gKey = getCircleKeyByRootPc(7);
    expect(gKey.majorLabel).toBe('G');
    expect(gKey.relativeMinorLabel).toBe('Em');
    expect(getKeyRelationshipSummary(gKey)).toContain('Dominant (V): D');
  });

  it('builds all 7 diatonic chords with functional harmony labels for major and natural minor keys', () => {
    const cMajor = getDiatonicChords(0, 'major', 4);
    expect(cMajor.length).toBe(7);
    expect(cMajor.map((d) => d.roman)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    expect(cMajor.map((d) => d.chord.symbol)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
    expect(cMajor[0].harmonicFunction).toBe('tonic');
    expect(cMajor[3].harmonicFunction).toBe('subdominant');
    expect(cMajor[4].harmonicFunction).toBe('dominant');

    const aMinor = getDiatonicChords(9, 'minor', 4);
    expect(aMinor.length).toBe(7);
    expect(aMinor.map((d) => d.roman)).toEqual(['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII']);
    expect(aMinor[0].chord.symbol).toBe('Am');
    expect(aMinor[2].chord.symbol).toBe('C');
  });

  it('optimizes chord progression voice leading to reduce hand motion and detect common tones', () => {
    const pop4 = CHORD_PROGRESSIONS.find((p) => p.id === 'pop-4')!;
    const result = optimizeVoiceLeading(pop4.steps, 0, 4); // C - G - Am - F

    expect(result.steps.length).toBe(4);
    expect(result.totalSemitoneMotion).toBeLessThan(result.rootPositionMotion);

    // C (C-E-G) -> G (B-D-G) shares G as a common tone
    expect(result.steps[1].commonToneMidis.length).toBeGreaterThanOrEqual(1);
    expect(formatCommonTones(result.steps[1].commonToneMidis)).toContain('G');

    // Am -> F shares A and C (2 common tones!)
    expect(result.steps[3].commonToneMidis.length).toBeGreaterThanOrEqual(1);

    expect(optimizeVoiceLeading([], 0, 4)).toEqual({
      steps: [],
      totalSemitoneMotion: 0,
      rootPositionMotion: 0,
    });
  });

  it('formats signed semitone intervals cleanly for sight-reading contour feedback', () => {
    expect(getIntervalNameForSemitones(0)).toBe('Unison');
    expect(getIntervalNameForSemitones(4)).toBe('+M3');
    expect(getIntervalNameForSemitones(-7)).toBe('−5th');
    expect(getIntervalNameForSemitones(12)).toBe('+8ve');
  });
});
