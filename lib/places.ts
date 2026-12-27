import { fold } from './cities.ts';
import { distanceMeters } from './geo.ts';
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
