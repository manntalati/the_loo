import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { FEATURED_CITIES, findCity, nearestCity, searchCities } from './cities.ts';
import { indexPlaces, likelySame, matchPlaces, mergePlaces, spreadPins } from './places.ts';
import type { Bathroom } from './types';

const place = (id: string, venue: string, lat = 48.854, lng = 2.3326, placeType: Bathroom['placeType'] = 'cafe'): Bathroom => ({
  id, venue, name: 'Main bathroom', placeType, city: 'Paris', lat, lng, access: 'customers', createdBy: '', createdAt: '',
});

test('the maps never repeat a bathroom people already use', () => {
  const saved = [place('a', 'Café de Flore')];
  const maps = [place('b', 'Cafe de Flore', 48.8541), place('a', 'Café de Flore'), place('c', 'Cafe de Flore', 48.87), place('d', 'Gone')];
  assert.deepEqual(mergePlaces(saved, maps, ['d']).map((b) => b.id), ['a', 'c']);
});

test('public toilets with the same generic name are all kept', () => {
  const maps = [place('a', 'Public restroom', 48.854, 2.33, 'public'), place('b', 'Public restroom', 48.8541, 2.33, 'public')];
  assert.equal(mergePlaces([], maps, []).length, 2);
});

test('adding a place that is already there gets noticed', () => {
  const places = [place('a', 'Café de Flore'), place('b', 'Les Deux Magots')];
  assert.deepEqual(likelySame('cafe de flore paris', places[0], places).map((b) => b.id), ['a']);
  assert.equal(likelySame('Café de Flore', { lat: 40, lng: 2 }, places).length, 0);
  assert.equal(likelySame('', places[0], places).length, 0);
});

test('cities can be found by name, without accents, or by where you are', () => {
  assert.equal(searchCities('sao p')[0].name, 'São Paulo');
  assert.equal(searchCities('paris, f')[0].region, 'France');
  assert.equal(findCity('champaign')?.region, 'IL');
  assert.equal(nearestCity({ lat: 40.7, lng: -74 })?.name, 'New York');
  assert.equal(nearestCity({ lat: 0, lng: -30 }), undefined);
  assert.deepEqual(FEATURED_CITIES.filter((name) => !findCity(name)), []);
});

test('search takes words in any order and puts the obvious match first', () => {
  const places = [place('far', 'Paris Flore Shop', 48.9), place('near', 'Le Petit Flore'), place('named', 'Flore', 48.86)];
  const ids = (q: string) => matchPlaces(indexPlaces(places), q, places[1], 10).map((h) => h.bathroom.id);
  assert.deepEqual(ids('flore'), ['named', 'near', 'far']);
  assert.deepEqual(ids('paris petit'), ['near']);
  assert.deepEqual(ids('nothing'), []);
});

test('pins on top of each other are thinned out, but never a ranked one', () => {
  const at = (id: string, lat: number, avgScore: number | null, distanceM: number) => ({ bathroom: place(id, id, lat), stats: { avgScore }, distanceM });
  const pins = spreadPins([at('dot', 48.85001, null, 1), at('dot2', 48.85002, null, 2), at('ranked', 48.85, 9, 3), at('away', 48.86, null, 4)], 10);
  assert.deepEqual(pins.map((p) => p.bathroom.id), ['ranked', 'away']);
});

test('where everything is ranked, the pins spread out as they get further away', () => {
  // A 3 km square with a ranked place every 50 meters.
  const all = Array.from({ length: 3600 }, (_, i) => {
    const [up, across] = [Math.floor(i / 60) - 30, (i % 60) - 30];
    const spot = place(`p${i}`, `p${i}`, 48.85 + up * 0.00045, 2.33 + across * 0.00068);
    return { bathroom: spot, stats: { avgScore: 8 }, distanceM: Math.hypot(up, across) * 50 };
  });
  const pins = spreadPins(all, 100);
  const within = (m: number) => pins.filter((p) => p.distanceM <= m).length;
  assert.ok(pins.length > 60 && pins.length <= 100, `${pins.length} pins`);
  assert.ok(within(300) > 15, `${within(300)} close by`);
  assert.ok(Math.max(...pins.map((p) => p.distanceM)) > 900, 'reaches well past the nearest hundred');
});

test('the app, the database and the import agree on the kinds of place', () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url).href), 'utf8');
  const quoted = (text: string) => [...text.matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort();
  const app = quoted(read('./types.ts').match(/PlaceType =([^;]+);/)![1]);
  const sql = [...read('../supabase/migrations/20261228000004_place_types.sql').matchAll(/ in \(\n([^)]+)\)/g)];
  const grouped = quoted(read('../constants/places.ts').match(/PLACE_GROUPS[^=]+= \[([\s\S]+?)\n\];/)![1].replaceAll(/title: '[^']+'/g, ''));
  const imported = [...read('../scripts/places/build.py').matchAll(/^ {4}"([a-z]+)": \("/gm)].map((m) => m[1]).sort();
  assert.equal(sql.length, 2);
  for (const list of [quoted(sql[0][1]), quoted(sql[1][1]), grouped, imported]) assert.deepEqual(list, app);
});
