import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveNoteWeights,
  computeSrsQuality,
  createSrsCard,
  getDueSrsCards,
  pickWeightedIndex,
  reviewSrsCard,
} from '../srsEngine';
import type { SrsCard } from '../../types/progress';

describe('learning/srsEngine', () => {
  it('maps accuracy and reaction latency into SM-2 quality scores (1..5)', () => {
    expect(computeSrsQuality(false, 400)).toBe(1);
    expect(computeSrsQuality(true, 650)).toBe(5);
    expect(computeSrsQuality(true, 1400)).toBe(4);
    expect(computeSrsQuality(true, 3100)).toBe(3);
    expect(computeSrsQuality(true)).toBe(4);
  });

  it('grows SM-2 intervals across consecutive successes and resets on a lapse', () => {
    const t0 = 1_700_000_000_000;
    const dayMs = 86_400_000;

    const r1 = reviewSrsCard(undefined, {
      id: 'sr:treble:60',
      kind: 'sight-reading',
      label: 'C4 (Treble)',
      quality: 5,
      reactionMs: 700,
      nowMs: t0,
    });
    expect(r1.repetitions).toBe(1);
    expect(r1.intervalDays).toBe(1);
    expect(r1.dueAt).toBe(t0 + dayMs);
    expect(r1.avgReactionMs).toBe(700);
    expect(r1.easeFactor).toBeGreaterThanOrEqual(2.5);

    const r2 = reviewSrsCard(r1, {
      id: 'sr:treble:60',
      kind: 'sight-reading',
      label: 'C4 (Treble)',
      quality: 5,
      reactionMs: 600,
      nowMs: t0 + dayMs,
    });
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBe(3);
    expect(r2.avgReactionMs).toBe(670); // 700*0.7 + 600*0.3

    const r3 = reviewSrsCard(r2, {
      id: 'sr:treble:60',
      kind: 'sight-reading',
      label: 'C4 (Treble)',
      quality: 4,
      reactionMs: 1200,
      nowMs: t0 + 4 * dayMs,
    });
    expect(r3.repetitions).toBe(3);
    expect(r3.intervalDays).toBeGreaterThan(3);

    // Lapse resets repetitions & makes card due immediately
    const lapsed = reviewSrsCard(r3, {
      id: 'sr:treble:60',
      kind: 'sight-reading',
      label: 'C4 (Treble)',
      quality: 1,
      nowMs: t0 + 10 * dayMs,
    });
    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.intervalDays).toBe(0);
    expect(lapsed.dueAt).toBe(t0 + 10 * dayMs);
    expect(lapsed.easeFactor).toBeLessThan(r3.easeFactor);
  });

  it('orders due SRS cards by lowest quality and ease factor first', () => {
    const now = 2_000_000;
    const cards: Record<string, SrsCard> = {
      future: { ...createSrsCard('future', 'sight-reading', 'C4', now), dueAt: now + 999999, lastQuality: 4 },
      hardDue: { ...createSrsCard('hardDue', 'ear-training', 'Tritone', now - 5000), lastQuality: 1, easeFactor: 1.8 },
      medDue: { ...createSrsCard('medDue', 'sight-reading', 'F#4', now - 10000), lastQuality: 3, easeFactor: 2.3 },
    };

    const due = getDueSrsCards(cards, now, 5);
    expect(due.map((c) => c.id)).toEqual(['hardDue', 'medDue']);
  });

  it('weights weak, overdue, and slow notes higher than mastered notes in adaptive sampling', () => {
    const now = 5_000_000;
    const pool = [60, 62, 64]; // C4 mastered, D4 weak+due+slow, E4 unseen
    const srStats = {
      60: { hits: 20, misses: 0 },
      62: { hits: 2, misses: 8 },
    };
    const srsCards: Record<string, SrsCard> = {
      'sr:treble:60': {
        id: 'sr:treble:60',
        kind: 'sight-reading',
        label: 'C4',
        easeFactor: 2.6,
        intervalDays: 10,
        repetitions: 4,
        dueAt: now + 100_000,
        avgReactionMs: 550,
        lastQuality: 5,
      },
      'sr:treble:62': {
        id: 'sr:treble:62',
        kind: 'sight-reading',
        label: 'D4',
        easeFactor: 1.9,
        intervalDays: 0,
        repetitions: 0,
        dueAt: now - 1000,
        avgReactionMs: 2600,
        lastQuality: 1,
      },
    };

    const weights = computeAdaptiveNoteWeights(pool, srStats, srsCards, 'treble', now);
    expect(weights[1]).toBeGreaterThan(weights[2]); // Weak+due+slow > unseen
    expect(weights[2]).toBeGreaterThan(weights[0]); // Unseen > mastered

    // Deterministic weighted index picking
    expect(pickWeightedIndex([1, 5, 1], () => 0.05)).toBe(0);
    expect(pickWeightedIndex([1, 5, 1], () => 0.5)).toBe(1);
    expect(pickWeightedIndex([1, 5, 1], () => 0.99)).toBe(2);
  });
});
