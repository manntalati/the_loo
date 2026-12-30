import assert from 'node:assert/strict';
import { test } from 'node:test';

import { afterMySay, castVote, isShut, LIFE_MIN, readStatuses, STATUS_KINDS, statusFrom, statusLine, type PlaceStatus, type StatusKind, type StatusVote } from './status.ts';

const MIN = 60_000;
const NOW = 1_800_000_000_000;
const vote = (userId: string, minutesAgo: number, still = true, kind: StatusKind = 'closed'): StatusVote => ({ bathroomId: 'b', kind, userId, still, at: NOW - minutesAgo * MIN });
const see = (votes: StatusVote[], me = 'me', now = NOW) => statusFrom(votes, 'b', me, now);
const left = (s: PlaceStatus) => Math.round((s.endsAt - NOW) / MIN);

test('each kind lasts its own time, then goes', () => {
  for (const kind of STATUS_KINDS) {
    assert.equal(see([vote('ana', LIFE_MIN[kind] - 1, true, kind)]).length, 1);
    assert.equal(see([vote('ana', LIFE_MIN[kind], true, kind)]).length, 0);
  }
});

test('someone else confirming starts the time again', () => {
  const [s] = see([vote('ana', 600), vote('ben', 0)]);
  assert.deepEqual([s.people, left(s), s.mine], [2, 720, null]);
});

test('I can clear my own. One other person only hurries it along, and two clear it', () => {
  assert.deepEqual(see(castVote([vote('me', 5)], vote('me', 0, false))), []);
  const doubted = castVote([vote('ana', 60)], vote('ben', 0, false));
  const [s] = see(doubted);
  assert.deepEqual([left(s), s.doubted, s.settles], [180, true, true]);
  assert.deepEqual(see(castVote(doubted, vote('me', 0, false))), []);
});

test('whoever was overruled has to wait, and someone new does not', () => {
  const cleared = [vote('ana', 60), vote('ben', 20, false), vote('cat', 10, false)];
  assert.throws(() => castVote(cleared, vote('ana', 0)));
  const [s] = see(castVote(cleared, vote('dee', 0)));
  assert.deepEqual([s.people, s.doubted], [1, false]);
});

test("repeating myself doesn't wipe out a doubt", () => {
  const votes = castVote([vote('me', 30), vote('ben', 20, false)], vote('me', 0));
  assert.equal(left(see(votes)[0]), 720);
  assert.deepEqual(see(castVote(votes, vote('cat', 0, false))), []);
});

test("saying it's fine when nothing is wrong changes nothing", () => {
  assert.deepEqual(castVote([], vote('me', 0, false)), []);
});

test('what shows the moment I tap matches what the server will say', () => {
  const histories: StatusVote[][] = [
    [],
    [vote('ana', 30)],
    [vote('me', 30)],
    [vote('ana', 30), vote('me', 20)],
    [vote('ana', 30), vote('ben', 20, false)],
    [vote('ana', 30), vote('ben', 20), vote('cat', 10, false)],
    [vote('ana', 30), vote('ben', 20, false), vote('cat', 10)],
    [vote('me', 30), vote('ben', 20, false)],
    [vote('ana', 30), vote('me', 20, false)],
    [vote('me', 30, false), vote('ana', 20)],
  ];
  for (const votes of histories) {
    for (const still of [true, false]) {
      const guess = afterMySay(see(votes), 'closed', still, NOW);
      const truth = see(castVote(votes, vote('me', 0, still)));
      const short = (list: PlaceStatus[]) => list.map((s) => [s.kind, s.people, s.mine, s.doubted, s.endsAt]);
      assert.deepEqual(short(guess), short(truth), JSON.stringify({ votes, still }));
    }
  }
});

test("answers are read by this phone's clock, worst first, skipping kinds it does not know", () => {
  const row = { bathroom_id: 'b', people: 1, mine: null, doubted: false, settles: false, minutes_ago: 5, minutes_left: 40 };
  const read = readStatuses([{ ...row, kind: 'line' }, { ...row, kind: 'flood' }, { ...row, kind: 'closed' }], NOW);
  assert.deepEqual(read.b.map((s) => s.kind), ['closed', 'line']);
  assert.deepEqual([read.b[1].at, read.b[1].endsAt], [NOW - 5 * MIN, NOW + 40 * MIN]);
  assert.equal(statusLine(read.b), 'Closed, long line');
  assert.equal(isShut(read.b), true);
  assert.equal(isShut(read.b.slice(1)), false);
});
