import zones from '../constants/zones.json' with { type: 'json' };
import { distanceMeters, type LatLng } from './geo.ts';
import type { Clock } from './hours';

// What time it is at a place. The phone's own clock is right for what's around it, but
// people also look at cities they aren't in. constants/zones.json lists every city we
// have, its time zone, and how far around it that zone is certain (up to 60 km). Outside
// those circles the phone's clock counts if the phone is close. Otherwise the answer is
// null, and nobody is told what's open.

/** Further from the phone than this, its clock says nothing about a place. */
const NEAR_PHONE_M = 40_000;
/** With a border between time zones around, only right beside it. */
const NEAR_PHONE_AT_BORDER_M = 3_000;
const MAX_REACH_M = 60_000;

const spots = Object.entries(zones as unknown as Record<string, [number, number, number][]>).flatMap(([zone, list]) =>
  list.map(([lat, lng, km]) => ({ zone, lat, lng, reach: km * 1000 })),
);

interface Surroundings {
  /** The time zone, if a city we know settles it. */
  zone: string | null;
  /** Too close to another time zone to say. */
  border: boolean;
}

export function surroundings(spot: LatLng): Surroundings {
  let best: { zone: string; m: number } | null = null;
  let border = false;
  for (const city of spots) {
    if (Math.abs(city.lat - spot.lat) > 0.6) continue;
    const m = distanceMeters(city, spot);
    if (m > MAX_REACH_M) continue;
    if (m > city.reach) border = true;
    else if (!best || m < best.m) best = { zone: city.zone, m };
  }
  return { zone: best?.zone ?? null, border: border && !best };
}

const formats = new Map<string, Intl.DateTimeFormat | null>();

/** Every place in a list asks for the same few zones at the same moment. */
const latest = new Map<string, { at: number; clock: Clock | null }>();
function clockIn(zone: string, at: Date): Clock | null {
  const before = latest.get(zone);
  if (before?.at === at.getTime()) return before.clock;
  const clock = readClock(zone, at);
  latest.set(zone, { at: at.getTime(), clock });
  return clock;
}

function readClock(zone: string, at: Date): Clock | null {
  let format = formats.get(zone);
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch {
      format = null; // This phone doesn't know the zone.
    }
    formats.set(zone, format);
  }
  if (!format) return null;
  const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday);
  const minutes = (Number(parts.hour) % 24) * 60 + Number(parts.minute);
  return weekday < 0 || Number.isNaN(minutes) ? null : { weekday, minutes };
}

let checked: boolean | undefined;
/** Some JavaScript engines take a time zone and ignore it. Better to know than to be hours off. */
function zonesWork(): boolean {
  if (checked === undefined) {
    const noon = new Date('2026-01-15T12:00:00Z');
    try {
      checked = clockIn('America/New_York', noon)?.minutes === 7 * 60 && clockIn('Asia/Tokyo', noon)?.minutes === 21 * 60;
    } catch {
      checked = false;
    }
  }
  return checked;
}

const known = new Map<string, Surroundings>();

/** The time and day at a place, or null when we can't be sure of it. */
export function clockAt(place: LatLng, at: Date, phone: LatLng | null): Clock | null {
  const cell = `${place.lat.toFixed(2)},${place.lng.toFixed(2)}`;
  let around = known.get(cell);
  if (!around) known.set(cell, (around = surroundings(place)));
  const clock = around.zone && zonesWork() ? clockIn(around.zone, at) : null;
  if (clock) return clock;
  if (!phone || distanceMeters(phone, place) > (around.border ? NEAR_PHONE_AT_BORDER_M : NEAR_PHONE_M)) return null;
  return { weekday: (at.getDay() + 6) % 7, minutes: at.getHours() * 60 + at.getMinutes() };
}
