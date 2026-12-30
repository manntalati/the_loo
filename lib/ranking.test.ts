import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  answerSearch,
  flatten,
  nextOpponent,
  placeIn,
  rankedFrom,
  rankingsFrom,
  removeFrom,
  startSearch,
  tasteMatch,
  tiesWith,
  visitScore,
  withVisit,
  withoutVisit,
} from './ranking.ts';
import type { Ranking, Rating } from './types';

const visit = (day: string, score: number, more: Partial<Rating> = {}): Rating => ({
  id: `${day}${more.bathroomId ?? 'a'}`, bathroomId: 'a', userId: 'me', day, score, nth: 1, amenities: [], conditions: [], createdAt: day, ...more,
});
const scoreOf = (...visits: Rating[]) => rankedFrom(visits)?.score;
const listOf = (scores: Record<string, number>): Ranking =>
  Object.entries(scores).reduce<Ranking>((list, [id, score]) => placeIn(list, rankedFrom([visit('2026-06-01', score, { bathroomId: id })])!), []);

test('four taps make a score out of 10', () => {
  assert.equal(visitScore({ clean: 5, supplies: 5, smell: 5, privacy: 5 }), 10);
  assert.equal(visitScore({ clean: 1, supplies: 1, smell: 1, privacy: 1 }), 0);
  assert.equal(visitScore({ clean: 3, supplies: 3, smell: 3, privacy: 3 }), 5);
  // 0.625, 1.25 and 6.25 round to the nearest tenth, halves up.
  assert.equal(visitScore({ clean: 2, supplies: 1, smell: 1, privacy: 1 }), 0.6);
  assert.equal(visitScore({ clean: 3, supplies: 1, smell: 1, privacy: 1 }), 1.3);
  assert.equal(visitScore({ clean: 5, supplies: 4, smell: 3, privacy: 2 }), 6.3);
});

test('a visit counts for half as much for every half year older it is', () => {
  // 9.0 a year ago, 8.0 six months ago, 4.0 today.
  assert.equal(scoreOf(visit('2026-01-01', 9), visit('2026-07-02', 8), visit('2026-12-31', 4)), 5.9);
  assert.equal(scoreOf(visit('2019-03-05', 8.4)), 8.4);
  assert.equal(scoreOf(visit('2026-05-01', 9), visit('2026-05-02', 8)), 8.5);
  // Only the gaps matter, so a score never changes just because time passed.
  assert.equal(scoreOf(visit('2026-01-01', 9), visit('2026-07-02', 2)), scoreOf(visit('2030-01-01', 9), visit('2030-07-02', 2)));
  assert.equal(rankedFrom([]), null);
});

test('adding or taking away a visit gives the same score as starting over', () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 500; round++) {
    const days = new Set(Array.from({ length: 2 + random(7) }, () => `20${20 + random(7)}-${String(1 + random(12)).padStart(2, '0')}-${String(1 + random(28)).padStart(2, '0')}`));
    const visits = [...days].map((day) => visit(day, random(101) / 10, { onlyMe: random(4) === 0 || undefined, amenities: random(2) ? ['bidet'] : [] }));
    const added = visits.reduce<ReturnType<typeof rankedFrom>>((place, v) => withVisit(place, v), null)!;
    const whole = rankedFrom(visits)!;
    for (const key of ['score', 'visits', 'lastDay', 'onlyMe'] as const) assert.equal(added[key], whole[key], `${key} in ${JSON.stringify(visits)}`);
    const [gone, ...rest] = visits;
    if (!rest.some((v) => !v.onlyMe) && !gone.onlyMe) continue; // What's left has to be fetched.
    assert.equal(withoutVisit(whole, gone, [])?.score, rankedFrom(rest)?.score, JSON.stringify(visits));
    assert.equal(withoutVisit(whole, gone, rest)?.lastDay, rankedFrom(rest)?.lastDay);
  }
});

test('a visit only I can see never moves a score other people see', () => {
  const mine = visit('2026-12-01', 1, { onlyMe: true, amenities: ['bidet'] });
  const shared = visit('2026-01-01', 9, { amenities: ['paper-towels'] });
  const place = rankedFrom([shared, mine])!;
  assert.deepEqual([place.score, place.visits, place.onlyMe, place.amenities], [9, 2, false, ['paper-towels']]);
  assert.deepEqual([scoreOf(mine), rankedFrom([mine])!.onlyMe], [1, true]);
  assert.equal(withVisit(rankedFrom([mine]), shared).score, 9);
  assert.equal(withoutVisit(place, shared, [mine])!.score, 1);
});

test('the list is in order of score, and answers only settle places with the same one', () => {
  let list = listOf({ low: 3, high: 9, mid: 6, twin: 6 });
  assert.deepEqual(flatten(list), ['high', 'mid', 'twin', 'low'], 'without an answer, below the ones already there');
  const extra = rankedFrom([visit('2026-06-01', 6, { bathroomId: 'new' })])!;
  assert.deepEqual(tiesWith(list, extra).map((r) => r.id), ['mid', 'twin']);
  assert.deepEqual(flatten(placeIn(list, extra, 0)), ['high', 'new', 'mid', 'twin', 'low']);
  assert.deepEqual(flatten(placeIn(list, extra, 1)), ['high', 'mid', 'new', 'twin', 'low']);
  assert.deepEqual(flatten(placeIn(list, extra, 99)), ['high', 'mid', 'twin', 'new', 'low']);
  assert.equal(placeIn(list, extra, 0).find((r) => r.id === 'new')!.score, 6);

  // Another visit that leaves the score alone leaves the place alone too.
  const mid = list.find((r) => r.id === 'mid')!;
  assert.deepEqual(flatten(placeIn(list, { ...mid, visits: 2 })), flatten(list));
  assert.deepEqual(flatten(placeIn(list, { ...mid, score: 2 })), ['high', 'twin', 'low', 'mid']);
  list = placeIn(list, { ...mid, score: 9.1 });
  assert.deepEqual([flatten(list), list.length], [['mid', 'high', 'twin', 'low'], 4]);
  assert.deepEqual(flatten(removeFrom(list, 'high')), ['mid', 'twin', 'low']);
});

test('places only I can see go below shared ones with the same score, and are never compared with them', () => {
  const list = listOf({ a: 6, b: 6 });
  const hidden = rankedFrom([visit('2026-06-01', 6, { bathroomId: 'h', onlyMe: true })])!;
  assert.deepEqual(tiesWith(list, hidden), []);
  const next = placeIn(list, hidden, 0);
  assert.deepEqual(flatten(next), ['a', 'b', 'h']);
  assert.deepEqual(flatten(placeIn(next, rankedFrom([visit('2026-06-01', 6, { bathroomId: 'c' })])!)), ['a', 'b', 'c', 'h']);
});

test('answering comparisons honestly lands every tie in its true position', () => {
  // Add 0..19 in a scrambled order, all with the same score. A lower number is better.
  const order = Array.from({ length: 20 }, (_, i) => String((i * 7) % 20));
  let list: Ranking = [];
  for (const id of order) {
    const place = rankedFrom([visit('2026-06-01', 7.5, { bathroomId: id })])!;
    const ties = tiesWith(list, place);
    let search = startSearch(ties.length);
    let asked = 0;
    for (let mid = nextOpponent(search); mid != null; mid = nextOpponent(search)) {
      search = answerSearch(search, Number(id) < Number(ties[mid].id) ? 'new' : 'existing');
      asked += 1;
    }
    assert.ok(asked <= 5, `asked ${asked} questions`);
    list = placeIn(list, place, search.low);
  }
  assert.deepEqual(flatten(list), order.slice().sort((a, b) => Number(a) - Number(b)));
});

test('a tie settles directly below the opponent', () => {
  const search = answerSearch(startSearch(5), 'tie');
  assert.equal(nextOpponent(search), null);
  assert.equal(search.low, 3);
});

test('lists come from every visit by each person', () => {
  const lists = rankingsFrom([
    visit('2026-06-01', 4), visit('2026-06-02', 6), visit('2026-06-01', 9, { bathroomId: 'b' }), visit('2026-06-01', 3, { userId: 'pal' }),
  ]);
  assert.deepEqual(lists.me.map((r) => [r.id, r.score, r.visits]), [['b', 9, 1], ['a', 5, 2]]);
  assert.deepEqual(lists.pal.map((r) => [r.id, r.score]), [['a', 3]]);
});

test('taste match needs three shared places, then measures agreement', () => {
  const m = (o: Record<string, number>) => new Map(Object.entries(o));
  assert.equal(tasteMatch(m({ a: 9, b: 5 }), m({ a: 8, b: 4 })), null);
  assert.equal(tasteMatch(m({ a: 9, b: 5, c: 1 }), m({ a: 7, b: 6, c: 2 })), 100);
  assert.equal(tasteMatch(m({ a: 9, b: 5, c: 1 }), m({ a: 1, b: 5, c: 9 })), 0);
  // The same score twice agrees with the same score twice, and half agrees with an order.
  assert.equal(tasteMatch(m({ a: 9, b: 9, c: 9 }), m({ a: 5, b: 5, c: 5 })), 100);
  assert.equal(tasteMatch(m({ a: 9, b: 9, c: 9 }), m({ a: 9, b: 5, c: 1 })), 50);
});
