import AsyncStorage from '@react-native-async-storage/async-storage';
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

import {
  ME,
  seedBathrooms,
  seedCodes,
  seedComments,
  seedFollows,
  seedGuides,
  seedLikes,
  seedPromotions,
  seedRankings,
  seedRatings,
  seedUsers,
} from '@/data/mock';
import { bestCode } from '@/lib/codes';
import { emptyRanking, insertAt, removeFrom, scoresOf, tasteMatch } from '@/lib/ranking';
import type {
  Bathroom,
  Bucket,
  Comment,
  DoorCode,
  Guide,
  GuideStop,
  Promotion,
  Ranking,
  Rating,
  User,
} from '@/lib/types';

// Everything lives on the phone for now: one state object, saved to AsyncStorage
// on every change. The actions below are the seam where a backend goes.

const STORAGE_KEY = 'the-loo/v1';

interface AppState {
  onboarded: boolean;
  users: User[];
  bathrooms: Bathroom[];
  ratings: Rating[];
  rankings: Record<string, Ranking>;
  follows: Record<string, string[]>;
  likes: Record<string, string[]>;
  comments: Comment[];
  /** Bathrooms I want to go to, newest first. */
  wantToGo: string[];
  guides: Guide[];
  savedGuideIds: string[];
  codes: DoorCode[];
  /** ISO date Plus began, or null. */
  plusSince: string | null;
  /** Bathrooms I manage as a business. */
  managedIds: string[];
  promotions: Promotion[];
}

const seedState = (): AppState => ({
  onboarded: false,
  users: seedUsers(),
  bathrooms: seedBathrooms(),
  ratings: seedRatings(),
  rankings: seedRankings(),
  follows: seedFollows(),
  likes: seedLikes(),
  comments: seedComments(),
  wantToGo: ['b-juniper'],
  guides: seedGuides(),
  savedGuideIds: ['g-loop'],
  codes: seedCodes(),
  plusSince: null,
  managedIds: [],
  promotions: seedPromotions(),
});

export interface BathroomStats {
  /** Average of everyone's scores. null when nobody has ranked it. */
  avgScore: number | null;
  ratingCount: number;
  /** Average across people I follow. */
  friendScore: number | null;
  /** People I follow who ranked it, highest score first. */
  friends: { user: User; score: number }[];
  myScore: number | null;
  /** Amenity ids tagged by at least half of raters, most-tagged first. */
  amenities: string[];
}

export type NewBathroom = Omit<Bathroom, 'id' | 'createdBy' | 'createdAt'>;
export type NewRating = Omit<Rating, 'id' | 'userId' | 'createdAt'>;
export type GuideDraft = Pick<Guide, 'title' | 'area' | 'description' | 'stops'>;
export type NewPromotion = Pick<Promotion, 'bathroomId' | 'headline' | 'offer' | 'endsAt'>;
export type ProfileFields = Pick<User, 'name' | 'handle' | 'city' | 'bio'>;

let counter = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(counter++).toString(36)}`;
const now = () => new Date().toISOString();
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [id, ...list];
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function useStoreValue() {
  const [state, setState] = useState<AppState>(seedState);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setState({ ...seedState(), ...(JSON.parse(raw) as Partial<AppState>) });
      })
      .catch(() => {
        // Unreadable save: carry on with the demo data rather than block launch.
      })
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
  }, [state]);

  const patch = useCallback(
    (fn: (s: AppState) => Partial<AppState>) => setState((s) => ({ ...s, ...fn(s) })),
    [],
  );

  // --- Derived lookups ---

  const usersById = useMemo(() => new Map(state.users.map((u) => [u.id, u])), [state.users]);
  const bathroomsById = useMemo(
    () => new Map(state.bathrooms.map((b) => [b.id, b])),
    [state.bathrooms],
  );
  const scoresByUser = useMemo(
    () => new Map(Object.entries(state.rankings).map(([id, r]) => [id, scoresOf(r)])),
    [state.rankings],
  );
  const following = useMemo(() => new Set(state.follows[ME] ?? []), [state.follows]);

  const statsById = useMemo(() => {
    const byBathroom = new Map<string, Rating[]>();
    for (const r of state.ratings) {
      const list = byBathroom.get(r.bathroomId);
      if (list) list.push(r);
      else byBathroom.set(r.bathroomId, [r]);
    }
    const stats = new Map<string, BathroomStats>();
    for (const [bathroomId, ratings] of byBathroom) {
      const scored = ratings.flatMap((r) => {
        const score = scoresByUser.get(r.userId)?.get(bathroomId);
        const user = usersById.get(r.userId);
        return score == null || !user ? [] : [{ user, score }];
      });
      const friends = scored
        .filter(({ user }) => following.has(user.id))
        .sort((a, b) => b.score - a.score);
      const counts = new Map<string, number>();
      for (const r of ratings) for (const a of r.amenities) counts.set(a, (counts.get(a) ?? 0) + 1);
      stats.set(bathroomId, {
        avgScore: mean(scored.map((s) => s.score)),
        ratingCount: scored.length,
        friendScore: mean(friends.map((s) => s.score)),
        friends,
        myScore: scoresByUser.get(ME)?.get(bathroomId) ?? null,
        amenities: [...counts.entries()]
          .filter(([, count]) => count * 2 >= ratings.length)
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id),
      });
    }
    return stats;
  }, [state.ratings, scoresByUser, usersById, following]);

  const activePromotions = useMemo(() => {
    const today = now();
    return new Map(
      state.promotions
        .filter((p) => p.startsAt <= today && p.endsAt > today)
        .map((p) => [p.bathroomId, p]),
    );
  }, [state.promotions]);

  const lookups = useMemo(() => {
    const statsFor = (id: string): BathroomStats =>
      statsById.get(id) ?? {
        avgScore: null,
        ratingCount: 0,
        friendScore: null,
        friends: [],
        myScore: null,
        amenities: [],
      };
    const codeFor = (id: string): DoorCode | null =>
      bathroomsById.get(id)?.codeOptOut ? null : bestCode(state.codes, id);
    return {
      user: (id: string) => usersById.get(id),
      bathroom: (id: string) => bathroomsById.get(id),
      statsFor,
      scoreOf: (userId: string, bathroomId: string) =>
        scoresByUser.get(userId)?.get(bathroomId) ?? null,
      rankingOf: (userId: string) => state.rankings[userId] ?? emptyRanking(),
      ratingsFor: (bathroomId: string) =>
        state.ratings
          .filter((r) => r.bathroomId === bathroomId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      ratingBy: (userId: string, bathroomId: string) =>
        state.ratings.find((r) => r.userId === userId && r.bathroomId === bathroomId),
      isFollowing: (userId: string) => following.has(userId),
      followersOf: (userId: string) =>
        Object.keys(state.follows).filter((id) => state.follows[id].includes(userId)),
      followingOf: (userId: string) => state.follows[userId] ?? [],
      tasteMatchWith: (userId: string) =>
        tasteMatch(scoresByUser.get(ME) ?? new Map(), scoresByUser.get(userId) ?? new Map()),
      promotionFor: (bathroomId: string) => activePromotions.get(bathroomId),
      codeFor,
      /** Plus members see every code. So do the person who added it and the venue. */
      canSeeCode: (code: DoorCode) =>
        state.plusSince != null ||
        code.submittedBy === ME ||
        state.managedIds.includes(code.bathroomId),
    };
  }, [state, statsById, usersById, bathroomsById, scoresByUser, following, activePromotions]);

  // --- Actions ---

  const actions = useMemo(
    () => ({
      saveProfile: (fields: ProfileFields) =>
        patch((s) => ({
          onboarded: true,
          users: s.users.map((u) => (u.id === ME ? { ...u, ...fields } : u)),
        })),
      skipOnboarding: () => patch(() => ({ onboarded: true })),
      resetDemo: () => setState({ ...seedState(), onboarded: true }),

      /** Returns the new bathroom so it can be ranked straight away. */
      addBathroom: (input: NewBathroom): Bathroom => {
        const bathroom = { ...input, id: newId('b'), createdBy: ME, createdAt: now() };
        patch((s) => ({ bathrooms: [...s.bathrooms, bathroom] }));
        return bathroom;
      },

      /** Files a rating and its place in my ranking. Ranking somewhere twice replaces the first. */
      rank: (input: NewRating, bucket: Bucket, index: number) =>
        patch((s) => {
          const previous = s.ratings.find(
            (r) => r.userId === ME && r.bathroomId === input.bathroomId,
          );
          const rating: Rating = {
            ...input,
            id: previous?.id ?? newId('r'),
            userId: ME,
            createdAt: now(),
          };
          return {
            ratings: [rating, ...s.ratings.filter((r) => r.id !== rating.id)],
            rankings: {
              ...s.rankings,
              [ME]: insertAt(s.rankings[ME] ?? emptyRanking(), input.bathroomId, bucket, index),
            },
            wantToGo: s.wantToGo.filter((id) => id !== input.bathroomId),
          };
        }),
      removeRating: (rating: Rating) =>
        patch((s) => ({
          ratings: s.ratings.filter((r) => r.id !== rating.id),
          comments: s.comments.filter((c) => c.ratingId !== rating.id),
          rankings: {
            ...s.rankings,
            [ME]: removeFrom(s.rankings[ME] ?? emptyRanking(), rating.bathroomId),
          },
        })),

      toggleFollow: (userId: string) =>
        patch((s) => ({ follows: { ...s.follows, [ME]: toggle(s.follows[ME] ?? [], userId) } })),
      toggleLike: (ratingId: string) =>
        patch((s) => ({ likes: { ...s.likes, [ratingId]: toggle(s.likes[ratingId] ?? [], ME) } })),
      addComment: (ratingId: string, text: string) =>
        patch((s) => ({
          comments: [...s.comments, { id: newId('c'), ratingId, userId: ME, text, createdAt: now() }],
        })),
      toggleWantToGo: (bathroomId: string) =>
        patch((s) => ({ wantToGo: toggle(s.wantToGo, bathroomId) })),

      saveGuide: (draft: GuideDraft, id?: string): string => {
        const guideId = id ?? newId('g');
        patch((s) => ({
          guides: id
            ? s.guides.map((g) => (g.id === id ? { ...g, ...draft } : g))
            : [{ ...draft, id: guideId, ownerId: ME, createdAt: now() }, ...s.guides],
        }));
        return guideId;
      },
      deleteGuide: (id: string) =>
        patch((s) => ({
          guides: s.guides.filter((g) => g.id !== id),
          savedGuideIds: s.savedGuideIds.filter((x) => x !== id),
        })),
      toggleGuideStop: (guideId: string, bathroomId: string) =>
        patch((s) => ({
          guides: s.guides.map((g) => {
            if (g.id !== guideId) return g;
            const has = g.stops.some((stop) => stop.bathroomId === bathroomId);
            const stops: GuideStop[] = has
              ? g.stops.filter((stop) => stop.bathroomId !== bathroomId)
              : [...g.stops, { bathroomId }];
            return { ...g, stops };
          }),
        })),
      toggleSavedGuide: (id: string) =>
        patch((s) => ({ savedGuideIds: toggle(s.savedGuideIds, id) })),

      /** Entitlement only. Billing itself lives in lib/billing.ts. */
      setPlus: (active: boolean) => patch(() => ({ plusSince: active ? now() : null })),
      addCode: (bathroomId: string, code: string) =>
        patch((s) => ({
          codes: [
            ...s.codes.filter((c) => !(c.bathroomId === bathroomId && c.submittedBy === ME)),
            {
              id: newId('k'),
              bathroomId,
              code,
              submittedBy: ME,
              createdAt: now(),
              votes: [{ userId: ME, worked: true, at: now() }],
            },
          ],
          bathrooms: s.bathrooms.map((b) =>
            b.id === bathroomId ? { ...b, access: 'code' as const } : b,
          ),
        })),
      voteCode: (codeId: string, worked: boolean) =>
        patch((s) => ({
          codes: s.codes.map((c) =>
            c.id === codeId
              ? {
                  ...c,
                  votes: [
                    ...c.votes.filter((v) => v.userId !== ME),
                    { userId: ME, worked, at: now() },
                  ],
                }
              : c,
          ),
        })),

      setManaged: (bathroomId: string, managed: boolean) =>
        patch((s) => ({
          managedIds: managed
            ? [...s.managedIds.filter((id) => id !== bathroomId), bathroomId]
            : s.managedIds.filter((id) => id !== bathroomId),
        })),
      setCodeOptOut: (bathroomId: string, codeOptOut: boolean) =>
        patch((s) => ({
          bathrooms: s.bathrooms.map((b) => (b.id === bathroomId ? { ...b, codeOptOut } : b)),
        })),
      /** One live promotion per bathroom: a new one replaces the old. */
      startPromotion: (input: NewPromotion) =>
        patch((s) => ({
          promotions: [
            {
              ...input,
              id: newId('p'),
              createdBy: ME,
              startsAt: now(),
              views: 0,
              directions: 0,
              offersShown: 0,
            },
            ...s.promotions.filter((p) => p.bathroomId !== input.bathroomId),
          ],
        })),
      endPromotion: (id: string) =>
        patch((s) => ({ promotions: s.promotions.filter((p) => p.id !== id) })),
      countPromotion: (id: string, event: 'views' | 'directions' | 'offersShown') =>
        patch((s) => ({
          promotions: s.promotions.map((p) => (p.id === id ? { ...p, [event]: p[event] + 1 } : p)),
        })),
    }),
    [patch],
  );

  return useMemo(
    () => ({ ...state, ...lookups, ...actions, ready, me: usersById.get(ME) as User }),
    [state, lookups, actions, ready, usersById],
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
