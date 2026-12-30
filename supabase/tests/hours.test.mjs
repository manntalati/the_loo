// Opening hours: who can set them, what they can say, and what nobody learns from them.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { admin, guest, member, must, refused, run } from './helpers.mjs';

const WEEKDAYS = 'Mo-Fr 08:00-18:00; Sa-Su off';
const addPlace = async (who, venue) => {
  const id = randomUUID();
  must(await who.api.from('bathrooms').insert({
    id, venue: `${venue} ${run}`, name: 'Main', place_type: 'cafe', city: 'Champaign', lat: 40.1, lng: -88.2, created_by: who.id,
  }));
  return id;
};
const set = (who, id, hours) => who.api.rpc('set_hours', { p_bathroom_id: id, p_hours: hours });
const remove = (who, id) => who.api.rpc('remove_hours', { p_bathroom_id: id });
const shown = async (api, id) => must(await api.rpc('hours_for', { p_ids: [id] }))[0];
/** Moves everyone's answers for a place into the past. */
const age = async (id, days, by) => {
  const at = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = admin.from('opening_hours').update({ set_at: at }).eq('bathroom_id', id);
  must(await (by ? rows.eq('set_by', by) : rows));
};

let ana, ben, cat;
before(async () => {
  [ana, ben, cat] = await Promise.all(['hana', 'hben', 'hcat'].map(member));
});

test('the latest answer shows, to guests too, and never says whose it is', async () => {
  const [one, two, none] = await Promise.all(['One', 'Two', 'None'].map((v) => addPlace(ana, v)));
  must(await set(ana, one, WEEKDAYS));
  must(await set(ben, one, '24/7'));
  must(await set(ana, two, 'Mo-Su 17:00-02:00'));

  const rows = must(await guest.rpc('hours_for', { p_ids: [one, two, none, randomUUID()] }));
  assert.deepEqual(new Map(rows.map((r) => [r.bathroom_id, r.hours])), new Map([[one, '24/7'], [two, 'Mo-Su 17:00-02:00']].sort(([a], [b]) => (a < b ? -1 : 1))));
  assert.deepEqual(Object.keys(rows[0]).sort(), ['bathroom_id', 'hours', 'mine', 'set_at']);
  assert.ok(rows.every((r) => r.mine === false));
  assert.equal((await shown(ben.api, one)).mine, true);
  assert.equal((await shown(ana.api, one)).mine, false);
  assert.deepEqual(must(await guest.rpc('hours_for', { p_ids: [] })), []);

  for (const [who, api] of [['a guest', guest], ['a member', ana.api]]) {
    refused(await api.from('opening_hours').select('*'), `${who} reading the table`);
    refused(await api.from('opening_hours').select('set_by'), `${who} reading who set it`);
  }
});

test('guests and other people cannot write', async () => {
  const id = await addPlace(ana, 'Writing');
  refused(await guest.rpc('set_hours', { p_bathroom_id: id, p_hours: '24/7' }), 'a guest setting hours');
  refused(await guest.rpc('remove_hours', { p_bathroom_id: id }), 'a guest removing hours');
  const forged = { bathroom_id: id, set_by: ana.id, hours: '24/7' };
  refused(await ben.api.from('opening_hours').insert(forged), 'writing the table directly');
  must(await set(ana, id, WEEKDAYS));
  refused(await ana.api.from('opening_hours').update({ hours: '24/7' }).eq('bathroom_id', id).select(), 'editing the table directly');
  refused(await ana.api.from('opening_hours').delete().eq('bathroom_id', id).select(), 'deleting from the table directly');
  assert.equal((await remove(ben, id)).error?.code, 'P0002', "removing someone else's");
  assert.equal((await shown(guest, id)).hours, WEEKDAYS);
  assert.equal((await set(ana, randomUUID(), '24/7')).error?.code, 'P0002', 'a place that is not there');
});

test('only hours can be saved, not words', async () => {
  const id = await addPlace(ana, 'Words');
  for (const text of ['', 'call 555-0100', '24/7 lol', 'Mo-Fr 08:00-18:00; visit example.com', 'Mo-Fr 8:00-18:00', 'Mo-Su off', 'Mo-Fr 25:00-26:00', `Mo 08:00-18:00${',08:00-18:00'.repeat(30)}`]) {
    assert.equal((await set(ana, id, text)).error?.code, '23514', text);
  }
  assert.ok((await set(ana, id, null)).error);
  for (const text of ['24/7', WEEKDAYS, 'Mo 08:00-12:00,13:00-24:00; Tu-Su off', 'Mo-Su 17:00-02:00']) must(await set(ana, id, text));
});

test('two people cannot go back and forth all day', async () => {
  const id = await addPlace(ana, 'War');
  must(await set(ana, id, WEEKDAYS));
  must(await set(ana, id, 'Mo-Su 08:00-18:00')); // Fixing a slip.
  must(await set(ben, id, '24/7'));
  assert.equal((await set(ana, id, WEEKDAYS)).error?.code, '54000');
  refused(await remove(ana, id), 'removing an older one to get around the wait');
  assert.equal((await set(ana, id, WEEKDAYS)).error?.code, '54000');
  must(await set(cat, id, 'Mo-Su 09:00-17:00')); // Someone new can still settle it.
  await age(id, 2, ana.id);
  must(await set(ana, id, WEEKDAYS));
  assert.equal((await shown(guest, id)).hours, WEEKDAYS);
});

test('twenty places a day each', async () => {
  const dan = await member('hdan');
  const ids = await Promise.all(Array.from({ length: 21 }, (_, i) => addPlace(dan, `Many ${i}`)));
  for (const id of ids.slice(0, 20)) must(await set(dan, id, '24/7'));
  assert.equal((await set(dan, ids[20], '24/7')).error?.code, '54000');
  must(await set(dan, ids[3], WEEKDAYS)); // One of today's can still be fixed.
  must(await set(ana, ids[20], '24/7')); // It's about the person, not the place.
  await age(ids[0], 2);
  must(await set(dan, ids[20], WEEKDAYS));
});

test('a bad answer goes away with whoever removes it, and the one before comes back', async () => {
  const id = await addPlace(ana, 'Undo');
  const mo = await member('hmo');
  must(await admin.from('moderators').insert({ user_id: mo.id }));
  must(await set(ana, id, WEEKDAYS));
  must(await set(ben, id, '24/7'));
  must(await remove(ben, id));
  assert.equal((await shown(guest, id)).hours, WEEKDAYS);

  must(await set(cat, id, 'Mo-Su 00:00-00:30'));
  must(await remove(mo, id));
  assert.equal((await shown(guest, id)).hours, WEEKDAYS, 'a moderator removes the one showing');

  // Reported the usual way, and the account suspended.
  const eve = await member('heve');
  must(await set(eve, id, 'Mo-Su 00:00-00:30'));
  must(await ana.api.rpc('report_content', { p_type: 'bathroom', p_id: id, p_reason: 'wrong', p_note: 'Those hours are made up' }));
  const [reported] = must(await admin.from('reports').select('copy').eq('target_id', id));
  assert.match(reported.copy, /Hours: /);
  must(await admin.from('profiles').delete().eq('id', eve.id));
  assert.equal((await shown(guest, id)).hours, WEEKDAYS);

  must(await mo.api.rpc('delete_bathroom', { p_id: id }));
  assert.equal(await shown(guest, id), undefined);
  assert.equal(must(await admin.from('opening_hours').select('hours').eq('bathroom_id', id)).length, 0);
});

test('one call never answers for more than 500 places', async () => {
  const id = await addPlace(ana, 'Last');
  must(await set(ana, id, '24/7'));
  const many = Array.from({ length: 500 }, () => randomUUID());
  assert.equal(must(await guest.rpc('hours_for', { p_ids: [...many, id] })).length, 0);
  assert.equal(must(await guest.rpc('hours_for', { p_ids: [id, ...many] })).length, 1);
});
