// Runs against a local Supabase: `npx supabase start`, then `npm run test:server`.
// Uses the same public key the app does, so passing here means the rules hold for
// anyone who takes the key out of the app.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { BUCKETS, scoreAt, scoresOf } from '../../lib/ranking.ts';

const env = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
);
const client = (key) => createClient(env.API_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = client(env.SERVICE_ROLE_KEY ?? env.SECRET_KEY);
const guest = client(env.ANON_KEY ?? env.PUBLISHABLE_KEY);

const run = randomUUID().slice(0, 6);
const must = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};
const refused = ({ data, error }, what) => {
  const empty = data == null || (Array.isArray(data) && data.length === 0);
  assert.ok(error != null || empty, `${what} should be refused, got ${JSON.stringify(data)}`);
  return error;
};

async function member(name) {
  const api = client(env.ANON_KEY ?? env.PUBLISHABLE_KEY);
  const { user } = must(await api.auth.signUp({ email: `${name}-${run}@example.com`, password: 'correct horse 9' }));
  must(await api.from('profiles').insert({ id: user.id, name, handle: `${name}_${run}`, city: 'Champaign' }));
  return { api, id: user.id };
}
const rank = (who, bathroomId, bucket, index, extra = {}) =>
  who.api.rpc('rank_bathroom', {
    p_id: randomUUID(), p_bathroom_id: bathroomId, p_bucket: bucket, p_index: index,
    p_amenities: [], p_conditions: [], p_caption: null, p_photo_path: null, p_with_user_ids: [], ...extra,
  });
const listOf = async (reader, userId, bucket) =>
  must(await reader.from('ratings').select('bathroom_id, position').eq('user_id', userId).eq('bucket', bucket).order('position'));

let ana, ben, cat, places;
before(async () => {
  [ana, ben, cat] = await Promise.all(['ana', 'ben', 'cat'].map(member));
  places = [];
  for (const venue of ['One', 'Two', 'Three', 'Four']) {
    const id = randomUUID();
    must(await ana.api.from('bathrooms').insert({
      id, venue: `${venue} ${run}`, name: 'Main', place_type: 'cafe', city: 'Champaign', lat: 40.1, lng: -88.2, created_by: ana.id,
    }));
    places.push(id);
  }
});

test('ranking keeps a tidy order that other members can read', async () => {
  const [a, b, c, d] = places;
  must(await rank(ana, a, 'liked', 0));
  must(await rank(ana, b, 'liked', 0));
  must(await rank(ana, c, 'liked', 1));
  must(await rank(ana, d, 'liked', 99)); // past the end lands last
  assert.deepEqual((await listOf(ben.api, ana.id, 'liked')).map((r) => r.bathroom_id), [b, c, a, d]);

  must(await rank(ana, d, 'liked', 0)); // move within a bucket
  must(await rank(ana, c, 'fine', 0)); // move across buckets
  const liked = await listOf(ben.api, ana.id, 'liked');
  assert.deepEqual(liked.map((r) => r.bathroom_id), [d, b, a]);
  assert.deepEqual(liked.map((r) => r.position), [0, 1, 2]);

  must(await ana.api.rpc('unrank_bathroom', { p_bathroom_id: b }));
  assert.deepEqual((await listOf(ana.api, ana.id, 'liked')).map((r) => r.position), [0, 1]);
});

test('ranking several places at the same moment never collides', async () => {
  const results = await Promise.all(places.map((id) => rank(cat, id, 'fine', 0)));
  results.forEach(must);
  assert.deepEqual((await listOf(cat.api, cat.id, 'fine')).map((r) => r.position), [0, 1, 2, 3]);
});

test('signed-out visitors get scores for the map and nothing about people', async () => {
  assert.ok(must(await guest.from('bathrooms').select('id')).length >= 4);
  const rows = must(await guest.rpc('guest_ratings'));
  assert.ok(rows.length > 0);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['amenities', 'bathroom_id', 'bucket', 'position', 'rater']);
  for (const table of ['profiles', 'ratings', 'follows', 'likes', 'comments', 'guides', 'door_codes', 'app_settings']) {
    refused(await guest.from(table).select('*'), `guest reading ${table}`);
  }
  refused(await guest.rpc('rank_bathroom', {}), 'guest ranking');
  refused(await guest.rpc('delete_account'), 'guest deleting');
});

test('nobody can act as somebody else', async () => {
  refused(await ben.api.from('follows').insert({ follower_id: ana.id, followee_id: ben.id }), 'forged follow');
  refused(await ben.api.from('profiles').update({ name: 'Hacked' }).eq('id', ana.id).select(), 'editing a profile');
  refused(await ben.api.from('ratings').insert({ user_id: ana.id, bathroom_id: places[1], bucket: 'liked', position: 9 }), 'forged rating');
  refused(await ben.api.from('ratings').delete().eq('user_id', ana.id).select(), 'deleting ratings');
  refused(await ben.api.from('bathrooms').update({ venue: 'Hacked' }).eq('id', places[0]).select(), 'editing a bathroom');
  refused(await rank(ben, places[0], 'liked', 0, { p_photo_path: `${ana.id}/x.jpg` }), "using someone's photo");

  const guideId = randomUUID();
  must(await ana.api.from('guides').insert({ id: guideId, owner_id: ana.id, title: 'Quad', area: 'Champaign', stops: [{ bathroomId: places[0] }] }));
  refused(await ben.api.from('guides').update({ title: 'Hacked' }).eq('id', guideId).select(), 'editing a guide');
  assert.equal(must(await ben.api.from('guides').select('title').eq('id', guideId).single()).title, 'Quad');
});

test('usernames are unique and tidy', async () => {
  const taken = await ben.api.from('profiles').update({ handle: `ana_${run}` }).eq('id', ben.id);
  assert.equal(taken.error?.code, '23505');
  assert.equal((await ben.api.from('profiles').update({ handle: 'No Spaces!' }).eq('id', ben.id)).error?.code, '23514');
});

test('door codes stay hidden until you have Plus', async () => {
  const place = places[0];
  const seenBy = async (who) => must(await who.rpc('list_codes')).find((c) => c.bathroom_id === place);
  must(await ana.api.rpc('add_code', { p_bathroom_id: place, p_code: '4821' }));

  assert.equal((await seenBy(ana.api)).code, '4821', 'you see your own');
  const hidden = await seenBy(ben.api);
  assert.equal(hidden.code, null);
  assert.equal((await seenBy(guest)).code, null);
  refused(await ben.api.from('door_codes').select('*'), 'reading codes directly');
  refused(await ben.api.from('subscriptions').insert({ user_id: ben.id, source: 'x', active_until: '2099-01-01' }), 'granting yourself Plus');
  assert.ok((await ben.api.rpc('vote_code', { p_code_id: hidden.id, p_worked: false })).error, 'voting on a hidden code');

  must(await ben.api.rpc('set_plus_preview', { p_active: true }));
  assert.equal((await seenBy(ben.api)).code, '4821');
  must(await ben.api.rpc('vote_code', { p_code_id: hidden.id, p_worked: false }));
  assert.equal((await seenBy(ben.api)).votes.length, 2);

  must(await admin.from('subscriptions').update({ active_until: '2020-01-01' }).eq('user_id', ben.id));
  assert.equal((await seenBy(ben.api)).code, null, 'hidden again once it lapses');
});

test('businesses can do nothing until a claim is approved', async () => {
  const place = places[0];
  const promote = () => ben.api.rpc('start_promotion', {
    p_id: randomUUID(), p_bathroom_id: place, p_headline: 'Spotless', p_offer: 'Free refill',
    p_ends_at: new Date(Date.now() + 7 * 864e5).toISOString(),
  });
  refused(await ben.api.from('business_claims').insert({ user_id: ben.id, bathroom_id: place, status: 'approved' }), 'self-approving');
  must(await ben.api.from('business_claims').insert({ user_id: ben.id, bathroom_id: place }));
  refused(await ben.api.from('business_claims').update({ status: 'approved' }).eq('user_id', ben.id).select(), 'self-approving later');
  assert.ok((await promote()).error, 'promoting while pending');

  must(await admin.from('business_claims').update({ status: 'approved' }).eq('user_id', ben.id));
  must(await promote());
  assert.equal(must(await guest.from('promotions').select('offer').eq('bathroom_id', place)).length, 1);
  refused(await cat.api.from('promotions').update({ views: 9999 }).eq('bathroom_id', place).select(), 'faking views');

  must(await ben.api.rpc('set_code_opt_out', { p_bathroom_id: place, p_opt_out: true }));
  assert.equal(must(await ana.api.rpc('list_codes')).some((c) => c.bathroom_id === place), false);
  assert.ok((await cat.api.rpc('add_code', { p_bathroom_id: place, p_code: '1111' })).error, 'adding back an opted-out code');
});

test('photos go only in your own folder', async () => {
  const jpg = new Blob([new Uint8Array([255, 216, 255, 217])], { type: 'image/jpeg' });
  must(await ana.api.storage.from('photos').upload(`${ana.id}/a.jpg`, jpg));
  refused(await ben.api.storage.from('photos').upload(`${ana.id}/b.jpg`, jpg), "writing to someone's folder");
  await ben.api.storage.from('photos').remove([`${ana.id}/a.jpg`]);
  assert.equal(must(await ana.api.storage.from('photos').list(ana.id)).length, 1, 'still there after a stranger tried to delete it');
  must(await ana.api.storage.from('photos').remove([`${ana.id}/a.jpg`]));
});

const visit = async (reader, userId) => must(await reader.from('ratings').select('id').eq('user_id', userId));
const caption = (text) => ({ p_caption: text });

test('blocking hides both people from each other, everywhere', async () => {
  const [pat, sam] = await Promise.all(['pat', 'sam'].map(member));
  must(await rank(pat, places[2], 'liked', 0));
  must(await rank(sam, places[2], 'liked', 0));
  must(await pat.api.from('follows').insert({ follower_id: pat.id, followee_id: sam.id }));
  must(await sam.api.from('follows').insert({ follower_id: sam.id, followee_id: pat.id }));
  const [patVisit] = await visit(sam.api, pat.id);

  must(await pat.api.rpc('block_user', { p_user_id: sam.id }));
  for (const [reader, other] of [[pat, sam], [sam, pat]]) {
    refused(await reader.api.from('profiles').select('*').eq('id', other.id), 'seeing the profile');
    refused(await reader.api.from('ratings').select('*').eq('user_id', other.id), 'seeing visits');
    refused(await reader.api.from('follows').select('*').eq('follower_id', other.id), 'still following');
  }
  refused(await sam.api.from('follows').insert({ follower_id: sam.id, followee_id: pat.id }), 'following again');
  refused(await sam.api.from('comments').insert({ rating_id: patVisit.id, user_id: sam.id, text: 'hi' }), 'commenting by id');
  refused(await sam.api.from('likes').insert({ rating_id: patVisit.id, user_id: sam.id }), 'liking by id');
  refused(await sam.api.from('blocks').select('*'), 'finding out who blocked you');
  refused(await sam.api.from('blocks').delete().eq('blocked_id', sam.id).select(), 'unblocking yourself');
  assert.equal((await visit(ana.api, pat.id)).length, 1, 'everyone else still sees them');

  assert.deepEqual(must(await pat.api.rpc('list_blocked')).map((u) => u.name), ['sam']);
  must(await pat.api.from('blocks').delete().eq('blocked_id', sam.id));
  assert.equal((await visit(sam.api, pat.id)).length, 1, 'visible again after unblocking');
});

test('only moderators see reports or act on them', async () => {
  const [mod, troll] = await Promise.all(['mod', 'troll'].map(member));
  must(await rank(troll, places[1], 'liked', 0, caption('Something nasty')));
  must(await rank(troll, places[2], 'liked', 1));
  const [first] = must(await ana.api.from('ratings').select('id').eq('user_id', troll.id).eq('bathroom_id', places[1]));
  const file = (reason) => ana.api.rpc('report_content', { p_type: 'rating', p_id: first.id, p_reason: reason, p_note: 'Please look' });
  must(await file('harassment'));
  must(await file('spam')); // a second tap changes nothing
  assert.ok((await troll.api.rpc('report_content', { p_type: 'rating', p_id: first.id, p_reason: 'spam', p_note: null })).error, 'reporting yourself');

  refused(await troll.api.from('reports').select('target_id'), 'seeing reports about you');
  refused(await ana.api.from('reports').select('note, status'), 'seeing how a report went');
  const resolve = (who, type, id, outcome) => who.api.rpc('resolve_report', { p_type: type, p_id: id, p_outcome: outcome });
  assert.ok((await ana.api.rpc('list_reports')).error);
  assert.ok((await resolve(ana, 'rating', first.id, 'removed')).error);
  refused(await ana.api.from('moderators').insert({ user_id: ana.id }), 'making yourself a moderator');

  must(await admin.from('moderators').insert({ user_id: mod.id }));
  // Editing after the fact doesn't change what the moderator sees.
  must(await rank(troll, places[1], 'liked', 0, caption('Lovely tiles')));
  const mine = must(await mod.api.rpc('list_reports')).filter((r) => r.author_id === troll.id);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].copy, 'Something nasty');
  assert.equal(mine[0].reports, 1);
  assert.deepEqual(mine[0].reasons, ['harassment']);

  must(await resolve(mod, 'rating', first.id, 'removed'));
  const left = must(await ana.api.from('ratings').select('bathroom_id, position').eq('user_id', troll.id));
  assert.deepEqual(left, [{ bathroom_id: places[2], position: 0 }], 'gone, and the list closed up');
  assert.ok((await resolve(mod, 'rating', first.id, 'removed')).error, 'handled once');

  must(await ana.api.rpc('report_content', { p_type: 'profile', p_id: troll.id, p_reason: 'hate', p_note: null }));
  must(await resolve(mod, 'profile', troll.id, 'suspended'));
  assert.equal((await visit(ana.api, troll.id)).length, 0);
  refused(await troll.api.from('profiles').insert({ id: troll.id, name: 'Back', handle: `back_${run}`, city: 'X' }), 'coming straight back');
  assert.ok((await troll.api.rpc('delete_account')).error, 'erasing the suspension');
  const again = await troll.api.auth.signInWithPassword({ email: `troll-${run}@example.com`, password: 'correct horse 9' });
  assert.equal(again.error?.code, 'user_banned');
});

test('helpers that would reveal who has Plus are closed to the app', async () => {
  for (const api of [guest, ana.api]) {
    assert.ok((await api.rpc('has_plus', { uid: ben.id })).error);
    assert.ok((await api.rpc('manages', { uid: ben.id, bathroom: places[0] })).error);
  }
  assert.ok((await guest.rpc('delete_account')).error);
});

test('map places can be found by anyone and changed by no one', async () => {
  const spot = { p_lat: -60, p_lng: 170 };
  const rows = [
    { id: crypto.randomUUID(), name: `Café Ünder_${run}`, search: `cafe under_${run}`, kind: 'cafe', access: 'customers', street: '1 Ice St', city: 'Nowhere', lat: -60.001, lng: 170 },
    { id: crypto.randomUUID(), name: `Polar Gas ${run}`, search: `polar gas ${run} nowhere`, kind: 'gas', access: 'customers', street: '', city: 'Nowhere', lat: -60.01, lng: 170 },
    { id: crypto.randomUUID(), name: `Far Gas ${run}`, search: `far gas ${run} nowhere`, kind: 'gas', access: 'customers', street: '', city: 'Nowhere', lat: -62, lng: 170 },
  ];
  must(await admin.from('places').insert(rows));
  const names = (list) => list.map((p) => p.name);
  assert.deepEqual(names(must(await guest.rpc('places_near', spot))), [rows[0].name, rows[1].name]);
  assert.deepEqual(names(must(await guest.rpc('search_places', { ...spot, p_query: `gas ${run}` }))), [rows[1].name, rows[2].name]);
  // % and _ are just characters in a search.
  // Words in any order, and only places that have all of them.
  assert.deepEqual(names(must(await guest.rpc('search_places', { ...spot, p_query: `nowhere ${run} gas` }))), [rows[1].name, rows[2].name]);
  assert.equal(must(await guest.rpc('search_places', { ...spot, p_query: `gas ${run} elsewhere` })).length, 0);
  assert.deepEqual(names(must(await guest.rpc('places_near', { ...spot, p_kinds: ['gas'] }))), [rows[1].name]);
  assert.equal(must(await guest.rpc('places_near', { ...spot, p_kinds: ['nightclub'] })).length, 0);
  assert.equal(must(await guest.rpc('search_places', { ...spot, p_query: `under_${run}` })).length, 1);
  assert.equal(must(await guest.rpc('search_places', { ...spot, p_query: `under%${run}` })).length, 0);
  refused(await ana.api.from('places').update({ name: 'Mine' }).eq('id', rows[0].id).select(), 'editing the list');
  refused(await ana.api.from('places').insert({ ...rows[0], id: crypto.randomUUID() }), 'adding to the list');

  // Someone uses one, it's reported, and a moderator takes it down for good.
  const copy = { id: rows[0].id, venue: rows[0].name, name: 'Main', place_type: 'cafe', city: 'Nowhere', lat: -60, lng: 170, unconfirmed: true, created_by: ana.id };
  must(await ana.api.from('bathrooms').insert(copy));
  must(await admin.from('bathrooms').delete().eq('id', copy.id));
  assert.deepEqual(names(must(await guest.rpc('places_near', spot))), [rows[1].name]);
  assert.equal(must(await guest.from('removed_places').select('id').eq('id', copy.id)).length, 1);
  refused(await ana.api.from('bathrooms').insert(copy), 'putting it back');
  must(await admin.from('places').delete().like('city', 'Nowhere'));
});

test('you can delete a place you added until someone else uses it', async () => {
  const [dee, eli, fay] = await Promise.all(['dee', 'eli', 'fay'].map(member));
  const add = async (extra = {}) => {
    const id = randomUUID();
    must(await dee.api.from('bathrooms').insert({
      id, venue: `Mine ${run}`, name: 'Main', place_type: 'cafe', city: 'Champaign', lat: 40.1, lng: -88.2, created_by: dee.id, ...extra,
    }));
    return id;
  };
  const drop = (who, id) => who.api.rpc('delete_bathroom', { p_id: id });
  const exists = async (id) => must(await guest.from('bathrooms').select('id').eq('id', id)).length === 1;

  const [mine, kept, shared, guided] = [await add(), await add(), await add(), await add()];
  must(await rank(dee, kept, 'liked', 0));
  must(await rank(dee, mine, 'liked', 0));
  refused(await drop(eli, mine), "deleting someone else's place");
  refused(await guest.rpc('delete_bathroom', { p_id: mine }), 'a guest deleting');
  refused(await dee.api.from('bathrooms').delete().eq('id', mine).select(), 'deleting around the function');
  must(await drop(dee, mine));
  assert.equal(await exists(mine), false);
  assert.deepEqual(await listOf(dee.api, dee.id, 'liked'), [{ bathroom_id: kept, position: 0 }]);
  assert.deepEqual(must(await guest.from('removed_places').select('id').eq('id', mine)), []);
  assert.equal((await drop(dee, mine)).error?.code, 'P0002');

  must(await rank(eli, shared, 'fine', 0));
  assert.equal((await drop(dee, shared)).error?.code, '55006');
  must(await eli.api.from('guides').insert({ id: randomUUID(), owner_id: eli.id, title: 'Good', area: 'Here', stops: [{ bathroomId: guided, note: 'x' }] }));
  assert.equal((await drop(dee, guided)).error?.code, '55006');
  must(await eli.api.rpc('unrank_bathroom', { p_bathroom_id: shared }));
  must(await drop(dee, shared));

  // Being first to rank a place from the map doesn't make it yours.
  const listed = randomUUID();
  must(await admin.from('places').insert({ id: listed, name: `Listed ${run}`, search: `listed ${run}`, kind: 'cafe', city: 'Champaign', lat: 1, lng: 1, access: 'customers' }));
  await add({ id: listed });
  assert.equal((await drop(dee, listed)).error?.code, '42501');
  assert.equal((await drop(dee, await add({ unconfirmed: true }))).error?.code, '42501');
  const osm = `05300000-0001-8000-8000-${randomUUID().slice(-12)}`;
  await add({ id: osm });
  assert.equal((await drop(dee, osm)).error?.code, '42501');

  // A moderator can, whoever has ranked it, and it stays down.
  must(await admin.from('moderators').insert({ user_id: fay.id }));
  must(await rank(eli, listed, 'fine', 0));
  must(await drop(fay, listed));
  assert.equal(await exists(listed), false);
  assert.equal(must(await guest.from('removed_places').select('id').eq('id', listed)).length, 1);
  assert.deepEqual(must(await guest.from('places').select('id').eq('id', listed)), []);
});

test('people can make their profile their own, and nobody else can', async () => {
  const [gus, hal, ivy] = await Promise.all(['gus', 'hal', 'ivy'].map(member));
  const edit = (who, id, row) => who.api.from('profiles').update(row).eq('id', id).select();
  const look = { avatar_path: `${gus.id}/avatar-1.jpg`, color: 'sage', favorite_ids: places.slice(0, 3), bio: 'hello' };
  must(await edit(gus, gus.id, look));
  const [seen] = must(await hal.api.from('profiles').select('avatar_path, color, favorite_ids, bio').eq('id', gus.id));
  assert.deepEqual(seen, look);
  refused(await edit(hal, gus.id, { color: 'rose' }), "changing someone's color");
  for (const bad of [{ avatar_path: `${hal.id}/x.jpg` }, { color: 'Not a color' }, { favorite_ids: [...places] }]) {
    assert.equal((await edit(gus, gus.id, bad)).error?.code, '23514', JSON.stringify(bad));
  }

  // A reported photo reaches moderators, who can clear it without suspending anyone.
  must(await admin.from('moderators').insert({ user_id: ivy.id }));
  must(await hal.api.rpc('report_content', { p_type: 'profile', p_id: gus.id, p_reason: 'sexual', p_note: null }));
  const report = must(await ivy.api.rpc('list_reports')).find((r) => r.target_id === gus.id);
  assert.equal(report.photo_path, look.avatar_path);
  must(await ivy.api.rpc('resolve_report', { p_type: 'profile', p_id: gus.id, p_outcome: 'removed' }));
  assert.deepEqual(must(await gus.api.from('profiles').select('avatar_path, bio, color').eq('id', gus.id)), [{ avatar_path: null, bio: null, color: 'sage' }]);
});

test('deleting an account removes the person and their visits', async () => {
  must(await cat.api.rpc('delete_account'));
  assert.equal(must(await ana.api.from('profiles').select('id').eq('id', cat.id)).length, 0);
  assert.equal(must(await ana.api.from('ratings').select('id').eq('user_id', cat.id)).length, 0);
  assert.ok((await cat.api.auth.signInWithPassword({ email: `cat-${run}@example.com`, password: 'correct horse 9' })).error);
});

// What each screen loads. Every one is a single call that returns only what it shows.

const page = async (who, name, args) => must(await who.rpc(name, args));
const cardFor = async (who, id) => (await page(who, 'bathrooms_by_id', { p_ids: [id] })).bathrooms[0];
const spot = async (who, venue, lat = 41.2, lng = -89.1) => {
  const id = randomUUID();
  must(await who.api.from('bathrooms').insert({
    id, venue: `${venue} ${run}`, name: 'Main', place_type: 'cafe', city: 'Peru', lat, lng, created_by: who.id,
  }));
  return id;
};

test('the database scores a list the same way the phone does', async () => {
  const eve = await member('eve');
  const ids = await Promise.all(Array.from({ length: 7 }, (_, i) => spot(eve, `Score ${i}`)));
  const phone = { liked: [], fine: [], disliked: [] };
  for (const [i, id] of ids.entries()) {
    const bucket = BUCKETS[i % 5 === 0 ? 2 : i % 2];
    phone[bucket].unshift(id);
    must(await rank(eve, id, bucket, 0));
  }
  const rows = must(await eve.api.from('ratings').select('bathroom_id, score').eq('user_id', eve.id));
  assert.deepEqual(new Map(rows.map((r) => [r.bathroom_id, r.score])), new Map(rows.map((r) => [r.bathroom_id, scoresOf(phone).get(r.bathroom_id)])));
});

test('totals follow every change, even when people rank at the same moment', async () => {
  const people = await Promise.all(['tot1', 'tot2', 'tot3', 'tot4'].map(member));
  const ids = await Promise.all(['A', 'B', 'C', 'D', 'E'].map((n) => spot(people[0], `Total ${n}`)));
  // Everyone ranks everything at once, in different orders: the way to find a deadlock.
  await Promise.all(people.flatMap((who, i) => ids.map(async (_, j) =>
    must(await rank(who, ids[(j * (i + 1) + i) % 5], j % 2 ? 'liked' : 'fine', 0, { p_amenities: i ? ['baby'] : ['baby', 'paid'] })))));

  const correct = async (left) => {
    const rows = must(await admin.from('ratings').select('bathroom_id, score, amenities').in('bathroom_id', ids));
    for (const b of must(await admin.from('bathrooms').select('*').in('id', ids))) {
      const mine = rows.filter((r) => r.bathroom_id === b.id);
      assert.equal(b.raters, mine.length);
      assert.equal(b.raters, left);
      assert.equal(b.score_sum.toFixed(1), mine.reduce((sum, r) => sum + r.score, 0).toFixed(1));
      assert.equal(b.tags.baby ?? 0, mine.filter((r) => r.amenities.includes('baby')).length);
      assert.equal(b.tags.paid ?? 0, mine.filter((r) => r.amenities.includes('paid')).length);
    }
  };
  await correct(4);
  await Promise.all(ids.map(async (id) => must(await people[0].api.rpc('unrank_bathroom', { p_bathroom_id: id }))));
  await correct(3);
  assert.equal(must(await admin.from('profiles').select('ranked').eq('id', people[1].id).single()).ranked, 5);
  must(await people[1].api.rpc('delete_account'));
  await correct(2);
  must(await admin.from('bathrooms').delete().eq('id', ids[0]));
  assert.equal(must(await admin.from('profiles').select('ranked').eq('id', people[2].id).single()).ranked, 4);
});

test('a bathroom card leaves out your own score and names only friends', async () => {
  const [ida, joe, kim] = await Promise.all(['ida', 'joe', 'kim'].map(member));
  const id = await spot(ida, 'Card');
  must(await rank(ida, id, 'liked', 0, { p_amenities: ['baby'] }));
  must(await rank(joe, id, 'fine', 0, { p_amenities: ['baby'] }));
  must(await rank(kim, id, 'disliked', 0));
  must(await ida.api.from('follows').insert({ follower_id: ida.id, followee_id: joe.id }));

  const seen = await cardFor(ida.api, id);
  assert.equal(seen.raters, 2);
  assert.equal(seen.score_sum, scoreAt('fine', 0, 1) + scoreAt('disliked', 0, 1));
  assert.equal(seen.tags.baby, 1);
  assert.deepEqual(seen.friends, [{ id: joe.id, score: scoreAt('fine', 0, 1) }]);
  const open = await cardFor(guest, id);
  assert.equal(open.raters, 3);
  const text = JSON.stringify([open, await page(guest, 'bathroom_page', { p_id: id })]);
  for (const who of [ida, joe, kim]) assert.equal(text.includes(who.id), false, 'a guest never learns who');

  const near = await page(guest, 'bathrooms_near', { p_lat: 41.2, p_lng: -89.1 });
  assert.ok(near.bathrooms.some((b) => b.id === id));
  assert.equal(near.reach, null);
  const found = await page(guest, 'search_bathrooms', { p_query: `Cárd ${run}`, p_lat: 0, p_lng: 0 });
  assert.deepEqual(found.bathrooms.map((b) => b.id), [id]);

  must(await ida.api.rpc('block_user', { p_user_id: joe.id }));
  assert.equal((await cardFor(ida.api, id)).friends, undefined);
});

test('the feed comes a page at a time, without repeats or blocked people', async () => {
  const [lou, max, ned] = await Promise.all(['lou', 'max', 'ned'].map(member));
  const ids = await Promise.all(Array.from({ length: 13 }, (_, i) => spot(max, `Feed ${i}`)));
  for (const who of [max, ned]) for (const id of ids) must(await rank(who, id, 'liked', 0));
  must(await lou.api.from('follows').insert({ follower_id: lou.id, followee_id: max.id }));
  must(await lou.api.from('follows').insert({ follower_id: lou.id, followee_id: ned.id }));

  const first = await page(lou.api, 'feed', { p_everyone: false });
  const second = await page(lou.api, 'feed', { p_everyone: false, p_after: first.next });
  assert.deepEqual([first.ids.length, second.ids.length, second.next], [20, 6, null]);
  assert.equal(new Set([...first.ids, ...second.ids]).size, 26);
  const when = new Map([...first.visits, ...second.visits].map((v) => [v.id, v.created_at]));
  const order = [...first.ids, ...second.ids].map((id) => when.get(id));
  assert.deepEqual(order, [...order].sort().reverse());
  // Everything needed to draw them came along.
  assert.deepEqual(new Set(first.people.map((p) => p.name)), new Set(['max', 'ned']));
  assert.ok(first.visits.every((v) => first.bathrooms.some((b) => b.id === v.bathroom_id)));

  must(await ned.api.rpc('block_user', { p_user_id: lou.id }));
  const calls = [
    ['feed', { p_everyone: true }], ['feed', { p_everyone: false }], ['bathroom_page', { p_id: ids[0] }],
    ['person_page', { p_id: ned.id }], ['find_people', { p_query: 'ned' }], ['people_to_follow', {}],
    ['leaderboard', { p_everyone: true }], ['home', {}], ['connections_page', { p_id: max.id, p_followers: true }],
  ];
  for (const [name, args] of calls) {
    assert.equal(JSON.stringify(await page(lou.api, name, args)).includes(ned.id), false, `${name} shows someone who blocked you`);
  }
});

test("a profile comes with its numbers, taste match and list in order", async () => {
  const [oli, pam, quin] = await Promise.all(['oli', 'pam', 'quin'].map(member));
  const ids = await Promise.all(['W', 'X', 'Y', 'Z'].map((n) => spot(oli, `Taste ${n}`)));
  for (const [i, id] of ids.entries()) {
    must(await rank(oli, id, 'liked', i));
    must(await rank(pam, id, 'liked', i === 3 ? 0 : i)); // agrees on three pairs of six
  }
  must(await oli.api.from('follows').insert({ follower_id: oli.id, followee_id: quin.id }));
  must(await quin.api.from('follows').insert({ follower_id: quin.id, followee_id: pam.id }));
  must(await pam.api.from('follows').insert({ follower_id: pam.id, followee_id: oli.id }));
  const seen = await page(oli.api, 'person_page', { p_id: pam.id });
  assert.deepEqual(seen.facts[pam.id], { ranked: 4, cities: 1, followers: 1, following: 1, mutual: 1 });
  assert.equal(seen.match, 50);
  assert.deepEqual(seen.areas, ['Peru']);
  const placeOf = new Map(seen.visits.map((v) => [v.id, v.bathroom_id]));
  assert.deepEqual(seen.ids.map((id) => placeOf.get(id)), [ids[3], ids[0], ids[1], ids[2]]);
  assert.equal(seen.people.find((p) => p.id === pam.id).follows_me, true);
  assert.deepEqual((await page(oli.api, 'person_page', { p_id: pam.id, p_city: 'Nowhere' })).ids, []);
  assert.equal((await page(oli.api, 'person_page', { p_id: quin.id })).match, null);
  // A friend of a friend comes first.
  assert.equal((await page(oli.api, 'people_to_follow')).ids[0], pam.id);

  assert.equal(await page(oli.api, 'handle_taken', { p_handle: `pam_${run}` }), true);
  assert.equal(await page(oli.api, 'handle_taken', { p_handle: `oli_${run}` }), false, 'your own is fine');
});

test('home, guides, visits and codes return what their screens show', async () => {
  const [ray, sue] = await Promise.all(['ray', 'sue'].map(member));
  const [a, b] = [await spot(ray, 'Home A'), await spot(ray, 'Home B')];
  must(await rank(ray, a, 'liked', 0));
  must(await sue.api.from('want_to_go').insert({ user_id: sue.id, bathroom_id: b }));
  const guideId = randomUUID();
  must(await ray.api.from('guides').insert({ id: guideId, owner_id: ray.id, title: 'Trip', area: `Peru ${run}`, stops: [{ bathroomId: a }, { bathroomId: b }] }));
  must(await sue.api.from('saved_guides').insert({ user_id: sue.id, guide_id: guideId }));

  const home = await page(sue.api, 'home');
  assert.deepEqual([home.want, home.saved, home.following, home.moderator], [[b], [guideId], [], false]);
  assert.deepEqual(home.guides.map((g) => g.id), [guideId]);
  assert.ok(home.people.some((p) => p.id === sue.id) && home.people.some((p) => p.id === ray.id));
  assert.deepEqual(Object.keys(await page(guest, 'home')), ['removed']);

  const listed = await page(sue.api, 'guides_page', { p_area: `Peru ${run}` });
  assert.deepEqual(listed.ids, [guideId]);
  const guide = await page(sue.api, 'guide_page', { p_id: guideId });
  assert.deepEqual(new Set(guide.bathrooms.map((x) => x.id)), new Set([a, b]));
  assert.deepEqual(guide.visits.map((v) => [v.bathroom_id, v.score]), [[a, 8.4]]);
  assert.deepEqual((await page(sue.api, 'bathroom_page', { p_id: a })).guide_ids, [guideId]);

  const [visitId] = (await page(sue.api, 'bathroom_page', { p_id: a })).ids;
  must(await sue.api.from('likes').insert({ rating_id: visitId, user_id: sue.id }));
  must(await sue.api.from('comments').insert({ rating_id: visitId, user_id: sue.id, text: 'Agreed' }));
  const visit = await page(ray.api, 'visit_page', { p_id: visitId });
  assert.deepEqual([visit.visits[0].likes, visit.visits[0].liked, visit.visits[0].comments], [1, false, 1]);
  assert.deepEqual(visit.comments.map((c) => c.text), ['Agreed']);

  must(await ray.api.rpc('add_code', { p_bathroom_id: b, p_code: '7788' }));
  for (const [who, code] of [[ray.api, '7788'], [sue.api, null], [guest, null]]) {
    const near = await page(who, 'codes_near', { p_lat: 41.2, p_lng: -89.1 });
    assert.ok(near.ids.includes(b) && near.total >= near.ids.length);
    assert.equal(near.codes.find((c) => c.bathroom_id === b).code, code);
    assert.equal((await page(who, 'bathroom_page', { p_id: b })).codes[0].code, code);
  }
  for (const [name, args] of [['feed', { p_everyone: true }], ['person_page', { p_id: ray.id }], ['find_people', { p_query: 'ray' }],
    ['visit_page', { p_id: visitId }], ['leaderboard', { p_everyone: true }], ['guide_page', { p_id: guideId }], ['handle_taken', { p_handle: 'ray' }]]) {
    refused(await guest.rpc(name, args), `a guest calling ${name}`);
  }
});
