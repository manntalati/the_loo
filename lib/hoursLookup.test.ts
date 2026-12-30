import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lookupQuery, pickHours } from './hoursLookup.ts';
import { mapPlaceId } from './restrooms.ts';

let id = 0;
const entry = (name: string, opening_hours: string, more: Record<string, string> = {}) => ({ type: 'node' as const, id: ++id, tags: { name, opening_hours, ...more } });

test('only a map entry with the same name counts', () => {
  const around = [entry('Illini Union Bookstore', '10:00-18:00'), entry('Illini Union', 'Mo-Su 07:00-24:00')];
  assert.equal(pickHours({ venue: 'Illini Union' }, around), 'Mo-Su 07:00-24:00');
  assert.equal(pickHours({ venue: 'illini union!' }, around), 'Mo-Su 07:00-24:00');
  assert.equal(pickHours({ venue: 'Illini' }, around), null);
  assert.equal(pickHours({ venue: '!' }, around), null);
  assert.equal(pickHours({ venue: 'Illini Union' }, []), null);
});

test('a branch can go by its chain, but a department cannot go by its university', () => {
  const around = [entry('Starbucks', '06:00-20:00', { brand: 'Starbucks' }), entry('University of Illinois', '24/7')];
  assert.equal(pickHours({ venue: 'Starbucks, Green St' }, around), '06:00-20:00');
  assert.equal(pickHours({ venue: 'University of Illinois, Main Library' }, around), null);
});

test('two that disagree cancel out, and two that say the same thing do not', () => {
  assert.equal(pickHours({ venue: 'Subway' }, [entry('Subway', '08:00-20:00'), entry('Subway', '09:00-22:00')]), null);
  assert.equal(pickHours({ venue: 'Subway' }, [entry('Subway', '08:00-20:00'), entry('SUBWAY', 'Mo-Su 08:00-20:00')]), '08:00-20:00');
  assert.equal(pickHours({ venue: 'Subway' }, [entry('Subway', '08:00-20:00'), entry('Subway', 'by appointment')]), null);
});

test('a place from the map is asked about by its own entry, and the name is never sent', () => {
  const spot = { venue: 'Joe"];out;', lat: 40.1, lng: -88.2 };
  assert.match(lookupQuery({ ...spot, id: mapPlaceId('way', 9002) }), /^way\(9002\);$/m);
  const byPlace = lookupQuery({ ...spot, id: '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b' });
  assert.match(byPlace, /around:100,40\.1,-88\.2/);
  assert.ok(!byPlace.includes('Joe'));
});
