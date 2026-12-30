import assert from 'node:assert/strict';
import { test } from 'node:test';

import { rankingsFrom } from './ranking.ts';
import { hideContent } from './visibility.ts';

const rating = (id: string, userId: string) => ({ id, userId, bathroomId: 'b', day: '2026-06-01', score: 5, nth: 1, amenities: [], conditions: [], createdAt: '' });
const ranking = rankingsFrom([rating('r', 'x')]).x;
const content = {
  users: ['me', 'pal', 'pest'].map((id) => ({ id, name: id, handle: id, city: 'X' })),
  ratings: [rating('r-pal', 'pal'), rating('r-pest', 'pest')],
  rankings: { pal: ranking, pest: ranking },
  follows: { me: ['pal', 'pest'], pest: ['me'] },
  comments: [
    { id: 'c1', ratingId: 'r-pal', userId: 'pest', text: '', createdAt: '' },
    { id: 'c2', ratingId: 'r-pal', userId: 'pal', text: '', createdAt: '' },
  ],
  guides: [{ id: 'g', ownerId: 'pal', title: '', area: '', stops: [], createdAt: '' }],
};

test('a blocked person disappears from everywhere', () => {
  const shown = hideContent(content, ['pest'], []);
  assert.equal(JSON.stringify(shown).includes('pest'), false);
  assert.equal(shown.ratings.length, 1);
  assert.deepEqual(shown.follows, { me: ['pal'] });
});

test('reporting hides that post and leaves the person', () => {
  const shown = hideContent(content, [], ['r-pal', 'g']);
  assert.deepEqual(shown.ratings.map((r) => r.id), ['r-pest']);
  assert.equal(shown.guides.length, 0);
  assert.equal(shown.users.length, 3);
});
