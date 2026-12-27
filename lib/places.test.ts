import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FEATURED_CITIES, findCity, nearestCity, searchCities } from './cities.ts';
import { likelySame, mergePlaces } from './places.ts';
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
