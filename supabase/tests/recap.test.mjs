// The server and lib/recap.ts have to agree, and nobody gets anyone else's year.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { recapFrom, recapOf, streakOf } from '../../lib/recap.ts';
import { admin, guest, member, must, refused, run } from './helpers.mjs';

const CITIES = ['Champaign', 'Chicago', 'New York', 'Ōtsu', 'avon', 'Aurora', 'Zion', 'Peoria'];
const TYPES = ['cafe', 'library', 'gas', 'cafe', 'hotel', 'library', 'bar', 'park'];

// The same numbers every run, so a failure can be looked into.
let seed = 7;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;

let ana, ben, places;
before(async () => {
  [ana, ben] = await Promise.all(['recapana', 'recapben'].map(member));
  places = CITIES.map((city, i) => ({ id: randomUUID(), venue: `Place ${i} ${run}`, city, place_type: TYPES[i] }));
  must(await ana.api.from('bathrooms').insert(places.map((p) => ({ ...p, name: 'Main', lat: 40.1, lng: -88.2, created_by: ana.id }))));
});

const DAY = 86_400_000;
const dates = (from, to) => Array.from({ length: (Date.parse(to) - Date.parse(from)) / DAY + 1 }, (_, i) => new Date(Date.parse(from) + i * DAY).toISOString().slice(0, 10));
const row = (who, place, day, score, more = {}) => ({ id: randomUUID(), user_id: who.id, bathroom_id: place.id, day, score, only_me: false, ...more });

/** Puts exactly these visits in someone's name, and what others made of each place. */
async function give(who, rows) {
  must(await admin.from('ratings').delete().eq('user_id', who.id));
  must(await admin.from('visits').delete().eq('user_id', who.id));
  if (rows.length) must(await admin.from('visits').insert(rows));
  // Their own score is in a place's totals too, and the server takes it back out.
  const own = new Map(must(await admin.from('ratings').select('bathroom_id, score').eq('user_id', who.id).eq('only_me', false)).map((r) => [r.bathroom_id, r.score]));
  for (const [i, p] of places.entries()) {
    const mine = own.has(p.id) ? 1 : 0;
    must(await admin.from('bathrooms').update({ raters: (i % 3) + mine, score_sum: (i % 3) * 5.5 + (own.get(p.id) ?? 0) }).eq('id', p.id));
  }
}

async function here(who, year) {
  const rows = must(await who.api.from('visits').select('*').eq('user_id', who.id));
  const visits = rows.map((r) => ({
    id: r.id, bathroomId: r.bathroom_id, day: r.day, createdAt: r.created_at, score: r.score, onlyMe: r.only_me,
    clean: r.clean ?? undefined, supplies: r.supplies ?? undefined, smell: r.smell ?? undefined, privacy: r.privacy ?? undefined,
  }));
  const byId = new Map(places.map((p, i) => [p.id, { ...p, type: p.place_type, others: { count: i % 3, sum: (i % 3) * 5.5 } }]));
  return { visits, recap: recapOf(year, visits, (id) => byId.get(id), (id) => byId.get(id)?.others) };
}
const there = async (who, year) => recapFrom(must(await who.api.rpc('recap', { p_year: year })));

test('SQL and TypeScript make the same year of the same visits', async () => {
  const tap = () => (random(4) ? 1 + random(5) : null);
  for (const [count, days] of [[70, dates('2025-06-01', '2026-12-31')], [12, dates('2025-12-20', '2026-02-01')], [5, dates('2026-01-01', '2026-12-31')]]) {
    const taken = new Set();
    const rows = [];
    while (rows.length < count) {
      const place = places[random(places.length)];
      const day = days[random(days.length)];
      if (taken.has(place.id + day)) continue;
      taken.add(place.id + day);
      // Few different scores, so there are ties to break.
      rows.push(row(ana, place, day, random(4) ? random(21) / 2 : random(101) / 10, {
        clean: tap(), supplies: tap(), smell: tap(), privacy: tap(), only_me: random(4) === 0,
      }));
    }
    await give(ana, rows);
    for (const year of [2024, 2025, 2026]) {
      assert.deepEqual(await there(ana, year), (await here(ana, year)).recap, `${count} visits, ${year}`);
    }
    const today = new Date().toISOString().slice(0, 10);
    assert.deepEqual(must(await ana.api.rpc('my_streak', { p_today: today })), streakOf(rows.map((r) => r.day), today));
  }
});

test('years with nobody else, one visit or none', async () => {
  await give(ana, []);
  assert.deepEqual(await there(ana, 2026), (await here(ana, 2026)).recap);
  assert.equal((await there(ana, 2026)).visits, 0);
  assert.deepEqual(must(await ana.api.rpc('my_streak')), { current: 0, longest: 0, years: [] });

  await give(ana, [row(ana, places[0], '2026-03-01', 7.5)]);
  const one = await there(ana, 2026);
  assert.deepEqual(one, (await here(ana, 2026)).recap);
  assert.deepEqual([one.visits, one.best.venue, one.change, one.taste, one.taps, one.open], [1, places[0].venue, null, null, {}, null]);
});

test('the visit date counts, not when it was written down', async () => {
  await give(ana, [row(ana, places[0], '2025-12-31', 7, { created_at: '2026-01-01T03:00:00Z' })]);
  assert.equal((await there(ana, 2025)).visits, 1);
  assert.equal((await there(ana, 2026)).visits, 0);
});

test('a streak runs through this week and last', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const ago = (n) => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10);
  for (const back of [[0, 7, 14, 28], [7, 14], [14, 21, 28], [0]]) {
    await give(ana, back.map((n) => row(ana, places[0], ago(n), 7)));
    assert.deepEqual(must(await ana.api.rpc('my_streak', { p_today: today })), streakOf(back.map(ago), today), String(back));
  }
  // A phone can't bring back a lost streak by claiming it's still last month.
  await give(ana, [21, 28].map((n) => row(ana, places[0], ago(n), 7)));
  assert.equal(must(await ana.api.rpc('my_streak', { p_today: ago(21) })).current, 0);
});

test('what can be shared leaves out private visits entirely', async () => {
  await give(ana, [row(ana, places[0], '2026-03-01', 7), row(ana, places[1], '2026-03-08', 9.9, { only_me: true }), row(ana, places[1], '2026-03-15', 9.8, { only_me: true })]);
  const answer = must(await ana.api.rpc('recap', { p_year: 2026 }));
  assert.deepEqual([answer.visits, answer.best.venue, answer.best.only_me, answer.streak], [3, places[1].venue, true, 3]);
  assert.deepEqual([answer.open.visits, answer.open.places, answer.open.best.venue, answer.open.streak], [1, 1, places[0].venue, 1]);
  assert.ok(!JSON.stringify(answer.open).includes(places[1].venue));
});

test('nobody can look at another year than their own', async () => {
  await give(ana, [row(ana, places[0], '2026-03-01', 7)]);
  assert.equal((await there(ben, 2026)).visits, 0);
  assert.deepEqual(must(await ben.api.rpc('my_streak')).years, []);
  assert.ok(refused(await guest.rpc('recap', { p_year: 2026 }), 'a guest asking for a year'));
  assert.ok(refused(await guest.rpc('my_streak'), 'a guest asking for a streak'));
  for (const who of [ben.api, guest]) {
    assert.ok(refused(await who.rpc('recap', { p_year: 2026, p_user: ana.id }), 'naming someone else'));
    assert.ok(refused(await who.rpc('recap_of', { p_year: 2026, p_open: false }), 'calling a private function'));
  }
  assert.ok(refused(await ana.api.rpc('recap', { p_year: 99999 }), 'a silly year'));
  assert.ok(refused(await ana.api.rpc('recap', { p_year: null }), 'no year'));
});
