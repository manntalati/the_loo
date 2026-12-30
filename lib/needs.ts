import { joinNames } from './format.ts';
import type { Bathroom } from './types';

// What someone has to have in a bathroom. This can say something about their health, so
// it's kept apart from everything else about them: see store/needs.tsx.

/** Amenity tags people can need, and how to say one in a sentence. The database lists these ids too. */
const PHRASES = {
  accessible: 'an accessible stall',
  'changing-table': 'a changing table',
  'gender-neutral': 'a gender-neutral bathroom',
  'single-occupancy': 'a single-occupancy room',
  'period-products': 'period products',
};
export type Need = keyof typeof PHRASES;
export const NEEDS = Object.keys(PHRASES) as Need[];

/** Only the ones this version knows, in our order. */
export const knownNeeds = (ids: readonly string[]): Need[] => NEEDS.filter((id) => ids.includes(id));

/** "an accessible stall" */
export const aNeed = (id: Need) => PHRASES[id];
/** "accessible stall" */
export const needName = (id: Need) => PHRASES[id].replace(/^an? /, '');
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// What a bathroom is known to have ---------------------------------------------

/** What the map says counts as much as this many people. */
const MAP_SAYS = 2;
/** One answer is never enough by itself. */
const ENOUGH = 2;

export interface Known {
  amenities: string[];
  /** Known not to have. Anything in neither list isn't known. */
  lacks: string[];
  /** How many people say it does, and doesn't, have each thing. */
  said: Record<string, [yes: number, no: number]>;
}

/**
 * What a bathroom has and doesn't have, from what raters ticked, what the map says and
 * what people answered when asked. Not ticking something says nothing, so only the map or
 * two people saying no can make it a no. When it's a tie, it isn't known.
 *
 * `ticked` is what at least half of raters ticked, and `ticks` how many did.
 */
export function settle(ticked: string[], place: Pick<Bathroom, 'amenities' | 'lacks' | 'answers'> | undefined, ticks: (id: string) => number): Known {
  const { amenities = [], lacks = [], answers = {} } = place ?? {};
  const known: Known = { amenities: [], lacks: [], said: {} };
  for (const id of new Set([...ticked, ...amenities, ...lacks, ...Object.keys(answers)])) {
    const [yes, no] = answers[id] ?? [0, 0];
    const [onMap, notOnMap] = [amenities.includes(id), lacks.includes(id)];
    // Someone can both tick it and answer, so these aren't added up.
    const people = Math.max(ticks(id), yes);
    const pro = people + (onMap ? MAP_SAYS : 0);
    const con = no + (notOnMap ? MAP_SAYS : 0);
    if (pro > con && (ticked.includes(id) || onMap || yes >= ENOUGH)) known.amenities.push(id);
    if (con > pro && (notOnMap || no >= ENOUGH)) known.lacks.push(id);
    known.said[id] = [people, no];
  }
  return known;
}

/** The counts after I change my answer from `before` to `after`. null is no answer. */
export function recount(answers: Bathroom['answers'], id: string, before: boolean | null, after: boolean | null): NonNullable<Bathroom['answers']> {
  const [yes, no] = answers?.[id] ?? [0, 0];
  const change = (side: boolean) => Number(after === side) - Number(before === side);
  return { ...answers, [id]: [Math.max(0, yes + change(true)), Math.max(0, no + change(false))] };
}

/** Why we say what we say about one thing, or null when there's nothing to go on. */
export function because(id: string, place: Pick<Bathroom, 'amenities' | 'lacks'>, { said }: Pick<Known, 'said'>): string | null {
  const [yes, no] = said[id] ?? [0, 0];
  const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);
  const reasons = [
    ...(yes ? [`${people(yes)} said yes`] : []),
    ...(no ? [`${yes ? no : people(no)} said no`] : []),
    ...(place.amenities?.includes(id) ? ['the map says yes'] : place.lacks?.includes(id) ? ['the map says no'] : []),
  ];
  return reasons.length ? capital(reasons.join(', ')) : null;
}

// Matching ---------------------------------------------------------------------

export type Answer = 'yes' | 'no' | 'unknown';
type Has = Pick<Known, 'amenities' | 'lacks'>;

export const answerFor = (id: string, { amenities, lacks }: Has): Answer => (amenities.includes(id) ? 'yes' : lacks.includes(id) ? 'no' : 'unknown');

/** all: known to have everything. none: known to be missing something. some: has part of it, and the rest isn't known. */
export type Match = 'all' | 'some' | 'unknown' | 'none';

/** null when I don't need anything, so there's nothing to match. */
export function matchFor(needs: readonly Need[], has: Has): Match | null {
  if (needs.length === 0) return null;
  const answers = needs.map((id) => answerFor(id, has));
  if (answers.includes('no')) return 'none';
  if (!answers.includes('unknown')) return 'all';
  return answers.includes('yes') ? 'some' : 'unknown';
}

const ORDER: Match[] = ['all', 'some', 'unknown', 'none'];

export const MATCH_HEADING: Record<Match, string> = {
  all: 'Has what you need',
  some: 'Has some of what you need',
  unknown: 'Not confirmed',
  none: "Doesn't have what you need",
};

export type Matched<T> = T & { match: Match | null };

/** Best matches first. Inside each group the order stays as it was, so it works with any sort. */
export function arrange<T extends { stats: Has }>(places: T[], needs: readonly Need[]): Matched<T>[] {
  const matched = places.map((p) => ({ ...p, match: matchFor(needs, p.stats) }));
  return needs.length ? matched.sort((a, b) => ORDER.indexOf(a.match!) - ORDER.indexOf(b.match!)) : matched;
}

/** For search, where the order means something already: full matches move up and nothing moves down. */
export function matchesFirst<T>(results: T[], needs: readonly Need[], has: (result: T) => Has): T[] {
  if (needs.length === 0) return results;
  const full = new Set(results.filter((r) => matchFor(needs, has(r)) === 'all'));
  return [...full, ...results.filter((r) => !full.has(r))];
}

/** About how far is still "now". */
export const CLOSE_M = 3000;

/**
 * Where to send someone who has to go now, best first: close places with everything they
 * need, even poor ones, then the closest decent ones that might. Never one known not to.
 */
export function urgentOrder<T extends { match: Match | null; distanceM: number }>(places: T[], decent: (place: T) => boolean): T[] {
  const closest = [...places].sort((a, b) => a.distanceM - b.distanceM);
  const matches = closest.filter((p) => p.match === 'all');
  return [...new Set([...matches.filter((p) => p.distanceM <= CLOSE_M), ...closest.filter((p) => p.match !== 'none' && decent(p)), ...matches])];
}

/** One line on how a bathroom does on my needs. */
export function describeMatch(needs: readonly Need[], has: Has): string {
  const those = (answer: Answer) => needs.filter((id) => answerFor(id, has) === answer);
  const [yes, no, unknown] = [those('yes'), those('no'), those('unknown')];
  if (unknown.length === needs.length && needs.length > 1) return 'Not confirmed to have what you need';
  return [
    ...(yes.length ? [`Has ${joinNames(yes.map(aNeed))}`] : []),
    ...(no.length ? [`No ${no.map(needName).join(' or ')}`] : []),
    ...(unknown.length ? [`${capital(joinNames(unknown.map(needName)))} not confirmed`] : []),
  ].join(' · ');
}

// Whose they are -----------------------------------------------------------------

/** What's kept on the phone. */
export interface SavedNeeds {
  /** Whose needs these are. '' when they were picked signed out. */
  owner: string;
  needs: Need[];
  /** Leave out places that aren't known to match. */
  only: boolean;
  /** Changed since the account last had them. */
  unsent: boolean;
  /** My answers about bathrooms, by bathroom and amenity, and whose those are. */
  answers: Record<string, Record<string, boolean>>;
  answeredBy: string;
}

export const NO_NEEDS: SavedNeeds = { owner: '', needs: [], only: false, unsent: false, answers: {}, answeredBy: '' };

/** Reads what was on the phone, whatever wrote it. */
export function readSaved(raw: string | null): SavedNeeds {
  try {
    const saved = JSON.parse(raw ?? '') as Partial<SavedNeeds>;
    return { ...NO_NEEDS, ...saved, needs: knownNeeds(saved.needs ?? []) };
  } catch {
    return NO_NEEDS;
  }
}

/**
 * What's left of it for whoever is using the phone now. Another account's never survives.
 * Needs picked signed out do, so signing up doesn't lose them, but they stay marked as
 * nobody's until the person says to keep them.
 */
export function openFor(saved: SavedNeeds, meId: string): SavedNeeds {
  const mine = saved.owner === '' || saved.owner === meId;
  const answered = saved.answeredBy === meId;
  if (mine && answered) return saved;
  const { owner, needs, only, unsent } = mine ? saved : NO_NEEDS;
  return { owner, needs, only, unsent, ...(answered ? { answers: saved.answers, answeredBy: meId } : { answers: {}, answeredBy: meId }) };
}

/** After asking the account, which has `needs`, or null if it has none saved. */
export function withAccount(saved: SavedNeeds, meId: string, needs: string[] | null): SavedNeeds {
  // Picked signed out, and there's nothing in the account to prefer over them. Don't send them without asking.
  if (saved.owner === '' && needs == null && saved.needs.length > 0) return saved;
  if (saved.unsent) return saved;
  return { ...saved, owner: meId, needs: knownNeeds(needs ?? []), only: saved.owner === meId && saved.only };
}
