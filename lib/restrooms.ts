import type { LatLng } from './geo';
import type { AccessType, Bathroom, PlaceType } from './types';

// Live, worldwide bathroom data from OpenStreetMap via the Overpass API.
// Overpass is free, needs no key, covers the whole planet, and sends permissive
// CORS headers so it works from the web app and native alike. We query
// `amenity=toilets` around the user and map the results into our Bathroom model.

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const DEFAULT_RADIUS_M = 3000;
const MAX_RESULTS = 80;
/** OpenStreetMap tags for places that usually have a bathroom, and what we call them. */
const VENUES: Record<string, Record<string, PlaceType>> = {
  amenity: {
    restaurant: 'restaurant', food_court: 'fastfood', fast_food: 'fastfood', cafe: 'cafe', ice_cream: 'dessert',
    bar: 'bar', pub: 'pub', biergarten: 'brewery', nightclub: 'club', fuel: 'gas',
    marketplace: 'market', pharmacy: 'pharmacy', bus_station: 'transit', ferry_terminal: 'transit',
    cinema: 'cinema', theatre: 'theater', music_venue: 'music', casino: 'casino', events_venue: 'venue',
    library: 'library', community_centre: 'community', townhall: 'government', courthouse: 'government',
    hospital: 'hospital', university: 'campus', college: 'campus', place_of_worship: 'worship',
  },
  highway: { rest_area: 'reststop', services: 'reststop' },
  shop: { convenience: 'convenience', mall: 'mall', department_store: 'department', supermarket: 'grocery', bakery: 'dessert' },
  tourism: { hotel: 'hotel', motel: 'hotel', hostel: 'hotel', camp_site: 'campground', museum: 'museum', zoo: 'attraction', aquarium: 'attraction', theme_park: 'attraction' },
  railway: { station: 'transit' },
  aeroway: { aerodrome: 'airport' },
  craft: { brewery: 'brewery', winery: 'brewery' },
  leisure: { stadium: 'stadium', bowling_alley: 'arcade', amusement_arcade: 'arcade', fitness_centre: 'gym', sports_centre: 'sports', water_park: 'attraction' },
};
const PUBLIC_TYPES = new Set<PlaceType>(['library', 'transit', 'airport', 'reststop', 'mall', 'market', 'community', 'government', 'hospital', 'campus', 'worship']);

function venueType(tags: Record<string, string>): PlaceType | undefined {
  for (const key in VENUES) {
    const type = VENUES[key][tags[key]];
    if (type) return type;
  }
}
const VENUE_RADIUS_M = 2000;
const MAX_VENUES = 300;
const REQUEST_TIMEOUT_MS = 20000;

export interface OverpassElement {
  type: 'node' | 'way' | 'relation' | 'area';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements: OverpassElement[];
}

function buildQuery(origin: LatLng, radiusM: number): string {
  const { lat, lng } = origin;
  return `[out:json][timeout:25];
(
  node["amenity"="toilets"](around:${radiusM},${lat},${lng});
  way["amenity"="toilets"](around:${radiusM},${lat},${lng});
  relation["amenity"="toilets"](around:${radiusM},${lat},${lng});
);
out center tags ${MAX_RESULTS};`;
}

function truthy(value?: string): boolean {
  return value === 'yes' || value === 'designated' || value === 'only';
}

function mapAccess(tags: Record<string, string>): { access: AccessType; accessNote?: string } {
  const access = tags.access;
  const notes: string[] = [];
  let type: AccessType = 'public';

  if (access === 'customers') {
    type = 'customers';
    notes.push('Customers only');
  } else if (access === 'key') {
    type = 'customers';
    notes.push('Key required');
  }

  if (tags.fee === 'yes') {
    if (type === 'public') type = 'customers';
    notes.push(tags.charge ? `Fee: ${tags.charge}` : 'Fee required');
  }

  return { access: type, accessNote: notes.length ? notes.join(' · ') : undefined };
}

/** OSM tags → our persistent amenity ids (see constants/tags.ts). */
function mapAmenities(tags: Record<string, string>): string[] {
  const amenities: string[] = [];
  if (truthy(tags.wheelchair)) amenities.push('accessible');
  if (truthy(tags.unisex) || tags.gender === 'unisex') amenities.push('gender-neutral');
  if (truthy(tags.changing_table)) amenities.push('changing-table');
  if (truthy(tags.bidet)) amenities.push('bidet');
  if (tags['toilets:hand_drying'] === 'electric_hand_dryer') amenities.push('hand-dryer');
  if (tags['toilets:hand_drying'] === 'paper_towel') amenities.push('paper-towels');
  if (hasPeriodProducts(tags)) amenities.push('period-products');
  return amenities;
}

/** 'limited' means in some stalls. */
const hasPeriodProducts = (tags: Record<string, string>) => ['yes', 'limited'].includes(tags['toilets:menstrual_products']);

/** What a cafe's or station's entry says about its bathroom. Plain `wheelchair` is about the front door. */
function venueAmenities(tags: Record<string, string>): string[] {
  const amenities: string[] = [];
  if (truthy(tags['toilets:wheelchair'])) amenities.push('accessible');
  if (truthy(tags.changing_table)) amenities.push('changing-table');
  if (hasPeriodProducts(tags)) amenities.push('period-products');
  return amenities;
}

/** Only what the map says outright. A missing tag says nothing. */
function mapLacks(tags: Record<string, string>, venue: boolean): string[] {
  const lacks: string[] = [];
  if (tags[venue ? 'toilets:wheelchair' : 'wheelchair'] === 'no') lacks.push('accessible');
  if (!venue && tags.unisex === 'no') lacks.push('gender-neutral');
  if (tags.changing_table === 'no') lacks.push('changing-table');
  if (tags['toilets:menstrual_products'] === 'no') lacks.push('period-products');
  return lacks;
}

const TYPE_DIGIT = { node: 1, way: 2, relation: 3 } as const;
const MAP_ID = /^05300000-000[123]-8000-8000-/;

/**
 * Packs an OpenStreetMap id into a UUID. Every phone gives the same place the same
 * id, so two people ranking it end up on one bathroom.
 */
export function mapPlaceId(type: keyof typeof TYPE_DIGIT, id: number): string {
  return `05300000-000${TYPE_DIGIT[type]}-8000-8000-${id.toString(16).padStart(12, '0')}`;
}

export const isMapPlace = (id: string) => MAP_ID.test(id);

/** The other way around: which map entry an id came from, or null if it didn't come from one. */
export function mapElement(id: string): { type: keyof typeof TYPE_DIGIT; id: number } | null {
  if (!isMapPlace(id)) return null;
  const type = (['node', 'way', 'relation'] as const).find((t) => TYPE_DIGIT[t] === Number(id[12]));
  return type ? { type, id: parseInt(id.slice(24), 16) } : null;
}

const short = (text: string | undefined, max: number) => text?.trim().slice(0, max) || undefined;

const MAX_HOURS = 250;
/** Never cut short: half of someone's hours are the wrong hours. */
export const mapHours = (tags: Record<string, string> = {}) => {
  const hours = tags.opening_hours?.trim();
  return hours && hours.length <= MAX_HOURS ? hours : undefined;
};

/** null for anything we can't place, or that strangers aren't allowed to use. */
export function elementToBathroom(el: OverpassElement, area: string): Bathroom | null {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  const tags = el.tags ?? {};
  if (el.type === 'area' || lat == null || lng == null || tags.access === 'private' || tags.access === 'no') return null;

  const venue = tags.amenity === 'toilets' ? undefined : venueType(tags);
  if (venue && (!tags.name || tags.toilets === 'no')) return null;
  const { access, accessNote } = venue
    ? { accessNote: undefined, access: tags['toilets:access'] === 'yes' || PUBLIC_TYPES.has(venue) ? ('public' as const) : ('customers' as const) }
    : mapAccess(tags);
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');

  return {
    id: mapPlaceId(el.type, el.id),
    venue: short(tags.name, 100) ?? short(tags.operator, 100) ?? 'Public restroom',
    name: short(street, 100) ?? (tags.level ? `Level ${short(tags.level, 20)}` : 'Main bathroom'),
    placeType: venue ?? 'public',
    city: short(tags['addr:city'], 80) ?? area,
    lat,
    lng,
    access,
    accessNote: short(accessNote, 200),
    // On a venue these tags describe the business, not its bathroom.
    directionsNote: venue ? undefined : (short(tags.description, 200) ?? short(tags.note, 200)),
    amenities: venue ? venueAmenities(tags) : mapAmenities(tags),
    lacks: mapLacks(tags, !!venue),
    unconfirmed: venue && tags.toilets !== 'yes' ? true : undefined,
    hours: mapHours(tags),
    createdBy: '',
    createdAt: '',
  };
}

async function requestOverpass(endpoint: string, query: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<OverpassResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Overpass ${res.status}`);
    return (await res.json()) as OverpassResponse;
  } finally {
    clearTimeout(timeout);
  }
}

/** Tries mirror endpoints in order; throws only if every mirror fails. */
async function askOverpass(query: string): Promise<OverpassElement[]> {
  let lastError: unknown;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      return (await requestOverpass(endpoint, query)).elements;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Overpass request failed');
}

/** Asks one server, once. For what a screen can do without. */
export const askOverpassOnce = async (query: string, timeoutMs: number) =>
  (await requestOverpass(OVERPASS_ENDPOINTS[0], query, timeoutMs)).elements;

/** Public bathrooms near `origin`. `area` names the city for places that don't say. */
export async function fetchNearbyBathrooms(
  origin: LatLng,
  area: string,
  radiusM: number = DEFAULT_RADIUS_M,
): Promise<Bathroom[]> {
  const elements = await askOverpass(buildQuery(origin, radiusM));
  return elements.map((el) => elementToBathroom(el, area)).filter((b): b is Bathroom => b !== null);
}

/** Restaurants, bars, gas stations and the rest, for places our own list doesn't cover. */
export async function fetchNearbyVenues({ lat, lng }: LatLng, area: string): Promise<Bathroom[]> {
  const elements = await askOverpass(`[out:json][timeout:25];
(
${Object.entries(VENUES)
  .map(([key, values]) => `nwr["${key}"~"^(${Object.keys(values).join('|')})$"]["name"](around:${VENUE_RADIUS_M},${lat},${lng});`)
  .join('\n')}
);
out center tags ${MAX_VENUES};`);
  return elements.map((el) => elementToBathroom(el, area)).filter((b): b is Bathroom => b !== null);
}

/** The town or city a point is in, for browsers, which can't look that up themselves. */
export async function fetchCityName({ lat, lng }: LatLng): Promise<string | null> {
  const query = `[out:json][timeout:10];
is_in(${lat},${lng})->.here;
area.here["boundary"="administrative"]["admin_level"~"^[678]$"];
out tags;`;
  try {
    const level = (el: OverpassElement) => Number(el.tags?.admin_level);
    const [closest] = (await askOverpass(query)).sort((a, b) => level(b) - level(a));
    return closest?.tags?.name?.slice(0, 80) ?? null;
  } catch {
    return null;
  }
}
