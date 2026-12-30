import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  seedBathrooms,
  seedCodes,
  seedGuides,
  seedPromotions,
  seedRankings,
  seedRatings,
  seedStatus,
} from '../data/mock.ts';
import { flatten } from './ranking.ts';

test('every demo rating has a ranking position and the reverse', () => {
  const rated = seedRatings().map((r) => `${r.userId}/${r.bathroomId}`).sort();
  const ranked = Object.entries(seedRankings())
    .flatMap(([user, ranking]) => flatten(ranking).map((id) => `${user}/${id}`))
    .sort();
  assert.deepEqual(rated, ranked);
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
