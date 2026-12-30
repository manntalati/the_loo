import assert from 'node:assert/strict';
import { test } from 'node:test';

import { absorb, forStorage, joinPages, type Cache, type Found } from './cache.ts';
import { totalsFrom, withMine } from './totals.ts';
import { rankingsFrom } from './ranking.ts';
import type { Bathroom, Rating } from './types';

const nothing: Cache = { users: [], facts: {}, bathrooms: [], totals: {}, promotions: [], mapPlaces: [], ratings: [], scores: {}, reactions: {}, comments: [], guides: [], codes: [] };
const found = (some: Partial<Found>): Found => ({ ...nothing, codesFor: [], missing: [], ...some });
const place = (id: string, lat = 40, lng = -88): Bathroom => ({ id, venue: id, name: 'Main', placeType: 'cafe', city: 'X', lat, lng, access: 'public', createdBy: '', createdAt: '' });
const visit = (id: string, userId: string, bathroomId: string, createdAt = '', amenities: string[] = [], score = 5): Rating => ({ id, userId, bathroomId, day: '2026-06-01', score, nth: 1, amenities, conditions: [], createdAt });
const code = (id: string, bathroomId: string) => ({ id, bathroomId, code: null, mine: false, createdAt: '', votes: [] });
const ids = (list: { id: string }[]) => list.map((x) => x.id);

test('newer copies replace older ones and the rest stays', () => {
  const state = { ...nothing, bathrooms: [place('a'), place('b')], facts: { u: { followers: 2, cities: 3 } } };
  const next = absorb(state, found({ bathrooms: [{ ...place('b'), venue: 'New' }, place('c')], facts: { u: { followers: 5 } } }));
  assert.deepEqual(next.bathrooms.map((b) => b.venue), ['a', 'New', 'c']);
  assert.deepEqual(next.facts.u, { followers: 5, cities: 3 });
});

test('what the server no longer has goes away', () => {
  const state = { ...nothing, bathrooms: [place('gone', 40.01), place('far', 40.2), place('paris', 48, 2)], codes: [code('old', 'x'), code('other', 'y')] };
  const next = absorb(state, found({ bathrooms: [place('here', 40.02)], within: { lat: 40, lng: -88, reach: 0.05 ** 2 }, codesFor: ['x'], codes: [code('new', 'x')] }));
  assert.deepEqual(ids(next.bathrooms), ['far', 'paris', 'here']);
  assert.deepEqual(ids(absorb(state, found({ within: { lat: 40, lng: -88, reach: null } })).bathrooms), ['paris']);
  assert.deepEqual(ids(next.codes), ['other', 'new']);
  assert.deepEqual(ids(absorb(state, found({ missing: ['paris'] })).bathrooms), ['gone', 'far']);
});

test('coming back to a list keeps the pages already loaded', () => {
  assert.deepEqual(joinPages(['new', 'a', 'c'], ['a', 'b', 'c', 'd', 'e']), ['new', 'a', 'c', 'd', 'e']);
  assert.equal(joinPages(['x', 'y'], ['a', 'b']), null);
  assert.equal(joinPages([], ['a']), null);
});

test('between launches the phone keeps my list and the latest visits', () => {
  const state = {
    ...nothing, meId: 'me', rankings: rankingsFrom([visit('x', 'me', 'b7')]), follows: { me: ['pal'] }, wantToGo: ['want'], savedGuideIds: [], managedIds: [], pendingClaimIds: [],
    users: ['me', 'pal', 'stranger', 'v150'].map((id) => ({ id, name: id, handle: id, city: '' })),
    bathrooms: [place('mine'), place('want'), ...Array.from({ length: 2000 }, (_, i) => place(`b${i}`))],
    ratings: [visit('r', 'me', 'mine', '2020'), ...Array.from({ length: 200 }, (_, i) => visit(`r${i}`, `v${i}`, `b${i}`, `2026-${String(i).padStart(3, '0')}`))],
    totals: { mine: { count: 1, sum: 5, tags: {}, friends: [] }, b500: { count: 1, sum: 5, tags: {}, friends: [] } },
    scores: { 'pal/mine': 4, 'pal/b500': 4, 'stranger/mine': 4 },
  };
  const kept = forStorage(state);
  assert.equal(kept.ratings.length, 101);
  assert.ok(kept.ratings.some((r) => r.id === 'r') && kept.ratings.some((r) => r.id === 'r199') && !kept.ratings.some((r) => r.id === 'r50'));
  assert.ok(['mine', 'want', 'b7', 'b150', 'b1999'].every((id) => kept.bathrooms.some((b) => b.id === id)));
  assert.ok(kept.bathrooms.length < 1000);
  assert.deepEqual(ids(kept.users), ['me', 'pal', 'v150']);
  assert.deepEqual(Object.keys(kept.totals), ['mine']);
  assert.deepEqual(Object.keys(kept.scores), ['pal/mine']);
});

test('my score joins everyone else’s', () => {
  const others = { count: 2, sum: 12, tags: { baby: 2, paid: 1, gone: 0 }, friends: [] };
  assert.deepEqual(withMine(others, { score: 9, amenities: ['paid'] }), { avgScore: 7, ratingCount: 3, amenities: ['baby', 'paid'] });
  assert.deepEqual(withMine(others, null), { avgScore: 6, ratingCount: 2, amenities: ['baby', 'paid'] });
  assert.equal(withMine(undefined, { score: 8.4, amenities: [] }).avgScore, 8.4);
  assert.deepEqual(withMine(undefined, null), { avgScore: null, ratingCount: 0, amenities: [] });
});

test('the demo adds up the same totals the server keeps', () => {
  const visits = [visit('1', 'me', 'a', '', ['baby']), visit('2', 'pal', 'a', '', ['baby'], 8), visit('3', 'ann', 'a', '', [], 4), { ...visit('4', 'sly', 'a'), onlyMe: true }];
  assert.deepEqual(totalsFrom(rankingsFrom(visits), 'me').a, {
    count: 2, sum: 12, tags: { baby: 1 }, friends: [{ id: 'pal', score: 8 }, { id: 'ann', score: 4 }],
  });
});

test("a bathroom's page replaces every visit of mine there, and nobody else's", () => {
  const state = { ...nothing, meId: 'me', ratings: [visit('gone', 'me', 'a'), visit('elsewhere', 'me', 'b'), visit('theirs', 'pal', 'a')] };
  const next = absorb(state, found({ mineFor: 'a', ratings: [visit('new', 'me', 'a')], scores: { 'pal/a': 6 } }));
  assert.deepEqual(ids(next.ratings), ['elsewhere', 'theirs', 'new']);
  assert.deepEqual(next.scores, { 'pal/a': 6 });
});
