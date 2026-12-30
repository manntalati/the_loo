import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState as RNAppState } from 'react-native';

import {
  ME,
  seedBathrooms,
  seedCodes,
  seedComments,
  seedFollows,
  seedGuides,
  seedPromotions,
  seedRankings,
  seedRatings,
  seedReactions,
  seedUsers,
} from '@/data/mock';
import { bestCode } from '@/lib/codes';
import { absorb, forStorage, pair, type Found } from '@/lib/cache';
import { localDay } from '@/lib/days';
import { recount, settle, type Known } from '@/lib/needs';
import { flatten, placeIn, removeFrom, scoresOf, visitScore, withVisit, withoutVisit } from '@/lib/ranking';
import * as server from '@/lib/server';
import type { Page, ProfileChanges, ServerState } from '@/lib/server';
import { isMapPlace } from '@/lib/restrooms';
import { mergePlaces } from '@/lib/places';
import { totalsFrom, withMine, type Score } from '@/lib/totals';
import { hideLocked, isLocked } from '@/lib/privacy';
import { hideContent } from '@/lib/visibility';
import { resetDemoStatus } from '@/lib/statusDemo';
import { supabase } from '@/lib/supabase';
import type {
  Bathroom,
  DoorCode,
  Guide,
  GuideStop,
  PersonFacts,
  Promotion,
  Ranked,
  Rating,
  Reactions,
  ReportReason,
  ReportTarget,
  Taps,
  Totals,
  User,
} from '@/lib/types';
import { privacyActions } from '@/store/privacyActions';

// The app's one source of truth. With a server configured (lib/supabase.ts), it starts
// with what's mine, each screen adds what it shows (see views.ts), and every action
// shows its result at once, then saves it. Without one, the app runs on demo data kept
// on the phone.

const STORAGE_KEY = supabase ? 'the-loo/server/v3' : 'the-loo/demo/v3';
/** From older versions, which kept things differently. Cleared so they don't sit there taking up space. */
const OLD_KEYS = ['server/v1', 'server/v1/map', 'server/v2', 'server/v2/map', 'demo/v2', 'demo/v2/map'].map((key) => `the-loo/${key}`);
const MAP_KEY = `${STORAGE_KEY}/map`;

interface AppState extends ServerState {
  /** Whose phone this is, or '' when signed out. */
  meId: string;
  /** Got past the welcome screen, by signing in or skipping. */
  onboarded: boolean;
}

const demoState = (): AppState => ({
  ...server.emptyServerState(),
  meId: ME,
  onboarded: false,
  users: seedUsers(),
  bathrooms: seedBathrooms(),
  ratings: seedRatings(),
  rankings: seedRankings(),
  follows: seedFollows(),
  reactions: seedReactions(),
  comments: seedComments(),
  wantToGo: ['b-juniper'],
  guides: seedGuides(),
  savedGuideIds: ['g-loop'],
  codes: seedCodes(),
  promotions: seedPromotions(),
});
const guestState = (): AppState => ({ meId: '', onboarded: false, ...server.emptyServerState() });
const initialState = supabase ? guestState : demoState;

const NOBODY: User = { id: '', name: '', handle: '', city: '' };

export interface BathroomStats extends Score, Known {
  /** Average across people I follow. */
  friendScore: number | null;
  /** People I follow who ranked it, highest score first. */
  friends: { user: User; score: number }[];
  myScore: number | null;
}

const NO_REACTIONS: Reactions = { likes: 0, liked: false, comments: 0 };

export type NewBathroom = Omit<Bathroom, 'id' | 'createdBy' | 'createdAt'>;
export type NewVisit = Pick<Rating, 'bathroomId' | 'amenities' | 'conditions' | 'caption' | 'photoUri' | 'withUserIds' | 'onlyMe'> & { taps: Taps };
export interface VisitDraft {
  visit: Rating & { taps: Taps };
  /** What my list will say about the place. */
  place: Ranked;
  /** Today's visit there, if I've already logged one. */
  replaces?: Rating;
}
export type GuideDraft = Pick<Guide, 'title' | 'area' | 'description' | 'stops'>;
export type NewPromotion = Pick<Promotion, 'bathroomId' | 'headline' | 'offer' | 'endsAt'>;
export type ProfileFields = Pick<User, 'name' | 'handle' | 'city' | 'bio'>;

const MAX_MAP_PLACES = 1500;

const newId = () => Crypto.randomUUID();
const now = () => new Date().toISOString();
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [id, ...list];
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

const PROBLEMS: Record<string, string> = {
  '23505': 'That username is taken.',
  // The database refused: the thing is gone or hidden, or the account can't do this.
  '42501': "You can't do that. It may have been taken down.",
  P0002: "That's already gone.",
  PT409: 'Other people just said this is fine. Try again later.',
  PT429: "You've reported a lot of places today. Try again later.",
  '54000': "You can't change these hours today. Try tomorrow.",
  '55006': "Other people have used this place, so it can't be deleted now.",
};
const problemText = (error: unknown) =>
  PROBLEMS[(error as { code?: string })?.code ?? ''] ?? "That didn't save. Check your connection and try again.";

/** Holds the state, and keeps it in step with the phone's storage and the server. */
function useSyncedState() {
  const [state, setState] = useState<AppState>(initialState);
  const [ready, setReady] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Always the latest state, so an action can read it without waiting for a render.
  const latest = useRef(state);
  // Counts my changes, so a slow load never overwrites something newer.
  const edits = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const outOfDate = useRef(false);
  /** What was on screen before the changes now being saved. */
  const lastSaved = useRef(state);
  /** When something of mine last reached the server, which may change what screens show. */
  const savedAt = useRef(0);
  /** Reloads whatever is on screen. See useView. */
  const views = useRef(new Set<() => Promise<boolean>>());

  const replace = useCallback((next: AppState) => {
    latest.current = next;
    setState(next);
  }, []);

  /**
   * Loads something and adds it to the state. Waits for changes being saved, and goes
   * again if I change something meanwhile, so an answer from before never undoes it.
   * Resolves to null if someone else is signed in by then.
   */
  const load = useCallback(
    async <T,>(get: () => Promise<T>, add: (s: AppState, got: T) => AppState): Promise<T | null> => {
      const { meId } = latest.current;
      for (;;) {
        while (pending.current > 0) await queue.current;
        const startedAt = edits.current;
        const got = await get();
        if (latest.current.meId !== meId) return null;
        if (edits.current !== startedAt) continue;
        replace(add(latest.current, got));
        return got;
      }
    },
    [replace],
  );

  /** Loads what's mine again, and whatever is on screen. Resolves to whether it all worked. */
  const refresh = useCallback(async (): Promise<boolean> => {
    if (!supabase) return true;
    outOfDate.current = false;
    const meId = latest.current.meId || null;
    const home = load(
      () => server.loadHome(meId),
      (s, got) => server.openHome(s, got, meId),
    ).then(
      () => true,
      () => {
        outOfDate.current = true;
        return false;
      },
    );
    return (await Promise.all([home, ...[...views.current].map((reload) => reload())])).every(Boolean);
  }, [load]);

  /**
   * Shows a change now and saves it after any earlier ones. If saving fails, the
   * change is undone and the person is told. Resolves to whether it saved.
   * `reload` gets everything again once it has, or says whether to, from the answer.
   */
  const commit = useCallback(
    <T,>(
      change: (s: AppState) => Partial<AppState>,
      save: () => Promise<T>,
      { reload = false }: { reload?: boolean | ((answer: T) => boolean) } = {},
    ): Promise<boolean> => {
      if (pending.current === 0) lastSaved.current = latest.current;
      edits.current += 1;
      replace({ ...latest.current, ...change(latest.current) });
      if (!supabase) return Promise.resolve(true);

      setNotice(null);
      pending.current += 1;
      const task = queue.current.then(save).then(
        (answer) => {
          if (typeof reload === 'function' ? reload(answer) : reload) outOfDate.current = true;
          savedAt.current = Date.now();
          return true;
        },
        (error: unknown) => {
          outOfDate.current = true;
          if (latest.current.meId === lastSaved.current.meId) replace(lastSaved.current);
          setNotice(problemText(error));
          return false;
        },
      );
      const settled = task.then(async (saved) => {
        pending.current -= 1;
        if (pending.current === 0 && outOfDate.current) await refresh();
        return saved;
      });
      queue.current = task;
      return settled;
    },
    [refresh, replace],
  );

  /** Clears everything about the last person off this phone. */
  const leave = useCallback(() => {
    if (!latest.current.meId) return;
    // Right away rather than when things settle: it shows where they've been looking.
    AsyncStorage.removeItem(MAP_KEY).catch(() => {});
    replace(guestState());
    void refresh();
  }, [refresh, replace]);

  /** Loads the account that just signed in. Throws if it can't. */
  const enter = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new Error('Not signed in');
    const home = await server.loadHome(id);
    // The totals a guest sees count everyone. A member's leave them out, so start over.
    replace({ ...server.openHome({ ...guestState(), mapPlaces: latest.current.mapPlaces }, home, id), meId: id, onboarded: true });
  }, [replace]);

  const start = useCallback(async () => {
    setStartFailed(false);
    let saved: AppState | null = null;
    try {
      const [raw, places] = await Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(MAP_KEY)]);
      if (raw) {
        saved = { ...initialState(), ...(JSON.parse(raw) as Partial<AppState>) };
        if (places) saved.mapPlaces = JSON.parse(places) as Bathroom[];
      }
    } catch {
      // Unreadable save: start fresh rather than block launch.
    }
    for (const key of OLD_KEYS) AsyncStorage.removeItem(key).catch(() => {});
    if (!supabase) {
      if (saved) replace(saved);
      return setReady(true);
    }

    const { data, error } = await supabase.auth.getSession();
    // Offline with an old session: we can't check it, so trust what's saved here.
    const meId = data.session?.user.id ?? (error && saved ? saved.meId : '');
    if (saved?.meId === meId) {
      replace(saved);
      setReady(true);
      void refresh();
      return;
    }
    try {
      const home = await server.loadHome(meId || null);
      replace({ ...server.openHome(guestState(), home, meId), meId, onboarded: meId !== '' || !!saved?.onboarded });
      setReady(true);
    } catch {
      setStartFailed(true);
    }
  }, [refresh, replace]);

  useEffect(() => {
    void start();
  }, [start]);

  useEffect(() => {
    if (!supabase) return;
    // The session can also end without us: a deleted account, or signed out elsewhere.
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setTimeout(leave, 0);
    });
    const app = RNAppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    return () => {
      data.subscription.unsubscribe();
      app.remove();
    };
  }, [leave, refresh]);

  // Map places are bulky, change often and can be fetched again, so they're saved
  // apart from everything else and only once things settle.
  const written = useRef<AppState | null>(null);
  useEffect(() => {
    if (!ready) return;
    const before = written.current;
    written.current = state;
    const changed = (Object.keys(state) as (keyof AppState)[]).some((k) => k !== 'mapPlaces' && state[k] !== before?.[k]);
    if (!changed) return;
    // The demo has nowhere else to keep things.
    const kept = supabase ? forStorage(state) : state;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...kept, mapPlaces: undefined })).catch(() => {});
  }, [state, ready]);
  const { mapPlaces } = state;
  useEffect(() => {
    if (!ready) return;
    const save = () => {
      clearTimeout(timer);
      AsyncStorage.setItem(MAP_KEY, JSON.stringify(mapPlaces)).catch(() => {});
    };
    const timer = setTimeout(save, 1500);
    const leaving = RNAppState.addEventListener('change', (s) => {
      if (s !== 'active') save();
    });
    return () => {
      clearTimeout(timer);
      leaving.remove();
    };
  }, [mapPlaces, ready]);

  const sync = useMemo(
    () => ({
      retryStart: start,
      dismissNotice: () => setNotice(null),
      reloadQuietly: () => void refresh(),
      /** For screens: adds a page to the store. See useView. */
      loadPage: (get: () => Promise<Page>) => load(get, (s, page) => absorb(s, page.found)),
      /** Adds something a screen already has. */
      take: (found: Found) => replace(absorb(latest.current, found)),
      savedSince: (time: number) => savedAt.current > time,
      /** Has this called whenever everything on screen is reloaded. Returns how to stop. */
      onRefresh: (reload: () => Promise<boolean>) => {
        views.current.add(reload);
        return () => void views.current.delete(reload);
      },
      /** For pull to refresh: says so when it can't. */
      refresh: async () => {
        if (!(await refresh())) setNotice("Couldn't reach The Loo. Check your connection.");
      },
      enter,
      signOut: async () => {
        await queue.current;
        const { error } = (await supabase?.auth.signOut({ scope: 'local' })) ?? {};
        if (error) {
          setNotice("Couldn't sign out. Check your connection.");
          return false;
        }
        leave();
        return true;
      },
      deleteAccount: async () => {
        await queue.current;
        try {
          await server.deleteAccount(latest.current.meId);
        } catch {
          setNotice("Your account wasn't deleted. Check your connection and try again.");
          return false;
        }
        await supabase?.auth.signOut({ scope: 'local' });
        leave();
        return true;
      },
      /** First-time profile. Resolves to what went wrong, or null. */
      createProfile: async (fields: ProfileFields): Promise<string | null> => {
        try {
          await server.createProfile({ id: latest.current.meId, ...fields });
        } catch (error) {
          return problemText(error);
        }
        const profile = { id: latest.current.meId, ...fields };
        replace({ ...latest.current, users: [...latest.current.users, profile] });
        return null;
      },
    }),
    [start, refresh, load, enter, leave, replace],
  );

  return { state, latest, commit, replace, sync, ready, startFailed, notice };
}

function useStoreValue() {
  const { state: everything, latest, commit, replace, sync, ready, startFailed, notice } = useSyncedState();
  const state = useMemo(
    () => hideLocked(hideContent(everything, everything.blocked.map((u) => u.id), everything.reportedIds), everything.meId),
    [everything],
  );
  const { meId } = state;
  // Everyone's bathrooms, then the map's. Once someone uses a map place it is saved
  // with everyone's, and that copy wins.
  const bathrooms = useMemo(
    () => mergePlaces(state.bathrooms, state.mapPlaces, state.removedPlaceIds),
    [state.bathrooms, state.mapPlaces, state.removedPlaceIds],
  );

  // --- Derived lookups ---

  const usersById = useMemo(() => new Map(state.users.map((u) => [u.id, u])), [state.users]);
  const bathroomsById = useMemo(
    () => new Map(bathrooms.map((b) => [b.id, b])),
    [bathrooms],
  );
  const scoresByUser = useMemo(
    () => new Map(Object.entries(state.rankings).map(([id, r]) => [id, scoresOf(r)])),
    [state.rankings],
  );
  const following = useMemo(() => new Set(state.follows[meId] ?? []), [state.follows, meId]);
  const guidesById = useMemo(() => new Map(state.guides.map((g) => [g.id, g])), [state.guides]);
  const ratingsById = useMemo(() => new Map(state.ratings.map((r) => [r.id, r])), [state.ratings]);

  const totals = useMemo(
    (): Record<string, Totals> =>
      supabase ? state.totals : totalsFrom(state.rankings, meId),
    [state.totals, state.rankings, meId],
  );

  const activePromotions = useMemo(() => {
    const today = now();
    return new Map(
      state.promotions
        .filter((p) => p.startsAt <= today && p.endsAt > today)
        .map((p) => [p.bathroomId, p]),
    );
  }, [state.promotions]);

  const lookups = useMemo(() => {
    const statsById = new Map<string, BathroomStats>();
    const myPlaces = new Map((state.rankings[meId] ?? []).map((r) => [r.id, r]));
    const workOut = (id: string, others: Totals | undefined, place: Bathroom | undefined): BathroomStats => {
      const mine = myPlaces.get(id) ?? null;
      const friends = (others?.friends ?? [])
        .flatMap(({ id: who, score }) => {
          const user = following.has(who) && usersById.get(who);
          return user ? [{ user, score }] : [];
        })
        .sort((a, b) => b.score - a.score);
      const score = withMine(others, mine);
      return {
        ...score,
        // What the map says and what people answered count too, whoever has or hasn't ticked it.
        ...settle(score.amenities, place, (tag) => (others?.tags[tag] ?? 0) + Number(mine?.amenities.includes(tag) ?? false)),
        friendScore: mean(friends.map((f) => f.score)),
        friends,
        myScore: mine?.score ?? null,
      };
    };
    /** A search result can bring its own totals, since it isn't in the store yet. */
    const statsFor = (id: string, found?: { bathroom: Bathroom; totals: Totals }): BathroomStats => {
      if (found && !totals[id]) return workOut(id, found.totals, found.bathroom);
      let stats = statsById.get(id);
      if (!stats) statsById.set(id, (stats = workOut(id, totals[id], bathroomsById.get(id))));
      return stats;
    };
    /** What someone makes of a place overall. One visit's own score is on the visit. */
    const scoreOf = (userId: string, bathroomId: string): number | null =>
      scoresByUser.get(userId)?.get(bathroomId) ?? state.scores[pair(userId, bathroomId)] ?? null;
    /** The demo knows everyone, so it can count for itself. */
    const countFacts = (id: string): PersonFacts => {
      const theirs = flatten(state.rankings[id] ?? []);
      const followers = Object.keys(state.follows).filter((who) => state.follows[who].includes(id));
      return {
        ranked: theirs.length,
        cities: new Set(theirs.map((place) => bathroomsById.get(place)?.city)).size,
        followers: followers.length,
        following: (state.follows[id] ?? []).length,
        mutual: followers.filter((who) => following.has(who)).length,
        followsMe: (state.follows[id] ?? []).includes(meId),
      };
    };
    const codeFor = (id: string): DoorCode | null =>
      bathroomsById.get(id)?.codeOptOut ? null : bestCode(state.codes, id);
    return {
      user: (id: string) => usersById.get(id),
      bathroom: (id: string) => bathroomsById.get(id),
      guide: (id: string) => guidesById.get(id),
      rating: (id: string) => ratingsById.get(id),
      statsFor,
      scoreOf,
      /** With a server, only mine is known in full. */
      rankingOf: (userId: string) => state.rankings[userId] ?? [],
      /** A place on my list, and how many times I've been. */
      myPlace: (bathroomId: string): Ranked | undefined => myPlaces.get(bathroomId),
      reactionsTo: (ratingId: string) => state.reactions[ratingId] ?? NO_REACTIONS,
      /** The numbers beside a person. Any we haven't loaded are missing. */
      factsFor: (userId: string): Partial<PersonFacts> => {
        if (!supabase) return countFacts(userId);
        const known = state.facts[userId] ?? {};
        if (userId !== meId) return known;
        // Mine change as I go, so count them here.
        const { ranked, cities, following: count } = countFacts(meId);
        return { ...known, ranked, cities, following: count };
      },
      /**
       * Whether I can delete a place: 'used' when I added it but other people have ranked it
       * since. Being first to rank a place from the map doesn't make it mine. The server checks.
       */
      canDelete: ({ id, createdBy, unconfirmed }: Bathroom): 'yes' | 'used' | 'no' => {
        if (state.isModerator) return 'yes';
        if (!meId || (createdBy !== meId && !state.privacy.added.includes(id)) || unconfirmed || isMapPlace(id)) return 'no';
        return totals[id]?.count ? 'used' : 'yes';
      },
      isFollowing: (userId: string) => following.has(userId),
      promotionFor: (bathroomId: string) => activePromotions.get(bathroomId),
      codeFor,
      /** Plus members see every code. So do the person who added it and the venue. */
      canSeeCode: (code: DoorCode) =>
        code.code != null &&
        (state.plusSince != null || code.mine || state.managedIds.includes(code.bathroomId)),
    };
  }, [state, totals, usersById, bathroomsById, guidesById, ratingsById, scoresByUser, following, activePromotions, meId]);

  // --- Actions ---

  const actions = useMemo(() => {
    const me = () => latest.current.meId;
    /** Map places only go on the server once someone does something with them. */
    const keep = (ids: string[]) => {
      const { bathrooms: saved, mapPlaces } = latest.current;
      for (const place of mapPlaces) {
        if (!ids.includes(place.id) || saved.some((b) => b.id === place.id)) continue;
        const mine = { ...place, createdBy: me(), createdAt: now() };
        void commit(
          (s) => ({ bathrooms: [...s.bathrooms, mine] }),
          () => server.addBathroom(mine),
        );
      }
    };
    /** Adds or removes an id, and saves which one it was. */
    const flip = (
      key: 'wantToGo' | 'savedGuideIds',
      id: string,
      save: (me: string, id: string, on: boolean) => Promise<unknown>,
    ) => {
      const on = !latest.current[key].includes(id);
      return commit((s) => ({ [key]: toggle(s[key], id) }), () => save(me(), id, on));
    };

    const privacy = privacyActions(commit, latest);

    return {
      ...privacy,
      /** Takes only what changed. Something set to undefined is cleared. */
      saveProfile: (changes: ProfileChanges) => {
        const id = me();
        const before = latest.current.users.find((u) => u.id === id) ?? NOBODY;
        const next = { avatarUri: before.avatarUri, ...changes };
        return commit(
          (s) => ({ onboarded: true, users: s.users.map((u) => (u.id === id ? { ...u, ...changes } : u)) }),
          () => server.updateProfile(id, next, before),
          // Swaps the photo on this phone for the uploaded one.
          { reload: next.avatarUri !== before.avatarUri },
        );
      },
      skipOnboarding: () => replace({ ...latest.current, onboarded: true }),
      resetDemo: () => {
        resetDemoStatus();
        replace({ ...demoState(), onboarded: true });
      },

      addMapPlaces: (places: Bathroom[]) => {
        const known = new Set(places.map((p) => p.id));
        const older = latest.current.mapPlaces.filter((p) => !known.has(p.id));
        replace({ ...latest.current, mapPlaces: [...places, ...older].slice(0, MAX_MAP_PLACES) });
      },

      /** Returns the new bathroom so it can be ranked straight away. */
      addBathroom: (input: NewBathroom): Bathroom => {
        const bathroom = { ...input, id: newId(), createdBy: me(), createdAt: now() };
        void commit(
          (s) => ({ bathrooms: [...s.bathrooms, bathroom] }),
          () => server.addBathroom(bathroom),
        );
        return bathroom;
      },

      /** Takes a place off the map for everyone. See `canDelete`. */
      deleteBathroom: (id: string) => {
        // A moderator may delete a map place nobody has used yet.
        keep([id]);
        const gone = latest.current.ratings.filter((r) => r.bathroomId === id);
        const goneIds = new Set(gone.map((r) => r.id));
        const others = <T extends { bathroomId: string }>(list: T[]) => list.filter((x) => x.bathroomId !== id);
        return commit(
          (s) => ({
            bathrooms: s.bathrooms.filter((b) => b.id !== id),
            mapPlaces: s.mapPlaces.filter((b) => b.id !== id),
            removedPlaceIds: [...s.removedPlaceIds, id],
            ratings: others(s.ratings),
            rankings: Object.fromEntries(Object.entries(s.rankings).map(([who, r]) => [who, removeFrom(r, id)])),
            comments: s.comments.filter((c) => !goneIds.has(c.ratingId)),
            codes: others(s.codes),
            promotions: others(s.promotions),
            wantToGo: s.wantToGo.filter((x) => x !== id),
          }),
          () => server.deleteBathroom(id),
        );
      },

      /** The visit this would be, and what it makes of the place. A second one today replaces the first. */
      draftVisit: ({ taps, ...input }: NewVisit): VisitDraft => {
        const userId = me();
        const day = localDay();
        const { ratings, rankings } = latest.current;
        const place = rankings[userId]?.find((r) => r.id === input.bathroomId) ?? null;
        const here = ratings.filter((r) => r.userId === userId && r.bathroomId === input.bathroomId);
        // My list is newer than the visits kept on this phone, so it says whether today's is still there.
        const today = place && place.lastDay >= day ? here.find((r) => r.day === day) : undefined;
        const visit = {
          ...input,
          id: today?.id ?? newId(),
          userId,
          day,
          taps,
          score: visitScore(taps),
          nth: today?.nth ?? (place?.visits ?? 0) + 1,
          createdAt: today?.createdAt ?? now(),
        };
        const rest = place && today ? withoutVisit(place, today, here.filter((r) => r !== today)) : place;
        return { visit, place: withVisit(rest, visit), replaces: today };
      },
      /** `tie` is how many places with the same score are better, if I was asked. */
      logVisit: ({ visit, place, replaces }: VisitDraft, tie: number | null = null) => {
        keep([visit.bathroomId]);
        return commit(
          (s) => ({
            ratings: [visit, ...s.ratings.filter((r) => r.id !== visit.id)],
            rankings: { ...s.rankings, [visit.userId]: placeIn(s.rankings[visit.userId] ?? [], place, tie) },
            wantToGo: s.wantToGo.filter((id) => id !== visit.bathroomId),
          }),
          () => server.logVisit(visit, tie, replaces?.photoUri),
          {
            // Swaps the photo on this phone for the uploaded one, and catches up on visits from another phone.
            reload: (logged) => visit.photoUri != null || logged.id !== visit.id || logged.average !== place.score || logged.visits !== place.visits,
          },
        );
      },
      /** Deleting the only visit to a place takes it off my list. */
      deleteVisit: (visit: Rating) => {
        const userId = me();
        const isHere = (r: Rating) => r.userId === userId && r.bathroomId === visit.bathroomId;
        const { ratings, rankings } = latest.current;
        const others = ratings.filter((r) => isHere(r) && r.id !== visit.id);
        const place = rankings[userId]?.find((r) => r.id === visit.bathroomId);
        const next = place ? withoutVisit(place, visit, others) : null;
        return commit(
          (s) => {
            const list = s.rankings[userId] ?? [];
            return {
              ratings: s.ratings
                .filter((r) => r.id !== visit.id)
                .map((r) => (isHere(r) && r.day > visit.day ? { ...r, nth: r.nth - 1 } : r)),
              comments: s.comments.filter((c) => c.ratingId !== visit.id),
              rankings: { ...s.rankings, [userId]: next ? placeIn(list, next) : removeFrom(list, visit.bathroomId) },
            };
          },
          () => server.deleteVisit(visit),
          { reload: true },
        );
      },
      /** Takes a place off my list, with every visit to it. */
      removePlace: (bathroomId: string) => {
        const userId = me();
        return commit(
          (s) => {
            const gone = new Set(s.ratings.filter((r) => r.userId === userId && r.bathroomId === bathroomId).map((r) => r.id));
            return {
              ratings: s.ratings.filter((r) => !gone.has(r.id)),
              comments: s.comments.filter((c) => !gone.has(c.ratingId)),
              rankings: { ...s.rankings, [userId]: removeFrom(s.rankings[userId] ?? [], bathroomId) },
            };
          },
          () => server.unrank(userId, bathroomId),
        );
      },

      toggleFollow: (them: string) => {
        const userId = me();
        if (isLocked(latest.current.users.find((u) => u.id === them), userId, latest.current.follows[userId] ?? [])) return privacy.toggleRequest(them);
        const on = !latest.current.follows[userId]?.includes(them);
        return commit(
          (s) => {
            const { followers } = s.facts[them] ?? {};
            return {
              follows: { ...s.follows, [userId]: toggle(s.follows[userId] ?? [], them) },
              facts: followers == null ? s.facts : { ...s.facts, [them]: { ...s.facts[them], followers: followers + (on ? 1 : -1) } },
            };
          },
          () => server.setFollow(userId, them, on),
        );
      },
      toggleLike: (ratingId: string) => {
        const userId = me();
        const on = !latest.current.reactions[ratingId]?.liked;
        return commit(
          (s) => {
            const before = s.reactions[ratingId] ?? NO_REACTIONS;
            return { reactions: { ...s.reactions, [ratingId]: { ...before, liked: on, likes: before.likes + (on ? 1 : -1) } } };
          },
          () => server.setLike(userId, ratingId, on),
        );
      },
      addComment: (ratingId: string, text: string) => {
        const comment = { id: newId(), ratingId, userId: me(), text, createdAt: now() };
        return commit(
          (s) => {
            const before = s.reactions[ratingId] ?? NO_REACTIONS;
            return {
              comments: [...s.comments, comment],
              reactions: { ...s.reactions, [ratingId]: { ...before, comments: before.comments + 1 } },
            };
          },
          () => server.addComment(comment),
        );
      },
      /** Saves something about a bathroom that's kept outside this store. See store/hours.tsx. */
      saveAbout: (bathroomId: string, save: () => Promise<unknown>) => {
        keep([bathroomId]);
        return commit(() => ({}), save);
      },
      toggleWantToGo: (bathroomId: string) => {
        keep([bathroomId]);
        return flip('wantToGo', bathroomId, server.setWantToGo);
      },

      /**
       * Says whether a bathroom has something. Not `keep`: that would put my name on a map
       * place next to an answer that should stay anonymous. See answer_amenity.
       */
      answerAmenity: (bathroomId: string, amenity: string, before: boolean | null, after: boolean | null) => {
        const { bathrooms: saved, mapPlaces } = latest.current;
        const place = saved.some((b) => b.id === bathroomId) ? undefined : mapPlaces.find((p) => p.id === bathroomId);
        return commit(
          (s) => ({
            bathrooms: (place ? [...s.bathrooms, place] : s.bathrooms).map((b) =>
              b.id === bathroomId ? { ...b, answers: recount(b.answers, amenity, before, after) } : b,
            ),
          }),
          () => server.answerAmenity(bathroomId, amenity, after, place),
        );
      },

      saveGuide: (draft: GuideDraft, id?: string): string => {
        keep(draft.stops.map((stop) => stop.bathroomId));
        const existing = latest.current.guides.find((g) => g.id === id);
        const guide: Guide = existing
          ? { ...existing, ...draft }
          : { ...draft, id: newId(), ownerId: me(), createdAt: now() };
        void commit(
          (s) => ({
            guides: existing ? s.guides.map((g) => (g.id === guide.id ? guide : g)) : [guide, ...s.guides],
          }),
          () => server.saveGuide(guide, !existing),
        );
        return guide.id;
      },
      deleteGuide: (id: string) =>
        commit(
          (s) => ({
            guides: s.guides.filter((g) => g.id !== id),
            savedGuideIds: s.savedGuideIds.filter((x) => x !== id),
          }),
          () => server.deleteGuide(id),
        ),
      toggleGuideStop: (guideId: string, bathroomId: string) => {
        const guide = latest.current.guides.find((g) => g.id === guideId);
        if (!guide) return;
        keep([bathroomId]);
        const has = guide.stops.some((stop) => stop.bathroomId === bathroomId);
        const stops: GuideStop[] = has
          ? guide.stops.filter((stop) => stop.bathroomId !== bathroomId)
          : [...guide.stops, { bathroomId }];
        const next = { ...guide, stops };
        void commit(
          (s) => ({ guides: s.guides.map((g) => (g.id === guideId ? next : g)) }),
          () => server.saveGuide(next, false),
        );
      },
      toggleSavedGuide: (id: string) => flip('savedGuideIds', id, server.setSavedGuide),

      /** Neither of you sees the other again. They aren't told. */
      block: (them: User) => {
        const userId = me();
        const unfollow = (list: string[] = [], id: string) => list.filter((x) => x !== id);
        return commit(
          (s) => ({
            blocked: [them, ...s.blocked],
            follows: {
              ...s.follows,
              [userId]: unfollow(s.follows[userId], them.id),
              [them.id]: unfollow(s.follows[them.id], userId),
            },
          }),
          () => server.setBlocked(them.id, true),
          { reload: true },
        );
      },
      unblock: (id: string) =>
        commit(
          (s) => ({ blocked: s.blocked.filter((u) => u.id !== id) }),
          () => server.setBlocked(id, false),
          // Their profile and visits have to be loaded again.
          { reload: true },
        ),
      /** Resolves to whether it was sent. Hides it from me either way it's judged. */
      report: (type: ReportTarget, id: string, reason: ReportReason, note?: string) => {
        if (type === 'bathroom') keep([id]);
        return commit(
          (s) => ({ reportedIds: [...new Set([...s.reportedIds, id])] }),
          () => server.report(type, id, reason, note),
        );
      },

      /** Entitlement only. Billing itself lives in lib/billing.ts. */
      setPlus: (active: boolean) =>
        commit(
          () => ({ plusSince: active ? now() : null }),
          () => server.setPlus(active),
          // The server only sends the codes themselves to members.
          { reload: true },
        ),
      addCode: (bathroomId: string, code: string) => {
        keep([bathroomId]);
        return commit(
          (s) => ({
            codes: [
              ...s.codes.filter((c) => !(c.bathroomId === bathroomId && c.mine)),
              {
                id: newId(),
                bathroomId,
                code,
                mine: true,
                createdAt: now(),
                votes: [{ mine: true, worked: true, at: now() }],
              },
            ],
            bathrooms: s.bathrooms.map((b) => (b.id === bathroomId ? { ...b, access: 'code' as const } : b)),
          }),
          () => server.addCode(bathroomId, code),
          { reload: true },
        );
      },
      voteCode: (codeId: string, worked: boolean) =>
        commit(
          (s) => ({
            codes: s.codes.map((c) =>
              c.id === codeId
                ? { ...c, votes: [...c.votes.filter((v) => !v.mine), { mine: true, worked, at: now() }] }
                : c,
            ),
          }),
          () => server.voteCode(codeId, worked),
        ),

      /** What a place is like right now isn't kept here: see store/status.ts. This saves it like any other change. */
      saveStatus: (bathroomId: string, save: () => Promise<unknown>) => {
        keep([bathroomId]);
        return commit(() => ({}), save);
      },

      /** With a server, a claim waits for approval. The demo approves it on the spot. */
      claimPlace: (bathroomId: string) => {
        keep([bathroomId]);
        return commit(
          (s) =>
            supabase
              ? { pendingClaimIds: [...s.pendingClaimIds, bathroomId] }
              : { managedIds: [...s.managedIds, bathroomId] },
          () => server.setClaim(me(), bathroomId, true),
        );
      },
      /** Stops managing a place, or withdraws a claim. Takes its promotion down too. */
      leavePlace: (bathroomId: string) => {
        const promotion = latest.current.managedIds.includes(bathroomId)
          ? latest.current.promotions.find((p) => p.bathroomId === bathroomId)
          : undefined;
        return commit(
          (s) => ({
            managedIds: s.managedIds.filter((id) => id !== bathroomId),
            pendingClaimIds: s.pendingClaimIds.filter((id) => id !== bathroomId),
            promotions: s.promotions.filter((p) => p.id !== promotion?.id),
          }),
          async () => {
            if (promotion) await server.endPromotion(promotion.id);
            await server.setClaim(me(), bathroomId, false);
          },
        );
      },
      setCodeOptOut: (bathroomId: string, codeOptOut: boolean) =>
        commit(
          (s) => ({ bathrooms: s.bathrooms.map((b) => (b.id === bathroomId ? { ...b, codeOptOut } : b)) }),
          () => server.setCodeOptOut(bathroomId, codeOptOut),
          { reload: true },
        ),
      /** One live promotion per bathroom: a new one replaces the old. */
      startPromotion: (input: NewPromotion) => {
        const promotion: Promotion = {
          ...input,
          id: newId(),
          createdBy: me(),
          startsAt: now(),
          views: 0,
          directions: 0,
          offersShown: 0,
        };
        return commit(
          (s) => ({
            promotions: [promotion, ...s.promotions.filter((p) => p.bathroomId !== input.bathroomId)],
          }),
          () => server.startPromotion(promotion),
        );
      },
      endPromotion: (id: string) =>
        commit(
          (s) => ({ promotions: s.promotions.filter((p) => p.id !== id) }),
          () => server.endPromotion(id),
        ),
      /** A missed count isn't worth bothering anyone about, so this never reports failure. */
      countPromotion: (id: string, event: 'views' | 'directions' | 'offersShown') => {
        void commit(
          (s) => ({ promotions: s.promotions.map((p) => (p.id === id ? { ...p, [event]: p[event] + 1 } : p)) }),
          () => server.countPromotion(id, event).catch(() => {}),
        );
      },
    };
  }, [commit, latest, replace]);

  const me = usersById.get(meId);
  return useMemo(
    () => ({
      ...state,
      bathrooms,
      ...lookups,
      ...actions,
      ...sync,
      ready,
      startFailed,
      notice,
      /** Real accounts are on. False in the demo. */
      hasServer: supabase != null,
      me: me ?? NOBODY,
      signedIn: me != null,
      /** Signed in, but hasn't picked a name yet. */
      needsProfile: meId !== '' && me == null,
    }),
    [state, bathrooms, lookups, actions, sync, ready, startFailed, notice, me, meId],
  );
}

type AppStoreValue = ReturnType<typeof useStoreValue>;

const AppStoreContext = createContext<AppStoreValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  return <AppStoreContext.Provider value={useStoreValue()}>{children}</AppStoreContext.Provider>;
}

export function useAppStore(): AppStoreValue {
  const value = useContext(AppStoreContext);
  if (!value) throw new Error('useAppStore must be used inside AppStoreProvider');
  return value;
}
