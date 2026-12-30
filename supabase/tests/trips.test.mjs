// Bathrooms along a route. See server.test.mjs for how to run these.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { beside, lineLength } from '../../lib/route.ts';
import { admin, guest, member, must, refused, run } from './helpers.mjs';

// Somewhere in the South Pacific, so nothing else is around, not even the last run.
const LAT = -50 + Math.random() * 20;
const LNG = -150 + Math.random() * 60;
const LINE = [{ lat: LAT, lng: LNG }, { lat: LAT + 1, lng: LNG }, { lat: LAT + 1, lng: LNG + 1.5 }];
const along = (who, line, extra = {}) => who.rpc('route_stops', { p_lats: line.map((p) => p.lat), p_lngs: line.map((p) => p.lng), ...extra });
const place = (name, lat, lng, some = {}) => ({ id: randomUUID(), name: `${name} ${run}`, search: name, kind: 'gas', access: 'customers', street: '1 Road', city: 'Trip', lat, lng, ...some });
const bathroom = (venue, lat, lng, some = {}) => ({ id: randomUUID(), venue: `${venue} ${run}`, name: 'Main', place_type: 'cafe', city: 'Trip', lat, lng, unconfirmed: false, ...some });

let ana, listed, used;
before(async () => {
  ana = await member('ana');
  listed = {
    near: place('near', LAT + 0.2, LNG + 0.01),
    end: place('end', LAT + 1.005, LNG + 1.4, { kind: 'reststop' }),
    far: place('far', LAT + 0.2, LNG + 0.1),
    church: place('church', LAT + 0.2, LNG, { kind: 'worship' }),
  };
  used = {
    good: bathroom('good', LAT + 0.21, LNG - 0.005),
    paid: bathroom('paid', LAT + 0.22, LNG + 0.005, { unconfirmed: true }),
  };
  must(await admin.from('places').insert(Object.values(listed)));
  must(await ana.api.from('bathrooms').insert(Object.values(used).map((b) => ({ ...b, created_by: ana.id }))));
  must(await ana.api.rpc('rank_bathroom', {
    p_id: randomUUID(), p_bathroom_id: used.good.id, p_bucket: 'liked', p_index: 0,
    p_amenities: [], p_conditions: [], p_caption: null, p_photo_path: null, p_with_user_ids: [],
  }));
});
after(async () => {
  must(await admin.from('places').delete().in('id', Object.values(listed).map((p) => p.id)));
});

test('finds what is beside a route, in order, with the distances the app works out', async () => {
  const row = must(await along(guest, LINE));
  assert.deepEqual(row.stops.map((s) => s.id), [listed.near.id, used.good.id, used.paid.id, listed.end.id]);
  assert.deepEqual(row.places.map((p) => p.id).sort(), [listed.near.id, listed.end.id].sort());
  assert.deepEqual(row.bathrooms.map((b) => b.id).sort(), [used.good.id, used.paid.id].sort());
  const all = Object.fromEntries([...Object.values(listed), ...Object.values(used)].map((p) => [p.id, p]));
  for (const { id, along: at, off } of row.stops) {
    const [mine] = beside(LINE, all[id], 3200);
    assert.ok(Math.abs(mine.alongM - at) < 20 && Math.abs(mine.offM - off) < 20, `${all[id].name ?? all[id].venue}: ${JSON.stringify([mine, at, off])}`);
  }
  assert.ok(Math.abs(row.length - lineLength(LINE)) < 2);
});

test('says where there is nothing for 40 miles', async () => {
  const { stops, gaps, length } = must(await along(guest, LINE));
  assert.deepEqual(gaps, [{ from: stops[2].along, to: stops[3].along }]);
  const empty = must(await along(guest, [{ lat: LAT - 3, lng: LNG }, { lat: LAT - 2, lng: LNG }]));
  assert.deepEqual([empty.stops, empty.bathrooms, empty.places, empty.gaps], [[], [], [], [{ from: 0, to: empty.length }]]);
  assert.ok(length > 0);
});

test('there and back lists a place each way', async () => {
  const { stops } = must(await along(guest, [LINE[0], LINE[1], LINE[0]]));
  assert.equal(stops.filter((s) => s.id === listed.near.id).length, 2);
});

test('looks as far as asked, within reason', async () => {
  const ids = async (p_reach) => must(await along(guest, LINE, { p_reach })).stops.map((s) => s.id);
  assert.ok(!(await ids(500)).includes(listed.near.id));
  assert.ok((await ids(16000)).includes(listed.far.id));
  assert.deepEqual(await ids(9_000_000), await ids(16000));
});

test('a place someone has used is not listed twice, and scores come with it', async () => {
  must(await ana.api.from('bathrooms').insert({ ...bathroom('near', listed.near.lat, listed.near.lng), id: listed.near.id, created_by: ana.id, unconfirmed: true }));
  const row = must(await along(guest, LINE));
  assert.equal(row.stops.filter((s) => s.id === listed.near.id).length, 1);
  assert.ok(!row.places.some((p) => p.id === listed.near.id));
  assert.deepEqual(row.bathrooms.filter((b) => b.id === used.good.id).map((b) => [b.raters, Number(b.score_sum) > 0]), [[1, true]]);
  // The app adds my own score itself.
  assert.equal(must(await along(ana.api, LINE)).bathrooms.find((b) => b.id === used.good.id).raters, 0);
});

test('says nothing about people to someone signed out', async () => {
  const text = JSON.stringify(must(await along(guest, LINE)));
  assert.ok(!text.includes(ana.id));
  assert.ok(!text.includes('friends'));
});

test('a paid place gets shown without moving anyone', async () => {
  const crowd = Array.from({ length: 6 }, (_, i) => bathroom(`crowd ${i}`, LAT + 0.221, LNG + i / 10000));
  must(await ana.api.from('bathrooms').insert(crowd.map((b) => ({ ...b, created_by: ana.id }))));
  const before = must(await along(guest, LINE)).stops.map((s) => s.id);
  assert.ok(!before.includes(used.paid.id));
  must(await admin.from('promotions').insert({
    id: randomUUID(), bathroom_id: used.paid.id, headline: 'Hi', offer: 'Free', created_by: ana.id, ends_at: new Date(Date.now() + 86_400_000).toISOString(),
  }));
  const after = must(await along(guest, LINE));
  assert.deepEqual(after.stops.map((s) => s.id).filter((id) => id !== used.paid.id), before);
  assert.equal(after.bathrooms.find((b) => b.id === used.paid.id).promotion.offer, 'Free');
});

test('turns down anything that is not a route it can handle', async () => {
  const no = (args, what) => guest.rpc('route_stops', args).then((r) => assert.ok(refused(r, what), `${what} should fail`));
  await no({ p_lats: [40], p_lngs: [-88] }, 'one point');
  await no({ p_lats: [], p_lngs: [] }, 'no points');
  await no({ p_lats: null, p_lngs: null }, 'nothing');
  await no({ p_lats: [40, 41], p_lngs: [-88] }, 'uneven lists');
  await no({ p_lats: [40, null], p_lngs: [-88, -88] }, 'a missing number');
  await no({ p_lats: [40, 'NaN'], p_lngs: [-88, -88] }, 'not a number');
  await no({ p_lats: [40, 91], p_lngs: [-88, -88] }, 'off the globe');
  await no({ p_lats: [40, 41], p_lngs: [-88, 'Infinity'] }, 'infinity');
  await no({ p_lats: Array.from({ length: 401 }, () => 40), p_lngs: Array.from({ length: 401 }, (_, i) => i / 1000) }, 'too many points');
  await no({ p_lats: [0, 0], p_lngs: [-100, 0] }, 'too long');
  await no({ p_lats: [-17, -14], p_lngs: [178, -172] }, 'the date line');
  // The same spot over and over is short, not broken.
  assert.deepEqual(must(await along(guest, [LINE[0], LINE[0]])).stops, []);
});
