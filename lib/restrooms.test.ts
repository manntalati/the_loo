import assert from 'node:assert/strict';
import { test } from 'node:test';

import { elementToBathroom, isMapPlace, mapElement, mapPlaceId } from './restrooms.ts';

test('a place gets the same valid id on every phone, and types never collide', () => {
  const id = mapPlaceId('node', 12_345_678_901);
  assert.equal(id, mapPlaceId('node', 12_345_678_901));
  assert.match(id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.notEqual(id, mapPlaceId('way', 12_345_678_901));
  assert.ok(isMapPlace(id));
  assert.ok(!isMapPlace('3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b'));
});

test('map tags become access, amenities and a name', () => {
  const place = elementToBathroom(
    { type: 'way', id: 7, center: { lat: 1, lon: 2 }, tags: { fee: 'yes', charge: '1 EUR', wheelchair: 'yes', operator: 'City of Lyon' } },
    'Lyon',
  );
  assert.equal(place?.venue, 'City of Lyon');
  assert.equal(place?.city, 'Lyon');
  assert.equal(place?.access, 'customers');
  assert.equal(place?.accessNote, 'Fee: 1 EUR');
  assert.deepEqual(place?.amenities, ['accessible']);
  assert.deepEqual(place?.lacks, []);
});

test('private toilets and ones with no location are left out', () => {
  assert.equal(elementToBathroom({ type: 'node', id: 1, lat: 1, lon: 2, tags: { access: 'private' } }, 'X'), null);
  assert.equal(elementToBathroom({ type: 'way', id: 1 }, 'X'), null);
});

test('text fits the database, however long the map entry is', () => {
  const place = elementToBathroom(
    { type: 'node', id: 1, lat: 1, lon: 2, tags: { name: 'n'.repeat(300), description: 'd'.repeat(900) } },
    'X',
  );
  assert.equal(place?.venue.length, 100);
  assert.equal(place?.directionsNote?.length, 200);
});

test('a cafe is only a likely bathroom until its map entry says so', () => {
  const cafe = (tags: Record<string, string>) =>
    elementToBathroom({ type: 'node', id: 1, lat: 1, lon: 2, tags: { amenity: 'cafe', name: 'Bean', ...tags } }, 'X');
  assert.equal(cafe({})?.unconfirmed, true);
  assert.equal(cafe({})?.access, 'customers');
  assert.equal(cafe({ toilets: 'yes' })?.unconfirmed, undefined);
  assert.equal(cafe({ toilets: 'no' }), null);
  assert.deepEqual(cafe({ wheelchair: 'yes' })?.amenities, []);
  assert.equal(cafe({ amenity: 'bar' })?.placeType, 'bar');
  assert.equal(cafe({ amenity: '', highway: 'rest_area' })?.access, 'public');
});

test('the map only says a bathroom lacks something when it says so outright', () => {
  const read = (tags: Record<string, string>) => {
    const place = elementToBathroom({ type: 'node', id: 1, lat: 1, lon: 2, tags }, 'X');
    return [place?.amenities, place?.lacks];
  };
  const toilets = { amenity: 'toilets' };
  assert.deepEqual(read({ ...toilets, 'toilets:menstrual_products': 'limited', wheelchair: 'limited' }), [['period-products'], []]);
  assert.deepEqual(read({ ...toilets, wheelchair: 'no', changing_table: 'no', unisex: 'yes' }), [['gender-neutral'], ['accessible', 'changing-table']]);
  // The step at a cafe's door isn't about its bathroom.
  const cafe = { amenity: 'cafe', name: 'Bean' };
  assert.deepEqual(read({ ...cafe, wheelchair: 'no' }), [[], []]);
  assert.deepEqual(read({ ...cafe, 'toilets:wheelchair': 'yes', changing_table: 'yes' }), [['accessible', 'changing-table'], []]);
  assert.deepEqual(read({ ...cafe, 'toilets:wheelchair': 'no' }), [[], ['accessible']]);
});

test('an id leads back to its map entry', () => {
  for (const type of ['node', 'way', 'relation'] as const) assert.deepEqual(mapElement(mapPlaceId(type, 12_345_678_901)), { type, id: 12_345_678_901 });
  assert.equal(mapElement('3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b'), null);
});

test('opening hours are kept whole or not at all', () => {
  const hours = (opening_hours?: string) => elementToBathroom({ type: 'node', id: 1, lat: 1, lon: 2, tags: { amenity: 'toilets', ...(opening_hours ? { opening_hours } : {}) } }, 'X')?.hours;
  assert.equal(hours('Mo-Fr 08:00-18:00'), 'Mo-Fr 08:00-18:00');
  assert.equal(hours(), undefined);
  assert.equal(hours(`Mo 08:00-18:00${'; Tu 08:00-18:00'.repeat(30)}`), undefined);
});
