import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Route } from './route.ts';
import { byBest, driveTime, gapsIn, guideStops, mapsLinks, miles, suggest, type Stop } from './trips.ts';
import type { PlaceType } from './types';

const MILE = 1609.344;
const stop = (id: string, mile: number, some: Partial<Omit<Stop, 'bathroom'>> & { type?: PlaceType } = {}): Stop => ({
  key: id, alongM: mile * MILE, offM: 0, score: null, confirmed: false, promoted: false, ...some,
  bathroom: { id, venue: id, name: '', placeType: some.type ?? 'gas', city: '', lat: 40, lng: -88, access: 'public', createdBy: '', createdAt: '' },
});
/** 300 miles at 60 mph. */
const route: Route = { source: 'osrm', line: [], legs: [{ lengthM: 300 * MILE, durationS: 5 * 3600 }] };
const names = (list: Stop[]) => list.map((s) => s.bathroom.id);
const picks = (stops: Stop[], amount = 100) => suggest(stops, route, { unit: 'miles', amount }).map((s) => s.options[0].bathroom.id);

test('rated places come first, then confirmed, then likely, then bad ones', () => {
  const list = [
    stop('bad', 1, { score: 3, confirmed: true }), stop('likely', 2), stop('confirmed', 3, { confirmed: true }),
    stop('good', 4, { score: 7, confirmed: true }), stop('best', 5, { score: 9, confirmed: true }), stop('rest stop', 6, { type: 'reststop' }), stop('museum', 7, { type: 'museum' }),
  ];
  assert.deepEqual(names(list.sort(byBest)), ['best', 'good', 'confirmed', 'rest stop', 'likely', 'museum', 'bad']);
});

test('a small detour is worth a better score, and a big one is not', () => {
  const [close, further] = [stop('close', 1, { score: 7.5 }), stop('further', 1, { score: 8, offM: MILE })];
  assert.deepEqual(names([close, further].sort(byBest)), ['further', 'close']);
  assert.deepEqual(names([close, { ...further, offM: 2 * MILE }].sort(byBest)), ['close', 'further']);
});

test('stops are never further apart than asked for, where it can', () => {
  const every10 = Array.from({ length: 29 }, (_, i) => stop(`m${(i + 1) * 10}`, (i + 1) * 10, { score: i === 6 ? 9 : 6 }));
  const chosen = suggest(every10, route, { unit: 'miles', amount: 100 });
  assert.equal(chosen[0].options[0].bathroom.id, 'm70');
  let last = 0;
  for (const { options, late } of chosen) {
    assert.ok(options[0].alongM - last <= 100 * MILE);
    assert.equal(late, false);
    last = options[0].alongM;
  }
  assert.ok(300 * MILE - last <= 110 * MILE);
  assert.deepEqual(suggest(every10, route, { unit: 'hours', amount: 1.7 }).length > 0, true);
});

test('hours and miles agree at a steady speed', () => {
  const stops = [40, 55, 80, 110, 130, 165, 220, 260].map((m) => stop(`m${m}`, m, { score: (m % 7) + 3 }));
  const ids = (unit: 'hours' | 'miles', amount: number) => suggest(stops, route, { unit, amount }).map((s) => names(s.options));
  assert.deepEqual(ids('hours', 1), ids('miles', 60));
});

test('takes the next one there is when nothing comes up in time, and says so', () => {
  const [first, ...rest] = suggest([stop('early', 5), stop('late', 180), stop('nearby', 189.5, { score: 8 }), stop('later', 250)], route, { unit: 'miles', amount: 100 });
  assert.deepEqual([first.late, names(first.options)], [true, ['nearby', 'late']]);
  assert.deepEqual(rest.map((s) => names(s.options)), [['later']]);
  assert.deepEqual(picks([]), []);
  // Not worth it five miles from the end.
  assert.deepEqual(picks([stop('last', 295)]), []);
  // A drive that's nearly as short as the wait needs no stop.
  assert.deepEqual(picks([stop('x', 150)], 280), []);
});

test('paying gets a place shown, never chosen or moved up', () => {
  const plain = [stop('good', 90, { score: 8 }), stop('ok', 91, { score: 6 }), stop('likely', 92)];
  const paid = plain.map((s) => (s.bathroom.id === 'likely' ? { ...s, promoted: true } : s));
  const [stretch] = suggest(paid, route, { unit: 'miles', amount: 100 });
  assert.deepEqual(names(stretch.options), names(suggest(plain, route, { unit: 'miles', amount: 100 })[0].options));
  assert.equal(stretch.promoted?.bathroom.id, 'likely');
  // On top already, on merit: it doesn't get a second place.
  const [won] = suggest([stop('good', 90, { score: 8, promoted: true })], route, { unit: 'miles', amount: 100 });
  assert.equal(won.promoted, undefined);
});

test('gaps are 40 miles or more with nothing, including at the ends', () => {
  assert.deepEqual(gapsIn([50, 60, 95, 160].map((m) => m * MILE), 170 * MILE).map((g) => [Math.round(g.fromM / MILE), Math.round(g.toM / MILE)]), [[0, 50], [95, 160]]);
  assert.equal(gapsIn([], 100 * MILE).length, 1);
  assert.deepEqual(gapsIn([], 30 * MILE), []);
});

test('miles and times read like someone said them', () => {
  assert.deepEqual([0.2, 1, 52.4, 1200].map((m) => miles(m * MILE)), ['under a mile', '1 mile', '52 miles', '1,200 miles']);
  assert.deepEqual([60, 3600, 5000, 8100].map(driveTime), ['5 min', '1 h', '1 h 25 min', '2 h 15 min']);
});

test('opens the whole trip in a maps app, in parts when it is long', () => {
  const at = (n: number) => ({ lat: n, lng: -n });
  assert.deepEqual(mapsLinks('google', at(1), [at(2), at(3)]), [
    'https://www.google.com/maps/dir/?api=1&origin=1%2C-1&destination=3%2C-3&waypoints=2%2C-2&travelmode=driving',
  ]);
  assert.deepEqual(mapsLinks('apple', at(1), [at(2), at(3), at(4)]), [
    'https://maps.apple.com/directions?source=1%2C-1&destination=4%2C-4&waypoint=2%2C-2&waypoint=3%2C-3&mode=driving',
  ]);
  // From where the phone is: the maps app already knows, so it isn't in the link.
  assert.doesNotMatch(mapsLinks('google', null, [at(2)])[0], /origin/);

  const parts = mapsLinks('google', at(1), Array.from({ length: 21 }, (_, i) => at(i + 2)));
  assert.deepEqual(parts.map((p) => /origin=(\d+).*destination=(\d+)/.exec(p)!.slice(1, 3)), [['1', '11'], ['11', '21'], ['21', '22']]);
});

test('a guide lists each place once, and says how far in only when asked', () => {
  const stops = [stop('a', 52), stop('b', 90), { ...stop('a', 150), key: 'a again' }];
  assert.deepEqual(guideStops(stops, true), [{ bathroomId: 'a', note: '52 miles in' }, { bathroomId: 'b', note: '90 miles in' }]);
  assert.deepEqual(guideStops(stops, false).map((s) => s.note), [undefined, undefined]);
  assert.equal(guideStops(Array.from({ length: 80 }, (_, i) => stop(`s${i}`, i)), true).length, 50);
});

test('what someone needs comes before the score', () => {
  const order = [
    stop('great but lacks it', 1, { score: 9, confirmed: true, match: 'none' }),
    stop('good, not known', 2, { score: 8, confirmed: true, match: 'unknown' }),
    stop('likely, has it', 3, { match: 'all' }),
  ].sort(byBest);
  assert.deepEqual(order.map((s) => s.key), ['likely, has it', 'good, not known', 'great but lacks it']);
});
