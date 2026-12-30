// What people are told about, and what they never are. See server.test.mjs for how to run it.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { admin, guest, member, must, refused, run } from './helpers.mjs';

const people = (...names) => Promise.all(names.map((n) => member(`n${n}`)));
const lines = async (who, after = null) => must(await who.api.rpc('notifications_page', { p_after: after })).lines;
const unread = async (who) => must(await who.api.rpc('notifications_unread'));
const see = async (who, list) => must(await who.api.rpc('see_notifications', { p_ids: list.map((l) => l.last) }));
const kinds = async (who) => (await lines(who)).map((l) => l.kind).sort();

/** Only people who follow you can be named on your visit. Quietly, so the follow isn't news here. */
async function followBack(who, ids) {
  for (const id of ids) {
    const { error } = await admin.from('follows').insert({ follower_id: id, followee_id: who.id });
    if (!error) must(await admin.from('notifications').delete().eq('user_id', who.id).eq('actor_id', id).eq('kind', 'follow'));
  }
}
/** A visit, made directly so these tests don't depend on how the app makes one. */
async function visit(who, extra = {}) {
  const [id, place] = [randomUUID(), randomUUID()];
  must(await who.api.from('bathrooms').insert({ id: place, venue: `Spot ${run}`, name: 'Main', place_type: 'cafe', city: 'Peru', lat: 41, lng: -89, created_by: who.id }));
  await followBack(who, extra.with_user_ids ?? []);
  must(await admin.from('visits').insert({ id, user_id: who.id, bathroom_id: place, score: 8, with_user_ids: [], ...extra }));
  return id;
}
const follow = (who, whom) => who.api.from('follows').insert({ follower_id: who.id, followee_id: whom.id });
const unfollow = (who, whom) => who.api.from('follows').delete().eq('follower_id', who.id).eq('followee_id', whom.id);
const like = (who, id) => who.api.from('likes').insert({ rating_id: id, user_id: who.id });
const unlike = (who, id) => who.api.from('likes').delete().eq('rating_id', id).eq('user_id', who.id);
const say = (who, id, text = 'Agreed') => who.api.from('comments').insert({ rating_id: id, user_id: who.id, text }).select('id').single();
async function guide(who) {
  const id = randomUUID();
  must(await who.api.from('guides').insert({ id, owner_id: who.id, title: `Trip ${run}`, area: 'Peru', stops: [] }));
  return id;
}
const save = (who, id) => who.api.from('saved_guides').insert({ user_id: who.id, guide_id: id });

test('follows, likes, comments, tags and saved guides each reach the right person', async () => {
  const [ann, bob] = await people('ann', 'bob');
  const mine = await visit(ann);
  const trip = await guide(ann);
  must(await follow(bob, ann));
  must(await like(bob, mine));
  const { id: comment } = must(await say(bob, mine, 'So clean'));
  must(await save(bob, trip));
  const theirs = await visit(bob, { with_user_ids: [ann.id] });

  const seen = await lines(ann);
  assert.deepEqual(seen.map((l) => l.kind), ['tag', 'guide', 'comment', 'like', 'follow'], 'newest first');
  const [tag, saved, said, liked, followed] = seen;
  assert.deepEqual([tag.visit, tag.place], [theirs, `Spot ${run}`]);
  assert.deepEqual([saved.guide, saved.title], [trip, `Trip ${run}`]);
  assert.deepEqual([said.visit, said.comment, said.text], [mine, comment, 'So clean']);
  assert.deepEqual([liked.visit, liked.people, liked.actors], [mine, 1, [bob.id]]);
  assert.equal(followed.seen, false);
  const page = must(await ann.api.rpc('notifications_page'));
  assert.deepEqual(page.people.map((p) => p.id), [bob.id]);
  assert.equal(page.next, null);
  assert.equal(await unread(ann), 5);
  assert.deepEqual(await lines(bob), [], 'nothing about yourself');
});

test('you never hear about yourself', async () => {
  const [ann] = await people('self');
  const mine = await visit(ann, { with_user_ids: [ann.id] });
  must(await like(ann, mine));
  must(await say(ann, mine));
  must(await save(ann, await guide(ann)));
  assert.deepEqual(await lines(ann), []);
});

test('likes on one visit share a line, and only what you saw is marked seen', async () => {
  const [ann, bob, cat, dan] = await people('one', 'two', 'three', 'four');
  const mine = await visit(ann);
  must(await like(bob, mine));
  must(await like(cat, mine));
  const [before] = await lines(ann);
  assert.deepEqual([before.people, before.actors], [2, [cat.id, bob.id]]);
  assert.equal(await unread(ann), 1);

  must(await like(dan, mine)); // arrives while the older list is on screen
  assert.equal(await see(ann, [before]), 1, 'the new one is still new');
  const [after] = await lines(ann);
  assert.deepEqual([after.id, after.people, after.seen], [before.id, 3, false]);
  assert.equal(await see(ann, [after]), 0);
  assert.equal((await lines(ann))[0].seen, true);
});

test('taking something back removes it, and doing it again is not news', async () => {
  const [ann, bob] = await people('undo', 'redo');
  const mine = await visit(ann);
  const trip = await guide(ann);
  must(await like(bob, mine));
  must(await follow(bob, ann));
  must(await save(bob, trip));
  const { id } = must(await say(bob, mine));
  await see(ann, await lines(ann));
  must(await unlike(bob, mine));
  must(await unfollow(bob, ann));
  must(await bob.api.from('saved_guides').delete().eq('guide_id', trip));
  must(await bob.api.from('comments').delete().eq('id', id));
  assert.deepEqual(await lines(ann), []);
  refused(await ann.api.from('notifications').select('*'), 'reading ones taken back');

  must(await like(bob, mine));
  must(await follow(bob, ann));
  must(await save(bob, trip));
  assert.deepEqual(await kinds(ann), ['follow', 'guide', 'like']);
  assert.equal(await unread(ann), 0, 'seen once is seen');

  // A follow from someone who left a while ago is new again. A like never is.
  must(await unfollow(bob, ann));
  must(await unlike(bob, mine));
  must(await admin.from('notifications').update({ withdrawn_at: '2020-01-01' }).eq('user_id', ann.id).not('withdrawn_at', 'is', null));
  must(await like(bob, mine));
  must(await follow(bob, ann));
  assert.deepEqual((await lines(ann)).filter((l) => !l.seen).map((l) => l.kind), ['follow']);
});

test('deleting a visit, guide or account takes its notifications with it', async () => {
  const [ann, bob, cat] = await people('gone', 'left', 'stays');
  const rows = async () => must(await admin.from('notifications').select('kind').in('user_id', [ann.id, cat.id])).length;
  const mine = await visit(ann, { with_user_ids: [cat.id] });
  const trip = await guide(ann);
  must(await like(bob, mine));
  must(await say(bob, mine));
  must(await save(bob, trip));
  assert.equal(await rows(), 4);
  must(await ann.api.from('guides').delete().eq('id', trip));
  assert.equal(await rows(), 3);
  must(await admin.from('visits').delete().eq('id', mine));
  assert.equal(await rows(), 0, 'nothing kept, not even hidden');

  must(await follow(bob, ann));
  must(await follow(ann, cat));
  await visit(bob, { with_user_ids: [ann.id] });
  must(await bob.api.rpc('delete_account'));
  assert.deepEqual(await lines(ann), []);
  must(await ann.api.rpc('delete_account'));
  assert.equal(await rows(), 0);
});

test('blocking clears what was there and stops anything new, both ways', async () => {
  const [ann, bob, cat] = await people('block', 'pest', 'other');
  const [mine, theirs] = [await visit(ann), await visit(bob)];
  must(await follow(bob, ann));
  must(await like(bob, mine));
  must(await like(cat, mine));
  must(await like(ann, theirs));
  assert.equal((await lines(bob)).length, 1);
  must(await ann.api.rpc('block_user', { p_user_id: bob.id }));
  assert.deepEqual((await lines(ann)).map((l) => [l.kind, l.people, l.actors]), [['like', 1, [cat.id]]], 'the count leaves them out too');
  assert.deepEqual(await lines(bob), []);

  // However it's done: these skip the rules that would refuse them.
  must(await admin.from('follows').insert({ follower_id: bob.id, followee_id: ann.id }));
  await visit(bob, { with_user_ids: [ann.id] });
  await visit(ann, { with_user_ids: [bob.id] });
  must(await save(bob, await guide(ann)));
  assert.equal(await unread(ann), 1);
  assert.equal(await unread(bob), 0);
});

test('a visit only for its owner tells nobody, from the start or later', async () => {
  const [ann, bob, cat] = await people('priv', 'tagged', 'late');
  await visit(ann, { with_user_ids: [bob.id], only_me: true });
  assert.deepEqual(await lines(bob), []);
  assert.equal(must(await admin.from('notifications').select('id').eq('user_id', bob.id)).length, 0);

  const open = await visit(ann, { with_user_ids: [bob.id] });
  assert.deepEqual(await kinds(bob), ['tag']);
  const change = async (row) => must(await admin.from('visits').update(row).eq('id', open));
  await change({ only_me: true });
  assert.deepEqual(await lines(bob), []);
  assert.equal(await unread(bob), 0);
  refused(await bob.api.from('notifications').select('*'), 'reading it directly');
  await followBack(ann, [cat.id]);
  await change({ with_user_ids: [bob.id, cat.id] });
  assert.deepEqual(await lines(cat), [], 'added while hidden');

  await change({ only_me: false });
  assert.deepEqual([await kinds(bob), await kinds(cat)], [['tag'], ['tag']]);
  await change({ with_user_ids: [cat.id] });
  assert.deepEqual([await kinds(bob), await kinds(cat)], [[], ['tag']]);
});

test('a visit can name someone who has left', async () => {
  const [ann, bob] = await people('names', 'real');
  await visit(ann, { with_user_ids: [randomUUID(), bob.id, bob.id] });
  assert.equal((await lines(bob)).length, 1);
});

test('kinds you turn off are never made', async () => {
  const [ann, bob] = await people('quiet', 'loud');
  const mine = await visit(ann);
  must(await ann.api.from('muted_notifications').insert({ user_id: ann.id, kind: 'like' }));
  must(await like(bob, mine));
  must(await say(bob, mine));
  assert.deepEqual(await kinds(ann), ['comment']);
  must(await ann.api.from('muted_notifications').delete().eq('kind', 'like'));
  assert.deepEqual(await kinds(ann), ['comment'], 'and not made up for later');
  refused(await bob.api.from('muted_notifications').insert({ user_id: ann.id, kind: 'comment' }), "changing someone's settings");
  must(await ann.api.from('muted_notifications').insert({ user_id: ann.id, kind: 'tag' }));
  refused(await bob.api.from('muted_notifications').select('*'), "reading someone's settings");
  assert.ok((await ann.api.from('muted_notifications').insert({ user_id: ann.id, kind: 'nonsense' })).error);
});

test('only the owner reads them, and nobody writes them', async () => {
  const [ann, bob] = await people('owner', 'snoop');
  must(await follow(bob, ann));
  const [line] = await lines(ann);
  for (const api of [bob.api, guest]) refused(await api.from('notifications').select('*'), 'reading');
  await see(bob, [line]);
  assert.equal(await unread(ann), 1, "marking someone else's as seen");
  const row = { user_id: ann.id, actor_id: bob.id, kind: 'like', subject_id: randomUUID() };
  assert.ok((await bob.api.from('notifications').insert(row)).error, 'making one up');
  assert.ok((await ann.api.from('notifications').update({ kind: 'like' }).eq('id', line.last)).error, 'rewriting one');
  assert.ok((await ann.api.from('notifications').delete().eq('id', line.last)).error, 'deleting around the rules');
  for (const [name, args] of [['notifications_page', {}], ['notifications_unread', {}], ['see_notifications', { p_ids: [] }]]) {
    assert.ok((await guest.rpc(name, args)).error, `guest calling ${name}`);
  }
  assert.ok((await bob.api.rpc('notify', { p_user: ann.id, p_kind: 'like', p_actor: bob.id })).error);
});

test('they come a page at a time, and only the newest 200 from the last 90 days are kept', async () => {
  const [ann, bob, cat] = await people('many', 'busy', 'new');
  const at = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const row = (created_at) => ({ user_id: ann.id, actor_id: bob.id, kind: 'like', subject_id: randomUUID(), created_at });
  must(await admin.from('notifications').insert([...Array.from({ length: 210 }, (_, i) => row(at(i + 1))), row(at(100 * 1440))]));
  must(await follow(cat, ann));
  assert.equal(must(await admin.from('notifications').select('id').eq('user_id', ann.id)).length, 200);

  const ids = [];
  let next = null;
  do {
    const page = must(await ann.api.rpc('notifications_page', { p_after: next }));
    assert.ok(page.ids.length <= 30);
    assert.deepEqual(page.ids, page.lines.map((l) => l.id));
    ids.push(...page.ids);
    next = page.next;
  } while (next);
  assert.deepEqual([ids.length, new Set(ids).size], [200, 200]);

  must(await admin.from('notifications').update({ created_at: at(91 * 1440) }).eq('user_id', ann.id));
  assert.equal(await unread(ann), 0, 'too old to show');
});

test('a request is news to the person asked, and a yes to the person who asked', async () => {
  const [ann, bob, cat] = await people('asked', 'asker', 'nope');
  for (const who of [ann, bob]) must(await who.api.rpc('set_private', { p_on: true }));
  // Ann can't open Bob's profile, but she still hears that he asked.
  assert.equal(must(await bob.api.rpc('request_follow', { p_user_id: ann.id })), 'requested');
  must(await cat.api.rpc('request_follow', { p_user_id: ann.id }));
  assert.deepEqual(await kinds(ann), ['request', 'request']);
  const { people: who } = must(await ann.api.rpc('notifications_page'));
  assert.deepEqual(who.map((p) => p.id).sort(), [bob.id, cat.id].sort());
  assert.ok(who.find((p) => p.id === bob.id).city === undefined, 'a name, and not where he lives');

  must(await ann.api.rpc('approve_follow', { p_user_id: bob.id }));
  must(await ann.api.from('follow_requests').delete().eq('requester_id', cat.id).eq('target_id', ann.id));
  assert.deepEqual(await kinds(bob), ['accepted']);
  assert.deepEqual(await kinds(cat), [], 'nobody is told about a no');
  assert.deepEqual((await kinds(ann)).filter((k) => k === 'request'), []);
});

test('someone private can like a visit without going unnoticed', async () => {
  const [ann, bob] = await people('liked', 'shy');
  must(await bob.api.rpc('set_private', { p_on: true }));
  must(await like(bob, await visit(ann)));
  assert.deepEqual(await kinds(ann), ['like']);
});
