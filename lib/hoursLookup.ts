import { fold } from './cities.ts';
import type { LatLng } from './geo.ts';
import { formatHours, parseHours } from './hours.ts';
import { askOverpassOnce, mapElement, mapHours, type OverpassElement } from './restrooms.ts';

// Most places come from a list with no opening hours in it. When someone opens one, this
// asks OpenStreetMap about that one place. It's a free, shared service: one small request,
// a short wait, and the answer is kept (see store/hours.tsx).

const AROUND_M = 100;
const TIMEOUT_MS = 6000;

type Place = LatLng & { id: string; venue: string };

const plain = (name: string) => fold(name).replace(/[^\p{L}\p{N}]+/gu, '');
/** "Starbucks, Green St" is a Starbucks. */
const chain = (name: string) => plain(name.split(/,| - | \(/)[0]);

/**
 * The hours of whichever map entry is surely this place. Names have to match in full,
 * since "Illini Union" isn't the "Illini Union Bookstore". A branch can match by its
 * chain's name. If two match and disagree, neither counts.
 */
export function pickHours(place: Pick<Place, 'venue'>, elements: OverpassElement[]): string | null {
  const name = plain(place.venue);
  if (name.length < 2) return null;
  const full = elements.filter(({ tags }) => tags?.name && plain(tags.name) === name);
  const matches = full.length ? full : elements.filter(({ tags }) => tags?.brand && tags.name && plain(tags.name) === chain(place.venue));
  const found = [...new Set(matches.flatMap(({ tags }) => mapHours(tags) ?? []))];
  const meanings = new Set(found.map((text) => {
    const week = parseHours(text);
    return week ? formatHours(week.days) : text;
  }));
  return meanings.size === 1 ? found[0] : null;
}

export function lookupQuery(place: Place): string {
  const entry = mapElement(place.id);
  return entry
    ? `[out:json][timeout:5];\n${entry.type}(${entry.id});\nout tags;`
    : `[out:json][timeout:5];\nnwr["opening_hours"]["name"](around:${AROUND_M},${place.lat},${place.lng});\nout tags 100;`;
}

/** What the map says, or null if it doesn't. Throws if it couldn't be asked. */
export async function lookUpHours(place: Place): Promise<string | null> {
  const elements = await askOverpassOnce(lookupQuery(place), TIMEOUT_MS);
  return mapElement(place.id) ? (mapHours(elements[0]?.tags) ?? null) : pickHours(place, elements);
}
