import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

import type { PlaceStatus } from './status.ts';
import { createStatusBoard } from './statusBoard.ts';

const line = (minutesLeft: number, mine: boolean | null = null): PlaceStatus => ({
  kind: 'line', at: Date.now(), endsAt: Date.now() + minutesLeft * 60_000, people: 1, mine, doubted: false, settles: false,
});
/** Lets answers that are already on their way arrive. */
const arrive = () => new Promise<void>((done) => setImmediate(done));
const pass = async (ms: number) => {
  mock.timers.tick(ms);
  await arrive();
};

let calls: string[][];
let answer: Record<string, PlaceStatus[]>;
let awake: boolean;
const make = () => {
  const board = createStatusBoard(async (ids) => (calls.push(ids), answer), () => awake);
  board.setPerson('me');
  return board;
};
beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  [calls, answer, awake] = [[], {}, true];
});

test('everything on screen is asked about in one call, then once a minute', async () => {
  const board = make();
  board.watch(['a', 'b']);
  board.watch(['b', 'c']);
  await pass(300);
  assert.deepEqual(calls, [['a', 'b', 'c']]);
  await pass(59_000);
  assert.equal(calls.length, 1);
  await pass(700);
  assert.equal(calls.length, 2);
});

test('nothing is asked once the screen is left, or in the background', async () => {
  const board = make();
  const leave = board.watch(['a']);
  await pass(300);
  awake = false;
  await pass(60_000);
  assert.equal(calls.length, 1);
  awake = true;
  leave();
  await pass(180_000);
  assert.equal(calls.length, 1);
});

test('coming straight back asks nothing new', async () => {
  const board = make();
  board.watch(['a'])();
  board.watch(['a']);
  await pass(300);
  board.watch(['a'])();
  board.watch(['a', 'new']);
  await pass(300);
  assert.deepEqual(calls, [['a'], ['new']]);
});

test('a warning goes away on its own, and when someone clears it', async () => {
  const board = make();
  let changes = 0;
  board.subscribe(() => (changes += 1));
  answer = { a: [line(0.5)], b: [line(30)] };
  board.watch(['a', 'b']);
  await pass(300);
  assert.equal(board.at('a').length, 1);
  const before = changes;
  await pass(30_000);
  assert.equal(board.at('a').length, 0);
  assert.ok(changes > before, 'the screen is told');
  assert.equal(board.at('b').length, 1);
  answer = {};
  await pass(30_000);
  assert.equal(board.at('b').length, 0);
});

test('my tap shows at once, and an older answer never undoes it', async () => {
  const board = make();
  board.watch(['a']);
  await pass(300);
  let saved: (list: PlaceStatus[] | null) => void = () => {};
  const done = board.say('a', 'line', true, () => new Promise((r) => (saved = r)));
  assert.equal(board.at('a')[0].mine, true);
  await pass(60_000);
  assert.equal(calls.length, 2);
  assert.equal(board.at('a').length, 1, 'the poll came back without it');
  saved([line(45, true)]);
  assert.equal(await done, true);
  assert.equal(board.at('a').length, 1);
});

test("a tap that wasn't saved is undone", async () => {
  const board = make();
  board.watch(['a']);
  await pass(300);
  assert.equal(await board.say('a', 'line', true, async () => null), false);
  assert.equal(board.at('a').length, 0);
});

test('a failed look keeps what it had, and says so', async () => {
  let ok = true;
  const board = createStatusBoard(async () => {
    if (!ok) throw new Error('offline');
    return { a: [line(30)] };
  });
  board.setPerson('me');
  board.watch(['a']);
  await pass(300);
  ok = false;
  await pass(60_000);
  assert.deepEqual([board.at('a').length, board.failed()], [1, true]);
  ok = true;
  assert.equal(await board.refresh(), true);
  assert.equal(board.failed(), false);
});

test('someone else signing in starts with nothing', async () => {
  answer = { a: [line(30, true)] };
  const board = make();
  board.watch(['a']);
  await pass(300);
  board.setPerson('ben');
  assert.equal(board.at('a').length, 0);
  await pass(300);
  assert.equal(calls.length, 2);
});
