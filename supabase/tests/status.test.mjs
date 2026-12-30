// Live status. The rule being tested is at the top of 20261231000300_live_status.sql.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { LIFE_MIN, STATUS_KINDS } from '../../lib/status.ts';
import { admin, guest, member, must, refused, run } from './helpers.mjs';

let ana, ben, cat, dee;
before(async () => {
  [ana, ben, cat, dee] = await Promise.all(['sana', 'sben', 'scat', 'sdee'].map(member));
});

const place = async (extra = {}) => {
  const id = randomUUID();
  must(await ana.api.from('bathrooms').insert({
    id, venue: `Status ${run}`, name: 'Main', place_type: 'cafe', city: 'Champaign', lat: 40.1, lng: -88.2, created_by: ana.id, ...extra,
  }));
  return id;
};
const say = (who, id, kind, still = true) => who.api.rpc('set_status', { p_bathroom_id: id, p_kind: kind, p_still: still });
const see = async (who, ...ids) => must(await (who.api ?? who).rpc('status_for', { p_ids: ids }));
/** Pretends someone said it a while ago. */
const age = async (who, id, minutes) =>
  must(await admin.from('status_votes').update({ at: new Date(Date.now() - minutes * 60_000).toISOString() }).match({ user_id: who.id, bathroom_id: id }));

test('one tap shows a warning to everyone, and nobody learns whose it is', async () => {
  const id = await place();
  must(await say(ana, id, 'closed'));
  const [mine] = await see(ana, id);
  assert.deepEqual(mine, { bathroom_id: id, kind: 'closed', people: 1, mine: true, doubted: false, settles: true, minutes_ago: 0, minutes_left: 720 });
  for (const who of [ben, guest]) {
    const [theirs, ...rest] = await see(who, id);
    assert.equal(rest.length, 0);
    assert.deepEqual(theirs, { ...mine, mine: null, settles: false });
    assert.ok(!JSON.stringify(theirs).includes(ana.id));
  }
  for (const who of [ben.api, ana.api, guest]) refused(await who.from('status_votes').select('*'), 'reading who said what');
  refused(await ben.api.from('status_votes').insert({ bathroom_id: id, kind: 'line', user_id: ana.id, still: true }), 'a forged report');
  refused(await ben.api.from('status_votes').delete().eq('bathroom_id', id).select(), 'deleting a report');
});

test('guests can see but not say, and nonsense is refused', async () => {
  const id = await place();
  assert.equal(refused(await say({ api: guest }, id, 'closed'), 'a guest report').code, '42501');
  assert.ok(refused(await say(ana, id, 'haunted'), 'an unknown kind'));
  assert.equal(refused(await say(ana, randomUUID(), 'closed'), 'a place that does not exist').code, 'P0002');
  assert.deepEqual(await see(guest, id), []);
  refused(await ana.api.rpc('status_life', { p_kind: 'line' }), 'a private helper');
});

test('each kind fades by itself, and the phone knows the same times', async () => {
  const id = await place();
  for (const kind of STATUS_KINDS) must(await say(ana, id, kind));
  const shown = await see(guest, id);
  assert.deepEqual(Object.fromEntries(shown.map((s) => [s.kind, s.minutes_left])), LIFE_MIN);
  await age(ana, id, 46);
  assert.deepEqual((await see(guest, id)).map((s) => s.kind).sort(), ['broken', 'closed', 'paper']);
  await age(ana, id, 181);
  assert.deepEqual((await see(guest, id)).map((s) => s.kind).sort(), ['broken', 'closed']);
  await age(ana, id, 721);
  assert.deepEqual(await see(guest, id), []);
});

test('confirming starts the time again', async () => {
  const id = await place();
  must(await say(ana, id, 'line'));
  await age(ana, id, 40);
  assert.equal((await see(guest, id))[0].minutes_left, 5);
  const [after] = must(await say(ben, id, 'line'));
  assert.deepEqual([after.people, after.minutes_ago, after.minutes_left, after.mine], [2, 0, 45, true]);
});

test('one person clears their own at once', async () => {
  const id = await place();
  must(await say(ana, id, 'paper'));
  assert.deepEqual(must(await say(ana, id, 'paper', false)), []);
  assert.deepEqual(await see(guest, id), []);
  assert.equal(must(await say(ana, id, 'paper')).length, 1, 'and can say so again');
});

test("one person can only hurry someone else's along. Two clear it", async () => {
  const id = await place();
  must(await say(ana, id, 'closed'));
  await age(ana, id, 60);
  assert.equal((await see(ben, id))[0].settles, false);
  const [doubted] = must(await say(ben, id, 'closed', false));
  assert.deepEqual([doubted.doubted, doubted.mine, doubted.minutes_left], [true, false, 180]);
  must(await say(ben, id, 'closed', false));
  assert.equal((await see(guest, id)).length, 1, 'saying it twice is still one person');
  assert.equal((await see(cat, id))[0].settles, true);
  assert.deepEqual(must(await say(cat, id, 'closed', false)), []);

  assert.equal(refused(await say(ana, id, 'closed'), 'putting back what two people cleared').code, 'PT409');
  assert.deepEqual(await see(guest, id), []);
  const [fresh] = must(await say(dee, id, 'closed'));
  assert.deepEqual([fresh.people, fresh.doubted], [1, false], 'someone new starts a new one');
});

test("saying it again doesn't undo other people's doubts", async () => {
  const id = await place();
  must(await say(ana, id, 'broken'));
  must(await say(ben, id, 'broken', false));
  assert.equal(must(await say(ana, id, 'broken'))[0].minutes_left, 720);
  assert.equal((await see(cat, id))[0].settles, true);
  assert.deepEqual(must(await say(cat, id, 'broken', false)), []);
});

test("taking back mine leaves a warning others agree with", async () => {
  const id = await place();
  must(await say(ana, id, 'line'));
  must(await say(ben, id, 'line'));
  const [left] = must(await say(ana, id, 'line', false));
  assert.deepEqual([left.people, left.doubted], [1, true]);
});

test('a doubted warning fades on its own', async () => {
  const id = await place();
  must(await say(ana, id, 'closed'));
  must(await say(ben, id, 'closed', false));
  await age(ana, id, 300);
  await age(ben, id, 181);
  assert.deepEqual(await see(guest, id), []);
  assert.equal(must(await say(ana, id, 'closed')).length, 1, 'and the same person can report it again later');
});

test("saying it's fine when nothing is wrong does nothing", async () => {
  const id = await place();
  assert.deepEqual(must(await say(ana, id, 'line', false)), []);
  assert.equal(must(await admin.from('status_votes').select('kind').eq('bathroom_id', id)).length, 0);
});

test('one call covers a whole screen', async () => {
  const [a, b, c] = [await place(), await place(), await place()];
  must(await say(ana, a, 'line'));
  must(await say(ben, b, 'closed'));
  assert.deepEqual((await see(guest, a, b, c, randomUUID())).map((s) => s.bathroom_id).sort(), [a, b].sort());
  assert.deepEqual(must(await guest.rpc('status_for', { p_ids: [] })), []);
});

test("reporting a map place nobody has used doesn't show who was there", async () => {
  const map = await place({ unconfirmed: true });
  must(await say(ana, map, 'closed'));
  assert.equal(must(await ben.api.from('bathrooms').select('created_by').eq('id', map).single()).created_by, null);
  const added = await place();
  must(await say(ana, added, 'closed'));
  assert.equal(must(await ben.api.from('bathrooms').select('created_by').eq('id', added).single()).created_by, null);
  assert.equal(must(await ana.api.from('added_places').select('user_id').eq('bathroom_id', added)).length, 1, 'one she added stays hers');
});

test('there is a limit to how many places one person can report', async () => {
  const eve = await member('seve');
  const ids = await Promise.all(Array.from({ length: 16 }, () => place()));
  const results = await Promise.all(ids.map((id) => say(eve, id, 'closed')));
  const turnedAway = results.filter((r) => r.error);
  assert.deepEqual(turnedAway.map((r) => r.error.code), ['PT429']);
  const kept = ids[results.findIndex((r) => !r.error)];
  assert.deepEqual(must(await say(eve, kept, 'closed', false)), [], 'she can still take one back');
});

test('old ones are cleared out, and an account takes its own with it', async () => {
  const [old, now] = [await place(), await place()];
  const fay = await member('sfay');
  must(await say(fay, old, 'closed'));
  await age(fay, old, 800);
  must(await say(ben, now, 'line'));
  assert.equal(must(await admin.from('status_votes').select('kind').eq('bathroom_id', old)).length, 0);
  must(await say(fay, old, 'closed'));
  must(await fay.api.rpc('delete_account'));
  assert.deepEqual(await see(guest, old), []);
});
