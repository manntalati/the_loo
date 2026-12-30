import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { distanceMeters } from './geo.ts';
import { beside, crossesDateLine, decodeLine, demoRoute, findRoute, fitPoints, lineLength, MAX_POINTS, RouteError, routeLength, simplify, straight, straightRoute, timeAt } from './route.ts';

const near = (actual: number, expected: number, within: number) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not within ${within} of ${expected}`);
const CHAMPAIGN = { lat: 40.12, lng: -88.24 };
const CHICAGO = { lat: 41.85, lng: -87.65 };
/** A corner: a degree north, then a degree east. */
const CORNER = [{ lat: 40, lng: -88 }, { lat: 41, lng: -88 }, { lat: 41, lng: -87 }];

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
/** Stands in for OSRM, and remembers what it was asked. */
function osrm(answer: unknown, status = 200) {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(String(url));
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer), { status });
  }) as typeof fetch;
  return asked;
}
// From Google's description of the format.
const ENCODED = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
const answer = { code: 'Ok', routes: [{ geometry: ENCODED, legs: [{ distance: 800_000, duration: 28_800 }] }], waypoints: [{ distance: 5 }, { distance: 9 }] };

test('says how far along a line a place is, and how far off it', () => {
  const [hit, ...more] = beside(CORNER, { lat: 40.5, lng: -87.99 }, 3000);
  assert.equal(more.length, 0);
  near(hit.alongM, 55_600, 100);
  near(hit.offM, distanceMeters({ lat: 40.5, lng: -87.99 }, { lat: 40.5, lng: -88 }), 5);

  const east = beside(CORNER, { lat: 41.01, lng: -87.5 }, 3000)[0];
  near(east.alongM, 111_195 + 111_195 * 0.5 * Math.cos((41 * Math.PI) / 180), 200);
  near(east.offM, 1112, 5);
  assert.deepEqual(beside(CORNER, { lat: 40.5, lng: -87 }, 3000), []);
});

test('places past either end are measured to the end', () => {
  const [before] = beside(CORNER, { lat: 39.99, lng: -88 }, 3000);
  assert.equal(before.alongM, 0);
  near(before.offM, 1112, 5);
  near(beside(CORNER, { lat: 41, lng: -86.99 }, 3000)[0].alongM, lineLength(CORNER), 1);
});

test('a drive there and back passes a place twice, and a bend only once', () => {
  const back = [...CORNER, ...CORNER.slice(0, -1).reverse()];
  const hits = beside(back, { lat: 40.5, lng: -88.01 }, 3000);
  assert.equal(hits.length, 2);
  near(hits[0].alongM + hits[1].alongM, lineLength(back), 1);
  assert.equal(beside(CORNER, { lat: 40.995, lng: -87.99 }, 3000).length, 1);
});

test('thinning a line keeps its ends and its shape', () => {
  const wiggly = Array.from({ length: 5000 }, (_, i) => ({ lat: 40 + i / 1000, lng: -88 + Math.sin(i / 200) * 0.3 }));
  const thin = simplify(wiggly, 100);
  assert.ok(thin.length < 500);
  assert.deepEqual([thin[0], thin[thin.length - 1]], [wiggly[0], wiggly[4999]]);
  for (const p of wiggly.filter((_, i) => i % 50 === 0)) assert.equal(beside(thin, p, 110).length > 0, true);
  assert.deepEqual(simplify([CORNER[0], { lat: 40.5, lng: -88 }, CORNER[1]], 100), [CORNER[0], CORNER[1]]);

  const jagged = Array.from({ length: 5000 }, (_, i) => ({ lat: 40 + i / 500, lng: -88 + (i % 2) * 0.05 }));
  assert.ok(fitPoints(jagged).length <= MAX_POINTS);
});

test('a straight route follows the globe, in short enough pieces', () => {
  const line = straight({ lat: 40.7, lng: -74 }, { lat: 34.05, lng: -118.24 });
  near(lineLength(line), distanceMeters(line[0], line[line.length - 1]), 1000);
  line.slice(1).forEach((p, i) => assert.ok(distanceMeters(line[i], p) < 45_000));
  // The shortest way bows north of a flat line.
  assert.ok(line[Math.floor(line.length / 2)].lat > 38.5);

  const route = straightRoute([CHAMPAIGN, CHICAGO, CHAMPAIGN]);
  assert.equal(route.source, 'straight');
  assert.equal(route.legs.length, 2);
  near(routeLength(route), lineLength(route.line), 1);
});

test("the demo's route starts and ends where it should", () => {
  const { line, legs, source } = demoRoute([CHAMPAIGN, CHICAGO]);
  assert.equal(source, 'demo');
  near(distanceMeters(line[0], CHAMPAIGN) + distanceMeters(line[line.length - 1], CHICAGO), 0, 1);
  near(legs[0].lengthM / 1609, 124, 3);
});

test('time goes by at the speed of each leg', () => {
  const route = { source: 'osrm' as const, line: [], legs: [{ lengthM: 1000, durationS: 100 }, { lengthM: 1000, durationS: 50 }] };
  assert.deepEqual([0, 500, 1000, 1500, 2000, 9999].map((m) => timeAt(route, m)), [0, 50, 100, 125, 150, 150]);
});

test("reads OSRM's packed lines", () => {
  assert.deepEqual(decodeLine(ENCODED), [{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }, { lat: 43.252, lng: -126.453 }]);
});

test('sends only rounded places, and asks once for the same trip', async () => {
  const asked = osrm(answer);
  const route = await findRoute([{ lat: 38.501234, lng: -120.204321 }, { lat: 43.252, lng: -126.453 }]);
  assert.deepEqual([route.source, route.legs[0].lengthM], ['osrm', 800_000]);
  assert.match(asked[0], /\/driving\/-120\.2,38\.5;-126\.45,43\.25\?/);
  await findRoute([{ lat: 38.5049, lng: -120.2 }, { lat: 43.252, lng: -126.453 }]);
  assert.equal(asked.length, 1);
});

test('falls back to straight lines when nobody answers, and asks again next time', async () => {
  const trip = [CHAMPAIGN, { lat: 41.5, lng: -90.5 }];
  assert.equal((osrm(new Error('offline')), await findRoute(trip)).source, 'straight');
  assert.equal((osrm({ message: 'Too many requests' }, 429), await findRoute(trip)).source, 'straight');
  assert.equal((osrm(answer), await findRoute(trip)).source, 'osrm');
});

test('the demo never asks anyone', async () => {
  const asked = osrm(answer);
  assert.equal((await findRoute([CHAMPAIGN, CHICAGO], true)).source, 'demo');
  assert.equal(asked.length, 0);
});

test('refuses trips it cannot plan', async () => {
  const refuses = (points: { lat: number; lng: number }[], problem: string) =>
    assert.rejects(findRoute(points), (e: unknown) => e instanceof RouteError && e.problem === problem);
  const asked = osrm(answer);
  assert.equal(crossesDateLine([{ lat: -17, lng: 178 }, { lat: -14, lng: -172 }]), true);
  assert.equal(crossesDateLine(CORNER), false);
  await refuses([{ lat: -17, lng: 178 }, { lat: -14, lng: -172 }], 'date-line');
  await refuses([CHICAGO, { lat: 41.851, lng: -87.651 }], 'same-place');
  await refuses([{ lat: 40, lng: -120 }, { lat: 40, lng: 30 }], 'too-long');
  assert.equal(asked.length, 0);
  osrm({ code: 'NoRoute' }, 400);
  await refuses([{ lat: 34, lng: -118 }, { lat: 21, lng: -157 }], 'no-road');
  // It snaps to the nearest road, however far that is.
  osrm({ ...answer, waypoints: [{ distance: 5 }, { distance: 400_000 }] });
  await refuses([{ lat: 34, lng: -118 }, { lat: 25, lng: -140 }], 'no-road');
});
