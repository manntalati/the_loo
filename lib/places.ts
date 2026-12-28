import { fold } from './cities.ts';
import { distanceMeters, type LatLng } from './geo.ts';
import type { Bathroom } from './types';

/** On a map, but nobody has said there's a bathroom inside. */
export const isUnconfirmed = (b: Bathroom, ratingCount: number) => !!b.unconfirmed && ratingCount === 0;

const SAME_PLACE_M = 150;

const key = (venue: string) => fold(venue).replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Everyone's bathrooms plus places from the maps, without showing one place twice.
 * Earlier entries win, so a bathroom people have used beats the map's copy of it.
 */
export function mergePlaces(saved: Bathroom[], fromMaps: Bathroom[], removedIds: string[]): Bathroom[] {
  const removed = new Set(removedIds);
  const ids = new Set(saved.map((b) => b.id));
  const named = new Map<string, Bathroom[]>();
  const remember = (b: Bathroom) => {
    const k = key(b.venue);
    named.set(k, [...(named.get(k) ?? []), b]);
  };
  saved.forEach(remember);
  const extra = fromMaps.filter((b) => {
    if (removed.has(b.id) || ids.has(b.id)) return false;
    // Unnamed public toilets really can sit side by side.
    if (b.placeType !== 'public' && named.get(key(b.venue))?.some((o) => distanceMeters(o, b) < SAME_PLACE_M)) return false;
    ids.add(b.id);
    remember(b);
    return true;
  });
  return [...saved, ...extra];
}

/** About 100 meters, in degrees of latitude. */
const PIN_SPACING = 0.0009;
/** With more ranked places than this around, they have to be spread out too. */
const MANY_RANKED = 40;

/**
 * The closest places first, skipping ones that would land on top of another pin. Ranked
 * places come before the rest. The further out, the more room each gets, so a busy
 * downtown shows some of each neighborhood instead of one pile of pins.
 */
export function spreadPins<T extends { bathroom: Bathroom; stats: { avgScore: number | null }; distanceM: number }>(places: T[], limit: number): T[] {
  const taken = new Set<string>();
  const cell = ({ bathroom: { lat, lng }, distanceM }: T) => {
    const size = PIN_SPACING * 2 ** Math.max(0, Math.round(Math.log2(distanceM / 150)));
    return [size, Math.round(lat / size), Math.round((lng * Math.cos((lat * Math.PI) / 180)) / size)].join();
  };
  const take = (p: T) => {
    const at = cell(p);
    return !taken.has(at) && !!taken.add(at);
  };
  const byDistance = [...places].sort((a, b) => a.distanceM - b.distanceM);
  const ranked = byDistance.filter((p) => p.stats.avgScore != null);
  const shown = ranked.length > MANY_RANKED ? ranked.filter(take).slice(0, limit) : ranked;
  shown.forEach(take);
  return [...shown, ...byDistance.filter((p) => p.stats.avgScore == null && take(p))].slice(0, limit);
}

/** What someone might be adding again: a similar name close to where they put the pin. */
export function likelySame(venue: string, spot: { lat: number; lng: number }, places: Bathroom[]): Bathroom[] {
  const k = key(venue);
  if (k.length < 3) return [];
  return places
    .filter((b) => {
      const other = key(b.venue);
      return other.length >= 3 && (other.includes(k) || k.includes(other)) && distanceMeters(b, spot) < SAME_PLACE_M * 2;
    })
    .slice(0, 3);
}

/** A place with its searchable words worked out once, not on every key press. */
export interface IndexedPlace {
  bathroom: Bathroom;
  text: string;
}

export const indexPlaces = (places: Bathroom[]): IndexedPlace[] =>
  places.map((bathroom) => ({ bathroom, text: fold(`${bathroom.venue} ${bathroom.city} ${bathroom.name}`) }));

export interface PlaceHit {
  bathroom: Bathroom;
  distanceM: number;
}

/** Places containing every word typed. Names that start with it come first, then the closest. */
export function matchPlaces(index: IndexedPlace[], query: string, origin: LatLng, limit: number): PlaceHit[] {
  const q = fold(query);
  const words = q.split(/\s+/);
  return index
    .filter(({ text }) => words.every((word) => text.includes(word)))
    .map(({ bathroom, text }) => ({ bathroom, distanceM: distanceMeters(origin, bathroom), first: text.startsWith(q) ? 0 : 1 }))
    .sort((a, b) => a.first - b.first || a.distanceM - b.distanceM)
    .slice(0, limit);
}
