import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  answerSearch,
  emptyRanking,
  flatten,
  insertAt,
  nextOpponent,
  scoreAt,
  scoresOf,
  startSearch,
  tasteMatch,
} from './ranking.ts';

test('buckets never overlap, however long the lists get', () => {
  for (const n of [1, 2, 7, 60]) {
    assert.ok(scoreAt('liked', n - 1, n) > scoreAt('fine', 0, n));
    assert.ok(scoreAt('fine', n - 1, n) > scoreAt('disliked', 0, n));
    assert.ok(scoreAt('liked', 0, n) <= 10);
    assert.ok(scoreAt('disliked', n - 1, n) >= 0);
  }
});

test('answering comparisons honestly lands every item in its true position', () => {
  // Insert 0..19 in a scrambled order; lower number = better.
  const order = Array.from({ length: 20 }, (_, i) => (i * 7) % 20);
  let ranking = emptyRanking();
  for (const n of order) {
    let search = startSearch(ranking.liked.length);
    let asked = 0;
    for (let mid = nextOpponent(search); mid != null; mid = nextOpponent(search)) {
      search = answerSearch(search, n < Number(ranking.liked[mid]) ? 'new' : 'existing');
      asked += 1;
    }
    assert.ok(asked <= 5, `asked ${asked} questions`);
    ranking = insertAt(ranking, String(n), 'liked', search.low);
  }
  assert.deepEqual(flatten(ranking), order.slice().sort((a, b) => a - b).map(String));
});

test('a tie settles directly below the opponent', () => {
  const search = answerSearch(startSearch(5), 'tie');
  assert.equal(nextOpponent(search), null);
  assert.equal(search.low, 3);
});

test('re-ranking moves an entry instead of duplicating it', () => {
  let ranking = insertAt(emptyRanking(), 'a', 'liked', 0);
  ranking = insertAt(ranking, 'b', 'liked', 1);
  ranking = insertAt(ranking, 'a', 'disliked', 0);
  assert.deepEqual(ranking, { liked: ['b'], fine: [], disliked: ['a'] });
  assert.equal(scoresOf(ranking).size, 2);
});

test('taste match needs three shared places, then measures agreement', () => {
  const m = (o: Record<string, number>) => new Map(Object.entries(o));
  assert.equal(tasteMatch(m({ a: 9, b: 5 }), m({ a: 8, b: 4 })), null);
  assert.equal(tasteMatch(m({ a: 9, b: 5, c: 1 }), m({ a: 7, b: 6, c: 2 })), 100);
  assert.equal(tasteMatch(m({ a: 9, b: 5, c: 1 }), m({ a: 1, b: 5, c: 9 })), 0);
});
