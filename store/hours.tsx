import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';

import { seedHours } from '@/data/hours';
import { openFirst, parseHours, statusAt, type Clock, type OpenStatus, type Week } from '@/lib/hours';
import { lookUpHours } from '@/lib/hoursLookup';
import { clockAt } from '@/lib/placeTime';
import * as server from '@/lib/server';
import type { HoursAnswer } from '@/lib/server';
import type { Bathroom } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useLocation } from '@/store/LocationContext';

// When places are open. Three sources, best first: what people here said, what came with
// a public toilet from the map, and what the map said when this phone asked about one
// place. Lists only ever show what's known already. Opening a bathroom's page asks.

const KEY = 'the-loo/hours/v1';
const DAY_MS = 86_400_000;
/** How long before asking again. */
const ANSWERS_FRESH_MS = 10 * 60_000;
/** The app refreshes as it opens, right after the first screen has asked. */
const JUST_ASKED_MS = 5000;
const MAP_FRESH_MS = { known: 30 * DAY_MS, nothing: 7 * DAY_MS };
/** Rows appear a few at a time. Waiting this long makes them one call. */
const GATHER_MS = 40;
/** After the map doesn't answer, leave it alone for a bit. */
const MAP_REST_MS = 60_000;
const MAX_ASK = 500;
const MAX_KEPT = 200;
/** Closest places worth knowing about before they scroll into view. */
const AHEAD = 200;

interface MapAnswer {
  hours: string | null;
  at: number;
}

interface Kept {
  meId: string;
  /** null once we've asked and there's nothing. */
  answers: Record<string, HoursAnswer | null>;
  /** What the map said, for places looked up one at a time. */
  found: Record<string, MapAnswer>;
}

export interface KnownHours {
  /** null when the text says something we can't read. */
  week: Week | null;
  source: 'people' | 'map';
  /** For people's answers. */
  setAt?: string;
  mine?: boolean;
}

/** How asking is going, by `people/${id}` and `map/${id}`. Nothing means it's done, or not begun. */
type Progress = Record<string, 'asking' | 'failed'>;

const weeks = new Map<string, Week | null>();
function weekOf(hours: string): Week | null {
  let week = weeks.get(hours);
  if (week === undefined) weeks.set(hours, (week = parseHours(hours)));
  return week;
}

/** Someone has used it, so it's on the server and people can have said when it's open. */
const isUsed = (b: Bathroom) => b.createdAt !== '';

function useHoursValue() {
  const { ready, meId, hasServer, mapPlaces, saveAbout, onRefresh } = useAppStore();
  const { location } = useLocation();
  const empty = useCallback((): Kept => ({ meId, answers: hasServer ? {} : seedHours(), found: {} }), [meId, hasServer]);
  const [data, setData] = useState<Kept>(empty);
  const [loaded, setLoaded] = useState(false);
  const [progress, setProgress] = useState<Progress>({});
  const [now, setNow] = useState(() => new Date());
  const latest = useRef({ data, meId });
  latest.current = { data, meId };

  // The minute hand.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    tick();
    const app = RNAppState.addEventListener('change', (s) => (s === 'active' ? tick() : clearTimeout(timer)));
    return () => {
      clearTimeout(timer);
      app.remove();
    };
  }, []);

  // --- Kept on the phone ---

  // The places looked up show where someone has been looking, so they go when they do.
  useEffect(() => {
    if (!ready) return;
    let stale = false;
    setLoaded(false);
    setProgress({});
    setData((before) => (before.meId === meId ? before : empty()));
    AsyncStorage.getItem(KEY)
      .then((raw) => (raw ? (JSON.parse(raw) as Kept) : null))
      .catch(() => null)
      .then((saved) => {
        if (stale) return;
        if (saved?.meId === meId) {
          setData((before) => ({ meId, found: { ...saved.found, ...before.found }, answers: hasServer ? before.answers : { ...before.answers, ...saved.answers } }));
        }
        setLoaded(true);
      });
    return () => {
      stale = true;
    };
  }, [ready, meId, hasServer, empty]);

  useEffect(() => {
    if (!loaded || data.meId !== meId) return;
    const found = Object.fromEntries(Object.entries(data.found).sort(([, a], [, b]) => b.at - a.at).slice(0, MAX_KEPT));
    AsyncStorage.setItem(KEY, JSON.stringify({ meId, found, answers: hasServer ? {} : data.answers } satisfies Kept)).catch(() => {});
  }, [data, loaded, meId, hasServer]);

  // --- What people said ---

  const askedAt = useRef(new Map<string, number>());
  /** When I last changed each one, so an answer from before never undoes it. */
  const editedAt = useRef(new Map<string, number>());
  const waiting = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mark = useCallback((keys: string[], as: Progress[string] | undefined) => {
    setProgress((before) => {
      if (keys.every((key) => before[key] === as)) return before;
      const next = { ...before };
      for (const key of keys) {
        if (as) next[key] = as;
        else delete next[key];
      }
      return next;
    });
  }, []);

  const fetchAnswers = useCallback(async () => {
    timer.current = null;
    const ids = [...waiting.current].slice(0, MAX_ASK);
    ids.forEach((id) => waiting.current.delete(id));
    if (waiting.current.size) timer.current = setTimeout(fetchAnswers, GATHER_MS);
    if (!ids.length) return;
    const startedAt = Date.now();
    const who = latest.current.meId;
    ids.forEach((id) => askedAt.current.set(id, startedAt));
    try {
      const got = await server.hoursFor(ids);
      if (latest.current.meId !== who) return;
      const fresh = ids.filter((id) => (editedAt.current.get(id) ?? 0) < startedAt);
      setData((before) => ({ ...before, answers: { ...before.answers, ...Object.fromEntries(fresh.map((id) => [id, got[id] ?? null])) } }));
      mark(ids.map((id) => `people/${id}`), undefined);
    } catch {
      ids.forEach((id) => askedAt.current.delete(id));
      if (latest.current.meId === who) mark(ids.map((id) => `people/${id}`), 'failed');
    }
  }, [mark]);

  const ask = useCallback(
    (ids: string[], again = false) => {
      if (!hasServer || !ready) return;
      const stale = Date.now() - ANSWERS_FRESH_MS;
      for (const id of ids) if (again || (askedAt.current.get(id) ?? 0) < stale) waiting.current.add(id);
      if (waiting.current.size && !timer.current) timer.current = setTimeout(fetchAnswers, GATHER_MS);
    },
    // A new `ask` for each person, so whatever is on screen asks again as them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasServer, ready, fetchAnswers, meId],
  );
  useEffect(() => () => askedAt.current.clear(), [meId]);

  useEffect(
    () =>
      onRefresh(async () => {
        const justNow = Date.now() - JUST_ASKED_MS;
        const older = [...askedAt.current].filter(([, at]) => at < justNow).sort(([, a], [, b]) => b - a);
        ask(older.slice(0, MAX_ASK).map(([id]) => id), true);
        // Not knowing the hours is never worth a warning.
        return true;
      }),
    [onRefresh, ask],
  );

  // --- What the map says ---

  const cameWithPlace = useMemo(() => new Map(mapPlaces.flatMap((p) => (p.hours ? [[p.id, p.hours] as const] : []))), [mapPlaces]);

  const onMap = useCallback((b: Bathroom): string | null => b.hours ?? cameWithPlace.get(b.id) ?? data.found[b.id]?.hours ?? null, [cameWithPlace, data.found]);

  const hoursOf = useCallback(
    (b: Bathroom): KnownHours | null => {
      const answer = data.answers[b.id];
      if (answer) return { week: weekOf(answer.hours), source: 'people', setAt: answer.setAt, mine: answer.mine };
      const hours = onMap(b);
      return hours ? { week: weekOf(hours), source: 'map' } : null;
    },
    [data.answers, onMap],
  );

  const mapFailedAt = useRef(0);
  const lookingUp = useRef(new Set<string>());
  const lookUp = useCallback(
    async (b: Bathroom, insist = false) => {
      const before = latest.current.data.found[b.id];
      if (before && Date.now() - before.at < (before.hours ? MAP_FRESH_MS.known : MAP_FRESH_MS.nothing)) return;
      if (lookingUp.current.has(b.id)) return;
      const key = `map/${b.id}`;
      if (!insist && Date.now() - mapFailedAt.current < MAP_REST_MS) return mark([key], 'failed');
      const who = latest.current.meId;
      lookingUp.current.add(b.id);
      mark([key], 'asking');
      try {
        const hours = await lookUpHours(b);
        if (latest.current.meId !== who) return;
        setData((d) => ({ ...d, found: { ...d.found, [b.id]: { hours, at: Date.now() } } }));
        mark([key], undefined);
      } catch {
        mapFailedAt.current = Date.now();
        if (latest.current.meId === who) mark([key], 'failed');
      } finally {
        lookingUp.current.delete(b.id);
      }
    },
    [mark],
  );

  // --- Answering ---

  const clockOf = useCallback((b: Bathroom): Clock | null => clockAt(b, now, location), [now, location]);
  /** null when we don't know. */
  const statusOf = useCallback(
    (b: Bathroom): OpenStatus | null => {
      const week = hoursOf(b)?.week;
      return week ? statusAt(week, clockOf(b)) : null;
    },
    [hoursOf, clockOf],
  );

  // --- Changing ---

  const change = useCallback(
    async (id: string, answer: HoursAnswer | null, save: () => Promise<unknown>) => {
      const before = latest.current.data.answers[id] ?? null;
      const show = (value: HoursAnswer | null) => {
        editedAt.current.set(id, Date.now());
        setData((d) => ({ ...d, answers: { ...d.answers, [id]: value } }));
      };
      const who = latest.current.meId;
      show(answer);
      const saved = await saveAbout(id, save);
      if (latest.current.meId !== who) return;
      if (!saved) show(before);
      // Settles what time it was set, or what shows now that one is gone.
      ask([id], true);
    },
    [saveAbout, ask],
  );
  const saveHours = useCallback(
    (id: string, hours: string) => change(id, { hours, setAt: new Date().toISOString(), mine: true }, () => server.setHours(id, hours)),
    [change],
  );
  const removeHours = useCallback((id: string) => change(id, null, () => server.removeHours(id)), [change]);
  const resetHours = useCallback(() => setData(empty()), [empty]);

  return useMemo(
    () => ({ data, progress, now, ask, lookUp, hoursOf, clockOf, statusOf, saveHours, removeHours, resetHours }),
    [data, progress, now, ask, lookUp, hoursOf, clockOf, statusOf, saveHours, removeHours, resetHours],
  );
}

type HoursValue = ReturnType<typeof useHoursValue>;
const HoursContext = createContext<HoursValue | null>(null);

export function HoursProvider({ children }: { children: ReactNode }) {
  return <HoursContext.Provider value={useHoursValue()}>{children}</HoursContext.Provider>;
}

export function useHours(): HoursValue {
  const value = useContext(HoursContext);
  if (!value) throw new Error('useHours must be used inside HoursProvider');
  return value;
}

/** For a row in a list. Never asks the map, only what people here said. */
export function useOpenStatus(b: Bathroom): OpenStatus | null {
  const { ask, statusOf } = useHours();
  const { id } = b;
  const used = isUsed(b);
  useEffect(() => {
    if (used) ask([id]);
  }, [used, id, ask]);
  return statusOf(b);
}

/** For a bathroom's own page: finds out if it can. */
export function usePlaceHours(b: Bathroom) {
  const { data, progress, ask, lookUp, hoursOf, clockOf, statusOf, now } = useHours();
  const { hasServer, ready } = useAppStore();
  const { id } = b;
  useEffect(() => ask([id]), [id, ask]);

  const known = hoursOf(b);
  // Once people have had their say, or we can't find out whether they did.
  const [people, map] = [progress[`people/${id}`], progress[`map/${id}`]];
  const heard = !hasServer || data.answers[id] !== undefined || people === 'failed';
  const look = ready && heard && !known;
  const place = useRef(b);
  place.current = b;
  useEffect(() => {
    if (look) void lookUp(place.current);
  }, [look, id, lookUp]);

  const clock = clockOf(b);
  const away = clock != null && (clock.minutes !== now.getHours() * 60 + now.getMinutes() || clock.weekday !== (now.getDay() + 6) % 7);
  return {
    known,
    clock,
    /** It's a different time there. */
    away,
    status: statusOf(b),
    checking: !known && (!heard || map === 'asking' || (!map && !data.found[id])),
    /** Something didn't answer, so there may be hours we don't know about. */
    failed: !known && (people === 'failed' || map === 'failed'),
    retry: () => {
      ask([id], true);
      void lookUp(b, true);
    },
  };
}

/** The list around someone, with what's known to be closed left out when they ask for that. */
export function useOpenNow<T extends { bathroom: Bathroom; distanceM: number }>(items: T[], on: boolean): { items: T[]; open: number } {
  const { ask, statusOf } = useHours();
  useEffect(() => {
    const used = items.filter(({ bathroom }) => isUsed(bathroom)).sort((a, b) => a.distanceM - b.distanceM);
    ask(used.slice(0, AHEAD).map(({ bathroom }) => bathroom.id));
  }, [items, ask]);
  return useMemo(() => (on ? openFirst(items, ({ bathroom }) => statusOf(bathroom)) : { items, open: 0 }), [items, on, statusOf]);
}
