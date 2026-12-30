import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayLabel, dayNumber, localDay } from './days.ts';

test('days count whole dates, across leap years and clock changes', () => {
  assert.equal(dayNumber('2026-01-01'), 0);
  assert.equal(dayNumber('2025-12-31'), -1);
  assert.equal(dayNumber('2026-07-02'), 182);
  assert.equal(dayNumber('2028-03-01') - dayNumber('2028-02-28'), 2);
});

test('a day is the date on this phone, and reads the way people write it', () => {
  assert.equal(localDay(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(dayLabel('2026-12-31', '2026-12-31'), 'Today');
  assert.equal(dayLabel('2026-03-01', '2026-12-31'), 'Mar 1');
  assert.equal(dayLabel('2024-03-01', '2026-12-31'), 'Mar 1, 2024');
});
