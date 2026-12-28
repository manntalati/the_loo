import { PLACE_TYPE_IDS } from '@/constants/places';
import type { LatLng } from '@/lib/geo';
import { emptyRanking } from '@/lib/ranking';
import { supabase } from '@/lib/supabase';
import type {
  Bathroom,
  Bucket,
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
  User,
} from '@/lib/types';

// Every call the app makes to the database. The store decides when to call these.

/** The part of the app's state that comes from the server. */
export interface ServerState {
  users: User[];
  bathrooms: Bathroom[];
  ratings: Rating[];
  rankings: Record<string, Ranking>;
  follows: Record<string, string[]>;
  likes: Record<string, string[]>;
  comments: Comment[];
  wantToGo: string[];
  guides: Guide[];
  savedGuideIds: string[];
  codes: DoorCode[];
  plusSince: string | null;
  managedIds: string[];
  pendingClaimIds: string[];
  promotions: Promotion[];
  /** Map places a moderator took down. */
  removedPlaceIds: string[];
  /** People I've blocked. The server leaves them out of everything else. */
  blocked: User[];
  /** Ids of things I've reported, which I don't see again. */
  reportedIds: string[];
  /** I can act on other people's reports. */
  isModerator: boolean;
}

export const emptyServerState = (): ServerState => ({
  users: [],
  bathrooms: [],
  ratings: [],
  rankings: {},
  follows: {},
  likes: {},
  comments: [],
  wantToGo: [],
  guides: [],
  savedGuideIds: [],
  codes: [],
  plusSince: null,
  managedIds: [],
  pendingClaimIds: [],
  promotions: [],
  removedPlaceIds: [],
  blocked: [],
  reportedIds: [],
  isModerator: false,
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

const PAGE = 1000;

/** The API returns at most 1,000 rows at a time and doesn't say when it cut some off. */
async function everyRow(page: (from: number, to: number) => Result): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const next = await must(page(rows.length, rows.length + PAGE - 1));
    rows.push(...next);
    if (next.length < PAGE) return rows;
  }
}

const table = (name: string, ...order: string[]) =>
  everyRow((from, to) =>
    order.reduce((q, column) => q.order(column), db().from(name).select('*')).range(from, to),
  );

function group(rows: Row[], key: string, value: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const row of rows) (out[row[key]] ??= []).push(row[value]);
  return out;
}

function rankingsFrom(rows: { user: string; bathroomId: string; bucket: Bucket; position: number }[]) {
  const out: Record<string, Ranking> = {};
  for (const row of [...rows].sort((a, b) => a.position - b.position)) {
    (out[row.user] ??= emptyRanking())[row.bucket].push(row.bathroomId);
  }
  return out;
}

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
/** One listed place, for links to somewhere this phone hasn't loaded. null if there's no such place. */
export const placeById = async (id: string): Promise<Bathroom | null> => {
  const [row] = await must(db().from('places').select('*').eq('id', id).limit(1));
  return row ? toPlace(row) : null;
};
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

const photoUrl = (path: string) => db().storage.from('photos').getPublicUrl(path).data.publicUrl;

/** Our storage path for a photo already on the server, or null for one still on the phone. */
function photoPath(uri: string): string | null {
  const base = photoUrl('');
  return uri.startsWith(base) ? decodeURIComponent(uri.slice(base.length)).replace(/^\/+/, '') : null;
}

const publicRows = () =>
  Promise.all([
    table('bathrooms', 'id'),
    table('promotions', 'id'),
    everyRow((from, to) => db().rpc('list_codes').range(from, to)),
    table('removed_places', 'id'),
  ]);

/** What a signed-out visitor sees: the map, scores, and nobody's name. */
async function loadGuest(): Promise<ServerState> {
  const [[bathrooms, promotions, codes, removed], ratings] = await Promise.all([
    publicRows(),
    everyRow((from, to) => db().rpc('guest_ratings').range(from, to)),
  ]);
  return {
    ...emptyServerState(),
    bathrooms: bathrooms.map(toBathroom),
    promotions: promotions.map(toPromotion),
    removedPlaceIds: removed.map((r) => r.id),
    codes: codes.map(toCode),
    ratings: ratings.map((r, i) => ({
      id: `guest-${i}`,
      userId: `rater-${r.rater}`,
      bathroomId: r.bathroom_id,
      amenities: r.amenities,
      conditions: [],
      createdAt: '',
    })),
    rankings: rankingsFrom(
      ratings.map((r) => ({ user: `rater-${r.rater}`, bathroomId: r.bathroom_id, bucket: r.bucket, position: r.position })),
    ),
  };
}

async function loadMember(userId: string): Promise<ServerState> {
  const [[bathrooms, promotions, codes, removed], profiles, ratings, follows, likes, comments, want, guides, saved, plus, claims, blocked, reported, moderator] =
    await Promise.all([
      publicRows(),
      table('profiles', 'id'),
      table('ratings', 'id'),
      table('follows', 'follower_id', 'followee_id'),
      table('likes', 'rating_id', 'user_id'),
      table('comments', 'created_at', 'id'),
      table('want_to_go', 'created_at', 'bathroom_id'),
      table('guides', 'created_at', 'id'),
      table('saved_guides', 'created_at', 'guide_id'),
      table('subscriptions', 'user_id'),
      table('business_claims', 'bathroom_id'),
      must(db().rpc('list_blocked')),
      everyRow((from, to) => db().from('reports').select('target_id').order('target_id').range(from, to)),
      table('moderators', 'user_id'),
    ]);
  const active = plus.find((p) => p.user_id === userId && new Date(p.active_until) > new Date());
  return {
    users: profiles.map((p) => ({
      id: p.id,
      name: p.name,
      handle: p.handle,
      city: p.city,
      bio: p.bio ?? undefined,
      avatarUri: p.avatar_path ? photoUrl(p.avatar_path) : undefined,
      color: p.color ?? undefined,
      favoriteIds: p.favorite_ids ?? undefined,
    })),
    bathrooms: bathrooms.map(toBathroom),
    promotions: promotions.map(toPromotion),
    removedPlaceIds: removed.map((r) => r.id),
    codes: codes.map(toCode),
    ratings: ratings.map((r) => ({
      id: r.id,
      userId: r.user_id,
      bathroomId: r.bathroom_id,
      amenities: r.amenities,
      conditions: r.conditions,
      caption: r.caption ?? undefined,
      photoUri: r.photo_path ? photoUrl(r.photo_path) : undefined,
      withUserIds: r.with_user_ids.length ? r.with_user_ids : undefined,
      createdAt: r.created_at,
    })),
    rankings: rankingsFrom(
      ratings.map((r) => ({ user: r.user_id, bathroomId: r.bathroom_id, bucket: r.bucket, position: r.position })),
    ),
    follows: group(follows, 'follower_id', 'followee_id'),
    likes: group(likes, 'rating_id', 'user_id'),
    comments: comments.map((c) => ({ id: c.id, ratingId: c.rating_id, userId: c.user_id, text: c.text, createdAt: c.created_at })),
    wantToGo: want.map((w) => w.bathroom_id).reverse(),
    guides: guides
      .map((g) => ({
        id: g.id,
        ownerId: g.owner_id,
        title: g.title,
        area: g.area,
        description: g.description ?? undefined,
        stops: g.stops,
        createdAt: g.created_at,
      }))
      .reverse(),
    savedGuideIds: saved.map((s) => s.guide_id).reverse(),
    plusSince: active?.started_at ?? null,
    managedIds: claims.filter((c) => c.status === 'approved').map((c) => c.bathroom_id),
    pendingClaimIds: claims.filter((c) => c.status === 'pending').map((c) => c.bathroom_id),
    blocked: blocked.map(({ id, name, handle, city }) => ({ id, name, handle, city })),
    reportedIds: reported.map((r) => r.target_id),
    isModerator: moderator.length > 0,
  };
}

export const load = (userId: string | null) => (userId ? loadMember(userId) : loadGuest());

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
    row.avatar_path = avatarUri ? (photoPath(avatarUri) ?? (await uploadPhoto(id, 'avatar', avatarUri))) : null;
  }
  await must(db().from('profiles').update(row).eq('id', id));
  if (newAvatar) await removePhoto(before.avatarUri);
}

/** Moderators can delete anything. Others, a place they added that nobody else has used. */
export async function deleteBathroom(id: string, photoUris: string[]) {
  await call('delete_bathroom', { p_id: id });
  await Promise.all(photoUris.map(removePhoto));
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

async function uploadPhoto(userId: string, name: string, uri: string): Promise<string> {
  const file = await fetch(uri);
  const claimed = file.headers.get('content-type') ?? '';
  const contentType = PHOTO_TYPES[claimed] ? claimed : 'image/jpeg';
  const path = `${userId}/${name}-${Date.now()}.${PHOTO_TYPES[contentType]}`;
  await must<unknown>(db().storage.from('photos').upload(path, await file.arrayBuffer(), { contentType }));
  return path;
}

async function removePhoto(uri: string | undefined) {
  const path = uri && photoPath(uri);
  // A leftover file is harmless, so this never fails the change it belongs to.
  if (path) await db().storage.from('photos').remove([path]);
}

export async function rank(rating: Rating, bucket: Bucket, index: number, previousPhoto?: string) {
  const path = rating.photoUri
    ? (photoPath(rating.photoUri) ?? (await uploadPhoto(rating.userId, rating.id, rating.photoUri)))
    : null;
  await call('rank_bathroom', {
    p_id: rating.id,
    p_bathroom_id: rating.bathroomId,
    p_bucket: bucket,
    p_index: index,
    p_amenities: rating.amenities,
    p_conditions: rating.conditions,
    p_caption: rating.caption ?? null,
    p_photo_path: path,
    p_with_user_ids: rating.withUserIds ?? [],
  });
  if (previousPhoto !== rating.photoUri) await removePhoto(previousPhoto);
}

export async function unrank(rating: Rating) {
  await call('unrank_bathroom', { p_bathroom_id: rating.bathroomId });
  await removePhoto(rating.photoUri);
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

/** Photos go first: they live outside the database, so nothing else would clear them. */
export async function deleteAccount(userId: string) {
  await clearPhotos(userId);
  await call('delete_account');
}
