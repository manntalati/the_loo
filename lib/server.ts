import * as Crypto from 'expo-crypto';

import { PLACE_TYPE_IDS } from '@/constants/places';
import { absorb, pair, type Cache, type Found } from '@/lib/cache';
import type { LatLng } from '@/lib/geo';
import type { Notification, NotificationKind } from '@/lib/notifications';
import { readStatuses, type StatusKind } from '@/lib/status';
import { NO_PRIVACY, type Privacy } from '@/lib/privacy';
import { supabase } from '@/lib/supabase';
import type {
  Bathroom,
  Comment,
  DoorCode,
  Guide,
  OpenReport,
  PlaceType,
  Promotion,
  Ranking,
  Rating,
  ReportReason,
  ReportTarget,
  Taps,
  User,
} from '@/lib/types';

// Every call the app makes to the database. The store decides when to call these.

/** The part of the app's state that comes from the server. The cache fills up screen by screen. */
export interface ServerState extends Cache {
  /** Only mine, with a server. Other people's scores are in the cache. */
  rankings: Record<string, Ranking>;
  /** Who I follow. The demo also knows who everyone else does. */
  follows: Record<string, string[]>;
  wantToGo: string[];
  savedGuideIds: string[];
  plusSince: string | null;
  managedIds: string[];
  pendingClaimIds: string[];
  /** Map places a moderator took down. */
  removedPlaceIds: string[];
  /** People I've blocked. The server leaves them out of everything else. */
  blocked: User[];
  /** Ids of things I've reported, which I don't see again. */
  reportedIds: string[];
  /** I can act on other people's reports. */
  isModerator: boolean;
  privacy: Privacy;
}

export type Mine = Omit<ServerState, keyof Cache>;

const nothingOfMine = (): Mine => ({
  rankings: {},
  follows: {},
  wantToGo: [],
  savedGuideIds: [],
  plusSince: null,
  managedIds: [],
  pendingClaimIds: [],
  removedPlaceIds: [],
  blocked: [],
  reportedIds: [],
  isModerator: false,
  privacy: NO_PRIVACY,
});

export const emptyServerState = (): ServerState => ({
  users: [],
  facts: {},
  bathrooms: [],
  totals: {},
  promotions: [],
  mapPlaces: [],
  ratings: [],
  scores: {},
  reactions: {},
  comments: [],
  guides: [],
  codes: [],
  ...nothingOfMine(),
});

const db = () => {
  if (!supabase) throw new Error('No server configured');
  return supabase;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Result = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

/** Throws on failure so callers only handle data. */
async function must<T = Row[]>(result: Result): Promise<T> {
  const { data, error } = await result;
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

/** Ties are in the order I put them in. */
const toRanking = (rows: Row[]): Ranking =>
  [...rows]
    .sort((a, b) => b.score - a.score || a.position - b.position)
    .map((r) => ({
      id: r.bathroom_id,
      score: r.score,
      visits: r.visits,
      lastDay: r.last_day,
      total: r.total,
      weight: r.weight,
      amenities: r.amenities,
      onlyMe: r.only_me,
    }));

/** An older app may meet kinds of place that were added after it. */
const knownType = (id: PlaceType): PlaceType => (PLACE_TYPE_IDS.includes(id) ? id : 'venue');

const toBathroom = (r: Row): Bathroom => ({
  id: r.id,
  venue: r.venue,
  name: r.name,
  placeType: knownType(r.place_type),
  city: r.city,
  lat: r.lat,
  lng: r.lng,
  access: r.access,
  accessNote: r.access_note ?? undefined,
  directionsNote: r.directions_note ?? undefined,
  amenities: r.amenities,
  lacks: r.lacks,
  answers: r.answers,
  codeOptOut: r.code_opt_out,
  unconfirmed: r.unconfirmed || undefined,
  createdBy: r.created_by ?? '',
  createdAt: r.created_at,
});

const toPlace = (r: Row): Bathroom => ({
  id: r.id,
  venue: r.name,
  // Tells one Starbucks from the next.
  name: r.street || 'Main bathroom',
  placeType: knownType(r.kind),
  city: r.city,
  lat: r.lat,
  lng: r.lng,
  access: r.access,
  unconfirmed: true,
  createdBy: '',
  createdAt: '',
});

/** Restaurants, gas stations and so on around a point, in the cities we have a list for. */
export const placesNear = async ({ lat, lng }: LatLng, kinds?: PlaceType[]) =>
  (await must(db().rpc('places_near', { p_lat: lat, p_lng: lng, p_kinds: kinds ?? null }))).map(toPlace);
export const searchPlaces = async (query: string, { lat, lng }: LatLng) =>
  (await must(db().rpc('search_places', { p_query: query, p_lat: lat, p_lng: lng }))).map(toPlace);

const toPromotion = (r: Row): Promotion => ({
  id: r.id,
  bathroomId: r.bathroom_id,
  headline: r.headline,
  offer: r.offer,
  createdBy: r.created_by,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  views: r.views,
  directions: r.directions,
  offersShown: r.offers_shown,
});

const toCode = (r: Row): DoorCode => ({
  id: r.id,
  bathroomId: r.bathroom_id,
  code: r.code,
  mine: r.mine,
  createdAt: r.created_at,
  votes: r.votes,
});

// Photos open only through links that run out, and the server makes one only for a photo
// this person may see. A link is reused while it lasts, so a picture isn't downloaded twice.
const LINK_SECONDS = 3600;
const links = new Map<string, { url: string; until: number }>();

/** Gets links for every photo in an answer, before it's turned into things for the store. */
async function openPhotos(row: Row) {
  const paths = [...(row.visits ?? []), ...(row.people ?? [])].flatMap((x: Row) => x.photo_path ?? x.avatar_path ?? []);
  const soon = Date.now() + 10 * 60_000;
  const wanted = [...new Set<string>(paths)].filter((path) => !((links.get(path)?.until ?? 0) > soon));
  if (!wanted.length) return;
  const until = Date.now() + LINK_SECONDS * 1000;
  // Without its photos a screen is still worth showing.
  const { data } = await db().storage.from('photos').createSignedUrls(wanted, LINK_SECONDS);
  for (const { path, signedUrl } of data ?? []) if (path && signedUrl) links.set(path, { url: signedUrl, until });
}

/** The plain address won't open, but it still says which photo it is. */
const photoUrl = (path: string) => links.get(path)?.url ?? db().storage.from('photos').getPublicUrl(path).data.publicUrl;

/** Our storage path for a photo already on the server, or null for one still on the phone. */
function photoPath(uri: string): string | null {
  const path = /\/storage\/v1\/object\/(?:public|sign)\/photos\/([^?]+)/.exec(uri)?.[1];
  return path ? decodeURIComponent(path) : null;
}

const toUser = (p: Row): User => ({
  id: p.id,
  name: p.name,
  handle: p.handle,
  // Not sent for a private profile I don't follow.
  city: p.city ?? '',
  bio: p.bio,
  avatarUri: p.avatar_path ? photoUrl(p.avatar_path) : undefined,
  color: p.color,
  favoriteIds: p.favorite_ids,
  private: p.private || undefined,
});

const toRating = (r: Row): Rating => ({
  id: r.id,
  userId: r.user_id,
  bathroomId: r.bathroom_id,
  day: r.day,
  taps: r.clean == null ? undefined : { clean: r.clean, supplies: r.supplies, smell: r.smell, privacy: r.privacy },
  score: r.score,
  nth: r.nth,
  amenities: r.amenities,
  conditions: r.conditions,
  caption: r.caption,
  photoUri: r.photo_path ? photoUrl(r.photo_path) : undefined,
  withUserIds: r.with_user_ids.length ? r.with_user_ids : undefined,
  onlyMe: r.only_me || undefined,
  createdAt: r.created_at,
});

const toGuide = (g: Row): Guide => ({
  id: g.id,
  ownerId: g.owner_id,
  title: g.title,
  area: g.area,
  description: g.description,
  stops: g.stops,
  createdAt: g.created_at,
});

// Loading --------------------------------------------------------------------
//
// Each screen makes one call. They all answer in the same shape, so there's one place
// that turns an answer into things the store can keep.

/** Where a page left off. Only the server knows what's in it. */
export type Cursor = Row;

export interface Page {
  /** What the screen lists, in order. */
  ids: string[];
  next: Cursor | null;
  guideIds: string[];
  /** Cities or areas to filter by. */
  areas: string[];
  match: number | null;
  total: number;
  found: Found;
}

function toFound(row: Row, within?: Found['within']): Found {
  const visits: Row[] = row.visits ?? [];
  const cards: Row[] = row.bathrooms ?? [];
  const people: Row[] = row.people ?? [];
  const facts: Found['facts'] = { ...row.facts };
  for (const p of people) facts[p.id] = { ...facts[p.id], followsMe: p.follows_me };
  return {
    users: people.map(toUser),
    facts,
    bathrooms: cards.map(toBathroom),
    totals: Object.fromEntries(cards.map((b) => [b.id, { count: b.raters, sum: b.score_sum, tags: b.tags, friends: b.friends ?? [] }])),
    promotions: cards.flatMap((b) => (b.promotion ? [toPromotion(b.promotion)] : [])),
    mapPlaces: (row.places ?? []).map(toPlace),
    ratings: visits.map(toRating),
    scores: Object.fromEntries((row.ratings ?? []).map((r: Row) => [pair(r.user_id, r.bathroom_id), r.score])),
    reactions: Object.fromEntries(visits.map((v) => [v.id, { likes: v.likes, liked: v.liked, comments: v.comments }])),
    comments: (row.comments ?? []).map((c: Row) => ({ id: c.id, ratingId: c.rating_id, userId: c.user_id, text: c.text, createdAt: c.created_at })),
    commentsFor: row.comments_for,
    guides: (row.guides ?? []).map(toGuide),
    codes: (row.codes ?? []).map(toCode),
    codesFor: row.codes_for ?? [],
    mineFor: row.mine_for ?? undefined,
    missing: row.missing ?? [],
    within,
  };
}

async function page(fn: string, args: Row = {}): Promise<Page> {
  const row = await must<Row>(db().rpc(fn, args));
  await openPhotos(row);
  return {
    ids: row.ids ?? [],
    next: row.next ?? null,
    guideIds: row.guide_ids ?? [],
    areas: row.areas ?? [],
    match: row.match ?? null,
    total: row.total ?? 0,
    found: toFound(row),
  };
}

export const feedPage = (everyone: boolean, after: Cursor | null) => page('feed', { p_everyone: everyone, p_after: after });
export const bathroomPage = (id: string, after: Cursor | null) => page('bathroom_page', { p_id: id, p_after: after });
export const visitPage = (id: string) => page('visit_page', { p_id: id });
export const personPage = (id: string, city: string | null, after: Cursor | null) => page('person_page', { p_id: id, p_city: city, p_after: after });
export const connectionsPage = (id: string, followers: boolean, after: Cursor | null) =>
  page('connections_page', { p_id: id, p_followers: followers, p_after: after });
export const peopleToFollow = () => page('people_to_follow');
export const findPeople = (query: string) => page('find_people', { p_query: query });
export const leaderboard = (everyone: boolean) => page('leaderboard', { p_everyone: everyone });
export const guidesPage = (area: string | null, after: Cursor | null) => page('guides_page', { p_area: area, p_after: after });
export const guidePage = (id: string) => page('guide_page', { p_id: id });
export const codesNear = ({ lat, lng }: LatLng) => page('codes_near', { p_lat: lat, p_lng: lng });
export const bathroomsById = (ids: string[]) => page('bathrooms_by_id', { p_ids: ids });
export const searchBathrooms = (query: string, { lat, lng }: LatLng) =>
  page('search_bathrooms', { p_query: query, p_lat: lat, p_lng: lng });

/** Bathrooms people have used around a point: the closest few hundred, and the best. */
export async function bathroomsNear({ lat, lng }: LatLng, kinds: PlaceType[]): Promise<Page> {
  const row = await must<Row>(db().rpc('bathrooms_near', { p_lat: lat, p_lng: lng, p_kinds: kinds.length ? kinds : null }));
  // Asking for one kind says nothing about which others are gone.
  return { ids: [], next: null, guideIds: [], areas: [], match: null, total: 0, found: toFound(row, kinds.length ? undefined : { lat, lng, reach: row.reach }) };
}

export const handleTaken = (handle: string) => must<boolean>(db().rpc('handle_taken', { p_handle: handle }));

export interface Home {
  found: Found;
  mine: Mine;
}

/** What the app needs as soon as it opens: me, my list and who I follow. */
export async function loadHome(userId: string | null): Promise<Home> {
  const [row, blocked, privacy] = await Promise.all([
    must<Row>(db().rpc('home')),
    userId ? must(db().rpc('list_blocked')) : [],
    userId ? must<Row>(db().rpc('my_privacy')) : null,
  ]);
  // An expired session gets a signed-out answer.
  if (!userId || !row.following) {
    if (userId) throw new Error('Not signed in');
    return { found: toFound(row), mine: { ...nothingOfMine(), removedPlaceIds: row.removed } };
  }
  await openPhotos(row);
  const claims: { id: string; status: string }[] = row.claims;
  // Here these are the places on my list, one row each, and not visits.
  const { visits: places, ...rest } = row;
  return {
    found: toFound(rest),
    mine: {
      rankings: { [userId]: toRanking(places) },
      follows: { [userId]: row.following },
      wantToGo: row.want,
      savedGuideIds: row.saved,
      plusSince: row.plus_since,
      managedIds: claims.filter((c) => c.status === 'approved').map((c) => c.id),
      pendingClaimIds: claims.filter((c) => c.status === 'pending').map((c) => c.id),
      removedPlaceIds: row.removed,
      blocked: blocked.map(({ id, name, handle, city }) => ({ id, name, handle, city })),
      reportedIds: row.reported,
      isModerator: row.moderator,
      privacy: privacy ? { onlyMe: privacy.only_me, requested: privacy.requested, waiting: privacy.waiting, added: privacy.added } : NO_PRIVACY,
    },
  };
}

/** Puts a fresh copy of what's mine over the old one. */
export function openHome<T extends ServerState>(state: T, { found, mine }: Home, userId: string | null): T {
  const been = new Set(Object.values(mine.rankings).flatMap((ranking) => ranking.map((r) => r.id)));
  return {
    ...absorb(
      {
        ...state,
        // Something of mine that didn't come back was deleted, perhaps on another phone.
        ratings: state.ratings.filter((r) => r.userId !== userId || been.has(r.bathroomId)),
        guides: state.guides.filter((g) => g.ownerId !== userId),
      },
      found,
    ),
    ...mine,
  };
}

// Changes --------------------------------------------------------------------

const call = (fn: string, args: Row = {}) => must<unknown>(db().rpc(fn, args));

/** Adds or removes a row that just links two things. Safe to repeat. */
const link = (name: string, row: Record<string, string>, on: boolean) =>
  on
    ? must(db().from(name).upsert(row, { onConflict: Object.keys(row).join(','), ignoreDuplicates: true }))
    : must(db().from(name).delete().match(row));

export const createProfile = (user: User) => must(db().from('profiles').insert(user));

export type ProfileChanges = Partial<Omit<User, 'id'>>;

/** Saves only the fields that are there. One set to undefined is cleared. */
export async function updateProfile(id: string, { avatarUri, favoriteIds, ...plain }: ProfileChanges, before: User) {
  // `plain` only has keys that were passed, since rest properties skip missing ones.
  const row: Row = Object.fromEntries(Object.entries(plain).map(([key, value]) => [key, value ?? null]));
  if (favoriteIds) row.favorite_ids = favoriteIds;
  const newAvatar = avatarUri !== before.avatarUri;
  if (newAvatar) {
    row.avatar_path = avatarUri ? (photoPath(avatarUri) ?? (await uploadPhoto(id, avatarUri, 'avatar-'))) : null;
  }
  await must(db().from('profiles').update(row).eq('id', id));
  if (newAvatar) await replacePhoto(before.avatarUri, row.avatar_path);
}

/** Moderators can delete anything. Others, a place they added that nobody else has used. */
export async function deleteBathroom(id: string) {
  const visits = await must(db().from('visits').select('photo_path').eq('bathroom_id', id).not('photo_path', 'is', null));
  await call('delete_bathroom', { p_id: id });
  // Leftover files are harmless, so this never fails the deletion.
  if (visits.length) await db().storage.from('photos').remove(visits.map((v) => v.photo_path));
}

/** Someone else may have added the same map place first. That's fine: theirs stays. */
export const addBathroom = (b: Bathroom) =>
  must(
    db().from('bathrooms').upsert({
      id: b.id,
      venue: b.venue,
      name: b.name,
      place_type: b.placeType,
      city: b.city,
      lat: b.lat,
      lng: b.lng,
      access: b.access,
      access_note: b.accessNote ?? null,
      directions_note: b.directionsNote ?? null,
      amenities: b.amenities ?? [],
      lacks: b.lacks ?? [],
      unconfirmed: b.unconfirmed ?? false,
      created_by: b.createdBy,
    }, { onConflict: 'id', ignoreDuplicates: true }),
  );

const PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

/** The name says nothing about when or where: people who see the photo can see its name. */
async function uploadPhoto(userId: string, uri: string, prefix = ''): Promise<string> {
  const file = await fetch(uri);
  const claimed = file.headers.get('content-type') ?? '';
  const contentType = PHOTO_TYPES[claimed] ? claimed : 'image/jpeg';
  const path = `${userId}/${prefix}${Crypto.randomUUID()}.${PHOTO_TYPES[contentType]}`;
  await must<unknown>(db().storage.from('photos').upload(path, await file.arrayBuffer(), { contentType }));
  return path;
}

/** Clears the old photo, unless it's the same one by another link. */
async function replacePhoto(before: string | undefined, path: string | null) {
  if (before && photoPath(before) !== path) await removePhoto(before);
}

async function removePhoto(uri: string | undefined) {
  const path = uri && photoPath(uri);
  // A leftover file is harmless, so this never fails the change it belongs to.
  if (path) await db().storage.from('photos').remove([path]);
}

export interface Logged {
  id: string;
  score: number;
  average: number;
  visits: number;
}

/** A second visit on the same day replaces the first. Says what the visit and the place ended up as. */
export async function logVisit(visit: Rating & { taps: Taps }, tie: number | null, previousPhoto?: string): Promise<Logged> {
  const path = visit.photoUri
    ? (photoPath(visit.photoUri) ?? (await uploadPhoto(visit.userId, visit.photoUri)))
    : null;
  const logged = await must<Logged>(
    db().rpc('log_visit', {
      p_id: visit.id,
      p_bathroom_id: visit.bathroomId,
      p_day: visit.day,
      p_clean: visit.taps.clean,
      p_supplies: visit.taps.supplies,
      p_smell: visit.taps.smell,
      p_privacy: visit.taps.privacy,
      p_index: tie,
      p_amenities: visit.amenities,
      p_conditions: visit.conditions,
      p_caption: visit.caption ?? null,
      p_photo_path: path,
      p_with_user_ids: visit.withUserIds ?? [],
      p_only_me: visit.onlyMe ?? false,
    }),
  );
  await replacePhoto(previousPhoto, path);
  return logged;
}

export async function deleteVisit(visit: Rating) {
  await call('delete_visit', { p_id: visit.id });
  await removePhoto(visit.photoUri);
}

/** Takes a place off my list, with every visit to it. */
export async function unrank(me: string, bathroomId: string) {
  const visits = await must(db().from('visits').select('photo_path').eq('user_id', me).eq('bathroom_id', bathroomId).not('photo_path', 'is', null));
  await call('unrank_bathroom', { p_bathroom_id: bathroomId });
  // Leftover files are harmless, so this never fails the change.
  if (visits.length) await db().storage.from('photos').remove(visits.map((v) => v.photo_path));
}

export const setFollow = (me: string, them: string, on: boolean) => link('follows', { follower_id: me, followee_id: them }, on);
export const setLike = (me: string, ratingId: string, on: boolean) => link('likes', { rating_id: ratingId, user_id: me }, on);
export const setWantToGo = (me: string, bathroomId: string, on: boolean) => link('want_to_go', { user_id: me, bathroom_id: bathroomId }, on);
export const setSavedGuide = (me: string, guideId: string, on: boolean) => link('saved_guides', { user_id: me, guide_id: guideId }, on);
export const setClaim = (me: string, bathroomId: string, on: boolean) => link('business_claims', { user_id: me, bathroom_id: bathroomId }, on);

export const addComment = (c: Comment) =>
  must(db().from('comments').insert({ id: c.id, rating_id: c.ratingId, user_id: c.userId, text: c.text }));

export function saveGuide(guide: Guide, isNew: boolean) {
  const fields = { title: guide.title, area: guide.area, description: guide.description ?? null, stops: guide.stops };
  return isNew
    ? must(db().from('guides').insert({ id: guide.id, owner_id: guide.ownerId, ...fields }))
    : must(db().from('guides').update(fields).eq('id', guide.id));
}
export const deleteGuide = (id: string) => must(db().from('guides').delete().eq('id', id));

export const setPlus = (on: boolean) => call('set_plus_preview', { p_active: on });
export const addCode = (bathroomId: string, code: string) => call('add_code', { p_bathroom_id: bathroomId, p_code: code });
export const voteCode = (codeId: string, worked: boolean) => call('vote_code', { p_code_id: codeId, p_worked: worked });
export const setCodeOptOut = (bathroomId: string, optOut: boolean) =>
  call('set_code_opt_out', { p_bathroom_id: bathroomId, p_opt_out: optOut });

export const startPromotion = (p: Promotion) =>
  call('start_promotion', { p_id: p.id, p_bathroom_id: p.bathroomId, p_headline: p.headline, p_offer: p.offer, p_ends_at: p.endsAt });
export const endPromotion = (id: string) => call('end_promotion', { p_id: id });
export const countPromotion = (id: string, event: string) => call('count_promotion', { p_id: id, p_event: event });

export const setBlocked = (userId: string, on: boolean) =>
  on ? call('block_user', { p_user_id: userId }) : must(db().from('blocks').delete().eq('blocked_id', userId));
export const report = (type: ReportTarget, id: string, reason: ReportReason, note?: string) =>
  call('report_content', { p_type: type, p_id: id, p_reason: reason, p_note: note ?? null });

// Moderators only: the server checks.

export async function openReports(): Promise<OpenReport[]> {
  const rows = await must(db().rpc('list_reports'));
  await openPhotos({ visits: rows });
  return rows.map((r) => ({
    type: r.target_type,
    targetId: r.target_id,
    authorId: r.author_id,
    author: r.author_name ? { name: r.author_name, handle: r.author_handle } : null,
    copy: r.copy,
    photoUri: r.photo_path ? photoUrl(r.photo_path) : undefined,
    photoPath: r.photo_path ?? undefined,
    reasons: r.reasons,
    notes: r.notes,
    count: r.reports,
    firstAt: r.first_at,
  }));
}

/** Clears photos before the server lets go of the post or account they belong to. */
export async function resolveReport(report: OpenReport, outcome: 'dismissed' | 'removed' | 'suspended') {
  if (outcome === 'suspended' && report.authorId) await clearPhotos(report.authorId);
  if (outcome === 'removed' && report.photoPath) await must(db().storage.from('photos').remove([report.photoPath]));
  await call('resolve_report', { p_type: report.type, p_id: report.targetId, p_outcome: outcome });
}

async function clearPhotos(userId: string) {
  const photos = db().storage.from('photos');
  for (;;) {
    const files = await must(photos.list(userId, { limit: 100 }));
    if (files.length === 0) return;
    await must(photos.remove(files.map((f) => `${userId}/${f.name}`)));
  }
}

// Opening hours: see store/hours.tsx.

export interface HoursAnswer {
  hours: string;
  setAt: string;
  /** I gave it. Who gave the others is never sent. */
  mine: boolean;
}

/** What people say, for the bathrooms anyone has said something about. At most 500 at a time. */
export async function hoursFor(ids: string[]): Promise<Record<string, HoursAnswer>> {
  const rows = await must(db().rpc('hours_for', { p_ids: ids }));
  return Object.fromEntries(rows.map((r) => [r.bathroom_id, { hours: r.hours, setAt: r.set_at, mine: r.mine }]));
}
export const setHours = (bathroomId: string, hours: string) => call('set_hours', { p_bathroom_id: bathroomId, p_hours: hours });
export const removeHours = (bathroomId: string) => call('remove_hours', { p_bathroom_id: bathroomId });

/** Photos go first: they live outside the database, so nothing else would clear them. */
export async function deleteAccount(userId: string) {
  await clearPhotos(userId);
  await call('delete_account');
}

// My needs. Nobody else can read these.

/** null if I've never saved any. */
export async function loadNeeds(me: string): Promise<string[] | null> {
  const [row] = await must(db().from('my_needs').select('needs').eq('user_id', me));
  return row?.needs ?? null;
}
export const saveNeeds = (me: string, needs: string[]) =>
  needs.length ? must(db().from('my_needs').upsert({ user_id: me, needs })) : must(db().from('my_needs').delete().eq('user_id', me));

/** Bathrooms around a point known to have any of the things people can need. */
export const knownNear = ({ lat, lng }: LatLng) => page('known_near', { p_lat: lat, p_lng: lng });

/** What I've said a bathroom has and doesn't have. */
export async function myAnswers(bathroomId: string): Promise<Record<string, boolean>> {
  const rows = await must(db().from('amenity_answers').select('amenity, has').eq('bathroom_id', bathroomId));
  return Object.fromEntries(rows.map((r) => [r.amenity, r.has]));
}
/** `place` is for one straight off the map, which the server may not have yet. */
export const answerAmenity = (bathroomId: string, amenity: string, has: boolean | null, place?: Bathroom) =>
  call('answer_amenity', { p_bathroom_id: bathroomId, p_amenity: amenity, p_has: has, p_place: place ?? null });

// Live status ----------------------------------------------------------------

/** What these places are like right now, for whoever asks. 300 at a time at most. */
export const statusFor = async (ids: string[]) => readStatuses(await must(db().rpc('status_for', { p_ids: ids })), Date.now());
/** Resolves to what the place shows after. */
export const setStatus = async (bathroomId: string, kind: StatusKind, still: boolean) =>
  readStatuses(await must(db().rpc('set_status', { p_bathroom_id: bathroomId, p_kind: kind, p_still: still })), Date.now())[bathroomId] ?? [];

// Notifications --------------------------------------------------------------

/** A page of them. The lines come beside it, since nothing else in the store needs them. */
export async function notificationsPage(after: Cursor | null): Promise<{ page: Page; lines: Notification[] }> {
  const row = await must<Row>(db().rpc('notifications_page', { p_after: after }));
  return {
    page: { ids: row.ids, next: row.next ?? null, guideIds: [], areas: [], match: null, total: 0, found: toFound({ people: row.people }) },
    lines: row.lines,
  };
}
export const unreadNotifications = () => must<number>(db().rpc('notifications_unread'));
/** Takes each line's `last`. Resolves to how many are still new. */
export const seeNotifications = (ids: string[]) => must<number>(db().rpc('see_notifications', { p_ids: ids }));
export const mutedNotifications = async () =>
  (await must(db().from('muted_notifications').select('kind'))).map((r) => r.kind as NotificationKind);
export const muteNotifications = (me: string, kind: NotificationKind, off: boolean) =>
  link('muted_notifications', { user_id: me, kind }, off);

// Road trips -----------------------------------------------------------------

export interface AlongRoute {
  /** Where each place is, in meters along the line sent and off to its side. */
  stops: { id: string; along: number; off: number }[];
  gaps: { from: number; to: number }[];
  found: Found;
}

/** Bathrooms and likely places beside a line. The server uses the line once and doesn't keep it. */
export async function alongRoute(line: LatLng[], reachM: number): Promise<AlongRoute> {
  const near = (n: number) => Number(n.toFixed(4));
  const row = await must<Row>(
    db().rpc('route_stops', { p_lats: line.map((p) => near(p.lat)), p_lngs: line.map((p) => near(p.lng)), p_reach: reachM }),
  );
  return { stops: row.stops, gaps: row.gaps, found: toFound(row) };
}

// Privacy ---------------------------------------------------------------------

export const hasServer = supabase != null;

export const setPrivate = (on: boolean) => call('set_private', { p_on: on });
export const setNewVisitsOnlyMe = (me: string, onlyMe: boolean) =>
  must(db().from('privacy_settings').upsert({ user_id: me, only_me: onlyMe }));
export const setVisitOnlyMe = (id: string, onlyMe: boolean) => call('set_visit_only_me', { p_visit_id: id, p_only_me: onlyMe });
export const requestFollow = (them: string) => call('request_follow', { p_user_id: them });
export const approveFollower = (them: string) => call('approve_follow', { p_user_id: them });
/** Taking back my own request, or declining someone's. */
export const dropRequest = (from: string, to: string) => must(db().from('follow_requests').delete().match({ requester_id: from, target_id: to }));
export const requestsPage = (after: Cursor | null) => page('requests_page', { p_after: after });
