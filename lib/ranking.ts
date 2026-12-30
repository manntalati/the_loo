import { dayNumber } from './days.ts';
import type { Ranked, Ranking, Rating, Taps } from './types';

// Nobody types a number. Each visit is four quick taps, a place's score is the average of
// your visits, and your list is in order of score. Only places with the same score need
// a "which was better?". supabase/migrations/20261231000100_visit_scores.sql does the
// same sums, and supabase/tests/scores.test.mjs checks that they agree.

export const TAP_KEYS = ['clean', 'supplies', 'smell', 'privacy'] as const;

/** Four taps from 1 to 5, as a score out of 10. */
export function visitScore(taps: Taps): number {
  const sum = TAP_KEYS.reduce((total, key) => total + taps[key] - 1, 0);
  return Math.round(sum * 6.25) / 10;
}

const HALF_LIFE_DAYS = 182;

/**
 * Counts for half as much for every half year older it is. Only the proportions matter, so
 * counting from a fixed day gives the same average as counting back from the newest visit.
 */
const weightOf = (day: string) => 2 ** (dayNumber(day) / HALF_LIFE_DAYS);

/** The nudge keeps an exact half from rounding down when the sums come out a hair short. */
const average = (total: number, weight: number) => Math.floor((total / weight) * 10 + 0.5 + 1e-6) / 10;

/** What a place's score is made of, from every visit to it. null when there are none. */
export function rankedFrom(visits: Rating[]): Ranked | null {
  if (visits.length === 0) return null;
  // A visit only I can see never counts toward a score other people see.
  const onlyMe = visits.every((v) => v.onlyMe);
  const counted = visits.filter((v) => onlyMe || !v.onlyMe);
  const newest = counted.reduce((a, b) => (b.day > a.day ? b : a));
  const total = counted.reduce((sum, v) => sum + v.score * weightOf(v.day), 0);
  const weight = counted.reduce((sum, v) => sum + weightOf(v.day), 0);
  return {
    id: newest.bathroomId,
    score: average(total, weight),
    visits: visits.length,
    lastDay: visits.reduce((last, v) => (v.day > last ? v.day : last), ''),
    total,
    weight,
    amenities: newest.amenities,
    onlyMe,
  };
}

/** The same place after one more visit, without needing the others. */
export function withVisit(before: Ranked | null, visit: Rating): Ranked {
  const alone = rankedFrom([visit])!;
  if (!before) return alone;
  const visits = before.visits + 1;
  const newest = visit.day >= before.lastDay;
  const lastDay = newest ? visit.day : before.lastDay;
  if (visit.onlyMe && !before.onlyMe) return { ...before, visits, lastDay };
  if (!visit.onlyMe && before.onlyMe) return { ...alone, visits, lastDay };
  const [total, weight] = [before.total + alone.total, before.weight + alone.weight];
  return { ...before, visits, lastDay, total, weight, score: average(total, weight), amenities: newest ? visit.amenities : before.amenities };
}

/**
 * The same place without one of its visits, or null if that was the only one. `others` are
 * the rest that this phone knows about, for when they're all that's left to go on.
 */
export function withoutVisit(before: Ranked, visit: Rating, others: Rating[]): Ranked | null {
  if (before.visits <= 1) return null;
  if (others.length === before.visits - 1) return rankedFrom(others);
  const visits = before.visits - 1;
  if (visit.onlyMe && !before.onlyMe) return { ...before, visits };
  const alone = rankedFrom([visit])!;
  const [total, weight] = [before.total - alone.total, before.weight - alone.weight];
  // It was the only one that counted.
  if (weight <= alone.weight * 1e-9) return { ...before, visits };
  return { ...before, visits, total, weight, score: average(total, weight) };
}

/** The places whose order against this one only its owner can say, best first. */
export function tiesWith(ranking: Ranking, place: Ranked): Ranked[] {
  return ranking.filter((r) => r.id !== place.id && r.score === place.score && r.onlyMe === place.onlyMe);
}

/** Best first. Places only I can see go below others with the same score. */
const inOrder = (a: Ranked, b: Ranked) => b.score - a.score || Number(a.onlyMe) - Number(b.onlyMe);

/**
 * Puts a place where its score goes. `tie` is how many places with the same score are
 * better. Without it, a place stays put if its score did, and otherwise goes below them.
 */
export function placeIn(ranking: Ranking, place: Ranked, tie: number | null = null): Ranking {
  const before = ranking.find((r) => r.id === place.id);
  if (tie == null && before?.score === place.score && before.onlyMe === place.onlyMe) return ranking.map((r) => (r === before ? place : r));
  const next = removeFrom(ranking, place.id);
  const ties = tiesWith(next, place).length;
  const above = next.filter((r) => inOrder(r, place) < 0).length;
  next.splice(above + Math.max(0, Math.min(tie ?? ties, ties)), 0, place);
  return next;
}

export const removeFrom = (ranking: Ranking, id: string): Ranking => ranking.filter((r) => r.id !== id);

/** Everyone's lists, worked out from every visit. For the demo, which has no server to do it. */
export function rankingsFrom(visits: Rating[]): Record<string, Ranking> {
  const rankings: Record<string, Ranking> = {};
  const byPlace = new Map<string, Rating[]>();
  for (const v of visits) byPlace.set(`${v.userId}/${v.bathroomId}`, [...(byPlace.get(`${v.userId}/${v.bathroomId}`) ?? []), v]);
  for (const theirs of byPlace.values()) {
    const { userId } = theirs[0];
    rankings[userId] = placeIn(rankings[userId] ?? [], rankedFrom(theirs)!);
  }
  return rankings;
}

/** Bathroom id to score for one person's whole list. */
export const scoresOf = (ranking: Ranking): Map<string, number> => new Map(ranking.map((r) => [r.id, r.score]));

/** Bathroom ids, best first. */
export const flatten = (ranking: Ranking): string[] => ranking.map((r) => r.id);

/** Binary search over the places with the same score: the new one belongs somewhere in [low, high]. */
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
 * How often two people put the same pairs in the same order, 0 to 100. Giving both the
 * same score is agreeing too, if both do.
 * null when they share fewer than three bathrooms: too little to judge.
 */
export function tasteMatch(a: Map<string, number>, b: Map<string, number>): number | null {
  const shared = [...a.keys()].filter((id) => b.has(id));
  if (shared.length < 3) return null;
  let agree = 0;
  let pairs = 0;
  for (let i = 0; i < shared.length; i++) {
    for (let j = i + 1; j < shared.length; j++) {
      const da = Math.sign(a.get(shared[i])! - a.get(shared[j])!);
      const db = Math.sign(b.get(shared[i])! - b.get(shared[j])!);
      pairs += 1;
      if (da === db) agree += 1;
      else if (da === 0 || db === 0) agree += 0.5;
    }
  }
  return Math.round((agree / pairs) * 100);
}
