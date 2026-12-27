import type { Bucket, Ranking } from './types';

// Comparative ranking. Nobody types a number: you pick a bucket, answer a few
// "which was better?" questions, and your score falls out of the position.

export const BUCKETS: readonly Bucket[] = ['liked', 'fine', 'disliked'];

const RANGE: Record<Bucket, readonly [low: number, high: number]> = {
  liked: [6.7, 10],
  fine: [3.4, 6.6],
  disliked: [0, 3.3],
};

export const emptyRanking = (): Ranking => ({ liked: [], fine: [], disliked: [] });

/**
 * Each entry sits at the middle of its slice of the bucket's range. A lone
 * favorite starts at 8.4 and climbs toward 10 as more places land beneath it.
 */
export function scoreAt(bucket: Bucket, index: number, total: number): number {
  const [low, high] = RANGE[bucket];
  const raw = high - ((high - low) * (index + 0.5)) / total;
  return Math.round(raw * 10) / 10;
}

/** Bathroom id to score for one person's whole ranking. */
export function scoresOf(ranking: Ranking): Map<string, number> {
  const scores = new Map<string, number>();
  for (const bucket of BUCKETS) {
    ranking[bucket].forEach((id, i) => scores.set(id, scoreAt(bucket, i, ranking[bucket].length)));
  }
  return scores;
}

/** Best to worst across buckets. */
export function flatten(ranking: Ranking): string[] {
  return BUCKETS.flatMap((bucket) => ranking[bucket]);
}

export function bucketOf(ranking: Ranking, id: string): Bucket | null {
  return BUCKETS.find((bucket) => ranking[bucket].includes(id)) ?? null;
}

export function removeFrom(ranking: Ranking, id: string): Ranking {
  return {
    liked: ranking.liked.filter((x) => x !== id),
    fine: ranking.fine.filter((x) => x !== id),
    disliked: ranking.disliked.filter((x) => x !== id),
  };
}

/** Places id at index in bucket, dropping any earlier position it held. */
export function insertAt(ranking: Ranking, id: string, bucket: Bucket, index: number): Ranking {
  const next = removeFrom(ranking, id);
  const list = [...next[bucket]];
  list.splice(Math.max(0, Math.min(index, list.length)), 0, id);
  return { ...next, [bucket]: list };
}

/** Binary search over a bucket: the new entry belongs somewhere in [low, high]. */
export interface Search {
  low: number;
  high: number;
}

export const startSearch = (length: number): Search => ({ low: 0, high: length });

/** Index to compare against next, or null once the position is settled. */
export function nextOpponent({ low, high }: Search): number | null {
  return low < high ? Math.floor((low + high) / 2) : null;
}

export type Answer = 'new' | 'existing' | 'tie';

/** A tie settles the search directly below the opponent. */
export function answerSearch(search: Search, answer: Answer): Search {
  const mid = nextOpponent(search);
  if (mid == null) return search;
  if (answer === 'new') return { low: search.low, high: mid };
  if (answer === 'existing') return { low: mid + 1, high: search.high };
  return { low: mid + 1, high: mid + 1 };
}

/**
 * How often two people order the same pairs the same way, 0 to 100.
 * null when they share fewer than three bathrooms: too little to judge.
 */
export function tasteMatch(a: Map<string, number>, b: Map<string, number>): number | null {
  const shared = [...a.keys()].filter((id) => b.has(id));
  if (shared.length < 3) return null;
  let agree = 0;
  let pairs = 0;
  for (let i = 0; i < shared.length; i++) {
    for (let j = i + 1; j < shared.length; j++) {
      const da = a.get(shared[i])! - a.get(shared[j])!;
      const db = b.get(shared[i])! - b.get(shared[j])!;
      pairs += 1;
      if (da * db > 0) agree += 1;
      else if (da === 0 || db === 0) agree += 0.5;
    }
  }
  return Math.round((agree / pairs) * 100);
}
