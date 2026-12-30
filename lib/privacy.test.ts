import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canName, dayAgo, hideLocked, isLocked } from './privacy.ts';
import { withMine } from './totals.ts';
import type { Guide, Ranking, Rating, User } from './types.ts';

const user = (id: string, more: Partial<User> = {}): User => ({ id, name: id, handle: id, city: 'Peru', bio: 'hi', favoriteIds: ['b'], ...more });
const rating = (userId: string) => ({ id: `r-${userId}`, userId, bathroomId: 'b' }) as Rating;
const list = {} as Ranking;
const content = (follows: Record<string, string[]>) => ({
  users: [user('me', { private: true }), user('pia', { private: true }), user('omar')],
  ratings: ['me', 'pia', 'omar'].map(rating),
  rankings: { me: list, pia: list, omar: list },
  follows,
  guides: [{ id: 'g', ownerId: 'pia' } as Guide],
});

test('a private profile I do not follow is a name and nothing else', () => {
  const seen = hideLocked(content({ me: ['omar'], omar: ['pia', 'me'], pia: ['me', 'omar'] }), 'me');
  assert.deepEqual(seen.users[1], { id: 'pia', name: 'pia', handle: 'pia', city: '', avatarUri: undefined, color: undefined, private: true });
  assert.deepEqual(seen.ratings.map((r) => r.userId), ['me', 'omar']);
  assert.deepEqual(Object.keys(seen.rankings), ['me', 'omar']);
  assert.deepEqual(seen.follows, { me: ['omar'], omar: ['me'], pia: ['me'] });
  assert.deepEqual(seen.guides, []);
});

test("a locked person's name comes off other people's visits", () => {
  const all = content({});
  all.ratings[2].withUserIds = ['pia', 'me'];
  assert.deepEqual(hideLocked(all, 'me').ratings.find((r) => r.userId === 'omar')?.withUserIds, ['me']);
});

test('following them, or being them, opens it again', () => {
  const all = content({ me: ['pia'] });
  assert.equal(hideLocked(all, 'me'), all);
  assert.equal(isLocked(user('me', { private: true }), 'me', []), false);
  assert.equal(isLocked(undefined, 'me', []), false);
});

test('only people who follow back and are not private can be named', () => {
  assert.equal(canName(user('a'), true), true);
  assert.equal(canName(user('a'), false), false);
  assert.equal(canName(user('a'), undefined), false);
  assert.equal(canName(user('a', { private: true }), true), false);
});

test('visits say the day and never the time', () => {
  const now = new Date(2026, 11, 30, 23, 30);
  assert.equal(dayAgo('2026-12-30T00:00:00+00:00', now), 'today');
  assert.equal(dayAgo('2026-12-31T00:00:00+00:00', now), 'today', 'already tomorrow where they are');
  assert.equal(dayAgo('2026-12-29T00:00:00+00:00', now), 'yesterday');
  assert.equal(dayAgo('2026-12-27T00:00:00+00:00', now), '3d ago');
  assert.equal(dayAgo('2026-12-10T00:00:00+00:00', now), '2w ago');
  assert.match(dayAgo('2026-05-01T00:00:00+00:00', now), /2026/);
  // One just made, before the server has rounded it.
  assert.equal(dayAgo(new Date(2026, 11, 30, 0, 5).toISOString(), now), 'today');
  assert.equal(dayAgo(new Date(2026, 11, 29, 23, 55).toISOString(), now), 'yesterday');
});

test('a place only I know I ranked keeps the score everyone sees', () => {
  const others = { count: 1, sum: 4, tags: {}, friends: [] };
  assert.deepEqual(withMine(others, { score: 10, amenities: ['bidet'], onlyMe: true }), { avgScore: 4, ratingCount: 1, amenities: [] });
  assert.equal(withMine(undefined, { score: 10, amenities: [], onlyMe: true }).avgScore, null);
  assert.equal(withMine(others, { score: 10, amenities: [] }).avgScore, 7);
});
