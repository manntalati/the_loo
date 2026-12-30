import { PLACE_TYPES } from '../constants/places.ts';
import { formatScore, plural } from './format.ts';
import type { PlaceType } from './types';

// A look back at one person's own year, and their weeks in a row. The server does the
// same sums in supabase/migrations/20261231000800_recap.sql: change both together.

export const TAPS = [
  { id: 'clean', label: 'Cleanliness' },
  { id: 'supplies', label: 'Supplies' },
  { id: 'smell', label: 'Smell' },
  { id: 'privacy', label: 'Privacy' },
] as const;
export type TapId = (typeof TAPS)[number]['id'];

/** One of my visits. */
export interface RecapVisit extends Partial<Record<TapId, number>> {
  id: string;
  bathroomId: string;
  /** The date it was there, as 2026-12-30. */
  day: string;
  createdAt: string;
  score: number;
  /** Only I can see it. */
  onlyMe?: boolean;
}

export interface RecapPlace {
  bathroomId: string;
  venue: string;
  city: string;
}

export interface VisitCard extends RecapPlace {
  id: string;
  day: string;
  score: number;
  onlyMe: boolean;
}

export interface Recap {
  year: number;
  visits: number;
  /** Different bathrooms. */
  places: number;
  cityCount: number;
  /** The six I went in most. */
  cities: { name: string; visits: number }[];
  first: VisitCard | null;
  best: VisitCard | null;
  worst: VisitCard | null;
  /** Where I went most. */
  regular: (RecapPlace & { visits: number }) | null;
  kind: { type: PlaceType; visits: number } | null;
  /** Averages from 1 to 5. One nobody asked me for is missing. */
  taps: Partial<Record<TapId, number>>;
  /** Visits each month, January first. */
  months: number[];
  /** How far above everyone else I score, at places someone else has ranked too. */
  taste: { diff: number; places: number } | null;
  /** The place whose score moved most between my first and last visit. */
  change: (RecapPlace & { from: number; to: number; visits: number }) | null;
  /** Most weeks in a row with a visit in each. */
  streak: number;
}

export interface MyRecap extends Recap {
  /** The same without visits only I can see, or null if there aren't any. Anything shared comes from this. */
  open: Recap | null;
}

export interface Streak {
  current: number;
  longest: number;
  /** Years with a visit, newest first. */
  years: { year: number; visits: number }[];
}

// Dates ----------------------------------------------------------------------

/** The date on this phone, as 2026-12-30. */
export function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Which week a date is in, counted from 1970. Weeks start on Monday. */
export const weekOf = (day: string) => Math.floor((Date.parse(day) / 86_400_000 - 4) / 7);

const yearOf = (day: string) => Number(day.slice(0, 4));
const monthOf = (day: string) => Number(day.slice(5, 7));

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayText = (day: string) => `${MONTHS[monthOf(day) - 1]} ${Number(day.slice(8, 10))}`;

/** The year being looked back on, from December 1 to January 31. */
export function recapSeason(today: string): number | null {
  if (monthOf(today) === 12) return yearOf(today);
  return monthOf(today) === 1 ? yearOf(today) - 1 : null;
}

/** Past years stay open. This one opens in December. */
export const recapIsOpen = (year: number, today: string) => year < yearOf(today) || year === recapSeason(today);

// Sums -----------------------------------------------------------------------

/** Rounds halves away from zero, as the server does. */
const round1 = (n: number) => (Math.sign(n) * Math.round(Math.abs(n) * 10)) / 10 || 0;
/** Scores have one decimal, so adding tenths keeps them exact. */
const average = (scores: number[]) => scores.reduce((sum, s) => sum + Math.round(s * 10), 0) / scores.length / 10;
const compare = <T extends string | number>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

/** Each run of weeks with a visit in every one, and the week it ended. */
function weekRuns(days: string[]): { weeks: number; last: number }[] {
  const runs: { weeks: number; last: number }[] = [];
  for (const week of [...new Set(days.map(weekOf))].sort((a, b) => a - b)) {
    const run = runs[runs.length - 1];
    if (run?.last === week - 1) {
      run.weeks += 1;
      run.last = week;
    } else runs.push({ weeks: 1, last: week });
  }
  return runs;
}

const longest = (runs: { weeks: number }[]) => Math.max(0, ...runs.map((r) => r.weeks));

/** This week doesn't count against anyone until it's over. */
export function streakOf(days: string[], today: string): Streak {
  const runs = weekRuns(days);
  return {
    current: longest(runs.filter((r) => r.last >= weekOf(today) - 1)),
    longest: longest(runs),
    years: [...groupBy(days, yearOf)].map(([year, all]) => ({ year, visits: all.length })).sort((a, b) => b.year - a.year),
  };
}

type PlaceOf = (bathroomId: string) => (Omit<RecapPlace, 'bathroomId'> & { type: PlaceType }) | undefined;
/** What everyone but me made of a place. */
type OthersOf = (bathroomId: string) => { count: number; sum: number } | undefined;

function sumUp(year: number, visits: RecapVisit[], placeOf: PlaceOf, othersOf: OthersOf): Recap {
  const mine = visits.flatMap((v) => {
    const place = yearOf(v.day) === year && placeOf(v.bathroomId);
    return place ? [{ ...v, venue: place.venue, city: place.city, type: place.type }] : [];
  });
  type Mine = (typeof mine)[number];
  const where = ({ bathroomId, venue, city }: Mine): RecapPlace => ({ bathroomId, venue, city });
  const card = (v: Mine | undefined): VisitCard | null =>
    v ? { ...where(v), id: v.id, day: v.day, score: v.score, onlyMe: !!v.onlyMe } : null;
  const top = <T>(items: T[], order: (a: T, b: T) => number): T | undefined => [...items].sort(order)[0];

  const places = [...groupBy(mine, (v) => v.bathroomId).values()].map((all) => {
    const inOrder = all.sort((a, b) => compare(a.day, b.day) || compare(a.createdAt, b.createdAt));
    const last = inOrder[inOrder.length - 1];
    return { ...where(last), visits: all.length, day: last.day, score: average(all.map((v) => v.score)), from: inOrder[0].score, to: last.score };
  });
  const cities = [...groupBy(mine, (v) => v.city)]
    .map(([name, all]) => ({ name, visits: all.length }))
    .sort((a, b) => b.visits - a.visits || compare(a.name, b.name));
  const kinds = [...groupBy(mine, (v) => v.type)].map(([type, all]) => ({ type, visits: all.length }));

  const regular = top(places, (a, b) => b.visits - a.visits || compare(b.day, a.day) || compare(a.bathroomId, b.bathroomId));
  const moved = places.filter((p) => p.from !== p.to);
  const move = (p: { from: number; to: number }) => Math.round(Math.abs(p.to - p.from) * 10);
  const change = top(moved, (a, b) => move(b) - move(a) || compare(a.bathroomId, b.bathroomId));

  const gaps = places.flatMap((p) => {
    const others = othersOf(p.bathroomId);
    return others?.count ? [p.score - others.sum / others.count] : [];
  });
  const taps: Recap['taps'] = {};
  for (const { id } of TAPS) {
    const given = mine.flatMap((v) => v[id] ?? []);
    if (given.length) taps[id] = round1(given.reduce((a, b) => a + b, 0) / given.length);
  }

  return {
    year,
    visits: mine.length,
    places: places.length,
    cityCount: cities.length,
    cities: cities.slice(0, 6),
    first: card(top(mine, (a, b) => compare(a.day, b.day) || compare(a.createdAt, b.createdAt) || compare(a.id, b.id))),
    best: card(top(mine, (a, b) => b.score - a.score || compare(b.day, a.day) || compare(a.id, b.id))),
    worst: card(top(mine, (a, b) => a.score - b.score || compare(b.day, a.day) || compare(a.id, b.id))),
    regular: regular ? { bathroomId: regular.bathroomId, venue: regular.venue, city: regular.city, visits: regular.visits } : null,
    kind: top(kinds, (a, b) => b.visits - a.visits || compare(a.type, b.type)) ?? null,
    taps,
    months: MONTHS.map((_, i) => mine.filter((v) => monthOf(v.day) === i + 1).length),
    taste: gaps.length ? { diff: round1(gaps.reduce((a, b) => a + b, 0) / gaps.length), places: gaps.length } : null,
    change: change
      ? { bathroomId: change.bathroomId, venue: change.venue, city: change.city, from: change.from, to: change.to, visits: change.visits }
      : null,
    streak: longest(weekRuns(mine.map((v) => v.day))),
  };
}

export function recapOf(year: number, visits: RecapVisit[], placeOf: PlaceOf, othersOf: OthersOf): MyRecap {
  const hidden = visits.some((v) => v.onlyMe && yearOf(v.day) === year);
  return {
    ...sumUp(year, visits, placeOf, othersOf),
    open: hidden ? sumUp(year, visits.filter((v) => !v.onlyMe), placeOf, othersOf) : null,
  };
}

/** The server's answer, in the same shape. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function recapFrom(row: Record<string, any>): MyRecap {
  type Row = typeof row;
  const place = <T>(r: Row | null, rest: (r: Row) => T): (RecapPlace & T) | null =>
    r ? { bathroomId: r.bathroom_id, venue: r.venue, city: r.city, ...rest(r) } : null;
  const visit = (r: Row | null) => place(r, ({ id, day, score, only_me }) => ({ id, day, score, onlyMe: only_me }));
  const one = (r: Row): Recap => ({
    year: r.year,
    visits: r.visits,
    places: r.places,
    cityCount: r.city_count,
    cities: r.cities,
    first: visit(r.first),
    best: visit(r.best),
    worst: visit(r.worst),
    regular: place(r.regular, ({ visits }) => ({ visits })),
    // An older app may meet kinds of place that were added after it.
    kind: r.kind ? { type: r.kind.type in PLACE_TYPES ? r.kind.type : 'venue', visits: r.kind.visits } : null,
    taps: r.taps,
    months: r.months,
    taste: r.taste,
    change: place(r.change, ({ from, to, visits }) => ({ from, to, visits })),
    streak: r.streak,
  });
  return { ...one(row), open: row.open ? one(row.open) : null };
}

// Cards ----------------------------------------------------------------------

export type CardId =
  | 'intro' | 'only' | 'visits' | 'cities' | 'first' | 'months' | 'kind' | 'regular'
  | 'taps' | 'change' | 'taste' | 'streak' | 'worst' | 'best' | 'share';

/** The earliest, if two tie. */
export const busiestMonth = (months: number[]) => months.indexOf(Math.max(...months));

/** Half a point either way is about the same. */
export const critic = (diff: number) => (diff >= 0.5 ? 'kind' : diff <= -0.5 ? 'tough' : 'fair');

/** The cards worth showing. One with nothing much to say is left out. */
export function cardsFor(r: Recap): CardId[] {
  if (r.visits === 0) return [];
  if (r.visits === 1) return ['intro', 'only', 'share'];
  const enough = r.visits >= 3;
  const show: [CardId, boolean][] = [
    ['intro', true],
    ['visits', true],
    ['cities', r.cityCount > 1],
    ['first', enough],
    ['months', enough && Math.max(...r.months) > 1 && r.months.filter(Boolean).length > 1],
    ['kind', enough && (r.kind?.visits ?? 0) > 1],
    ['regular', (r.regular?.visits ?? 0) > 1],
    ['taps', Object.keys(r.taps).length > 0],
    ['change', r.change != null && Math.abs(r.change.to - r.change.from) >= 1],
    ['taste', (r.taste?.places ?? 0) >= 3],
    ['streak', r.streak > 1],
    ['worst', enough && r.worst!.score < r.best!.score],
    ['best', true],
    ['share', true],
  ];
  return show.flatMap(([id, on]) => (on ? [id] : []));
}

export interface CardText {
  label: string;
  title: string;
  detail: string;
}

const outOf = (n: number, visits: number) => (n === visits ? `all ${visits} of your visits` : `${n} of your ${visits} visits`);

/** What a card says. */
export function cardText(id: CardId, r: Recap): CardText {
  const at = (label: string, v: VisitCard | null): CardText => ({
    label,
    title: v?.venue ?? '',
    detail: v ? `${dayText(v.day)}, ${v.city}` : '',
  });
  switch (id) {
    case 'intro':
      return { label: 'The Loo', title: `Your ${r.year} in bathrooms`, detail: 'Only you can see this.' };
    case 'only':
      return at('Your one visit', r.best);
    case 'visits': {
      const all = r.cityCount === 1 ? `, all in ${r.cities[0].name}` : '';
      const places = r.places === 1 ? 'all to the same bathroom' : r.places === r.visits ? `each to a different bathroom${all}` : `to ${r.places} different bathrooms${all}`;
      return { label: 'You made', title: plural(r.visits, 'visit'), detail: places };
    }
    case 'cities': {
      const more = r.cityCount - r.cities.length;
      return { label: 'You went in', title: plural(r.cityCount, 'city', 'cities'), detail: more > 0 ? `and ${more} more` : '' };
    }
    case 'first':
      return at('It started at', r.first);
    case 'months': {
      const month = busiestMonth(r.months);
      return { label: 'Your busiest month', title: MONTHS[month], detail: outOf(r.months[month], r.visits) };
    }
    case 'kind':
      return { label: 'Your kind of place', title: PLACE_TYPES[r.kind!.type].label, detail: outOf(r.kind!.visits, r.visits) };
    case 'regular':
      return { label: 'You kept going back to', title: r.regular!.venue, detail: `${plural(r.regular!.visits, 'visit')}, ${r.regular!.city}` };
    case 'taps':
      return { label: 'On average', title: 'How your bathrooms did', detail: 'Out of 5' };
    case 'change': {
      const { venue, from, to, visits } = r.change!;
      return {
        label: to > from ? 'Most improved' : 'Went downhill',
        title: venue,
        detail: `From ${formatScore(from)} to ${formatScore(to)} over ${plural(visits, 'visit')}`,
      };
    }
    case 'taste': {
      const { diff, places } = r.taste!;
      const kind = critic(diff);
      const by = formatScore(Math.abs(diff));
      return {
        label: 'Next to everyone else',
        title: { kind: "You're a kind critic", tough: "You're a tough critic", fair: 'You score like most people' }[kind],
        detail: kind === 'fair' ? `About the same as others, across ${places} places` : `${by} ${kind === 'kind' ? 'higher' : 'lower'} than others, across ${places} places`,
      };
    }
    case 'streak':
      return { label: 'Your longest streak', title: `${r.streak} weeks`, detail: 'in a row, with a visit in each' };
    case 'worst':
      return at('Your lowest score', r.worst);
    case 'best':
      return at('Your best visit', r.best);
    case 'share':
      return { label: 'Share it', title: `Your ${r.year}`, detail: 'Pick what to include.' };
  }
}

// Sharing --------------------------------------------------------------------

export interface ShareItem {
  id: string;
  /** On its button. */
  label: string;
  line: string;
  /** Says where I go, so it's never picked for me. */
  names: boolean;
}

/** What can be shared, made only from visits other people may see. */
export function shareItems(mine: MyRecap): ShareItem[] {
  const r = mine.open ?? mine;
  if (r.visits === 0) return [];
  const cards = new Set(cardsFor(r));
  const items: ShareItem[] = [
    {
      id: 'visits',
      label: 'Visits',
      line: [plural(r.visits, 'visit'), plural(r.places, 'bathroom'), ...(r.cityCount > 1 ? [`${r.cityCount} cities`] : [])].join(', '),
      names: false,
    },
  ];
  const add = (card: CardId, label: string, line: () => string, names = false) => {
    if (cards.has(card)) items.push({ id: card, label, line: line(), names });
  };
  add('months', 'Busiest month', () => `Busiest month: ${MONTHS[busiestMonth(r.months)]}`);
  add('kind', 'Kind of place', () => `My kind of place: ${PLACE_TYPES[r.kind!.type].label.toLowerCase()}`);
  add('streak', 'Streak', () => `Longest streak: ${r.streak} weeks`);
  add('taste', 'Taste', () => ({ kind: "I'm a kind critic", tough: "I'm a tough critic", fair: 'I score like most people' })[critic(r.taste!.diff)]);
  add('cities', 'City names', () => `Cities: ${r.cities.map((c) => c.name).join(', ')}${r.cityCount > r.cities.length ? ' and more' : ''}`, true);
  add(r.visits === 1 ? 'only' : 'best', 'Best place', () => `Best: ${r.best!.venue}, ${formatScore(r.best!.score)}`, true);
  add('regular', 'Regular place', () => `Regular: ${r.regular!.venue}`, true);
  return items;
}

/** The heading and lines of what's shared. */
export const shareTitle = (year: number) => `My ${year} in bathrooms`;
export const shareText = (year: number, items: ShareItem[]) => [shareTitle(year), '', ...items.map((i) => i.line), '', 'From The Loo'].join('\n');
