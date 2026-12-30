import type { LatLng } from './geo';
import type { Bathroom, Comment, DoorCode, Guide, PersonFacts, Promotion, Ranking, Rating, Reactions, Totals, User } from './types';

// The phone keeps the part of The Loo it has looked at. Each screen loads what it
// shows, and what comes back is added here.

export interface Cache {
  users: User[];
  facts: Record<string, Partial<PersonFacts>>;
  bathrooms: Bathroom[];
  totals: Record<string, Totals>;
  promotions: Promotion[];
  /** Listed places that nobody has used yet. */
  mapPlaces: Bathroom[];
  /** Visits: mine and other people's. */
  ratings: Rating[];
  /** What other people make of a place overall, by `pair`. Mine come from my list. */
  scores: Record<string, number>;
  reactions: Record<string, Reactions>;
  comments: Comment[];
  guides: Guide[];
  codes: DoorCode[];
}

/** One person and one place. */
export const pair = (userId: string, bathroomId: string) => `${userId}/${bathroomId}`;

/** What one load brought back. */
export interface Found extends Cache {
  /** These bathrooms' codes are all here, so any others we had are gone. */
  codesFor: string[];
  /** And this visit's comments. */
  commentsFor?: string;
  /** My visits to this bathroom are all here too. */
  mineFor?: string;
  /** Asked for by id, and not there any more. */
  missing: string[];
  /** Every bathroom this close was listed, so any others we had there are gone. */
  within?: LatLng & { reach: number | null };
}

/** Newer copies replace older ones in place. New things go on the end. */
export function upsert<T extends { id: string }>(list: T[], items: T[]): T[] {
  if (items.length === 0) return list;
  const next = new Map(list.map((x) => [x.id, x]));
  for (const item of items) next.set(item.id, item);
  return [...next.values()];
}

/** How far each way bathrooms_near looks, in degrees of latitude. */
const BOX = 0.36;

function isWithin(b: Bathroom, { lat, lng, reach }: NonNullable<Found['within']>): boolean {
  const shrink = Math.cos((lat * Math.PI) / 180);
  const [up, across] = [b.lat - lat, (b.lng - lng) * shrink];
  // A little less than the whole way, since the edge itself may round either way.
  return Math.abs(up) < BOX * 0.999 && Math.abs(across) < BOX * 0.999 && (reach == null || up ** 2 + across ** 2 < reach * 0.999);
}

export function absorb<T extends Cache & { meId?: string }>(state: T, found: Found): T {
  const listed = new Set(found.bathrooms.map((b) => b.id));
  const coded = new Set(found.codesFor);
  const { within } = found;
  const missing = new Set(found.missing);
  const known =
    within || missing.size
      ? state.bathrooms.filter((b) => listed.has(b.id) || !(missing.has(b.id) || (within && isWithin(b, within))))
      : state.bathrooms;
  const facts = { ...state.facts };
  for (const [id, some] of Object.entries(found.facts)) facts[id] = { ...facts[id], ...some };
  const places = new Set(found.mapPlaces.map((p) => p.id));
  return {
    ...state,
    users: upsert(state.users, found.users),
    facts,
    bathrooms: upsert(known, found.bathrooms),
    totals: { ...state.totals, ...found.totals },
    promotions: listed.size ? [...found.promotions, ...state.promotions.filter((p) => !listed.has(p.bathroomId))] : state.promotions,
    mapPlaces: places.size ? [...found.mapPlaces, ...state.mapPlaces.filter((p) => !places.has(p.id))] : state.mapPlaces,
    ratings: upsert(found.mineFor ? state.ratings.filter((r) => r.userId !== state.meId || r.bathroomId !== found.mineFor) : state.ratings, found.ratings),
    scores: { ...state.scores, ...found.scores },
    reactions: { ...state.reactions, ...found.reactions },
    comments: found.commentsFor ? [...state.comments.filter((c) => c.ratingId !== found.commentsFor), ...found.comments] : state.comments,
    guides: upsert(state.guides, found.guides),
    codes: coded.size ? [...state.codes.filter((c) => !coded.has(c.bathroomId)), ...found.codes] : state.codes,
  };
}

/** Enough to have something on screen while the app opens again. */
const KEEP = { visits: 100, bathrooms: 800, guides: 40 };

/**
 * What's worth keeping between launches: my list, guides and saved places, my latest visits,
 * and the latest of the rest.
 * Browsers only give an app about 5 MB.
 */
export function forStorage<T extends Cache & { meId: string; rankings: Record<string, Ranking>; follows: Record<string, string[]>; wantToGo: string[]; savedGuideIds: string[]; managedIds: string[]; pendingClaimIds: string[] }>(state: T): T {
  const { meId } = state;
  const newest = [...state.ratings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ratings = [true, false].flatMap((mine) => newest.filter((r) => (r.userId === meId) === mine).slice(0, KEEP.visits));
  const saved = new Set(state.savedGuideIds);
  const myGuides = state.guides.filter((g) => g.ownerId === meId || saved.has(g.id));
  const guides = [...myGuides, ...state.guides.filter((g) => !myGuides.includes(g)).slice(-KEEP.guides)];

  const needed = new Set([...(state.rankings[meId] ?? []).map((r) => r.id), ...ratings.map((r) => r.bathroomId), ...state.wantToGo, ...state.managedIds, ...state.pendingClaimIds]);
  const rest = state.bathrooms.filter((b) => !needed.has(b.id)).slice(-KEEP.bathrooms);
  const bathrooms = [...state.bathrooms.filter((b) => needed.has(b.id)), ...rest];
  const places = new Set(bathrooms.map((b) => b.id));
  const visits = new Set(ratings.map((r) => r.id));
  const people = new Set([meId, ...(state.follows[meId] ?? []), ...ratings.flatMap((r) => [r.userId, ...(r.withUserIds ?? [])]), ...guides.map((g) => g.ownerId)]);
  const only = <V>(record: Record<string, V>, ids: Set<string>) => Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)));
  return {
    ...state,
    ratings,
    guides,
    bathrooms,
    users: state.users.filter((u) => people.has(u.id)),
    facts: only(state.facts, people),
    totals: only(state.totals, places),
    scores: Object.fromEntries(Object.entries(state.scores).filter(([key]) => key.split('/').every((id, i) => (i ? places : people).has(id)))),
    promotions: state.promotions.filter((p) => places.has(p.bathroomId)),
    codes: state.codes.filter((c) => places.has(c.bathroomId)),
    reactions: only(state.reactions, visits),
    comments: state.comments.filter((c) => visits.has(c.ratingId)),
  };
}

/**
 * A fresh first page over a list that had more. Keeps the pages after it, so coming back
 * to a screen doesn't lose someone's place, unless too much is new to tell where they join.
 */
export function joinPages(fresh: string[], shown: string[]): string[] | null {
  const at = fresh.length ? shown.indexOf(fresh[fresh.length - 1]) : -1;
  if (at < 0) return null;
  const top = new Set(fresh);
  return [...fresh, ...shown.slice(at + 1).filter((id) => !top.has(id))];
}
