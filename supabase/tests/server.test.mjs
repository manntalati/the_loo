// Runs against a local Supabase: `npx supabase start`, then `npm run test:server`.
// Uses the same public key the app does, so passing here means the rules hold for
// anyone who takes the key out of the app.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { createClient } from '@supabase/supabase-js';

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
