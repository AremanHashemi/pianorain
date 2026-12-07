import { describe, expect, it } from 'vitest';
import {
  doesPlayedChordMatch,
  generateEarQuestion,
  getChordQualitiesForTier,
  getIntervalsForTier,
  INTERVAL_SPECS,
  type EarDrillKind,
  type EarTier,
} from '../earTraining';

describe('music/earTraining', () => {
  it('progressively expands interval and chord quality pools across tiers 1 to 3', () => {
    expect(INTERVAL_SPECS.length).toBe(12);
    const t1 = getIntervalsForTier(1);
    const t2 = getIntervalsForTier(2);
    const t3 = getIntervalsForTier(3);
    expect(t1.length).toBe(4);
    expect(t2.length).toBeGreaterThan(t1.length);
    expect(t3.length).toBe(12);

    expect(getChordQualitiesForTier(1)).toEqual(['maj', 'min']);
    expect(getChordQualitiesForTier(2).length).toBeGreaterThan(2);
    expect(getChordQualitiesForTier(3).length).toBeGreaterThan(getChordQualitiesForTier(2).length);
  });

  it('generates valid ear training questions across all 4 drill kinds and 3 tiers', () => {
    const kinds: EarDrillKind[] = ['interval', 'chord-quality', 'melodic-echo', 'scale-degree'];
    const tiers: EarTier[] = [1, 2, 3];

    for (const kind of kinds) {
      for (const tier of tiers) {
        const q = generateEarQuestion(kind, tier, { direction: 'mixed' });
        expect(q.kind).toBe(kind);
        expect(q.tier).toBe(tier);
        expect(q.srsKey.startsWith('ear:')).toBe(true);
        expect(q.promptMidis.length).toBeGreaterThan(0);
        expect(q.expectedPlayMidis.length).toBeGreaterThan(0);
        expect(q.explanation.length).toBeGreaterThan(10);

        if (kind === 'interval') {
          expect(q.promptMidis.length).toBe(2);
          expect(q.choices.some((c) => c.id === q.correctChoiceId)).toBe(true);
          expect(q.mnemonic).toBeTruthy();
        } else if (kind === 'chord-quality') {
          expect(q.expectSimultaneous).toBe(true);
          expect(q.promptMidis.length).toBeGreaterThanOrEqual(3);
          expect(q.choices.some((c) => c.id === q.correctChoiceId)).toBe(true);
        } else if (kind === 'scale-degree') {
          expect(q.contextChords?.length).toBe(3);
          expect(q.promptMidis.length).toBe(1);
          expect(q.choices.some((c) => c.id === q.correctChoiceId)).toBe(true);
        } else if (kind === 'melodic-echo') {
          const expectedLen = tier === 1 ? 3 : tier === 2 ? 4 : 5;
          expect(q.promptMidis.length).toBe(expectedLen);
          expect(q.expectedPlayMidis).toEqual(q.promptMidis);
          expect(q.contextChords?.length).toBe(1);
        }
      }
    }
  });

  it('matches played chords by pitch class regardless of octave or inversion', () => {
    // C Major triad: C4(60), E4(64), G4(67)
    expect(doesPlayedChordMatch([60, 64, 67], [60, 64, 67])).toBe(true);
    // 1st inversion in another octave: E3(52), G3(55), C4(60)
    expect(doesPlayedChordMatch([52, 55, 60], [60, 64, 67])).toBe(true);
    // Incomplete chord (missing 5th)
    expect(doesPlayedChordMatch([60, 64], [60, 64, 67])).toBe(false);
    // Wrong quality (C minor instead of C major)
    expect(doesPlayedChordMatch([60, 63, 67], [60, 64, 67])).toBe(false);
    expect(doesPlayedChordMatch([60, 64, 67], [])).toBe(false);
  });
});
