import type { SightReadingNoteStat, SrsCard } from '../types/progress';

const DAY_MS = 86_400_000;

export function createSrsCard(
  id: string,
  kind: SrsCard['kind'],
  label: string,
  nowMs = Date.now()
): SrsCard {
  return {
    id,
    kind,
    label,
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    dueAt: nowMs,
    lastQuality: 0,
  };
}

/**
 * Converts accuracy + optional reaction latency into an SM-2 quality score (1..5).
 * Fast automatic recall (< 900ms) earns 5; accurate moderate recall earns 4;
 * slow hesitant recall (> 2200ms) earns 3; an incorrect answer earns 1.
 */
export function computeSrsQuality(correct: boolean, reactionMs?: number): number {
  if (!correct) return 1;
  if (reactionMs === undefined || !Number.isFinite(reactionMs)) return 4;
  if (reactionMs <= 900) return 5;
  if (reactionMs <= 2200) return 4;
  return 3;
}

/**
 * Deterministic SM-2 spaced repetition review update.
 */
export function reviewSrsCard(
  existing: SrsCard | undefined,
  params: {
    id: string;
    kind: SrsCard['kind'];
    label: string;
    quality: number; // 0..5
    reactionMs?: number;
    nowMs?: number;
  }
): SrsCard {
  const now = params.nowMs ?? Date.now();
  const q = Math.max(0, Math.min(5, Math.round(params.quality)));
  const base = existing ?? createSrsCard(params.id, params.kind, params.label, now);

  let repetitions = base.repetitions;
  let intervalDays = base.intervalDays;
  let easeFactor = base.easeFactor;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 0; // due again right away / same day
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
  } else {
    repetitions += 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 3;
    } else {
      intervalDays = Math.min(60, Math.max(1, Math.round(intervalDays * easeFactor)));
    }
    const nextEf = easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    easeFactor = Math.max(1.3, Math.min(2.8, Number(nextEf.toFixed(2))));
  }

  const prevAvg = base.avgReactionMs;
  const nextAvgReactionMs =
    params.reactionMs !== undefined && Number.isFinite(params.reactionMs)
      ? prevAvg !== undefined
        ? Math.round(prevAvg * 0.7 + Math.min(10000, Math.max(100, params.reactionMs)) * 0.3)
        : Math.round(Math.min(10000, Math.max(100, params.reactionMs)))
      : prevAvg;

  return {
    id: params.id,
    kind: params.kind,
    label: params.label.slice(0, 120),
    easeFactor,
    intervalDays,
    repetitions,
    dueAt: intervalDays === 0 ? now : now + intervalDays * DAY_MS,
    ...(nextAvgReactionMs !== undefined ? { avgReactionMs: nextAvgReactionMs } : {}),
    lastQuality: q,
  };
}

/**
 * Returns SRS cards currently due for review, prioritized by lowest quality,
 * lowest ease factor, and earliest due timestamp.
 */
export function getDueSrsCards(
  cards: Record<string, SrsCard>,
  nowMs = Date.now(),
  limit = 6
): SrsCard[] {
  return Object.values(cards)
    .filter((c) => c.dueAt <= nowMs)
    .sort((a, b) => a.lastQuality - b.lastQuality || a.easeFactor - b.easeFactor || a.dueAt - b.dueAt)
    .slice(0, limit);
}

/**
 * Computes adaptive sampling weights for Sight-Reading note pools so weak,
 * overdue, or slow-reaction notes surface up to ~3.5x more frequently while
 * mastered notes remain interleaved for retention.
 */
export function computeAdaptiveNoteWeights(
  pool: number[],
  sightReadingStats: Record<number, SightReadingNoteStat>,
  srsCards: Record<string, SrsCard>,
  clef: 'treble' | 'bass',
  nowMs = Date.now()
): number[] {
  return pool.map((midi) => {
    let weight = 1.0;
    const stat = sightReadingStats[midi];
    if (stat) {
      const total = stat.hits + stat.misses;
      if (total > 0) {
        const missRate = stat.misses / total;
        weight += missRate * 2.5;
      }
    } else {
      // Slightly favor unseen notes to broaden coverage
      weight += 0.4;
    }

    const card = srsCards[`sr:${clef}:${midi}`];
    if (card) {
      if (card.dueAt <= nowMs) weight += 1.2;
      if (card.avgReactionMs && card.avgReactionMs > 1800) weight += 0.8;
      if (card.repetitions >= 3 && card.lastQuality >= 4 && card.dueAt > nowMs) {
        weight = Math.max(0.35, weight * 0.55);
      }
    }

    return Number(weight.toFixed(3));
  });
}

/**
 * Picks a weighted random index from a positive weights array.
 */
export function pickWeightedIndex(weights: number[], rng: () => number = Math.random): number {
  const total = weights.reduce((sum, w) => sum + Math.max(0.01, w), 0);
  if (total <= 0) return 0;
  let roll = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    roll -= Math.max(0.01, weights[i]);
    if (roll <= 0) return i;
  }
  return weights.length - 1;
}
