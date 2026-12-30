// My needs and "does it have this?". What people need can say something about their
// health, so most of this is about who can't find out.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { NEEDS } from '../../lib/needs.ts';
import { admin, guest, member, must, refused, run } from './helpers.mjs';

let nia, ole, pip;
before(async () => {
  [nia, ole, pip] = await Promise.all(['nia', 'ole', 'pip'].map(member));
});

// Somewhere of its own, so other tests' bathrooms don't get in the way.
const spot = { lat: 10 + Math.random() * 40, lng: 10 + Math.random() * 40 };
const addPlace = async (who, more = {}) => {
  const id = randomUUID();
  must(await who.api.from('bathrooms').insert({
    id, venue: `Needs ${run}`, name: 'Main', place_type: 'cafe', city: 'Champaign', ...spot, created_by: who.id, ...more,
  }));
  return id;
};
const say = (who, id, amenity, has, place) => who.api.rpc('answer_amenity', { p_bathroom_id: id, p_amenity: amenity, p_has: has, p_place: place ?? null });
const row = async (id) => must(await admin.from('bathrooms').select('*').eq('id', id))[0];
const osmId = () => `05300000-0001-8000-8000-${randomUUID().slice(-12)}`;

test('needs can only be read and changed by the person they belong to', async () => {
  must(await nia.api.from('my_needs').upsert({ user_id: nia.id, needs: ['accessible', 'period-products'] }));
  must(await nia.api.from('my_needs').upsert({ user_id: nia.id, needs: ['accessible'] }));
  assert.deepEqual(must(await nia.api.from('my_needs').select('*')), [{ user_id: nia.id, needs: ['accessible'] }]);

  // Not even friends or moderators.
  must(await ole.api.from('follows').insert({ follower_id: ole.id, followee_id: nia.id }));
  must(await nia.api.from('follows').insert({ follower_id: nia.id, followee_id: ole.id }));
  must(await admin.from('moderators').insert({ user_id: pip.id }));
  for (const [who, name] of [[ole.api, 'a friend'], [pip.api, 'a moderator'], [guest, 'a guest']]) {
    refused(await who.from('my_needs').select('*'), `${name} reading needs`);
    refused(await who.from('my_needs').select('*', { count: 'exact', head: false }).eq('user_id', nia.id), `${name} counting needs`);
    refused(await who.from('my_needs').update({ needs: ['changing-table'] }).eq('user_id', nia.id).select(), `${name} changing needs`);
    refused(await who.from('my_needs').delete().eq('user_id', nia.id).select(), `${name} deleting needs`);
    assert.ok((await who.from('my_needs').insert({ user_id: nia.id, needs: ['accessible'] })).error, `${name} forging needs`);
  }
  refused(await ole.api.from('profiles').select('*, my_needs(needs)').eq('id', nia.id).not('my_needs', 'is', null), 'joining needs to a profile');
  const page = must(await ole.api.rpc('person_page', { p_id: nia.id }));
  assert.ok(!JSON.stringify(page).includes('accessible'));
  must(await admin.from('moderators').delete().eq('user_id', pip.id));

  assert.ok((await nia.api.from('my_needs').upsert({ user_id: nia.id, needs: ['sauna'] })).error, 'only things we ask about');
  assert.ok((await nia.api.from('my_needs').upsert({ user_id: nia.id, needs: [] })).error, 'no row rather than an empty one');
  must(await nia.api.from('my_needs').upsert({ user_id: nia.id, needs: NEEDS }));
  must(await nia.api.from('my_needs').delete().eq('user_id', nia.id));
  assert.deepEqual(must(await nia.api.from('my_needs').select('*')), []);
});

test('answers are counted, and only their own author can see one', async () => {
  const id = await addPlace(ole);
  must(await say(nia, id, 'accessible', true));
  must(await say(ole, id, 'accessible', false));
  must(await say(pip, id, 'accessible', false));
  must(await say(pip, id, 'changing-table', true));
  assert.deepEqual((await row(id)).answers, { accessible: [1, 2], 'changing-table': [1, 0] });

  must(await say(ole, id, 'accessible', true)); // changes it, rather than adding one
  must(await say(pip, id, 'changing-table', null)); // takes it back
  assert.deepEqual((await row(id)).answers, { accessible: [2, 1] });

  assert.deepEqual(must(await nia.api.from('amenity_answers').select('*')), [{ bathroom_id: id, amenity: 'accessible', user_id: nia.id, has: true }]);
  refused(await ole.api.from('amenity_answers').select('*').eq('user_id', nia.id), "reading someone's answers");
  refused(await guest.from('amenity_answers').select('*'), 'a guest reading answers');
  refused(await nia.api.from('amenity_answers').insert({ bathroom_id: id, amenity: 'accessible', user_id: ole.id, has: true }), 'answering without the function');
  refused(await nia.api.from('amenity_answers').update({ has: false }).eq('bathroom_id', id).select(), 'changing answers without the function');
  assert.ok((await guest.rpc('answer_amenity', { p_bathroom_id: id, p_amenity: 'accessible', p_has: true })).error, 'a guest answering');
  assert.ok((await say(nia, id, 'sauna', true)).error, 'only things we ask about');
  refused(await nia.api.from('bathrooms').update({ answers: { accessible: [99, 0] } }).eq('id', id).select(), 'writing the counts');
  assert.ok((await nia.api.from('bathrooms').insert({
    venue: 'X', name: 'Y', place_type: 'cafe', city: 'Z', lat: 1, lng: 1, created_by: nia.id, answers: { accessible: [99, 0] },
  })).error, 'a new place with made-up counts');

  // The counts reach everyone with the bathroom. Who gave them doesn't.
  for (const who of [ole.api, guest]) {
    const page = must(await who.rpc('bathroom_page', { p_id: id }));
    assert.deepEqual(page.bathrooms[0].answers, { accessible: [2, 1] });
    assert.ok(!JSON.stringify(page).includes(nia.id));
  }
});

test('many people answering at once are all counted', async () => {
  const id = await addPlace(ole);
  (await Promise.all([nia, ole, pip].flatMap((who) => NEEDS.map((need) => say(who, id, need, who !== pip))))).forEach(must);
  assert.deepEqual((await row(id)).answers, Object.fromEntries(NEEDS.map((need) => [need, [2, 1]])));
});

test('answering about a map place never says who was first', async () => {
  const id = osmId();
  const place = {
    id, venue: `Jardin ${run}`, name: 'Main bathroom', placeType: 'public', city: 'Lyon', ...spot, access: 'public',
    amenities: ['changing-table'], lacks: ['accessible'], createdBy: ole.id, createdAt: '',
  };
  must(await say(nia, id, 'accessible', false, place));
  const saved = await row(id);
  assert.equal(saved.created_by, null);
  assert.deepEqual([saved.venue, saved.amenities, saved.lacks, saved.answers], [place.venue, ['changing-table'], ['accessible'], { accessible: [0, 1] }]);

  // From our own list, our copy is used and the phone's is ignored.
  const listed = randomUUID();
  must(await admin.from('places').insert({ id: listed, name: `Cafe ${run}`, search: `cafe ${run}`, kind: 'cafe', access: 'customers', city: 'Lyon', ...spot }));
  must(await say(nia, listed, 'accessible', true, { ...place, id: listed, venue: 'Made up' }));
  const copied = await row(listed);
  assert.deepEqual([copied.venue, copied.created_by, copied.unconfirmed], [`Cafe ${run}`, null, true]);

  // Anything else has to exist first, and what was taken down stays down.
  assert.ok((await say(nia, randomUUID(), 'accessible', true, place)).error);
  must(await admin.from('bathrooms').delete().eq('id', id));
  assert.ok((await say(nia, id, 'accessible', true, place)).error);
  assert.equal(await row(id), undefined);
});

test('places known to have things are found past the closest few hundred, and asking is the same for everyone', async () => {
  const at = { lat: -spot.lat, lng: -spot.lng };
  const crowd = Array.from({ length: 260 }, (_, i) => ({
    id: randomUUID(), venue: `Crowd ${run}`, name: 'Main', place_type: 'cafe', city: 'X', lat: at.lat + i * 1e-5, lng: at.lng, created_by: ole.id,
  }));
  must(await ole.api.from('bathrooms').insert(crowd));
  const far = { lat: at.lat + 0.05, lng: at.lng };
  const [mapped, answered, doubted] = [await addPlace(ole, { ...far, amenities: ['period-products'] }), await addPlace(ole, far), await addPlace(ole, far)];
  for (const who of [nia, pip]) must(await say(who, answered, 'accessible', true));
  must(await say(nia, doubted, 'accessible', true));

  const near = must(await nia.api.rpc('bathrooms_near', { p_lat: at.lat, p_lng: at.lng })).bathrooms.map((b) => b.id);
  assert.ok(!near.includes(answered));
  for (const who of [nia.api, guest]) {
    const found = must(await who.rpc('known_near', { p_lat: at.lat, p_lng: at.lng })).bathrooms;
    assert.deepEqual(found.map((b) => b.id).sort(), [mapped, answered].sort());
  }
});

test('deleting an account takes its needs and answers with it', async () => {
  const quin = await member('quin');
  const id = await addPlace(ole);
  must(await quin.api.from('my_needs').upsert({ user_id: quin.id, needs: ['accessible'] }));
  must(await say(quin, id, 'accessible', true));
  must(await say(pip, id, 'accessible', true));
  must(await quin.api.rpc('delete_account'));
  assert.deepEqual(must(await admin.from('my_needs').select('*').eq('user_id', quin.id)), []);
  assert.deepEqual(must(await admin.from('amenity_answers').select('*').eq('user_id', quin.id)), []);
  assert.deepEqual((await row(id)).answers, { accessible: [1, 0] });
});
