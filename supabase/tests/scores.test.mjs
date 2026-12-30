// Visits, and the scores and lists worked out from them. See server.test.mjs.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { TAP_KEYS, placeIn, rankedFrom, removeFrom, tiesWith, visitScore, withVisit, withoutVisit } from '../../lib/ranking.ts';
import { admin, guest, member, must, refused, run } from './helpers.mjs';

/** A date near the server's, which keeps UTC. */
const day = (ago = 0) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
const page = async (who, name, args) => must(await who.rpc(name, args));
const tapsOf = (text) => Object.fromEntries(TAP_KEYS.map((key, i) => [key, Number(text[i])]));
const log = (who, bathroomId, taps, extra = {}) => {
  const { clean, supplies, smell, privacy } = tapsOf(taps);
  return who.api.rpc('log_visit', {
    p_id: randomUUID(), p_bathroom_id: bathroomId, p_day: day(), p_clean: clean, p_supplies: supplies, p_smell: smell, p_privacy: privacy, ...extra,
  });
};
const spots = async (who, count, extra = {}) => {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: randomUUID(), venue: `Visit ${i} ${run}`, name: 'Main', place_type: 'cafe', city: 'Peru', lat: 45.3, lng: -70.2, created_by: who.id, ...extra,
  }));
  must(await who.api.from('bathrooms').insert(rows));
  return rows.map((r) => r.id);
};
/** Visits from other days, which only the server's own key can add. */
const add = async (who, bathroomId, scores) =>
  must(await admin.from('visits').insert(scores.map(([ago, score, extra]) => ({ user_id: who.id, bathroom_id: bathroomId, day: day(ago), score, ...extra }))));
const ratingOf = async (reader, who, bathroomId) =>
  must(await reader.from('ratings').select('*').eq('user_id', who.id).eq('bathroom_id', bathroomId)).at(0);
const card = async (who, id) => (await page(who, 'bathrooms_by_id', { p_ids: [id] })).bathrooms[0];
/** Repeatable, so a failure can be looked into. */
const dice = (seed) => (n) => (seed = (seed * 48271) % 2147483647) % n;
/** A visit as the phone keeps it. */
const asPhone = (v) => ({ bathroomId: v.bathroom_id, day: v.day, score: v.score, amenities: v.amenities ?? [], onlyMe: v.only_me });

let amy, bob, cal;
before(async () => {
  [amy, bob, cal] = await Promise.all(['amy', 'bob', 'cal'].map(member));
});

/** Every list is in order with no gaps, and every total adds up. */
async function consistent(bathroomIds, people) {
  const ratings = must(await admin.from('ratings').select('*').in('user_id', people));
  for (const user of people) {
    for (const bucket of ['liked', 'fine', 'disliked']) {
      for (const only_me of [false, true]) {
        const list = ratings.filter((r) => r.user_id === user && r.bucket === bucket && r.only_me === only_me).sort((a, b) => a.position - b.position);
        assert.deepEqual(list.map((r) => r.position - (only_me ? 1e6 : 0)), list.map((_, i) => i));
        assert.ok(list.every((r, i) => i === 0 || list[i - 1].score >= r.score), 'best first');
      }
    }
    for (const r of ratings) assert.equal(r.bucket, r.score >= 6.7 ? 'liked' : r.score >= 3.4 ? 'fine' : 'disliked');
  }
  // A few at a time, so the address isn't too long.
  const groups = Array.from({ length: Math.ceil(bathroomIds.length / 100) }, (_, i) => bathroomIds.slice(i * 100, i * 100 + 100));
  const bathrooms = await Promise.all(groups.map((ids) => admin.from('bathrooms').select('*').in('id', ids)));
  for (const b of bathrooms.flatMap(must)) {
    const here = ratings.filter((r) => r.bathroom_id === b.id && !r.only_me);
    assert.equal(b.raters, here.length);
    assert.equal(b.score_sum.toFixed(1), here.reduce((sum, r) => sum + r.score, 0).toFixed(1));
    assert.equal(b.tags.bidet ?? 0, here.filter((r) => r.amenities.includes('bidet')).length);
  }
  for (const p of must(await admin.from('profiles').select('id, ranked').in('id', people))) {
    assert.equal(p.ranked, ratings.filter((r) => r.user_id === p.id && !r.only_me).length);
  }
}

test('newer visits count for more', async () => {
  const [id] = await spots(amy, 1);
  await add(amy, id, [[364, 9], [182, 8]]);
  // Half a year apart, so weights of 1 and 2: 8.33.
  assert.equal((await ratingOf(amy.api, amy, id)).score, 8.3);
  await add(amy, id, [[0, 4]]);
  const rating = await ratingOf(amy.api, amy, id);
  assert.deepEqual([rating.score, rating.bucket], [5.9, 'fine']);
});

test('taps score the same on the phone and the server', async () => {
  const [id] = await spots(amy, 1);
  // The score depends only on what the four add up to, so this is every score there is.
  for (let sum = 4; sum <= 20; sum++) {
    const taps = [0, 1, 2, 3].map((k) => 1 + Math.min(4, Math.max(0, sum - 4 - k * 4))).join('');
    const logged = must(await log(amy, id, taps));
    assert.deepEqual(logged, { id: logged.id, score: visitScore(tapsOf(taps)), average: visitScore(tapsOf(taps)), visits: 1 }, taps);
  }
});

test('phone and server agree on thousands of random visits', async () => {
  const who = await member('randy');
  const ids = await spots(who, 400);
  const random = dice(2026);
  const visits = ids.flatMap((bathroom_id) =>
    [...new Set(Array.from({ length: 1 + random(12) }, () => random(random(2) ? 60 : 2500)))].map((ago) => ({
      id: randomUUID(), user_id: who.id, bathroom_id, day: day(ago), score: random(101) / 10, only_me: random(5) === 0,
      amenities: random(2) ? ['bidet'] : [], conditions: [], with_user_ids: [],
    })));
  must(await admin.from('visits').insert(visits));
  const { visits: rows } = await page(who.api, 'home');
  assert.equal(rows.length, 400);
  let several = 0;
  for (const row of rows) {
    const here = visits.filter((v) => v.bathroom_id === row.bathroom_id).map(asPhone);
    const phone = rankedFrom(here);
    several += here.length > 1;
    assert.deepEqual([row.score, row.visits, row.last_day, row.only_me, row.amenities], [phone.score, phone.visits, phone.lastDay, phone.onlyMe, phone.amenities], JSON.stringify(here));
    // And from here the phone can carry on by itself.
    const next = { bathroomId: row.bathroom_id, day: day(-1), score: random(101) / 10, amenities: [], onlyMe: false };
    const known = { id: row.bathroom_id, score: row.score, visits: row.visits, lastDay: row.last_day, total: row.total, weight: row.weight, amenities: row.amenities, onlyMe: row.only_me };
    assert.equal(withVisit(known, next).score, rankedFrom([...here, next]).score);
  }
  assert.ok(several > 300 && visits.length > 2000, `${visits.length} visits`);
  await consistent(ids, [who.id]);
});

test('a long run of logging, answering, changing and deleting leaves both with the same list', async () => {
  const who = await member('runa');
  const ids = await spots(who, 9);
  const random = dice(99);
  let list = [];
  let visits = [];
  for (let step = 0; step < 220; step++) {
    const bathroomId = ids[random(9)];
    const here = visits.filter((v) => v.bathroomId === bathroomId);
    const place = list.find((r) => r.id === bathroomId);
    const roll = random(10);
    if (roll === 0) {
      must(await who.api.rpc('unrank_bathroom', { p_bathroom_id: bathroomId }));
      list = removeFrom(list, bathroomId);
      visits = visits.filter((v) => v.bathroomId !== bathroomId);
    } else if (roll < 3 && here.length) {
      const gone = here[random(here.length)];
      must(await who.api.rpc('delete_visit', { p_id: gone.id }));
      visits = visits.filter((v) => v !== gone);
      const left = withoutVisit(place, gone, here.filter((v) => v !== gone));
      list = left ? placeIn(list, left) : removeFrom(list, bathroomId);
    } else {
      // Few different scores, so there are plenty of ties.
      const taps = ['5555', '5555', '4444', '1111', '3333', '5511'][random(6)];
      const when = day(random(3) - 1);
      const today = here.find((v) => v.day === when);
      const visit = { id: randomUUID(), bathroomId, day: when, score: visitScore(tapsOf(taps)), amenities: random(2) ? ['bidet'] : [], onlyMe: random(4) === 0 };
      const rest = place && today ? withoutVisit(place, today, here.filter((v) => v !== today)) : (place ?? null);
      const next = withVisit(rest, visit);
      const ties = tiesWith(list, next).length;
      const tie = ties && random(3) ? random(ties + 1) : null;
      const logged = must(await log(who, bathroomId, taps, { p_id: visit.id, p_day: when, p_index: tie, p_amenities: visit.amenities, p_only_me: visit.onlyMe }));
      assert.deepEqual([logged.id, logged.average, logged.visits], [today?.id ?? visit.id, next.score, next.visits], `step ${step}`);
      visits = [...visits.filter((v) => v !== today), { ...visit, id: logged.id }];
      list = placeIn(list, next, tie);
    }
    const { visits: rows } = await page(who.api, 'home');
    const server = rows.sort((a, b) => b.score - a.score || a.position - b.position);
    assert.deepEqual(server.map((r) => [r.bathroom_id, r.score, r.visits, r.only_me]), list.map((r) => [r.id, r.score, r.visits, r.onlyMe]), `step ${step}`);
  }
  await consistent(ids, [who.id]);
});

test('one visit a day to each place, on the day it is where you are', async () => {
  const [id] = await spots(amy, 1);
  const first = must(await log(amy, id, '5555', { p_caption: 'Perfect' }));
  const again = must(await log(amy, id, '3333', { p_caption: 'I was wrong' }));
  assert.deepEqual([again.id, again.score, again.average, again.visits], [first.id, 5, 5, 1]);
  assert.deepEqual(must(await amy.api.from('visits').select('caption, clean').eq('bathroom_id', id)), [{ caption: 'I was wrong', clean: 3 }]);
  assert.equal(must(await log(amy, id, '3333', { p_day: day(1) })).visits, 2);
  assert.equal(must(await log(amy, id, '3333', { p_day: day(-1) })).visits, 3);
  for (const bad of [day(2), day(-2), day(400), null]) assert.equal((await log(amy, id, '3333', { p_day: bad })).error?.code, '22023', `${bad}`);
});

test('what a visit may say, and who may change it', async () => {
  const [id] = await spots(amy, 1);
  assert.equal((await log(amy, id, '6333')).error?.code, '23514');
  assert.equal((await log(amy, id, '0333')).error?.code, '23514');
  assert.equal((await log(amy, id, '3333', { p_smell: null })).error?.code, '22023');
  assert.equal((await log(amy, id, '3333', { p_photo_path: `${bob.id}/x.jpg` })).error?.code, '42501');
  assert.equal(await ratingOf(admin, amy, id), undefined, 'nothing was kept');
  const { id: visitId } = must(await log(amy, id, '3333'));
  assert.ok((await log(bob, id, '3333', { p_id: visitId })).error, "taking over someone's visit");
  assert.equal((await bob.api.rpc('delete_visit', { p_id: visitId })).error?.code, 'P0002');
  refused(await guest.rpc('delete_visit', { p_id: visitId }), 'a guest deleting');
  refused(await guest.rpc('log_visit', { p_id: randomUUID(), p_bathroom_id: id, p_day: day(), p_clean: 1, p_supplies: 1, p_smell: 1, p_privacy: 1 }), 'a guest logging');
  refused(await guest.from('visits').select('*'), 'a guest reading visits');
  refused(await amy.api.from('visits').insert({ user_id: amy.id, bathroom_id: id, day: day(1), score: 10 }), 'choosing your own score');
  refused(await amy.api.from('visits').update({ score: 10 }).eq('id', visitId).select(), 'changing it later');
  refused(await amy.api.from('visits').delete().eq('id', visitId).select(), 'deleting around the function');
  assert.equal((await ratingOf(amy.api, amy, id)).score, 5);
});

test('deleting visits one at a time, then the last takes the place off the list', async () => {
  const [a, b] = await spots(bob, 2);
  must(await log(bob, b, '4444'));
  const old = must(await log(bob, a, '1111', { p_day: day(1), p_amenities: ['bidet'] }));
  const fresh = must(await log(bob, a, '5555', { p_amenities: ['plush-tp'] }));
  assert.deepEqual((await card(guest, a)).tags, { 'plush-tp': 1 }, 'what it has is what you last said');
  must(await bob.api.rpc('delete_visit', { p_id: fresh.id }));
  assert.equal((await ratingOf(amy.api, bob, a)).score, 0);
  assert.deepEqual([(await card(guest, a)).raters, (await card(guest, a)).tags], [1, { bidet: 1 }]);
  must(await bob.api.rpc('delete_visit', { p_id: old.id }));
  assert.equal(await ratingOf(amy.api, bob, a), undefined);
  assert.equal((await card(guest, a)).raters, 0);
  assert.equal((await bob.api.rpc('delete_visit', { p_id: old.id })).error?.code, 'P0002');

  must(await log(bob, a, '1111', { p_day: day(1) }));
  must(await log(bob, a, '5555'));
  must(await bob.api.rpc('unrank_bathroom', { p_bathroom_id: a }));
  assert.equal(must(await admin.from('visits').select('id').eq('user_id', bob.id).eq('bathroom_id', a)).length, 0);
  await consistent([a, b], [bob.id]);
});

test('logging a visit takes the place off want to go', async () => {
  const [id] = await spots(bob, 1);
  must(await bob.api.from('want_to_go').insert({ user_id: bob.id, bathroom_id: id }));
  must(await log(bob, id, '4444'));
  assert.deepEqual(must(await bob.api.from('want_to_go').select('bathroom_id').eq('bathroom_id', id)), []);
});

test('each visit has its own score, number, likes and comments', async () => {
  const [id] = await spots(bob, 1);
  await add(bob, id, [[300, 9, { created_at: `${day(300)}T12:00:00Z` }]]);
  const first = must(await log(bob, id, '1111', { p_day: day(1) }));
  const second = must(await log(bob, id, '4444'));
  must(await amy.api.from('follows').insert({ follower_id: amy.id, followee_id: bob.id }));
  must(await amy.api.from('likes').insert({ rating_id: second.id, user_id: amy.id }));
  must(await amy.api.from('comments').insert({ rating_id: first.id, user_id: amy.id, text: 'Oh no' }));

  const feed = await page(amy.api, 'feed', { p_everyone: false });
  const shown = (visitId) => feed.visits.find((v) => v.id === visitId);
  assert.deepEqual([shown(first.id).score, shown(first.id).nth, shown(first.id).likes, shown(first.id).comments], [0, 2, 0, 1]);
  assert.deepEqual([shown(second.id).score, shown(second.id).nth, shown(second.id).liked, shown(second.id).comments], [7.5, 3, true, 0]);
  assert.ok(feed.ids.indexOf(second.id) < feed.ids.indexOf(first.id));

  // The public score has one score from Bob, however often he's been.
  const seen = await card(amy.api, id);
  assert.deepEqual([seen.raters, seen.score_sum], [1, second.average]);
  assert.deepEqual(seen.friends, [{ id: bob.id, score: second.average }]);
  const person = await page(amy.api, 'person_page', { p_id: bob.id });
  assert.equal(person.ids.filter((x) => x === id).length, 1, 'listed once');
  assert.equal(person.ratings.find((r) => r.bathroom_id === id).score, second.average);

  const theirs = await page(amy.api, 'bathroom_page', { p_id: id });
  assert.deepEqual([theirs.ids.length, theirs.mine_for, theirs.next], [3, id, null]);
  assert.deepEqual((await page(bob.api, 'bathroom_page', { p_id: id })).ids.slice(0, 2), [second.id, first.id]);
  assert.deepEqual((await page(amy.api, 'visit_page', { p_id: first.id })).comments.map((c) => c.text), ['Oh no']);
});

test('a friend who goes every day leaves room for the others', async () => {
  const [id] = await spots(bob, 1);
  const [fan, once] = await Promise.all(['fan', 'once'].map(member));
  for (const who of [fan, once]) must(await amy.api.from('follows').insert({ follower_id: amy.id, followee_id: who.id }));
  await add(once, id, [[200, 5]]);
  await add(fan, id, Array.from({ length: 120 }, (_, i) => [i, 8]));
  const { visits, ids } = await page(amy.api, 'bathroom_page', { p_id: id });
  assert.equal(visits.filter((v) => v.user_id === fan.id).length, 5);
  assert.ok(visits.some((v) => v.user_id === once.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(Math.max(...visits.map((v) => v.nth)), 120);
  // My own come back too, the newest hundred.
  assert.equal((await page(fan.api, 'bathroom_page', { p_id: id })).ids.length, 101);
});

test('a visit only you can see reaches nobody else in any way', async () => {
  const [sly, eve, mod] = await Promise.all(['sly', 'eve', 'mody'].map(member));
  const [hidden, mixed, open] = await spots(bob, 3);
  must(await eve.api.from('follows').insert({ follower_id: eve.id, followee_id: sly.id }));
  const before = await card(eve.api, hidden);
  const secret = must(await log(sly, hidden, '5555', { p_only_me: true, p_amenities: ['bidet'], p_caption: 'Do not tell' }));
  must(await log(sly, mixed, '4444', { p_day: day(1) }));
  const quiet = must(await log(sly, mixed, '1111', { p_only_me: true, p_amenities: ['bidet'], p_caption: 'Nor this' }));
  must(await log(sly, open, '4444'));

  // It counts for the person who made it.
  assert.deepEqual([secret.average, quiet.average, quiet.visits], [10, 7.5, 2]);
  const home = await page(sly.api, 'home');
  assert.deepEqual(new Set(home.visits.map((v) => v.bathroom_id)), new Set([hidden, mixed, open]));
  assert.ok((await page(sly.api, 'feed', { p_everyone: false })).ids.includes(secret.id));
  assert.equal((await page(sly.api, 'bathroom_page', { p_id: hidden })).visits[0].caption, 'Do not tell');

  must(await sly.api.from('guides').insert({ id: randomUUID(), owner_id: sly.id, title: 'Mine', area: `Sly ${run}`, stops: [{ bathroomId: open }] }));
  const { ids: [guide] } = await page(eve.api, 'guides_page', { p_area: `Sly ${run}` });
  const calls = [
    ['feed', { p_everyone: true }], ['feed', { p_everyone: false }], ['bathroom_page', { p_id: hidden }], ['bathroom_page', { p_id: mixed }],
    ['person_page', { p_id: sly.id }], ['visit_page', { p_id: secret.id }], ['visit_page', { p_id: quiet.id }], ['home', {}],
    ['guide_page', { p_id: guide }], ['bathrooms_near', { p_lat: 45.3, p_lng: -70.2 }],
  ];
  for (const [name, args] of calls) {
    const text = JSON.stringify(await page(eve.api, name, args));
    assert.ok(!text.includes('Do not tell') && !text.includes('Nor this'), name);
    if (name !== 'visit_page') assert.ok(!text.includes(secret.id) && !text.includes(quiet.id), name);
  }
  const after = await card(eve.api, hidden);
  assert.deepEqual([after.raters, after.score_sum, after.tags, after.friends], [before.raters, before.score_sum, before.tags, undefined]);
  assert.equal((await card(guest, hidden)).raters, 0);
  assert.deepEqual((await card(eve.api, mixed)).friends, [{ id: sly.id, score: 7.5 }]);
  const page1 = await page(eve.api, 'person_page', { p_id: sly.id });
  assert.deepEqual([new Set(page1.ids), page1.facts[sly.id].ranked], [new Set([mixed, open]), 2]);
  assert.equal((await page(eve.api, 'bathroom_page', { p_id: mixed })).visits.find((v) => v.user_id === sly.id).nth, 1);

  // Nor straight from the tables. A gap in the numbering would give it away too.
  assert.equal(await ratingOf(eve.api, sly, hidden), undefined);
  assert.equal(must(await eve.api.from('visits').select('id').eq('user_id', sly.id)).length, 2);
  const liked = must(await eve.api.from('ratings').select('position').eq('user_id', sly.id).eq('bucket', 'liked').order('position'));
  assert.deepEqual(liked.map((r) => r.position), [0, 1]);
  refused(await eve.api.from('likes').insert({ rating_id: secret.id, user_id: eve.id }), 'liking it');
  refused(await eve.api.from('comments').insert({ rating_id: secret.id, user_id: eve.id, text: 'hi' }), 'commenting on it');
  const report = (id) => eve.api.rpc('report_content', { p_type: 'rating', p_id: id, p_reason: 'spam', p_note: null });
  assert.equal((await report(secret.id)).error?.code, 'P0002');
  must(await admin.from('moderators').insert({ user_id: mod.id }));
  assert.equal((await page(mod.api, 'visit_page', { p_id: secret.id })).ids.length, 0, 'moderators included');

  // Sharing it and hiding it again puts everything back, whoever changes the row.
  must(await admin.from('visits').update({ only_me: false }).eq('id', secret.id));
  assert.equal((await card(eve.api, hidden)).raters, 1);
  assert.equal((await ratingOf(eve.api, sly, hidden)).position, 0);
  must(await admin.from('visits').update({ only_me: true }).eq('id', secret.id));
  assert.equal((await card(eve.api, hidden)).raters, 0);
  await consistent([hidden, mixed, open], [sly.id]);
});

test('nobody can read who added a place or used it first', async () => {
  const [plain, listed] = [...(await spots(cal, 1)), ...(await spots(cal, 1, { unconfirmed: true }))];
  const by = must(await guest.from('bathrooms').select('id, created_by').in('id', [plain, listed]));
  assert.deepEqual(by.map((b) => b.created_by), [null, null]);
  assert.deepEqual(must(await cal.api.from('added_places').select('bathroom_id').in('bathroom_id', [plain, listed])), [{ bathroom_id: plain }]);
});

test('removing a reported visit leaves the others', async () => {
  const [troll, judge] = await Promise.all(['trol2', 'judge'].map(member));
  const [id] = await spots(bob, 1);
  must(await admin.from('moderators').insert({ user_id: judge.id }));
  must(await log(troll, id, '4444', { p_day: day(1), p_caption: 'Nice' }));
  const bad = must(await log(troll, id, '1111', { p_caption: 'Nasty' }));
  must(await amy.api.rpc('report_content', { p_type: 'rating', p_id: bad.id, p_reason: 'hate', p_note: null }));
  const report = must(await judge.api.rpc('list_reports')).find((r) => r.target_id === bad.id);
  assert.deepEqual([report.target_type, report.copy, report.author_id], ['rating', 'Nasty', troll.id]);
  must(await judge.api.rpc('resolve_report', { p_type: 'rating', p_id: bad.id, p_outcome: 'removed' }));
  assert.equal((await ratingOf(amy.api, troll, id)).score, 7.5);
  assert.deepEqual(must(await amy.api.from('visits').select('caption').eq('user_id', troll.id)), [{ caption: 'Nice' }]);
});

test('older copies of the app keep working', async () => {
  const who = await member('olda');
  const [a, b, c] = await spots(who, 3);
  const id = randomUUID();
  const rank = (bathroomId, bucket, index, extra = {}) =>
    who.api.rpc('rank_bathroom', {
      p_id: randomUUID(), p_bathroom_id: bathroomId, p_bucket: bucket, p_index: index,
      p_amenities: [], p_conditions: [], p_caption: null, p_photo_path: null, p_with_user_ids: [], ...extra,
    });
  must(await rank(a, 'liked', 0, { p_id: id }));
  must(await rank(b, 'liked', 0));
  must(await rank(c, 'disliked', 0));
  assert.ok((await rank(c, 'meh', 0)).error);
  const old = async () => {
    const { visits } = await page(who.api, 'home');
    // The columns they read. They'd stop at a missing list.
    assert.ok(visits.every((v) => Array.isArray(v.amenities) && Array.isArray(v.conditions) && Array.isArray(v.with_user_ids) && v.user_id === who.id));
    return visits.sort((x, y) => x.position - y.position).map((v) => [v.bathroom_id, v.bucket, v.score]);
  };
  assert.deepEqual((await old()).filter(([, bucket]) => bucket === 'liked'), [[b, 'liked', 8.4], [a, 'liked', 8.4]]);
  assert.equal((await ratingOf(who.api, who, a)).id, id);

  // They reuse the id of the first visit. On another day that has to be a new one.
  must(await admin.from('visits').update({ day: day(182) }).eq('id', id));
  must(await rank(a, 'fine', 0, { p_id: id }));
  const visits = must(await who.api.from('visits').select('id, score').eq('bathroom_id', a).order('day'));
  assert.deepEqual([visits[0].id, visits.map((v) => v.score)], [id, [8.4, 5]]);
  assert.equal((await ratingOf(who.api, who, a)).score, 6.1);

  // They don't know about hiding, so they can't undo it.
  must(await log(who, c, '1111', { p_only_me: true }));
  must(await rank(c, 'liked', 0));
  assert.equal((await ratingOf(who.api, who, c)).only_me, true);
  await consistent([a, b, c], [who.id]);
});

test('everyone at once, with places and accounts disappearing, keeps every total right', async () => {
  const people = await Promise.all(Array.from({ length: 6 }, (_, i) => member(`busy${i}`)));
  const ids = await spots(people[0], 10);
  const random = dice(5);
  const failures = [];
  const allowed = new Set([undefined, 'P0002', '23503', '42501']); // gone by the time it was their turn
  const jobs = people.flatMap((who, i) =>
    Array.from({ length: 24 }, async (_, j) => {
      const id = ids[(j * (i + 1) + i) % 10];
      const { error } =
        j % 8 === 7
          ? await who.api.rpc('unrank_bathroom', { p_bathroom_id: id })
          : await log(who, id, String(1111 * (1 + random(5))), { p_day: day(random(3) - 1), p_index: random(3), p_amenities: random(2) ? ['bidet'] : [], p_only_me: random(4) === 0 });
      if (!allowed.has(error?.code)) failures.push(error);
    }));
  jobs.push(...ids.slice(0, 2).map(async (id) => must(await admin.from('bathrooms').delete().eq('id', id))));
  jobs.push(...people.slice(4).map(async (who) => {
    const { error } = await who.api.rpc('delete_account');
    if (error) failures.push(error);
  }));
  await Promise.all(jobs);
  assert.deepEqual(failures, []);
  await consistent(ids.slice(2), people.slice(0, 4).map((p) => p.id));
  assert.equal(must(await admin.from('visits').select('id').in('user_id', people.slice(4).map((p) => p.id))).length, 0);
});
