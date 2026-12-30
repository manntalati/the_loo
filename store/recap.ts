import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

import { ME } from '@/data/mock';
import { pastVisits } from '@/data/recapMock';
import { dayOf, recapOf, streakOf, type MyRecap, type RecapVisit, type Streak } from '@/lib/recap';
import { myStreak, recap } from '@/lib/recapServer';
import { emptyServerState, type Page } from '@/lib/server';
import { useAppStore } from '@/store/AppStore';
import type { View } from '@/store/useView';

// My year and my weeks in a row. The server works them out; the demo does it here.

/** For asking through the store without adding anything to it. */
const NOTHING: Page = {
  ids: [], next: null, guideIds: [], areas: [], match: null, total: 0,
  found: { ...emptyServerState(), codesFor: [], missing: [] },
};

/** One answer rather than a list, but it loads and fails like any other view. */
export interface Answer<T> extends View {
  data: T | null;
}

/** There are no more pages to come. */
const WHOLE = { page: null, loadingMore: false };

/** Asks when the screen comes up, when it's refreshed, and again if I've changed something. null asks nothing. */
function useAnswer<T>(key: string | null, ask: () => Promise<T>): Answer<T> {
  const { loadPage, savedSince, onRefresh, meId } = useAppStore();
  const id = key && `${meId}/${key}`;
  const [got, setGot] = useState<{ id: string; at: number; data: T } | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const latest = useRef({ id, ask, got });
  latest.current = { id, ask, got };

  const run = useCallback(async () => {
    const wanted = latest.current.id;
    const at = Date.now();
    let data: T | undefined;
    try {
      // Goes through the store so it waits for a visit that's still being saved.
      const page = await loadPage(async () => {
        data = await latest.current.ask();
        return NOTHING;
      });
      if (page && wanted && latest.current.id === wanted) {
        setGot({ id: wanted, at, data: data as T });
        setFailedId(null);
      }
      return true;
    } catch {
      if (latest.current.id === wanted) setFailedId(wanted);
      return false;
    }
  }, [loadPage]);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      const before = latest.current.got;
      if (before?.id !== id || savedSince(before.at)) void run();
      return onRefresh(run);
    }, [id, run, savedSince, onRefresh]),
  );

  const data = got?.id === id ? got!.data : null;
  const failed = id != null && failedId === id;
  return {
    ...WHOLE,
    data,
    loading: id != null && data == null && !failed,
    failed,
    retry: useCallback(() => {
      setFailedId(null);
      void run();
    }, [run]),
  };
}

const done = <T,>(data: T): Answer<T> => ({ ...WHOLE, data, loading: false, failed: false, retry: () => {} });

/** The demo's visits: what I've ranked, and earlier ones to places still on my list. */
function useDemoVisits(): RecapVisit[] | null {
  const { hasServer, meId, ratings, scoreOf } = useAppStore();
  return useMemo(() => {
    if (hasServer) return null;
    const mine = ratings
      .filter((r) => r.userId === meId)
      .map((r) => ({
        id: r.id,
        bathroomId: r.bathroomId,
        day: dayOf(new Date(r.createdAt)),
        createdAt: r.createdAt,
        score: r.score ?? scoreOf(meId, r.bathroomId) ?? 0,
      }));
    const listed = new Set(mine.map((v) => v.bathroomId));
    const taken = new Set(mine.map((v) => `${v.bathroomId}/${v.day}`));
    const past = meId === ME ? pastVisits(dayOf) : [];
    return [...mine, ...past.filter((v) => listed.has(v.bathroomId) && !taken.has(`${v.bathroomId}/${v.day}`))];
  }, [hasServer, meId, ratings, scoreOf]);
}

/** My weeks in a row, and the years I can look back on. */
export function useStreak(): Answer<Streak> {
  const visits = useDemoVisits();
  const today = dayOf(new Date());
  const view = useAnswer(visits ? null : `streak/${today}`, () => myStreak(today));
  const demo = useMemo(() => visits && done(streakOf(visits.map((v) => v.day), today)), [visits, today]);
  return demo ?? view;
}

export function useRecap(year: number | null): Answer<MyRecap> {
  const { bathroom, statsFor } = useAppStore();
  const visits = useDemoVisits();
  const view = useAnswer(visits || year == null ? null : `recap/${year}`, () => recap(year!));
  const demo = useMemo(() => {
    if (!visits || year == null) return null;
    return done(
      recapOf(
        year,
        visits,
        (id) => {
          const b = bathroom(id);
          return b && { venue: b.venue, city: b.city, type: b.placeType };
        },
        (id) => {
          // Everyone's score counts mine, so take it back out.
          const { avgScore, ratingCount, myScore } = statsFor(id);
          const me = myScore == null ? 0 : 1;
          return { count: ratingCount - me, sum: (avgScore ?? 0) * ratingCount - (myScore ?? 0) };
        },
      ),
    );
  }, [visits, year, bathroom, statsFor]);
  return demo ?? view;
}
