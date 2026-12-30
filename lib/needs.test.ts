import assert from 'node:assert/strict';
import { test } from 'node:test';

import { answerFor, arrange, because, describeMatch, knownNeeds, matchesFirst, matchFor, NO_NEEDS, openFor, readSaved, recount, settle, withAccount, urgentOrder, type Match, type Need, type SavedNeeds } from './needs.ts';

const id = 'accessible';
/** What we'd say, given how many of how many raters ticked it, the answers and the map. */
const says = ({ ticks = 0, raters = ticks, yes = 0, no = 0, map }: { ticks?: number; raters?: number; yes?: number; no?: number; map?: boolean }) =>
  answerFor(
    id,
    settle(
      ticks > 0 && ticks * 2 >= raters ? [id] : [],
      { amenities: map ? [id] : [], lacks: map === false ? [id] : [], answers: yes || no ? { [id]: [yes, no] } : {} },
      () => ticks,
    ),
  );

test('nothing said means not known, never no', () => {
  assert.equal(says({}), 'unknown');
  // Ten people went and none of them ticked it. They may just not have bothered.
  assert.equal(says({ raters: 10 }), 'unknown');
  assert.equal(says({ ticks: 1, raters: 10 }), 'unknown');
});

test('ticks and the map settle it the way the filters always have', () => {
  assert.equal(says({ ticks: 1 }), 'yes');
  assert.equal(says({ ticks: 5, raters: 10 }), 'yes');
  assert.equal(says({ map: true }), 'yes');
  assert.equal(says({ map: false }), 'no');
  // With no answers, the list and its order don't change.
  assert.deepEqual(settle(['hand-dryer', 'bidet'], { amenities: ['bidet', id] }, () => 1).amenities, ['hand-dryer', 'bidet', id]);
});

test('one answer never settles it', () => {
  assert.equal(says({ yes: 1 }), 'unknown');
  assert.equal(says({ no: 1 }), 'unknown');
  assert.equal(says({ yes: 2 }), 'yes');
  assert.equal(says({ no: 2 }), 'no');
  // One wrong answer can't turn a yes into a no, or a no into a yes.
  assert.equal(says({ ticks: 1, no: 1 }), 'unknown');
  assert.equal(says({ ticks: 3, no: 1 }), 'yes');
  assert.equal(says({ map: true, no: 1 }), 'yes');
  assert.equal(says({ map: false, yes: 1 }), 'no');
  assert.equal(says({ no: 3, yes: 1 }), 'no');
});

test('when people disagree evenly it is not known', () => {
  assert.equal(says({ yes: 2, no: 2 }), 'unknown');
  assert.equal(says({ map: true, no: 2 }), 'unknown');
  assert.equal(says({ map: true, no: 3 }), 'no');
  // The same person can tick it and answer yes, so that isn't two people.
  assert.equal(says({ ticks: 1, yes: 1, no: 1 }), 'unknown');
});

test('changing an answer moves one vote and leaves the rest', () => {
  assert.deepEqual(recount(undefined, id, null, true), { [id]: [1, 0] });
  assert.deepEqual(recount({ [id]: [3, 1], bidet: [1, 0] }, id, true, false), { [id]: [2, 2], bidet: [1, 0] });
  assert.deepEqual(recount({ [id]: [3, 1] }, id, false, null), { [id]: [3, 0] });
  assert.deepEqual(recount({}, id, true, null), { [id]: [0, 0] });
});

test('it says why', () => {
  const why = (yes: number, no: number, place = {}) => because(id, place, { said: { [id]: [yes, no] } });
  assert.equal(why(0, 0), null);
  assert.equal(why(1, 0), '1 person said yes');
  assert.equal(why(0, 3), '3 people said no');
  assert.equal(why(2, 1), '2 people said yes, 1 said no');
  assert.equal(why(0, 0, { amenities: [id] }), 'The map says yes');
  assert.equal(because(id, { lacks: [id] }, { said: {} }), 'The map says no');
});

const NEED: Need[] = ['accessible', 'changing-table'];
const has = (amenities: string[], lacks: string[] = []) => ({ amenities, lacks });

test('a place matches only when everything needed is known', () => {
  assert.equal(matchFor([], has(['accessible'])), null);
  assert.equal(matchFor(NEED, has(['accessible', 'changing-table', 'bidet'])), 'all');
  assert.equal(matchFor(NEED, has(['accessible'])), 'some');
  assert.equal(matchFor(NEED, has(['bidet'])), 'unknown');
  assert.equal(matchFor(NEED, has(['accessible'], ['changing-table'])), 'none');
});

test('matches come first and keep whatever order the list had', () => {
  const place = (name: string, amenities: string[], lacks: string[] = []) => ({ name, stats: has(amenities, lacks) });
  const places = [
    place('no', [], ['accessible']),
    place('new', []),
    place('half', ['accessible']),
    place('far match', NEED),
    place('further match', NEED),
    place('newer', []),
  ];
  assert.deepEqual(arrange(places, NEED).map((p) => p.name), ['far match', 'further match', 'half', 'new', 'newer', 'no']);
  assert.deepEqual(arrange(places, []).map((p) => p.name), places.map((p) => p.name));
  assert.deepEqual(matchesFirst(places, NEED, (p) => p.stats).map((p) => p.name), ['far match', 'further match', 'no', 'new', 'half', 'newer']);
  assert.equal(matchesFirst(places, [], (p) => p.stats), places);
});

test('need to go now takes a close match, and never somewhere known not to have it', () => {
  const place = (name: string, distanceM: number, match: Match | null, score = 8) => ({ name, distanceM, match, score });
  const pick = (...places: ReturnType<typeof place>[]) => urgentOrder(places, (p) => p.score >= 5)[0]?.name;
  assert.equal(pick(place('near', 50, 'unknown'), place('match', 900, 'all', 4)), 'match');
  assert.equal(pick(place('near', 50, 'unknown'), place('match', 9000, 'all')), 'near');
  assert.equal(pick(place('no', 50, 'none'), place('match', 9000, 'all')), 'match');
  assert.equal(pick(place('no', 50, 'none')), undefined);
  assert.equal(pick(place('bad', 50, null, 2), place('fine', 60, null)), 'fine');
});

test('one line says what is known, not known and missing', () => {
  assert.equal(describeMatch(['accessible'], has([])), 'Accessible stall not confirmed');
  assert.equal(describeMatch(NEED, has([])), 'Not confirmed to have what you need');
  assert.equal(describeMatch(NEED, has(NEED)), 'Has an accessible stall and a changing table');
  assert.equal(describeMatch([...NEED, 'period-products'], has(['accessible'], ['changing-table'])), 'Has an accessible stall · No changing table · Period products not confirmed');
});

const saved = (more: Partial<SavedNeeds>): SavedNeeds => ({ ...NO_NEEDS, ...more });

test("someone else's needs never survive a change of person", () => {
  const anas = saved({ owner: 'ana', needs: NEED, only: true, unsent: true, answers: { b1: { accessible: true } }, answeredBy: 'ana' });
  assert.equal(openFor(anas, 'ana'), anas);
  for (const who of ['ben', '']) assert.deepEqual(openFor(anas, who), { ...NO_NEEDS, answeredBy: who });
});

test('needs picked signed out are kept, but not taken as the account\'s own', () => {
  const guest = saved({ needs: NEED });
  assert.deepEqual(openFor(guest, '').needs, NEED);
  const signedIn = openFor(guest, 'ana');
  assert.deepEqual([signedIn.owner, signedIn.needs], ['', NEED]);
  // Nothing in the account: still waiting to be asked. Something there: the account wins.
  assert.equal(withAccount(signedIn, 'ana', null).owner, '');
  assert.deepEqual(withAccount(signedIn, 'ana', ['period-products']), { ...signedIn, owner: 'ana', needs: ['period-products'] });
});

test('the account replaces what is here unless something here is unsent', () => {
  const mine = saved({ owner: 'ana', needs: NEED, only: true });
  assert.deepEqual(withAccount(mine, 'ana', ['accessible']), { ...mine, needs: ['accessible'] });
  assert.deepEqual(withAccount(mine, 'ana', null).needs, []);
  const changed = { ...mine, unsent: true };
  assert.equal(withAccount(changed, 'ana', ['accessible']), changed);
});

test('unreadable or unfamiliar saves are ignored', () => {
  assert.equal(readSaved(null), NO_NEEDS);
  assert.equal(readSaved('{'), NO_NEEDS);
  assert.deepEqual(readSaved('{"needs":["sauna","accessible"]}').needs, ['accessible']);
  assert.deepEqual(knownNeeds(['period-products', 'accessible', 'accessible']), ['accessible', 'period-products']);
});
