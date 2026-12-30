import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ME,
  seedBathrooms,
  seedCodes,
  seedComments,
  seedGuides,
  seedPromotions,
  seedRankings,
  seedRatings,
  seedReactions,
  seedStatus,
} from '../data/mock.ts';
import { flatten } from './ranking.ts';

test('every demo visit is its own, in a list, and in order', () => {
  const visits = seedRatings();
  assert.equal(new Set(visits.map((r) => r.id)).size, visits.length);
  assert.equal(new Set(visits.map((r) => `${r.userId}/${r.bathroomId}/${r.day}`)).size, visits.length);
  assert.ok(visits.every((r) => r.score >= 0 && r.score <= 10 && r.nth >= 1));
  const lists = seedRankings();
  assert.ok(visits.every((r) => flatten(lists[r.userId]).includes(r.bathroomId)));
  assert.ok(Object.values(lists).every((list) => list.every((r, i) => i === 0 || list[i - 1].score >= r.score)));
  assert.equal(lists[ME].find((r) => r.id === 'b-grainger')?.visits, 11);
});

test('demo comments and likes are on visits that exist', () => {
  const ids = new Set(seedRatings().map((r) => r.id));
  assert.deepEqual([...seedComments().map((c) => c.ratingId), ...Object.keys(seedReactions())].filter((id) => !ids.has(id)), []);
});

test('demo guides, codes and promotions point at bathrooms that exist', () => {
  const ids = new Set(seedBathrooms().map((b) => b.id));
  const used = [
    ...seedRatings().map((r) => r.bathroomId),
    ...seedGuides().flatMap((g) => g.stops.map((s) => s.bathroomId)),
    ...seedCodes().map((c) => c.bathroomId),
    ...seedPromotions().map((p) => p.bathroomId),
    ...seedStatus().map((v) => v.bathroomId),
  ];
  assert.deepEqual(used.filter((id) => !ids.has(id)), []);
});
