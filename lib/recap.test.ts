import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ME, seedRatings } from '../data/mock.ts';
import {
  cardText,
  cardsFor,
  recapIsOpen,
  recapOf,
  recapSeason,
  shareItems,
  shareText,
  streakOf,
  weekOf,
  type RecapVisit,
} from './recap.ts';

const PLACES = {
  a: { venue: 'Alpha Cafe', city: 'Champaign', type: 'cafe' },
  b: { venue: 'Beta Library', city: 'Champaign', type: 'library' },
  c: { venue: 'Gamma Library', city: 'Chicago', type: 'library' },
  d: { venue: 'Delta Hotel', city: 'Chicago', type: 'hotel' },
} as const;
type Id = keyof typeof PLACES;

let n = 0;
const visit = (bathroomId: Id, day: string, score: number, more: Partial<RecapVisit> = {}): RecapVisit => ({
  id: `v${String(++n).padStart(4, '0')}`, bathroomId, day, createdAt: `${day}T12:00:00Z`, score, ...more,
});
const nobody = () => undefined;
const look = (visits: RecapVisit[], others: (id: string) => { count: number; sum: number } | undefined = nobody) =>
  recapOf(2026, visits, (id) => PLACES[id as Id], others);

test('weeks start on Monday and carry on over New Year', () => {
  assert.equal(weekOf('2026-12-28'), weekOf('2027-01-03'));
  assert.equal(weekOf('2027-01-04'), weekOf('2027-01-03') + 1);
  assert.deepEqual(streakOf(['2026-12-25', '2026-12-30', '2027-01-04'], '2027-01-05'), {
    current: 3, longest: 3, years: [{ year: 2027, visits: 1 }, { year: 2026, visits: 2 }],
  });
});

test('a streak lasts until the week after it ends', () => {
  const days = ['2026-12-01', '2026-12-08', '2026-12-09'];
  assert.equal(streakOf(days, '2026-12-13').current, 2); // that Sunday
  assert.equal(streakOf(days, '2026-12-20').current, 2); // nothing yet the next week, but it isn't over
  assert.equal(streakOf(days, '2026-12-21').current, 0);
  assert.equal(streakOf(days, '2026-12-21').longest, 2);
  assert.deepEqual(streakOf([], '2026-12-21'), { current: 0, longest: 0, years: [] });
});

test('a year opens in December and stays open once it is over', () => {
  assert.deepEqual(['2026-11-30', '2026-12-01', '2027-01-31', '2027-02-01'].map(recapSeason), [null, 2026, 2026, null]);
  assert.equal(recapIsOpen(2026, '2026-11-30'), false);
  assert.equal(recapIsOpen(2026, '2026-12-01'), true);
  assert.equal(recapIsOpen(2026, '2027-06-01'), true);
  assert.equal(recapIsOpen(2027, '2027-01-15'), false);
});

test('everything in a full year', () => {
  const r = look(
    [
      visit('b', '2025-12-31', 9.9),
      visit('b', '2026-01-02', 4.1, { clean: 2, smell: 3 }),
      visit('a', '2026-01-05', 6, { clean: 4 }),
      visit('b', '2026-01-12', 6.3),
      visit('c', '2026-03-10', 7.5),
      visit('b', '2026-03-11', 8.2, { clean: 5 }),
      visit('d', '2026-06-01', 2.2),
    ],
    (id) => ({ count: id === 'd' ? 0 : 2, sum: 10 }),
  );
  assert.deepEqual([r.visits, r.places, r.cityCount], [6, 4, 2]);
  assert.deepEqual(r.cities, [{ name: 'Champaign', visits: 4 }, { name: 'Chicago', visits: 2 }]);
  assert.deepEqual([r.first?.day, r.best?.score, r.worst?.score], ['2026-01-02', 8.2, 2.2]);
  assert.deepEqual([r.regular?.bathroomId, r.regular?.visits], ['b', 3]);
  assert.deepEqual(r.kind, { type: 'library', visits: 4 });
  assert.deepEqual(r.taps, { clean: 3.7, smell: 3 });
  assert.deepEqual(r.months, [3, 0, 2, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([r.change?.bathroomId, r.change?.from, r.change?.to], ['b', 4.1, 8.2]);
  assert.deepEqual(r.taste, { diff: 1.6, places: 3 }); // 6, 6.2 and 7.5 against 5 each
  assert.equal(r.streak, 3);
  assert.equal(r.open, null);
  assert.deepEqual(cardsFor(r), ['intro', 'visits', 'cities', 'first', 'months', 'kind', 'regular', 'taps', 'change', 'taste', 'streak', 'worst', 'best', 'share']);
});

test('a quiet year leaves cards out', () => {
  assert.deepEqual(cardsFor(look([])), []);
  assert.deepEqual(cardsFor(look([visit('a', '2026-05-01', 7)])), ['intro', 'only', 'share']);
  assert.deepEqual(cardsFor(look([visit('a', '2026-05-01', 7), visit('b', '2026-08-01', 7)])), ['intro', 'visits', 'best', 'share']);
  assert.deepEqual(cardsFor(look([visit('a', '2026-05-01', 7), visit('a', '2026-08-01', 4)])), ['intro', 'visits', 'regular', 'change', 'best', 'share']);
  // Three visits that all scored the same have no lowest, and three months have no busiest.
  const flat = cardsFor(look([visit('a', '2026-05-01', 7), visit('b', '2026-08-01', 7), visit('d', '2026-10-01', 7)]));
  assert.ok(!flat.includes('worst') && !flat.includes('months') && !flat.includes('kind') && !flat.includes('taste'));
});

test('every card has something to say', () => {
  const years = [
    [visit('a', '2026-05-01', 7)],
    [visit('a', '2026-05-01', 7), visit('a', '2026-05-09', 3)],
    [visit('a', '2026-05-01', 7), visit('b', '2026-05-09', 3), visit('c', '2026-05-10', 3), visit('b', '2026-06-09', 9, { clean: 1 })],
  ];
  for (const visits of years) {
    const r = look(visits, () => ({ count: 1, sum: 5 }));
    for (const id of cardsFor(r)) {
      const { label, title, detail } = cardText(id, r);
      assert.ok(title, id);
      assert.doesNotMatch(`${label} ${title} ${detail}`, /undefined|NaN|null|\b1 (visits|cities)\b/, id);
    }
  }
  assert.equal(cardText('visits', look(years[0])).title, '1 visit');
});

test('sharing starts without saying where I go', () => {
  const r = look([visit('a', '2026-05-01', 7), visit('b', '2026-05-09', 3), visit('c', '2026-05-10', 3), visit('b', '2026-06-09', 9)]);
  const text = shareText(2026, shareItems(r).filter((i) => !i.names));
  assert.match(text, /4 visits, 3 bathrooms, 2 cities/);
  for (const { venue, city } of Object.values(PLACES)) assert.ok(!text.includes(venue) && !text.includes(city));
  // They're there to pick.
  assert.match(shareText(2026, shareItems(r)), /Best: Beta Library, 9\.0/);
});

test('private visits count for me and never reach anything shared', () => {
  const r = look([
    visit('a', '2026-05-01', 7),
    visit('d', '2026-05-09', 9.9, { onlyMe: true }),
    visit('d', '2026-05-12', 9.8, { onlyMe: true }),
    visit('d', '2026-05-19', 9.8, { onlyMe: true }),
  ]);
  assert.deepEqual([r.visits, r.best?.venue, r.regular?.venue, r.cityCount], [4, 'Delta Hotel', 'Delta Hotel', 2]);
  const text = shareText(2026, shareItems(r));
  assert.match(text, /1 visit, 1 bathroom\n/);
  assert.doesNotMatch(text, /Delta|Chicago|hotel|streak|9\.9/i);
  assert.deepEqual(shareItems(look([visit('d', '2026-05-09', 9, { onlyMe: true })])), []);
});

test('the demo has enough to look back on, whatever the day', () => {
  const past = seedRatings().filter((v) => v.userId === ME);
  const year = new Date().getFullYear() - 1;
  const r = recapOf(year, past, () => PLACES.a, nobody);
  assert.ok(r.visits >= 3 && r.best!.score > r.worst!.score);
  assert.equal(new Set(past.map((v) => `${v.bathroomId}/${v.day}`)).size, past.length);
});
