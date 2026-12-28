import { useCallback, useEffect, useMemo, useState } from 'react';

import { fold } from '@/lib/cities';
import { distanceMeters, type LatLng } from '@/lib/geo';
import { flatten, scoresOf, tasteMatch } from '@/lib/ranking';
import * as server from '@/lib/server';
import type { Bathroom, DoorCode, Guide, PersonFacts, User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useView } from '@/store/useView';

// What each screen shows. With a server, each loads its own part and lists what came
// back; until then it shows whatever this phone already has, where that isn't misleading.
// The demo has everything, so it works out the same lists itself.

const newestFirst = <T extends { createdAt: string }>(list: T[]) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export type FeedTab = 'following' | 'everyone';

export function useFeed(tab: FeedTab) {
  const { meId, ratings, rating, isFollowing } = useAppStore();
  const view = useView(`feed/${tab}`, (after) => server.feedPage(tab === 'everyone', after));
  const { page } = view;
  const visits = useMemo(
    () =>
      page
        ? page.ids.flatMap((id) => rating(id) ?? [])
        : newestFirst(ratings.filter((r) => tab === 'everyone' || r.userId === meId || isFollowing(r.userId))),
    [page, rating, ratings, tab, meId, isFollowing],
  );
  return { ...view, visits };
}

/** A bathroom's page. Friends' visits come first, then everyone else's a page at a time. */
export function useBathroomPage(id: string) {
  const { bathroom, meId, signedIn, ratings, rating, ratingBy, isFollowing, guides, guide } = useAppStore();
  const view = useView(`bathroom/${id}`, (after) => server.bathroomPage(id, after));
  const { page } = view;
  const mine = signedIn ? ratingBy(meId, id) : undefined;
  const theirs = (page ? page.ids.flatMap((x) => rating(x) ?? []) : newestFirst(ratings.filter((r) => r.bathroomId === id))).filter((r) => r.userId !== meId);
  return {
    ...view,
    bathroom: bathroom(id),
    mine,
    friends: newestFirst([...(mine ? [mine] : []), ...theirs.filter((r) => isFollowing(r.userId))]),
    others: theirs.filter((r) => !isFollowing(r.userId)),
    guides: page ? page.guideIds.flatMap((x) => guide(x) ?? []) : guides.filter((g) => g.stops.some((s) => s.bathroomId === id)),
  };
}

export function useVisit(id: string) {
  const { rating, comments } = useAppStore();
  const view = useView(`visit/${id}`, () => server.visitPage(id));
  const gone = view.page != null && view.page.ids.length === 0;
  return { ...view, rating: gone ? undefined : rating(id), comments: comments.filter((c) => c.ratingId === id) };
}

export interface RankedPlace {
  bathroom: Bathroom;
  score: number | null;
}

/** Someone's page. Mine is all on the phone already. */
export function useProfile(id: string, city: string | null) {
  const store = useAppStore();
  const { bathroom, rating, scoreOf } = store;
  const local = !store.hasServer || id === store.meId;
  const view = useView(local ? null : `person/${id}/${city ?? ''}`, (after) => server.personPage(id, city, after));
  // The top of the page shouldn't blank out while another city's list loads.
  const [top, setTop] = useState(view.page);
  useEffect(() => {
    if (view.page) setTop(view.page);
  }, [view.page]);

  const place = (bathroomId: string): RankedPlace[] => {
    const b = bathroom(bathroomId);
    return b ? [{ bathroom: b, score: scoreOf(id, bathroomId) }] : [];
  };
  const user = store.user(id);
  const all = local ? flatten(store.rankingOf(id)).flatMap(place) : [];
  const favorites = (user?.favoriteIds ?? []).filter((x) => scoreOf(id, x) != null).flatMap(place);
  return {
    ...view,
    user,
    facts: store.factsFor(id),
    cities: local ? [...new Set(all.map((r) => r.bathroom.city))] : (top?.areas ?? []),
    ranked: local ? all.filter((r) => !city || r.bathroom.city === city) : (view.page?.ids ?? []).flatMap((x) => place(rating(x)?.bathroomId ?? '')),
    favorites,
    guides: local ? newestFirst(store.guides.filter((g) => g.ownerId === id)) : (top?.guideIds ?? []).flatMap((x) => store.guide(x) ?? []),
    match: local ? tasteMatch(scoresOf(store.rankingOf(store.meId)), scoresOf(store.rankingOf(id))) : (top?.match ?? null),
  };
}

export type GuideTab = 'browse' | 'mine' | 'saved';

export function useGuides(tab: GuideTab, area: string | null) {
  const { meId, hasServer, guides, guide, savedGuideIds } = useAppStore();
  const remote = hasServer && tab === 'browse';
  const view = useView(remote ? `guides/${area ?? ''}` : null, (after) => server.guidesPage(area, after));
  const [areas, setAreas] = useState<string[]>([]);
  useEffect(() => {
    if (view.page) setAreas(view.page.areas);
  }, [view.page]);

  const inTab = useMemo((): Guide[] => {
    if (tab === 'saved') return savedGuideIds.flatMap((id) => guide(id) ?? []);
    return newestFirst(tab === 'mine' ? guides.filter((g) => g.ownerId === meId) : guides);
  }, [tab, guides, guide, savedGuideIds, meId]);
  return {
    ...view,
    areas: remote ? areas : [...new Set(inTab.map((g) => g.area))].sort(),
    guides: view.page ? view.page.ids.flatMap((id) => guide(id) ?? []) : inTab.filter((g) => !area || g.area === area),
  };
}

export function useGuide(id: string) {
  const { guide } = useAppStore();
  const view = useView(`guide/${id}`, () => server.guidePage(id));
  const gone = view.page != null && view.page.ids.length === 0;
  return { ...view, guide: gone ? undefined : guide(id) };
}

export interface PersonResult {
  user: User;
  facts: Partial<PersonFacts>;
}

/** People by id, in order, with their numbers. */
function usePeopleIn(ids: string[] | undefined): PersonResult[] {
  const { user, factsFor } = useAppStore();
  return (ids ?? []).flatMap((id) => {
    const person = user(id);
    return person ? [{ user: person, facts: factsFor(id) }] : [];
  });
}

export function useLeaderboard(tab: 'friends' | 'everyone') {
  const { meId, users, isFollowing, hasServer } = useAppStore();
  const view = useView(`leaderboard/${tab}`, () => server.leaderboard(tab === 'everyone'));
  const demo = hasServer ? [] : users.filter((u) => tab === 'everyone' || u.id === meId || isFollowing(u.id));
  const count = (key: 'ranked' | 'cities', { facts }: PersonResult) => facts[key] ?? 0;
  const people = usePeopleIn(view.page?.ids ?? demo.map((u) => u.id));
  return { ...view, people: people.sort((a, b) => count('ranked', b) - count('ranked', a) || count('cities', b) - count('cities', a)) };
}

/** Waits for a pause in typing. */
export function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** People matching a search, or some to follow when there isn't one. */
export function useFindPeople(query: string) {
  const { meId, users, isFollowing, hasServer } = useAppStore();
  const q = fold(query).replace(/^@/, '');
  const settled = useSettled(q);
  const view = useView(`people/${settled}`, () => (settled ? server.findPeople(settled) : server.peopleToFollow()));
  // Fixed at open, so following someone does not make their row jump away.
  const [followedAtOpen] = useState(() => new Set(users.filter((u) => isFollowing(u.id)).map((u) => u.id)));
  /** The demo's answer. With a server, it's who we already know until the answer comes, so nobody taps a row that's about to change. */
  const known = users.filter((u) => u.id !== meId && (q ? fold(`${u.name} ${u.handle} ${u.city}`).includes(q) : !hasServer && !followedAtOpen.has(u.id)));

  // The server drops people I've since followed from its suggestions. Keep them until I leave.
  const [suggested, setSuggested] = useState<string[]>([]);
  useEffect(() => {
    const ids = view.page?.ids;
    if (ids && !settled) setSuggested((before) => [...before, ...ids.filter((id) => !before.includes(id))]);
  }, [view.page, settled]);
  const waiting = hasServer && settled !== q;
  const ids = waiting ? undefined : settled ? view.page?.ids : view.page && (suggested.length ? suggested : view.page.ids);
  return { ...view, loading: view.loading || waiting, people: usePeopleIn(ids ?? known.map((u) => u.id)) };
}

export function useConnections(id: string, tab: 'followers' | 'following') {
  const { follows, hasServer } = useAppStore();
  const view = useView(`connections/${id}/${tab}`, (after) => server.connectionsPage(id, tab === 'followers', after));
  const demo = hasServer ? [] : tab === 'following' ? (follows[id] ?? []) : Object.keys(follows).filter((who) => follows[who].includes(id));
  return { ...view, people: usePeopleIn(view.page?.ids ?? demo) };
}

export interface CodedPlace {
  bathroom: Bathroom;
  code: DoorCode;
  distanceM: number;
}

/** Bathrooms with a known door code, closest first, and how many there are anywhere. */
export function useCodesNear(origin: LatLng) {
  const { bathrooms, bathroom, codeFor } = useAppStore();
  const [lat, lng] = [Number(origin.lat.toFixed(2)), Number(origin.lng.toFixed(2))];
  const view = useView(`codes/${lat},${lng}`, () => server.codesNear({ lat, lng }));
  const listed = view.page ? view.page.ids.flatMap((id) => bathroom(id) ?? []) : bathrooms;
  const places: CodedPlace[] = listed
    .flatMap((b) => {
      const code = codeFor(b.id);
      return code ? [{ bathroom: b, code, distanceM: distanceMeters(origin, b) }] : [];
    })
    .sort((a, b) => a.distanceM - b.distanceM);
  return { ...view, places, total: Math.max(view.page?.total ?? 0, places.length) };
}

/** Makes sure these bathrooms are on the phone. */
export function useBathrooms(ids: string[]) {
  const wanted = ids.slice(0, 100).join();
  return useView(wanted ? `bathrooms/${wanted}` : null, useCallback(() => server.bathroomsById(wanted.split(',')), [wanted]));
}

/** Whether someone else has a username. null while finding out. */
export function useHandleTaken(handle: string): boolean | null {
  const { me, users, meId, hasServer } = useAppStore();
  const settled = useSettled(handle, 300);
  const [answer, setAnswer] = useState<{ handle: string; taken: boolean } | null>(null);
  const ask = hasServer && settled.length >= 3 && settled !== me.handle;
  useEffect(() => {
    if (!ask) return;
    let stale = false;
    server.handleTaken(settled).then(
      (taken) => !stale && setAnswer({ handle: settled, taken }),
      // Saving checks again, so not knowing doesn't stop anyone.
      () => !stale && setAnswer({ handle: settled, taken: false }),
    );
    return () => {
      stale = true;
    };
  }, [ask, settled]);
  if (!hasServer) return users.some((u) => u.id !== meId && u.handle === handle);
  if (handle.length < 3 || handle === me.handle) return false;
  return answer?.handle === handle ? answer.taken : null;
}

