import type { Ranking, Totals } from './types';

export interface Score {
  /** Average of everyone's scores. null when nobody has ranked it. */
  avgScore: number | null;
  ratingCount: number;
  /** Amenity ids tagged by at least half of raters, most-tagged first. */
  amenities: string[];
}

/**
 * Puts my own ranking together with what everyone else made of a place. Not one that only I
 * can see: this is what others see too, and it goes in the message when I share a place.
 */
export function withMine(others: Totals | undefined, ranked: { score: number; amenities: string[]; onlyMe?: boolean } | null): Score {
  const mine = ranked?.onlyMe ? null : ranked;
  const count = (others?.count ?? 0) + (mine ? 1 : 0);
  if (count === 0) return { avgScore: null, ratingCount: 0, amenities: [] };
  const tags = { ...others?.tags };
  for (const id of mine?.amenities ?? []) tags[id] = (tags[id] ?? 0) + 1;
  return {
    avgScore: ((others?.sum ?? 0) + (mine?.score ?? 0)) / count,
    ratingCount: count,
    amenities: Object.keys(tags)
      .filter((id) => tags[id] > 0 && tags[id] * 2 >= count)
      .sort((a, b) => tags[b] - tags[a]),
  };
}

/** The demo has no server to keep totals, so it adds them up from everyone else's lists. */
export function totalsFrom(rankings: Record<string, Ranking>, meId: string): Record<string, Totals> {
  const all: Record<string, Totals> = {};
  for (const [userId, ranking] of Object.entries(rankings)) {
    if (userId === meId) continue;
    for (const { id: bathroomId, score, amenities, onlyMe } of ranking) {
      if (onlyMe) continue;
      const t = (all[bathroomId] ??= { count: 0, sum: 0, tags: {}, friends: [] });
      t.count += 1;
      t.sum += score;
      for (const id of amenities) t.tags[id] = (t.tags[id] ?? 0) + 1;
      t.friends.push({ id: userId, score });
    }
  }
  return all;
}
