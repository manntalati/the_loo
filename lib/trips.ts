import type { LatLng } from './geo';
import type { Match } from './needs.ts';
import { GAP_M, METERS_PER_MILE, routeLength, timeAt, type Beside, type Route } from './route.ts';
import type { Bathroom, GuideStop, PlaceType } from './types';

/** Kinds of likely place worth pulling over for, best first. Matches route_stops. */
export const ROADSIDE: PlaceType[] = ['reststop', 'public', 'gas', 'fastfood', 'convenience', 'grocery', 'cafe', 'department', 'mall'];

/** A place beside the route. The same place comes up twice if the route passes it twice. */
export interface Stop extends Beside {
  key: string;
  bathroom: Bathroom;
  /** null when nobody has ranked it. */
  score: number | null;
  /** Someone has said there's a bathroom. */
  confirmed: boolean;
  /** A business paid for it to be shown. Never changes where it comes in a list. */
  promoted: boolean;
  /** How it does on what I need, when I need something. */
  match?: Match | null;
}

/** Below this, a place nobody has ranked is the better bet. */
const DECENT_SCORE = 5;
/** What a mile off the route costs, in points of score. */
const MILE_OFF = 0.3;

/** 0 rated and decent, 1 confirmed, 2 likely, 3 rated and bad. */
const tier = ({ score, confirmed }: Stop) => (score != null ? (score >= DECENT_SCORE ? 0 : 3) : confirmed ? 1 : 2);
const cost = ({ score, confirmed, bathroom, offM }: Stop) => {
  const kind = ROADSIDE.indexOf(bathroom.placeType);
  const place = score != null ? -score : confirmed ? 0 : kind < 0 ? ROADSIDE.length : kind;
  return place + (offM / METERS_PER_MILE) * MILE_OFF;
};

/** Known to have what I need, then maybe, then known not to. */
const fit = ({ match }: Stop) => (match === 'all' ? 0 : match === 'none' ? 2 : 1);

/** The better place to stop comes first: what I need, then rated, confirmed, likely. */
export const byBest = (a: Stop, b: Stop) => fit(a) - fit(b) || tier(a) - tier(b) || cost(a) - cost(b) || a.alongM - b.alongM;

export interface Every {
  unit: 'hours' | 'miles';
  amount: number;
}

/** One place to stop, and what else is around there. */
export interface Stretch {
  /** Best first, and at least one. */
  options: Stop[];
  /** Paid for, and not already the first option. */
  promoted?: Stop;
  /** Nothing came up in time, so this is further than asked for. */
  late: boolean;
}

/** Close enough to the end to hold on. */
const NEARLY_THERE = 1.1;

/**
 * Splits a drive into stops no more than `every` apart where it can. Each one is the best in
 * the last part of its stretch, so stops aren't bunched up, or the next there is after that.
 */
export function suggest(stops: Stop[], route: Route, every: Every): Stretch[] {
  const at = (alongM: number) => (every.unit === 'hours' ? timeAt(route, alongM) / 3600 : alongM / METERS_PER_MILE);
  const total = at(routeLength(route));
  const placed = stops.map((stop) => ({ stop, at: at(stop.alongM) })).sort((a, b) => a.at - b.at);
  const stretches: Stretch[] = [];
  let from = 0;
  while (total - from > every.amount * NEARLY_THERE) {
    const between = (a: number, b: number) => placed.filter((p) => p.at > from + a * every.amount && p.at <= from + b * every.amount);
    let found = between(0.6, 1);
    if (!found.length) found = between(0.3, 0.6);
    const next = found.length ? undefined : placed.find((p) => p.at > from + every.amount);
    if (next) found = placed.filter((p) => p.at >= next.at && p.at <= next.at + 0.1 * every.amount);
    // Nothing left, or the end is as close as the next one.
    if (!found.length || (next && total - next.at < 0.1 * every.amount)) break;

    const options = found.map((p) => p.stop).sort(byBest);
    const promoted = options.slice(1).find((s) => s.promoted);
    stretches.push({ options, promoted: options[0].promoted ? undefined : promoted, late: next != null });
    from = at(options[0].alongM);
  }
  return stretches;
}

export interface Gap {
  fromM: number;
  toM: number;
}

/** Parts of the route with nothing beside them. */
export function gapsIn(alongs: number[], lengthM: number): Gap[] {
  const marks = [0, ...[...alongs].sort((a, b) => a - b), lengthM];
  return marks.slice(1).flatMap((toM, i) => (toM - marks[i] >= GAP_M ? [{ fromM: marks[i], toM }] : []));
}

/** "52 miles". Whole miles, since a drive is long. */
export function miles(meters: number): string {
  const n = Math.round(meters / METERS_PER_MILE);
  return n < 1 ? 'under a mile' : n === 1 ? '1 mile' : `${n.toLocaleString('en-US')} miles`;
}

/** "2 h 15 min", to the nearest five minutes. */
export function driveTime(seconds: number): string {
  const minutes = Math.max(5, Math.round(seconds / 300) * 5);
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

// Maps apps ------------------------------------------------------------------

/** Google documents nine stops between the ends, and three in a phone's browser. Apple doesn't say. */
const MAPS_STOPS = 9;

export type MapsApp = 'apple' | 'google';

/** Links that open the trip in a maps app, in parts if it has too many stops. A null start is wherever the phone is. */
export function mapsLinks(app: MapsApp, start: LatLng | null, rest: LatLng[]): string[] {
  const spot = ({ lat, lng }: LatLng) => `${Number(lat.toFixed(5))},${Number(lng.toFixed(5))}`;
  const links: string[] = [];
  let from = start;
  for (let i = 0; i < rest.length; i += MAPS_STOPS + 1) {
    const part = rest.slice(i, i + MAPS_STOPS + 1).map(spot);
    const to = part.pop()!;
    const query =
      app === 'apple'
        ? [...(from ? [['source', spot(from)]] : []), ['destination', to], ...part.map((p) => ['waypoint', p]), ['mode', 'driving']]
        : [['api', '1'], ...(from ? [['origin', spot(from)]] : []), ['destination', to], ...(part.length ? [['waypoints', part.join('|')]] : []), ['travelmode', 'driving']];
    links.push(`${app === 'apple' ? 'https://maps.apple.com/directions' : 'https://www.google.com/maps/dir/'}?${query.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`);
    from = rest[Math.min(i + MAPS_STOPS, rest.length - 1)];
  }
  return links;
}

/** What a guide can hold. */
const GUIDE_STOPS = 50;

/** Chosen stops as a guide's, each once. `measured` adds how far in, which gives away the start. */
export function guideStops(stops: Stop[], measured: boolean): GuideStop[] {
  const seen = new Set<string>();
  return stops
    .filter(({ bathroom }) => !seen.has(bathroom.id) && !!seen.add(bathroom.id))
    .slice(0, GUIDE_STOPS)
    .map(({ bathroom, alongM }) => ({ bathroomId: bathroom.id, note: measured ? `${miles(alongM)} in` : undefined }));
}
