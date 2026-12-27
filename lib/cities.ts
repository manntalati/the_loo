import list from '../constants/cities.json' with { type: 'json' };
import { distanceMeters, type LatLng } from './geo.ts';

export interface City extends LatLng {
  name: string;
  /** Country, or the state for US cities. */
  region: string;
}

/** Cities you can jump to, biggest first. Anywhere else works by location or map. */
export const CITIES: City[] = (list as [string, string, number, number, number][]).map(
  ([name, region, lat, lng]) => ({ name, region, lat, lng }),
);

/** Offered before you type anything. */
export const FEATURED_CITIES = [
  'Champaign', 'Chicago', 'New York', 'San Francisco', 'Los Angeles', 'Las Vegas', 'Miami',
  'London', 'Paris', 'Rome', 'Barcelona', 'Tokyo', 'Seoul', 'Mexico City', 'Sydney',
];

/** Lowercase, without accents: "sao" finds São Paulo. */
export const fold = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const byName = new Map(CITIES.map((c) => [fold(c.name), c]));

export const findCity = (name: string): City | undefined => byName.get(fold(name));

/** Cities whose name, or name and region, starts with what was typed. */
export function searchCities(query: string, limit = 4): City[] {
  const q = fold(query);
  if (q.length < 2) return [];
  return CITIES.filter((c) => fold(`${c.name}, ${c.region}`).startsWith(q)).slice(0, limit);
}

const CITY_RADIUS_M = 40_000;

export function nearestCity(spot: LatLng): City | undefined {
  let best: City | undefined;
  let bestM = CITY_RADIUS_M;
  for (const city of CITIES) {
    const m = distanceMeters(city, spot);
    if (m < bestM) [best, bestM] = [city, m];
  }
  return best;
}
