import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { closingTimes, DAY, describeStatus, draftFrom, formatHours, formatRanges, formatTime, hoursOfDraft, noUseNow, openAt, openFirst, openingTimes, parseHours, shortStatus, simpleDays, statusAt, weekRows, type Clock, type Range } from './hours.ts';

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
/** at('Fr 21:30') */
const at = (text: string): Clock => {
  const [day, time] = text.split(' ');
  const [h, m] = time.split(':').map(Number);
  return { weekday: DAYS.indexOf(day), minutes: h * 60 + m };
};
/** What someone is told at that moment. 'unknown' when it can't be read, 'unsure' when it can but doesn't settle it. */
const say = (hours: string, moment: string): string => {
  const week = parseHours(hours);
  if (!week) return 'unknown';
  const status = statusAt(week, at(moment));
  return status ? describeStatus(status, at(moment)) : 'unsure';
};
const tidy = (hours: string) => {
  const week = parseHours(hours);
  return week && formatHours(week.days);
};

test('around the clock', () => {
  for (const hours of ['24/7', '24/7 open', 'Mo-Su 00:00-24:00', '00:00-24:00', 'Mo-Su 00:00-23:59']) {
    assert.equal(say(hours, 'We 03:00'), 'Open 24 hours', hours);
    assert.equal(tidy(hours), '24/7');
  }
});

test('one range on some days', () => {
  const hours = 'Mo-Fr 08:00-18:00';
  assert.equal(say(hours, 'We 07:59'), 'Closed, opens at 8 AM');
  assert.equal(say(hours, 'We 08:00'), 'Open now, closes at 6 PM');
  assert.equal(say(hours, 'We 17:59'), 'Open now, closes at 6 PM');
  assert.equal(say(hours, 'We 18:00'), 'Closed, opens tomorrow at 8 AM');
  assert.equal(say(hours, 'Fr 20:00'), 'Closed, opens Monday at 8 AM');
  assert.equal(say(hours, 'Su 12:00'), 'Closed, opens tomorrow at 8 AM');
});

test('lists of days, several ranges, and rules that replace or add to earlier ones', () => {
  assert.equal(tidy('Mo,We,Fr 09:00-12:00'), 'Mo 09:00-12:00; Tu off; We 09:00-12:00; Th off; Fr 09:00-12:00; Sa-Su off');
  assert.equal(tidy('Sa-Mo 10:00-16:00'), 'Mo 10:00-16:00; Tu-Fr off; Sa-Su 10:00-16:00');
  assert.equal(tidy('Mo-We,Fr 10:00-16:00'), 'Mo-We 10:00-16:00; Th off; Fr 10:00-16:00; Sa-Su off');
  const lunch = 'Mo-Fr 08:00-12:00,13:00-17:30';
  assert.equal(say(lunch, 'Tu 12:15'), 'Closed, opens at 1 PM');
  assert.equal(say(lunch, 'Tu 13:15'), 'Open now, closes at 5:30 PM');
  assert.equal(tidy('Mo-Su 08:00-20:00; We 10:00-12:00'), 'Mo-Tu 08:00-20:00; We 10:00-12:00; Th-Su 08:00-20:00');
  assert.equal(tidy('Mo-Fr 08:00-12:00, We 14:00-16:00'), 'Mo-Tu 08:00-12:00; We 08:00-12:00,14:00-16:00; Th-Fr 08:00-12:00; Sa-Su off');
  assert.equal(tidy('08:00-20:00; Su off'), 'Mo-Sa 08:00-20:00; Su off');
  assert.equal(tidy('Mo-Su 08:00-12:00,11:00-15:00'), 'Mo-Su 08:00-15:00');
});

test('past midnight', () => {
  const bar = 'Mo-Th 17:00-01:00; Fr-Sa 17:00-03:00';
  assert.equal(say(bar, 'Fr 00:30'), 'Open now, closes at 1 AM');
  assert.equal(say(bar, 'Fr 01:30'), 'Closed, opens at 5 PM');
  assert.equal(say(bar, 'Sa 23:00'), 'Open now, closes at 3 AM');
  assert.equal(say(bar, 'Su 02:59'), 'Open now, closes at 3 AM');
  assert.equal(say(bar, 'Su 03:00'), 'Closed, opens tomorrow at 5 PM');
  // Sunday night runs into Monday, across the end of the week.
  assert.equal(say('Su 20:00-02:00', 'Mo 01:00'), 'Open now, closes at 2 AM');
  assert.equal(tidy('Fr 22:00-26:00'), tidy('Fr 22:00-02:00'));
  assert.equal(say('Mo-Su 06:00-00:00', 'Tu 22:00'), 'Open now, closes at midnight');
  assert.equal(say('Mo 20:00-24:00; Tu 00:00-04:00', 'Mo 23:00'), 'Open now, closes at 4 AM');
});

test('a day that is off after a late night is not guessed at', () => {
  const hours = 'Mo-Sa 17:00-02:00; Su off';
  assert.equal(say(hours, 'Sa 23:00'), 'Open now, closes at 2 AM');
  assert.equal(say(hours, 'Su 01:00'), 'unsure');
  assert.equal(say(hours, 'Su 03:00'), 'Closed, opens tomorrow at 5 PM');
  assert.equal(say('Mo-Sa 17:00-02:00', 'Su 01:00'), 'Open now, closes at 2 AM');
});

test('long openings and long waits name the right day', () => {
  assert.equal(say('Mo-Fr 00:00-24:00', 'We 12:00'), 'Open now, closes Friday at midnight');
  assert.equal(say('Mo 08:00-18:00', 'Mo 20:00'), 'Closed, opens next Monday at 8 AM');
  assert.equal(say('Mo 08:00-18:00', 'Mo 07:00'), 'Closed, opens at 8 AM');
  assert.equal(say('Tu 00:00-06:00', 'Mo 20:00'), 'Closed, opens at midnight');
  assert.equal(say('Mo-Tu 00:00-24:00; We 00:00-12:00', 'Tu 13:00'), 'Open now, closes tomorrow at noon');
  assert.equal(say('Mo-Su off', 'Tu 13:00'), 'Closed');
  assert.equal(say('off', 'Tu 13:00'), 'Closed');
});

test('public holidays are noted, and never change the other days', () => {
  for (const hours of ['Mo-Fr 08:00-18:00; PH off', 'Mo-Fr 08:00-18:00, PH off', 'Mo-Fr,PH 08:00-18:00', 'PH,Mo-Fr 08:00-18:00', 'Mo-Fr 08:00-18:00; PH 10:00-12:00']) {
    assert.equal(tidy(hours), 'Mo-Fr 08:00-18:00; Sa-Su off', hours);
    assert.equal(parseHours(hours)?.holidays, true, hours);
  }
  assert.equal(tidy('Mo-Sa 08:00-18:00; Su,PH off'), 'Mo-Sa 08:00-18:00; Su off');
  assert.equal(parseHours('Mo-Fr 08:00-18:00')?.holidays, false);
  assert.equal(parseHours('PH off'), null, 'says nothing about an ordinary day');
});

test('small slips in the writing are fine', () => {
  for (const hours of ['mo-fr 08:00-18:00', 'Mo - Fr 8:00 - 18:00', 'Mo-Fr: 08:00-18:00', 'Mo-Fr 08:00-18:00;', ' Mo-Fr  08:00-18:00 ; ', 'Mo-Fr 08:00-18:00 open']) {
    assert.equal(tidy(hours), 'Mo-Fr 08:00-18:00; Sa-Su off', hours);
  }
});

test('anything not fully understood is unknown', () => {
  for (const hours of [
    '', ' ', ';', 'unknown', 'yes', 'by appointment', '"by appointment"', 'Mo-Fr 08:00-18:00 "ring the bell"',
    'sunrise-sunset', 'Mo-Su sunrise-sunset', 'dawn-dusk', '(sunrise+01:00)-20:00', '08:00-sunset',
    'Apr-Oct 08:00-20:00', 'Apr-Oct: Mo-Su 08:00-20:00', 'Dec 25 off', 'Mo-Fr 08:00-18:00; Dec 25 off', '2026 Mo-Fr 08:00-18:00', 'week 1-20 Mo 08:00-10:00',
    'Mo-Fr 08:00-18:00; SH off', 'SH Mo-Fr 08:00-18:00', 'PH Mo-Fr 08:00-18:00', 'Mo[1] 08:00-10:00', 'Su[-1] off',
    '17:00+', 'Mo-Fr 17:00+', '08:00', 'Mo-Fr', 'Mo-Fr 08:00', 'Mo-Fr 08:00-', 'Mo-Fr 08:00-18:00,', 'Mo-', '-Fr 08:00-18:00', 'Mo- 08:00-18:00', 'Mo,, 08:00-18:00',
    'Mo-Fr 08:00-18:00 || "ask"', 'Mo-Fr 8-18', 'Mo-Fr 08.00-18.00', 'Mo-Fr 08:00–18:00', 'Mon-Fri 08:00-18:00', 'Mo-Fr 8am-6pm', '8:00 AM - 6:00 PM',
    'Mo-Fr 08:60-18:00', 'Mo-Fr 25:00-26:00', 'Mo-Fr 08:00-49:00', 'Mo-Fr 08:00-08:00', '00:00-00:00', 'Mo-Fr 08:00-33:00', '108:00-18:00', '08:000-18:00',
    'Mo-Fr 08:00-18:00 Sa 10:00-12:00', 'Mo-Su 08:00-20:00; 12:00-13:00 off', '24/7 08:00-10:00', '24/7 off', '08:00-18:00/00:30', 'Mo-Fr 08:00-18:00; PH maybe',
  ]) {
    assert.equal(parseHours(hours), null, JSON.stringify(hours));
  }
  assert.equal(parseHours(undefined), null);
  assert.equal(parseHours(null), null);
});

test('any text at all gets an answer, quickly', () => {
  const bits = ['Mo', 'Fr', 'PH', 'off', '-', ',', ';', ':', '08:00', '18:00', '24/7', ' ', 'x', '"', '+'];
  let seed = 7;
  const pick = () => bits[(seed = (seed * 48271) % 2147483647) % bits.length];
  for (let n = 0; n < 20_000; n++) {
    const text = Array.from({ length: 1 + (n % 9) }, pick).join('');
    const week = parseHours(text);
    // Whatever is understood can be written down and read back.
    if (week) assert.deepEqual(parseHours(formatHours(week.days))?.days, week.days, text);
  }
  assert.equal(parseHours('Mo,'.repeat(5000)), null);
});

test('times and ranges read like speech', () => {
  assert.deepEqual([0, 30, 60, 720, 750, 780, 1290, DAY, DAY + 90].map(formatTime), ['midnight', '12:30 AM', '1 AM', 'noon', '12:30 PM', '1 PM', '9:30 PM', 'midnight', '1:30 AM']);
  assert.equal(formatRanges([]), 'Closed');
  assert.equal(formatRanges([[0, DAY]]), 'Open 24 hours');
  assert.equal(formatRanges([[480, 720], [780, 1560]]), '8 AM to noon, 1 PM to 2 AM');
  assert.deepEqual(weekRows(parseHours('Mo-Fr 08:00-18:00; Sa 10:00-14:00')!), [
    { days: 'Mon to Fri', hours: '8 AM to 6 PM' },
    { days: 'Sat', hours: '10 AM to 2 PM' },
    { days: 'Sun', hours: 'Closed' },
  ]);
  assert.deepEqual(weekRows(parseHours('Mo-Su 09:00-17:00')!), [{ days: 'Every day', hours: '9 AM to 5 PM' }]);
});

test('the short word for a list', () => {
  const short = (hours: string, moment: string) => shortStatus(statusAt(parseHours(hours)!, at(moment))!);
  assert.equal(short('08:00-18:00', 'Mo 17:29'), 'Open');
  assert.equal(short('08:00-18:00', 'Mo 17:30'), 'Closes soon');
  assert.equal(short('08:00-18:00', 'Mo 18:00'), 'Closed');
  assert.equal(short('24/7', 'Mo 23:59'), 'Open');
});

test('without knowing the time there, only a place that never closes is open', () => {
  assert.deepEqual(statusAt(parseHours('24/7')!, null), { open: true, changesIn: null });
  assert.equal(statusAt(parseHours('Mo-Su 08:00-18:00')!, null), null);
});

test('someone in a hurry is kept from closed places, not from unknown ones', () => {
  assert.equal(noUseNow(null), false);
  assert.equal(noUseNow({ open: true, changesIn: null }), false);
  assert.equal(noUseNow({ open: true, changesIn: 11 }), false);
  assert.equal(noUseNow({ open: true, changesIn: 10 }), true);
  assert.equal(noUseNow({ open: false, changesIn: 5 }), true);
});

test('the open now filter drops closed places and puts unknown ones last', () => {
  const statuses = { a: null, b: { open: true, changesIn: 60 }, c: { open: false, changesIn: 60 }, d: { open: true, changesIn: null }, e: null };
  assert.deepEqual(openFirst(['a', 'b', 'c', 'd', 'e'] as const, (id) => statuses[id]), { items: ['b', 'd', 'a', 'e'], open: 2 });
});

test('the editor can only make hours that can be read back', () => {
  assert.deepEqual(openAt([540, 1020], 600), [600, 1020]);
  assert.deepEqual(openAt([540, 1020], 1080), [1080, DAY + 1020], 'closing before it opens means the next day');
  assert.deepEqual(openAt([540, 1020], 1020), [1020, 1500], 'never the same time twice');
  assert.deepEqual(openAt([1020, DAY + 120], 60), [60, 120]);
  assert.deepEqual(openAt([540, DAY], 0), [0, DAY]);
  for (const start of openingTimes) {
    for (const end of closingTimes(start)) {
      for (const next of [0, 15, 540, start, end % DAY]) {
        const [from, to] = openAt([start, end], next);
        assert.ok(to > from && to - from <= DAY && (to - from < DAY || from === 0), `${start}-${end} moved to ${next}`);
      }
      const days = Array.from({ length: 7 }, (): Range[] => [[start, end]]);
      assert.deepEqual(parseHours(formatHours(days))?.days, days);
    }
  }
  assert.deepEqual(simpleDays(parseHours('Mo-Fr 08:00-18:00')!)?.slice(4), [[480, 1080], null, null]);
  assert.equal(simpleDays(parseHours('Mo-Fr 08:00-12:00,13:00-18:00')!), null);
});

test('the editor opens on what is there and saves the same thing back', () => {
  for (const [hours, kind] of [['24/7', 'always'], ['Mo-Su 08:00-21:00', 'same'], ['Mo-Fr 07:00-22:00; Sa-Su 08:00-15:00', 'days'], ['Mo-Sa 17:00-02:00; Su off', 'days']] as const) {
    const draft = draftFrom(parseHours(hours));
    assert.equal(draft.kind, kind);
    assert.equal(draft.fits, true);
    assert.equal(hoursOfDraft(draft), hours);
  }
  assert.equal(hoursOfDraft(draftFrom(null)), 'Mo-Su 09:00-17:00');
  assert.equal(draftFrom(parseHours('Mo-Fr 08:00-12:00,13:00-18:00')).fits, false, 'never folds a lunch break into one long opening unasked');
  assert.equal(hoursOfDraft({ ...draftFrom(null), kind: 'days', days: Array(7).fill(null) }), null);
  assert.equal(hoursOfDraft(draftFrom(parseHours('off'))), null);
});

test('the database accepts everything the editor can write', () => {
  const sql = readFileSync(fileURLToPath(new URL('../supabase/migrations/20261231000200_hours.sql', import.meta.url).href), 'utf8');
  const rule = new RegExp(sql.match(/hours ~ '([^']+)'/)![1]);
  const some: Range[][] = [[[480, 720], [780, 1080]], [], [[0, DAY]], [[1020, 1560]], [[540, DAY]], [[0, 90]], []];
  for (const days of [some, some.map(() => [[0, DAY]] as Range[]), some.map(() => [[480, 1080]] as Range[])]) assert.match(formatHours(days), rule);
  for (const text of ['call 555-0100', 'Mo-Fr 08:00-18:00; visit x.com', '24/7 lol', 'Mo-Su off', '', 'Mo-Fr 8:00-18:00']) assert.doesNotMatch(text, rule);
});
