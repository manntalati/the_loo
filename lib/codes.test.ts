import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bestCode, codeStatus } from './codes.ts';
import type { DoorCode } from './types.ts';

const code = (id: string, votes: [worked: boolean, day: number][]): DoorCode => ({
  id,
  bathroomId: 'b',
  code: id,
  submittedBy: 'u',
  createdAt: '2026-01-01T00:00:00Z',
  votes: votes.map(([worked, day], i) => ({
    userId: `v${i}`,
    worked,
    at: `2026-01-${String(day).padStart(2, '0')}T00:00:00Z`,
  })),
});

test('a code with a good history goes stale when the newest votes fail', () => {
  const changed = code('old', [[true, 2], [true, 3], [true, 4], [false, 9], [false, 10]]);
  assert.equal(codeStatus(changed).reliable, false);
  assert.equal(codeStatus(changed).confirmedAt, '2026-01-04T00:00:00Z');
});

test('one failure against two recent successes is not enough to distrust it', () => {
  assert.equal(codeStatus(code('x', [[true, 2], [true, 3], [false, 4]])).reliable, true);
});

test('a new code replaces a stale one', () => {
  const stale = code('stale', [[false, 20], [false, 21]]);
  assert.equal(bestCode([stale, code('fresh', [])], 'b')?.id, 'fresh');
  assert.equal(bestCode([stale], 'other'), null);
});
