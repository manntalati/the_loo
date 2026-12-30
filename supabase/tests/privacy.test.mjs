// What must never reach someone who isn't allowed it. Asked for every way there is: the
// tables, the screens' functions, and by knowing an id. See helpers.mjs for how to run it.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { admin, guest, member, must, refused, run } from './helpers.mjs';

const page = async (who, name, args) => must(await who.api.rpc(name, args));
const today = () => new Date().toISOString().slice(0, 10);
const LAT = 43.5, LNG = -91.5;

async function spot(who, venue, extra = {}) {
  const id = randomUUID();
  must(await who.api.from('bathrooms').insert({
    id, venue: `${venue} ${run}`, name: 'Main', place_type: 'cafe', city: `Secretville ${run}`, lat: LAT, lng: LNG, created_by: who.id, ...extra,
  }));
  return id;
}
const visit = async (who, place, extra = {}) =>
  must(await who.api.rpc('log_visit', {
    p_id: randomUUID(), p_bathroom_id: place, p_day: today(), p_clean: 5, p_supplies: 4, p_smell: 4, p_privacy: 5, ...extra,
  })).id;
const follow = (who, them) => who.api.rpc('request_follow', { p_user_id: them.id });
const setPrivate = async (who, on = true) => must(await who.api.rpc('set_private', { p_on: on }));

/** Everything the app and its public key can be asked that might mention a person's visits. */
async function everything(reader, { person, place, visitId, guideId }) {
  const said = {};
  for (const [table, column] of [
    ['visits', 'user_id'], ['ratings', 'user_id'], ['guides', 'owner_id'], ['follows', 'follower_id'], ['follows', 'followee_id'],
    ['profiles', 'id'], ['likes', 'user_id'], ['follow_requests', 'target_id'], ['privacy_settings', 'user_id'], ['added_places', 'user_id'],
    ['want_to_go', 'user_id'], ['blocks', 'blocker_id'],
  ]) said[`${table}.${column}`] = (await reader.api.from(table).select('*').eq(column, person.id)).data;
  said['visits.id'] = (await reader.api.from('visits').select('*').eq('id', visitId)).data;
  said['visits.with'] = (await reader.api.from('visits').select('*').contains('with_user_ids', [person.id])).data;
  said['likes.rating_id'] = (await reader.api.from('likes').select('*').eq('rating_id', visitId)).data;
  said['comments.rating_id'] = (await reader.api.from('comments').select('*').eq('rating_id', visitId)).data;
  said['guides.id'] = (await reader.api.from('guides').select('*').eq('id', guideId)).data;
  said.bathrooms = (await reader.api.from('bathrooms').select('created_by').eq('created_by', person.id)).data;
  for (const [name, args] of [
    ['feed', { p_everyone: true }], ['feed', { p_everyone: false }], ['bathroom_page', { p_id: place }], ['bathrooms_by_id', { p_ids: [place] }],
    ['bathrooms_near', { p_lat: LAT, p_lng: LNG }], ['search_bathrooms', { p_query: `${run}`, p_lat: LAT, p_lng: LNG }],
    ['visit_page', { p_id: visitId }], ['person_page', { p_id: person.id }], ['guide_page', { p_id: guideId }], ['guides_page', {}],
    ['connections_page', { p_id: person.id, p_followers: true }], ['connections_page', { p_id: person.id, p_followers: false }],
    ['leaderboard', { p_everyone: true }], ['leaderboard', { p_everyone: false }], ['people_to_follow', {}], ['home', {}],
    ['find_people', { p_query: person.handle }], ['guest_ratings', {}],
  ]) said[`${name} ${JSON.stringify(args)}`] = (await reader.api.rpc(name, args)).data;
  // Only repeats the id it was asked about.
  delete said[`visit_page ${JSON.stringify({ p_id: visitId })}`]?.comments_for;
  return said;
}

/** Fails if anything a reader got says more about someone than their name, username, photo and color. */
function onlyTheName(said, person, who, { nothing = false } = {}) {
  for (const [from, data] of Object.entries(said)) {
    if (from === 'home {}' && data) delete data.following;
    const walk = (value, path) => {
      if (Array.isArray(value)) return value.forEach((x, i) => walk(x, `${path}[${i}]`));
      if (!value || typeof value !== 'object') {
        // connections_page and person_page are asked about them by id, and may say who that is.
        if (typeof value === 'string' && value.includes(person.id) && !(path.endsWith('.id') || /\.ids\[\d+\]$/.test(path) || path.endsWith('.avatar_path'))) {
          assert.fail(`${who}: ${from} names them at ${path}`);
        }
        return;
      }
      assert.equal(Object.keys(value).includes(person.id), false, `${who}: ${from} has numbers about them at ${path}`);
      if (value.id === person.id) {
        assert.equal(nothing, false, `${who}: ${from} finds them at ${path}`);
        const extra = Object.keys(value).filter((k) => !['id', 'name', 'handle', 'avatar_path', 'color', 'private', 'follows_me'].includes(k));
        assert.deepEqual(extra, [], `${who}: ${from} says ${extra} at ${path}`);
      }
      for (const [key, x] of Object.entries(value)) walk(x, `${path}.${key}`);
    };
    walk(data, '');
  }
}
const saysNothingOf = (said, secret, who, what) => {
  for (const [from, data] of Object.entries(said)) assert.equal(JSON.stringify(data ?? null).includes(secret), false, `${who}: ${from} shows ${what}`);
};

let pru, fan, exfan, stranger, foe, nobody;
before(async () => {
  [pru, fan, exfan, stranger, foe] = await Promise.all(['pru', 'fan', 'exfan', 'strang', 'foe'].map(member));
  pru.handle = `pru_${run}`;
  nobody = { api: guest, id: null };
});

test('a private profile shows followers everything and everyone else a name', async () => {
  must(await pru.api.from('profiles').update({ bio: `Bio of ${run}` }).eq('id', pru.id));
  const place = await spot(pru, 'Hideout');
  const visitId = await visit(pru, place, { p_caption: `caption-${run}` });
  must(await pru.api.from('profiles').update({ favorite_ids: [place] }).eq('id', pru.id));
  const guideId = randomUUID();
  must(await pru.api.from('guides').insert({ id: guideId, owner_id: pru.id, title: `guide-${run}`, area: 'Here', stops: [{ bathroomId: place }] }));
  for (const who of [fan, exfan, foe]) assert.equal(must(await follow(who, pru)), 'following');
  must(await fan.api.from('likes').insert({ rating_id: visitId, user_id: fan.id }));
  must(await fan.api.from('comments').insert({ rating_id: visitId, user_id: fan.id, text: `comment-${run}` }));
  const about = { person: pru, place, visitId, guideId };

  // Public: a stranger can see it. Otherwise the checks below would pass for the wrong reason.
  assert.ok(JSON.stringify(await everything(stranger, about)).includes(`caption-${run}`));

  await setPrivate(pru);
  must(await pru.api.from('follows').delete().match({ follower_id: exfan.id, followee_id: pru.id }));
  must(await pru.api.rpc('block_user', { p_user_id: foe.id }));

  const mine = JSON.stringify(await everything(fan, about));
  for (const secret of [`caption-${run}`, `guide-${run}`, `comment-${run}`, `Bio of ${run}`]) assert.ok(mine.includes(secret), `a follower still sees ${secret}`);

  for (const [who, reader] of Object.entries({ stranger, 'an ex-follower': exfan, 'someone blocked': foe, 'a guest': nobody })) {
    const said = await everything(reader, about);
    onlyTheName(said, pru, who, { nothing: reader === foe || reader === nobody });
    for (const secret of [visitId, `caption-${run}`, `guide-${run}`, `comment-${run}`, `Bio of ${run}`]) saysNothingOf(said, secret, who, secret);
  }

  // Knowing the ids doesn't help either.
  for (const reader of [stranger, exfan, foe]) {
    refused(await reader.api.from('follows').insert({ follower_id: reader.id, followee_id: pru.id }), 'following without asking');
    refused(await reader.api.from('likes').insert({ rating_id: visitId, user_id: reader.id }), 'liking');
    refused(await reader.api.from('comments').insert({ rating_id: visitId, user_id: reader.id, text: 'hi' }), 'commenting');
  }
  assert.equal((await page(stranger, 'person_page', { p_id: pru.id })).match, null);
  // The place's own numbers still count it, without saying whose it is.
  assert.equal((await page(stranger, 'bathrooms_by_id', { p_ids: [place] })).bathrooms[0].raters, 1);
});

test('someone private is found by name, never by city, and never suggested', async () => {
  const [hid, near] = await Promise.all(['hid', 'near'].map(member));
  const city = `Nookton${run}`;
  must(await hid.api.from('profiles').update({ city }).eq('id', hid.id));
  must(await near.api.from('profiles').update({ city }).eq('id', near.id));
  await setPrivate(hid);
  assert.ok((await page(near, 'find_people', { p_query: `hid_${run}` })).ids.includes(hid.id));
  assert.deepEqual((await page(near, 'find_people', { p_query: city })).ids, []);
  assert.equal((await page(near, 'people_to_follow')).ids.includes(hid.id), false);
  refused(await near.api.from('profiles').select('id').eq('city', city).neq('id', near.id), 'filtering by city');
  must(await near.api.rpc('block_user', { p_user_id: hid.id }));
  assert.equal(must(await near.api.rpc('list_blocked'))[0].city, '');
});

test('following someone private takes their say-so', async () => {
  const [own, ask, spy] = await Promise.all(['own', 'ask', 'spy'].map(member));
  await setPrivate(own);
  assert.equal(must(await follow(ask, own)), 'requested');
  assert.equal(must(await follow(ask, own)), 'requested', 'asking twice is asking once');
  assert.deepEqual((await page(ask, 'my_privacy')).requested, [own.id]);
  assert.equal((await page(own, 'my_privacy')).waiting.length, 1);
  const waiting = await page(own, 'requests_page');
  assert.deepEqual([waiting.ids, waiting.people.map((p) => p.name), waiting.next], [[ask.id], ['ask'], null]);

  // Nobody else can see it, answer it, or make one up.
  refused(await spy.api.from('follow_requests').select('*'), "reading someone's requests");
  refused(await spy.api.from('follow_requests').delete().eq('target_id', own.id).select(), "declining for someone");
  refused(await ask.api.rpc('approve_follow', { p_user_id: ask.id }), 'approving yourself');
  refused(await spy.api.rpc('approve_follow', { p_user_id: ask.id }), "approving someone else's");
  refused(await own.api.rpc('approve_follow', { p_user_id: spy.id }), 'approving someone who never asked');
  refused(await ask.api.from('follow_requests').insert({ requester_id: ask.id, target_id: own.id }), 'adding a request by hand');
  refused(await spy.api.from('follow_requests').insert({ requester_id: own.id, target_id: spy.id }), 'forging a request');
  refused(await ask.api.from('profiles').update({ private: false }).eq('id', own.id).select(), 'opening a profile');
  assert.ok((await ask.api.from('profiles').update({ private: true }).eq('id', ask.id)).error, 'only through set_private');
  refused(await guest.rpc('request_follow', { p_user_id: own.id }), 'a guest asking');
  for (const [name, args] of [['my_privacy'], ['requests_page'], ['set_private', { p_on: true }], ['approve_follow', { p_user_id: ask.id }], ['set_visit_only_me', { p_visit_id: ask.id, p_only_me: false }]]) {
    assert.ok((await guest.rpc(name, args)).error, `a guest calling ${name}`);
  }

  must(await own.api.rpc('approve_follow', { p_user_id: ask.id }));
  assert.equal(must(await ask.api.from('follows').select('*').eq('followee_id', own.id)).length, 1);
  assert.equal((await page(own, 'my_privacy')).waiting.length, 0);
  assert.ok((await page(own, 'connections_page', { p_id: own.id, p_followers: true })).ids.includes(ask.id));

  // Declining leaves nothing, and they can ask again.
  must(await follow(spy, own));
  must(await own.api.from('follow_requests').delete().match({ requester_id: spy.id, target_id: own.id }));
  assert.deepEqual((await page(spy, 'my_privacy')).requested, []);

  // Turning it off drops who's waiting instead of letting them in.
  must(await follow(spy, own));
  await setPrivate(own, false);
  assert.equal((await page(own, 'my_privacy')).waiting.length, 0);
  assert.deepEqual(must(await own.api.from('follows').select('follower_id').eq('followee_id', own.id)).map((f) => f.follower_id), [ask.id]);
  assert.equal(must(await follow(spy, own)), 'following');

  // A stranger can't remove a follower. The person followed can.
  refused(await spy.api.from('follows').delete().match({ follower_id: ask.id, followee_id: own.id }).select(), "removing someone else's follower");
  must(await own.api.from('follows').delete().match({ follower_id: spy.id, followee_id: own.id }));
  assert.deepEqual(must(await own.api.from('follows').select('follower_id').eq('followee_id', own.id)).map((f) => f.follower_id), [ask.id]);
});

test('I see who follows me even when their profile is private', async () => {
  const [seen, shy] = await Promise.all(['seen', 'shy'].map(member));
  must(await follow(shy, seen));
  await setPrivate(shy);
  const list = await page(seen, 'connections_page', { p_id: seen.id, p_followers: true });
  assert.deepEqual(list.ids, [shy.id]);
  const card = list.people.find((p) => p.id === shy.id);
  assert.deepEqual([card.private, card.follows_me, card.city], [true, true, undefined]);
  // But not who else they follow, and nobody else learns that they follow me.
  refused(await stranger.api.from('follows').select('*').eq('followee_id', seen.id), 'finding a private follower');
});

test('an "only me" visit reaches nobody, not even as a number', async () => {
  const [ivo, pal] = await Promise.all(['ivo', 'pal'].map(member));
  ivo.handle = `ivo_${run}`;
  must(await follow(pal, ivo));
  must(await follow(ivo, pal));
  const place = await spot(pal, 'Quiet');
  const visitId = await visit(ivo, place, { p_only_me: true, p_caption: `hush-${run}`, p_with_user_ids: [pal.id], p_amenities: ['baby'] });
  const guideId = randomUUID();

  const card = async (who) => must(await who.rpc('bathrooms_by_id', { p_ids: [place] })).bathrooms[0];
  const silent = async (why) => {
    for (const [who, reader] of Object.entries({ 'a follower': pal, stranger, 'a guest': nobody })) {
      const said = await everything(reader, { person: ivo, place, visitId, guideId });
      saysNothingOf(said, visitId, `${why}, ${who}`, 'the visit');
      saysNothingOf(said, `hush-${run}`, `${why}, ${who}`, 'the note');
      const seen = await card(reader.api);
      assert.deepEqual([seen.raters, Number(seen.score_sum), seen.tags, seen.friends], [0, 0, {}, undefined], `${why}: totals for ${who}`);
    }
    assert.equal((await page(pal, 'person_page', { p_id: ivo.id })).facts[ivo.id].ranked, 0, `${why}: how many ranked`);
    assert.equal((await page(pal, 'person_page', { p_id: ivo.id })).facts[ivo.id].cities, 0);
  };
  await silent('from the start');
  assert.equal((await page(ivo, 'visit_page', { p_id: visitId })).visits[0].only_me, true, 'I still see my own');
  must(await ivo.api.from('profiles').update({ favorite_ids: [place] }).eq('id', ivo.id));
  assert.deepEqual(must(await pal.api.from('profiles').select('favorite_ids').eq('id', ivo.id).single()).favorite_ids, []);

  // Shown, liked and commented on, then taken back.
  must(await ivo.api.rpc('set_visit_only_me', { p_visit_id: visitId, p_only_me: false }));
  assert.equal((await card(pal.api)).raters, 1);
  must(await pal.api.from('likes').insert({ rating_id: visitId, user_id: pal.id }));
  must(await pal.api.from('comments').insert({ rating_id: visitId, user_id: pal.id, text: 'nice' }));
  must(await ivo.api.from('profiles').update({ favorite_ids: [place] }).eq('id', ivo.id));
  refused(await pal.api.rpc('set_visit_only_me', { p_visit_id: visitId, p_only_me: true }), "hiding someone else's visit");
  must(await ivo.api.rpc('set_visit_only_me', { p_visit_id: visitId, p_only_me: true }));
  for (const table of ['likes', 'comments']) refused(await stranger.api.from(table).select('*').eq('rating_id', visitId), `${table} on a hidden visit`);
  // Mine to delete, though I can't open the visit any more.
  assert.equal(must(await pal.api.from('comments').delete().eq('rating_id', visitId).select()).length, 1);
  must(await pal.api.from('likes').delete().eq('rating_id', visitId));
  await silent('after hiding it again');
  assert.deepEqual(must(await pal.api.from('profiles').select('favorite_ids').eq('id', ivo.id).single()).favorite_ids, []);
  refused(await pal.api.rpc('report_content', { p_type: 'rating', p_id: visitId, p_reason: 'spam', p_note: null }), 'reporting a hidden visit');
  must(await ivo.api.rpc('delete_visit', { p_id: visitId }));
  assert.equal((await card(guest)).raters, 0);
});

test('nobody but me can read what new visits start as', async () => {
  const [kit, lee] = await Promise.all(['kit', 'lee'].map(member));
  assert.equal((await page(kit, 'my_privacy')).only_me, false);
  must(await kit.api.from('privacy_settings').upsert({ user_id: kit.id, only_me: true }));
  assert.equal((await page(kit, 'my_privacy')).only_me, true);
  refused(await lee.api.from('privacy_settings').select('*'), "reading someone's settings");
  refused(await lee.api.from('privacy_settings').upsert({ user_id: kit.id, only_me: false }), "changing someone's settings");
  refused(await guest.from('privacy_settings').select('*'), 'a guest reading settings');
});

test('others get the day of a visit, never the time', async () => {
  const [ada, bob] = await Promise.all(['ada', 'bob'].map(member));
  const place = await spot(ada, 'Clock');
  await visit(ada, place);
  const midnight = /T00:00:00(\.0+)?(\+00:00|Z)$/;
  for (const [table, column] of [['visits', 'user_id'], ['ratings', 'user_id']]) {
    const rows = must(await bob.api.from(table).select('created_at').eq(column, ada.id));
    assert.equal(rows.length, 1);
    assert.match(rows[0].created_at, midnight, table);
  }
  assert.match(must(await guest.from('bathrooms').select('created_at').eq('id', place).single()).created_at, midnight);
  const { visits } = await page(bob, 'person_page', { p_id: ada.id }).then(() => page(bob, 'bathroom_page', { p_id: place }));
  assert.match(visits[0].created_at, midnight);
});

test('someone can only be named by a person they follow, and leaves when they turn private', async () => {
  const [tag, yes, not, bye, end] = await Promise.all(['tag', 'yes', 'not', 'bye', 'end'].map(member));
  for (const who of [yes, bye, end]) must(await follow(who, tag));
  const named = async () => must(await stranger.api.from('visits').select('with_user_ids').eq('user_id', tag.id).order('id')).map((v) => v.with_user_ids);
  const place = await spot(tag, 'Together');
  await visit(tag, place, { p_with_user_ids: [yes.id, not.id, bye.id, end.id, tag.id, randomUUID()] });
  assert.deepEqual(await named(), [[yes.id, bye.id, end.id]], 'not a stranger, me, or nobody');

  must(await bye.api.rpc('block_user', { p_user_id: tag.id }));
  assert.deepEqual(await named(), [[yes.id, end.id]]);
  must(await end.api.rpc('delete_account'));
  assert.deepEqual(await named(), [[yes.id]]);
  const before = must(await admin.from('ratings').select('*').eq('user_id', tag.id));
  await setPrivate(yes);
  assert.deepEqual(await named(), [[]]);
  assert.deepEqual(must(await admin.from('ratings').select('*').eq('user_id', tag.id)), before, 'their list is as it was');
  await visit(tag, await spot(tag, 'Again'), { p_with_user_ids: [yes.id] });
  assert.deepEqual(await named(), [[], []]);
});

test('turning private while friends are naming me leaves my name nowhere', async () => {
  const star = await member('star');
  const friends = await Promise.all(Array.from({ length: 6 }, (_, i) => member(`mate${i}`)));
  const places = await Promise.all(friends.map((f, i) => spot(f, `Rush ${i}`)));
  for (const f of friends) must(await follow(star, f));
  await Promise.all([
    ...friends.flatMap((f, i) => places.map((_, j) => visit(f, places[(i + j) % 6], { p_with_user_ids: [star.id] }))),
    setPrivate(star),
  ]);
  assert.deepEqual(must(await admin.from('visits').select('id').contains('with_user_ids', [star.id])), []);
});

test('friends saving, going private, blocking and leaving all at once never get stuck', async () => {
  const crew = await Promise.all(Array.from({ length: 6 }, (_, i) => member(`crew${i}`)));
  const places = await Promise.all(crew.map((c, i) => spot(c, `Crowd ${i}`)));
  await Promise.all(crew.flatMap((a) => crew.filter((b) => b !== a).map(async (b) => must(await follow(a, b)))));
  const save = (who, i, n) => visit(who, places[(i + n) % 6], { p_with_user_ids: crew.filter((c) => c !== who).map((c) => c.id) });
  for (let round = 0; round < 3; round++) {
    await Promise.all([
      ...crew.flatMap((c, i) => [0, 1, 2].map((n) => save(c, i, n + round))),
      ...crew.slice(0, 3).map((c) => setPrivate(c, round !== 1)),
      crew[3].api.rpc('block_user', { p_user_id: crew[round].id }).then(must),
    ]);
  }
  const gone = [crew[4], crew[5]];
  await Promise.all([
    ...crew.slice(0, 4).map((c, i) => save(c, i, 1)),
    ...crew.slice(0, 2).map((c) => setPrivate(c)),
    ...gone.map(async (c) => must(await c.api.rpc('delete_account'))),
  ]);
  for (const c of [crew[0], crew[1], ...gone]) {
    assert.deepEqual(must(await admin.from('visits').select('id').contains('with_user_ids', [c.id])), []);
  }
});

test('blocking and leaving clear requests both ways', async () => {
  const [uma, vic, wes] = await Promise.all(['uma', 'vic', 'wes'].map(member));
  for (const who of [uma, vic, wes]) await setPrivate(who);
  must(await follow(vic, uma));
  must(await follow(uma, vic));
  must(await follow(wes, uma));
  must(await uma.api.rpc('block_user', { p_user_id: vic.id }));
  assert.deepEqual(must(await admin.from('follow_requests').select('requester_id').or(`requester_id.eq.${vic.id},target_id.eq.${vic.id}`)), []);
  refused(await follow(vic, uma), 'asking after being blocked');
  refused(await vic.api.rpc('find_people', { p_query: `uma_${run}` }).then(({ data }) => ({ data: data.ids })), 'searching after being blocked');

  must(await uma.api.from('privacy_settings').upsert({ user_id: uma.id, only_me: true }));
  const place = await spot(uma, 'Left behind');
  must(await uma.api.rpc('delete_account'));
  for (const [table, column] of [['follow_requests', 'target_id'], ['privacy_settings', 'user_id'], ['added_places', 'user_id'], ['visits', 'user_id']]) {
    assert.deepEqual(must(await admin.from(table).select('*').eq(column, uma.id)), [], table);
  }
  assert.equal(must(await guest.from('bathrooms').select('id').eq('id', place)).length, 1, 'the place stays');
});

test('who added a place is known only to them', async () => {
  const [amy, bo] = await Promise.all(['amy', 'bo'].map(member));
  const place = await spot(amy, 'Added');
  const listed = await spot(amy, 'Listed', { unconfirmed: true });
  for (const reader of [guest, bo.api, amy.api]) {
    for (const row of must(await reader.from('bathrooms').select('*').in('id', [place, listed]))) assert.equal(row.created_by, null);
  }
  assert.deepEqual((await page(amy, 'my_privacy')).added, [place], 'not the one from the map');
  refused(await bo.api.from('added_places').select('*'), 'asking who added places');
  refused(await bo.api.from('bathrooms').insert({ id: randomUUID(), venue: 'Fake', name: 'Main', place_type: 'cafe', city: 'X', lat: 1, lng: 1, created_by: amy.id }), "adding a place in someone's name");
  refused(await guest.rpc('guest_ratings'), 'the old list of who ranked what');
});

test('photos open only for people who can see the visit', async (t) => {
  const [zed, yan, xi] = await Promise.all(['zed', 'yan', 'xi'].map(member));
  const photos = (who) => who.api.storage.from('photos');
  const jpg = new Blob([new Uint8Array([255, 216, 255, 217])], { type: 'image/jpeg' });
  const [shot, face] = [`${zed.id}/${randomUUID()}.jpg`, `${zed.id}/avatar-${randomUUID()}.jpg`];
  const { error } = await photos(zed).upload(shot, jpg);
  if (error?.message.includes('no storage')) return t.skip('no storage in this stack');
  assert.equal(error, null);
  must(await photos(zed).upload(face, jpg));
  must(await zed.api.from('profiles').update({ avatar_path: face }).eq('id', zed.id));
  const place = await spot(zed, 'Pictured');
  const visitId = await visit(zed, place, { p_photo_path: shot });
  must(await follow(yan, zed));

  /** What the app does: asks for links to several at once, then opens them. */
  const opens = async (who, path) => {
    const { data } = await photos(who).createSignedUrls([path], 60);
    const link = data?.[0]?.signedUrl;
    const direct = await photos(who).download(path);
    const open = link ? (await fetch(link)).ok : false;
    assert.equal(open, direct.error == null, 'a link and a download follow the same rule');
    return open;
  };
  const who = async (path) => [await opens(zed, path), await opens(yan, path), await opens(xi, path)];
  assert.deepEqual(await who(shot), [true, true, true]);
  assert.equal((await fetch(photos(zed).getPublicUrl(shot).data.publicUrl)).ok, false, 'there are no open links');
  assert.equal(await opens(nobody, shot), false);
  assert.equal(await opens(nobody, face), false);

  must(await zed.api.rpc('set_private', { p_on: true }));
  assert.deepEqual(await who(shot), [true, true, false]);
  assert.deepEqual(await who(face), [true, true, true], 'a profile photo is for everyone signed in');
  assert.equal(must(await photos(xi).list(zed.id)).some((f) => shot.endsWith(f.name)), false, 'or listed');
  must(await zed.api.rpc('set_visit_only_me', { p_visit_id: visitId, p_only_me: true }));
  assert.deepEqual(await who(shot), [true, false, false]);
  must(await zed.api.rpc('block_user', { p_user_id: xi.id }));
  assert.deepEqual(await who(face), [true, true, false]);
  // Naming a file like a profile photo doesn't open someone else's.
  refused(await photos(xi).upload(`${zed.id}/avatar-x.jpg`, jpg), "writing to someone's folder");
});

test('everything someone adds is marked while they turn private and back', async () => {
  const [sky, ...friends] = await Promise.all(['sky', 'fr1', 'fr2', 'fr3'].map(member));
  const places = await Promise.all(Array.from({ length: 6 }, (_, i) => spot(sky, `Flip ${i}`)));
  for (const on of [true, false, true]) {
    await Promise.all([
      ...places.map((place) => visit(sky, place)),
      ...places.map((place) => sky.api.from('guides').insert({ id: randomUUID(), owner_id: sky.id, title: 'G', area: 'A', stops: [{ bathroomId: place }] }).then(must)),
      ...friends.map(async (f) => void must(await follow(f, sky))),
      ...friends.map(async (f) => void must(await follow(sky, f))),
      setPrivate(sky, on),
    ]);
    const flags = async (table, column, flag) => [...new Set(must(await admin.from(table).select(flag).eq(column, sky.id)).map((r) => r[flag]))];
    for (const [table, column, flag] of [
      ['visits', 'user_id', 'locked'], ['ratings', 'user_id', 'locked'], ['guides', 'owner_id', 'locked'],
      ['follows', 'follower_id', 'follower_locked'], ['follows', 'followee_id', 'followee_locked'],
    ]) {
      const found = await flags(table, column, flag);
      assert.ok(found.length === 0 || (found.length === 1 && found[0] === on), `${table}.${flag} is ${found} after turning it ${on}`);
    }
  }
  refused(await sky.api.from('guides').update({ locked: false }).eq('owner_id', sky.id).select(), 'unlocking a guide by hand');
  refused(await friends[0].api.from('follows').insert({ follower_id: friends[0].id, followee_id: friends[1].id, followee_locked: false }), 'writing the flag');
});
