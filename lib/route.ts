import { distanceMeters, type LatLng } from './geo.ts';

// Where a drive goes, and the sums for finding things beside it.
//
// The route comes from OSRM, which needs no key. The address below is a shared demo server:
// fine for trying the app out, not for launch. Its rules ask for light use, a credit on screen
// and nothing sold on top, and it may refuse anyone at any time. Point EXPO_PUBLIC_ROUTE_URL
// at your own OSRM (or a paid one) before then.

const ROUTE_URL = process.env.EXPO_PUBLIC_ROUTE_URL?.trim().replace(/\/+$/, '') || 'https://router.project-osrm.org';
const TIMEOUT_MS = 12_000;
/** How many routes to remember, only while the app is open. */
const REMEMBER = 20;

export const METERS_PER_MILE = 1609.344;
/** The server turns down longer lines than this, with room for a road's bends. */
export const MAX_ROUTE_M = 4000 * METERS_PER_MILE;
/** The most points the server takes. */
export const MAX_POINTS = 400;
/** Close enough to the road to call it on the way. */
export const REACH_M = 3200;
/** A straight line can miss the real road by miles, so look wider. */
export const WIDE_REACH_M = 12_000;
/** Nothing for this long is worth saying. Matches route_stops. */
export const GAP_M = 64_000;
/** For guessing how long a drive takes when nothing better knows. About 55 mph. */
const GUESS_MPS = 24.6;
/** Thinning may move the line this far. */
const THIN_M = 100;
const MAX_LEG_M = 40_000;

export interface Leg {
  lengthM: number;
  durationS: number;
}

export interface Route {
  /** 'straight' is lines between the points, and 'demo' is made up. Neither follows roads. */
  source: 'osrm' | 'straight' | 'demo';
  line: LatLng[];
  /** One for each stretch between the points asked for. */
  legs: Leg[];
}

export type RouteProblem = 'date-line' | 'no-road' | 'too-long' | 'same-place';

export class RouteError extends Error {
  problem: RouteProblem;
  constructor(problem: RouteProblem) {
    super(problem);
    this.problem = problem;
  }
}

// Lines ----------------------------------------------------------------------

const METERS_PER_DEGREE = 111_195;
const shrinkAt = (lat: number) => Math.cos((lat * Math.PI) / 180);

/** The straight piece from a to b, in meters: how far up and across, and how long. */
function piece(a: LatLng, b: LatLng) {
  const shrink = shrinkAt((a.lat + b.lat) / 2);
  const up = (b.lat - a.lat) * METERS_PER_DEGREE;
  const across = (b.lng - a.lng) * METERS_PER_DEGREE * shrink;
  return { up, across, shrink, length: Math.hypot(up, across) };
}

/** The closest point to `p` on the straight piece from a to b: how far along it, 0 to 1, and how far off. */
function closest(p: LatLng, a: LatLng, b: LatLng) {
  const { up, across, shrink, length } = piece(a, b);
  const y = (p.lat - a.lat) * METERS_PER_DEGREE;
  const x = (p.lng - a.lng) * METERS_PER_DEGREE * shrink;
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, (y * up + x * across) / (length * length)));
  return { t, off: Math.hypot(y - t * up, x - t * across), length };
}

export const lineLength = (line: LatLng[]) => line.slice(1).reduce((sum, b, i) => sum + piece(line[i], b).length, 0);

/** A jump of more than half the world goes around the back, where flat sums stop working. */
export const crossesDateLine = (line: LatLng[]) => line.slice(1).some((b, i) => Math.abs(b.lng - line[i].lng) > 180);

export interface Beside {
  /** Meters from the start, along the line. */
  alongM: number;
  /** Meters from the line. */
  offM: number;
}

/**
 * Where a place sits beside a line, once for each time the line passes it: a drive there
 * and back goes by everything twice. Empty when it's never within reach.
 */
export function beside(line: LatLng[], place: LatLng, reachM: number): Beside[] {
  const passes: Beside[] = [];
  let start = 0;
  let last = -Infinity;
  line.slice(1).forEach((b, i) => {
    const { t, off, length } = closest(place, line[i], b);
    if (off <= reachM) {
      const hit = { alongM: start + t * length, offM: off };
      const before = passes[passes.length - 1];
      // Went out of reach and came back, not just around a bend.
      if (!before || hit.alongM - last > reachM * 4) passes.push(hit);
      else if (off < before.offM) passes[passes.length - 1] = hit;
      last = hit.alongM;
    }
    start += length;
  });
  return passes;
}

/** Leaves out points that hardly change the line (Douglas-Peucker). Keeps both ends. */
export function simplify(line: LatLng[], toleranceM: number): LatLng[] {
  const keep = new Set([0, line.length - 1]);
  const spans = [[0, line.length - 1]];
  while (spans.length) {
    const [from, to] = spans.pop()!;
    let [worst, at] = [toleranceM, -1];
    for (let i = from + 1; i < to; i++) {
      const { off } = closest(line[i], line[from], line[to]);
      if (off > worst) [worst, at] = [off, i];
    }
    if (at < 0) continue;
    keep.add(at);
    spans.push([from, at], [at, to]);
  }
  return line.filter((_, i) => keep.has(i));
}

/** Simplified as much as it takes to fit. */
export function fitPoints(line: LatLng[], max = MAX_POINTS): LatLng[] {
  let thin = line;
  for (let tolerance = THIN_M; thin.length > max || tolerance === THIN_M; tolerance *= 2) thin = simplify(thin, tolerance);
  return thin;
}

/** Points along the shortest way over the globe from a to b, close enough together to join with flat lines. */
export function straight(a: LatLng, b: LatLng): LatLng[] {
  const parts = Math.max(1, Math.ceil(distanceMeters(a, b) / MAX_LEG_M));
  const rad = Math.PI / 180;
  const at = ({ lat, lng }: LatLng) => [Math.cos(lat * rad) * Math.cos(lng * rad), Math.cos(lat * rad) * Math.sin(lng * rad), Math.sin(lat * rad)];
  const [from, to] = [at(a), at(b)];
  const angle = Math.acos(Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]));
  return Array.from({ length: parts + 1 }, (_, i) => {
    if (i === 0) return a;
    if (i === parts) return b;
    const [f, t] = [Math.sin((1 - i / parts) * angle), Math.sin((i / parts) * angle)];
    const [x, y, z] = from.map((v, k) => (v * f + to[k] * t) / Math.sin(angle));
    return { lat: Math.atan2(z, Math.hypot(x, y)) / rad, lng: Math.atan2(y, x) / rad };
  });
}

/** Google's polyline format, which OSRM answers in: about a sixth of the size of plain numbers. */
export function decodeLine(text: string): LatLng[] {
  const line: LatLng[] = [];
  let [i, lat, lng] = [0, 0, 0];
  const next = () => {
    let [value, shift, byte] = [0, 0, 0];
    do {
      byte = text.charCodeAt(i++) - 63;
      value |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (i < text.length) {
    lat += next();
    lng += next();
    line.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return line;
}

// Routes ---------------------------------------------------------------------

export const routeLength = (route: Route) => route.legs.reduce((sum, leg) => sum + leg.lengthM, 0);

/** Seconds of driving to get this far, taking each leg at its own average speed. */
export function timeAt(route: Route, alongM: number): number {
  let [seconds, left] = [0, alongM];
  for (const { lengthM, durationS } of route.legs) {
    if (left <= lengthM) return seconds + (lengthM ? (durationS * left) / lengthM : 0);
    seconds += durationS;
    left -= lengthM;
  }
  return seconds;
}

/** About half a mile. Enough to find the road, and it doesn't say which house. */
export const rounded = ({ lat, lng }: LatLng): LatLng => ({ lat: Number(lat.toFixed(2)), lng: Number(lng.toFixed(2)) });

const guessLeg = (lengthM: number): Leg => ({ lengthM, durationS: lengthM / GUESS_MPS });

/** Straight lines between the points, for when there's no route to be had. */
export function straightRoute(points: LatLng[]): Route {
  const legs = points.slice(1).map((b, i) => straight(points[i], b));
  return { source: 'straight', line: [points[0], ...legs.flatMap((leg) => leg.slice(1))], legs: legs.map((leg) => guessLeg(lineLength(leg))) };
}

/** The demo's route: bends a little so it looks like a road, and never asks anyone. */
export function demoRoute(points: LatLng[]): Route {
  const legs = points.slice(1).map((b, i) => {
    const a = points[i];
    const { up, across, shrink, length } = piece(a, b);
    const steps = 48;
    return Array.from({ length: steps + 1 }, (_, n) => {
      const t = n / steps;
      // Sideways, by up to 1% of the way. Nothing at either end.
      const bend = 0.01 * Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 6);
      return length === 0 ? a : { lat: a.lat + (b.lat - a.lat) * t + (across * bend) / METERS_PER_DEGREE, lng: a.lng + (b.lng - a.lng) * t - (up * bend) / METERS_PER_DEGREE / shrink };
    });
  });
  return { source: 'demo', line: [points[0], ...legs.flatMap((leg) => leg.slice(1))], legs: legs.map((leg) => guessLeg(lineLength(leg))) };
}

/** Further than this from any road and the point isn't somewhere you can drive. */
const FAR_FROM_ROAD_M = 25_000;

interface OsrmAnswer {
  code?: string;
  routes?: { geometry: string; legs: { distance: number; duration: number }[] }[];
  waypoints?: { distance?: number }[];
}

async function askOsrm(points: LatLng[]): Promise<Route> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const path = points.map((p) => `${p.lng},${p.lat}`).join(';');
    const res = await fetch(`${ROUTE_URL}/route/v1/driving/${path}?overview=full&geometries=polyline`, { signal: controller.signal });
    // It answers 400 with a code when there's no way to drive there.
    const answer = (await res.json()) as OsrmAnswer;
    if (answer.code === 'NoRoute' || answer.code === 'NoSegment' || answer.waypoints?.some((w) => (w.distance ?? 0) > FAR_FROM_ROAD_M)) {
      throw new RouteError('no-road');
    }
    const route = answer.routes?.[0];
    if (!res.ok || answer.code !== 'Ok' || !route) throw new Error(`Routes ${res.status}`);
    const line = decodeLine(route.geometry);
    if (line.length < 2) throw new Error('Empty route');
    return { source: 'osrm', line: fitPoints(line), legs: route.legs.map((leg) => ({ lengthM: leg.distance, durationS: leg.duration })) };
  } finally {
    clearTimeout(timeout);
  }
}

const remembered = new Map<string, Promise<Route>>();

/**
 * The drive through these points. Only their rounded positions are sent, and only once for
 * the same trip. When the service can't be reached it's straight lines instead: check `source`.
 */
export async function findRoute(points: LatLng[], demo = false): Promise<Route> {
  const stops = points.map(rounded);
  if (stops.some((p, i) => i > 0 && p.lat === stops[i - 1].lat && p.lng === stops[i - 1].lng)) throw new RouteError('same-place');
  if (crossesDateLine(stops)) throw new RouteError('date-line');
  if (stops.slice(1).reduce((sum, p, i) => sum + distanceMeters(stops[i], p), 0) > MAX_ROUTE_M) throw new RouteError('too-long');
  if (demo) return demoRoute(stops);

  const key = stops.map((p) => `${p.lat},${p.lng}`).join(';');
  let asked = remembered.get(key);
  if (!asked) {
    asked = askOsrm(stops);
    remembered.set(key, asked);
    if (remembered.size > REMEMBER) remembered.delete(remembered.keys().next().value!);
  }
  let route: Route;
  try {
    route = await asked;
  } catch (error) {
    if (error instanceof RouteError) throw error;
    // Worth asking again next time.
    remembered.delete(key);
    return straightRoute(stops);
  }
  if (crossesDateLine(route.line)) throw new RouteError('date-line');
  if (routeLength(route) > MAX_ROUTE_M) throw new RouteError('too-long');
  return route;
}
