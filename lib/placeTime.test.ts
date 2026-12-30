import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CITIES } from './cities.ts';
import { clockAt, surroundings } from './placeTime.ts';

const CHAMPAIGN = { lat: 40.11, lng: -88.23 };
const NEW_YORK = { lat: 40.75, lng: -73.99 };
const TOKYO = { lat: 35.68, lng: 139.77 };
/** Thursday, 3:30 AM UTC. */
const NOW = new Date('2026-07-16T03:30:00Z');

test('a city keeps its own time, wherever the phone is', () => {
  for (const phone of [null, CHAMPAIGN, TOKYO]) {
    assert.deepEqual(clockAt(NEW_YORK, NOW, phone), { weekday: 2, minutes: 23 * 60 + 30 });
    assert.deepEqual(clockAt(CHAMPAIGN, NOW, phone), { weekday: 2, minutes: 22 * 60 + 30 });
    assert.deepEqual(clockAt(TOKYO, NOW, phone), { weekday: 3, minutes: 12 * 60 + 30 });
  }
});

test('daylight saving is counted', () => {
  const winter = new Date('2026-01-15T18:00:00Z');
  assert.equal(clockAt(NEW_YORK, winter, null)?.minutes, 13 * 60);
  assert.equal(clockAt({ lat: 33.45, lng: -112.07 }, NOW, null)?.minutes, 20 * 60 + 30, 'Phoenix has none');
});

test('midnight is the start of a day', () => {
  assert.deepEqual(clockAt(NEW_YORK, new Date('2026-07-16T04:00:00Z'), null), { weekday: 3, minutes: 0 });
});

test('away from every city, only a phone close by can say', () => {
  const field = { lat: 41.6, lng: -99.9 }; // Middle of Nebraska.
  const local = { weekday: (NOW.getDay() + 6) % 7, minutes: NOW.getHours() * 60 + NOW.getMinutes() };
  assert.equal(clockAt(field, NOW, null), null);
  assert.equal(clockAt(field, NOW, CHAMPAIGN), null);
  assert.deepEqual(clockAt(field, NOW, { lat: 41.7, lng: -99.9 }), local);
});

test('beside a border between time zones, the phone has to be right there', () => {
  const georgiaLine = { lat: 34.98, lng: -85.45 }; // Between Chattanooga and Alabama.
  assert.deepEqual(surroundings(georgiaLine), { zone: null, border: true });
  assert.equal(clockAt(georgiaLine, NOW, { lat: 35.05, lng: -85.31 }), null);
  assert.notEqual(clockAt(georgiaLine, NOW, { lat: 34.99, lng: -85.45 }), null);
});

test('every city we list has a time zone', () => {
  const unsure = CITIES.filter((c) => !surroundings(c).zone).map((c) => c.name);
  // These sit right on a border. If the cities have changed, run scripts/places/zones.py.
  assert.deepEqual(unsure, ['Yuma']);
});
