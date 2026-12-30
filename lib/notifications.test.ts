import assert from 'node:assert/strict';
import { test } from 'node:test';

import { badgeText, canShow, demoNotifications, NOTIFICATION_KINDS, opens, sentence, whoText, type Notification } from './notifications.ts';

const line = (extra: Partial<Notification>): Notification => ({
  id: 'x', last: 'x', kind: 'follow', at: '', actors: ['u-ben'], people: 1, seen: false, ...extra,
});
const say = (extra: Partial<Notification>, names = ['Ben']) => {
  const { who, did, what } = sentence(line(extra), names);
  return [who, did, what].filter(Boolean).join(' ');
};

test('names a couple of people and counts the rest', () => {
  assert.equal(whoText(['Ben'], 1), 'Ben');
  assert.equal(whoText(['Ben', 'Cat'], 2), 'Ben and Cat');
  assert.equal(whoText(['Ben', 'Cat'], 4), 'Ben and 3 others');
  // One of the two is someone this phone hides.
  assert.equal(whoText(['Ben'], 2), 'Ben and 1 other');
});

test('says what happened', () => {
  assert.equal(say({ kind: 'like', visit: 'v', place: 'Grainger', people: 4 }, ['Ben', 'Cat']), 'Ben and 3 others liked your visit to Grainger');
  assert.equal(say({ kind: 'comment', visit: 'v', place: 'Grainger' }), 'Ben commented on your visit to Grainger');
  assert.equal(say({ kind: 'tag', visit: 'v', place: 'Grainger' }), 'Ben went with you to Grainger');
  assert.equal(say({ kind: 'guide', guide: 'g', title: 'The Loop' }), 'Ben saved your guide The Loop');
  assert.equal(say({ kind: 'request' }), 'Ben asked to follow you');
  for (const { id } of NOTIFICATION_KINDS) assert.ok(say({ kind: id }).length > 5, id);
});

test('opens the thing it is about', () => {
  assert.equal(opens(line({ kind: 'like', visit: 'v1' })), '/activity/v1');
  assert.equal(opens(line({ kind: 'comment', visit: 'v1', comment: 'c' })), '/activity/v1');
  assert.equal(opens(line({ kind: 'guide', guide: 'g1' })), '/guide/g1');
  assert.equal(opens(line({ kind: 'accepted' })), '/user/u-ben');
  assert.equal(opens(line({ kind: 'request' })), '/requests');
});

test('leaves out what it cannot open or does not know', () => {
  assert.equal(canShow(line({})), true);
  assert.equal(canShow(line({ kind: 'like' })), false);
  assert.equal(canShow(line({ kind: 'guide' })), false);
  assert.equal(canShow(line({ kind: 'poke' as never })), false);
});

test('badges stay short', () => {
  assert.deepEqual([1, 99, 100].map(badgeText), ['1', '99', '99+']);
});

test('the demo fills in names and drops what was deleted', () => {
  const rating = { id: 'v', userId: 'me', bathroomId: 'b', day: '2026-12-30', score: 8, nth: 1, amenities: [], conditions: [], createdAt: '' };
  const place = { id: 'b', venue: 'Grainger' } as never;
  const known = {
    rating: (id: string) => (id === 'v' ? rating : undefined),
    bathroom: () => place,
    guide: () => undefined,
    comments: [{ id: 'c', ratingId: 'v', userId: 'u', text: 'Nice', createdAt: '' }],
  };
  const seed = { at: '', actors: ['u', 'w'], seen: false };
  const got = demoNotifications(
    [
      { ...seed, id: '1', kind: 'like', visit: 'v' },
      { ...seed, id: '2', kind: 'comment', visit: 'v', comment: 'c' },
      { ...seed, id: '3', kind: 'like', visit: 'gone' },
      { ...seed, id: '4', kind: 'comment', visit: 'v', comment: 'gone' },
      { ...seed, id: '5', kind: 'guide', guide: 'gone' },
    ],
    known,
    ['2'],
  );
  assert.deepEqual(got.map((l) => [l.id, l.place, l.people, l.seen, l.text]), [['1', 'Grainger', 2, false, undefined], ['2', 'Grainger', 2, true, 'Nice']]);
});
