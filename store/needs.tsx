import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { LatLng } from '@/lib/geo';
import { knownNeeds, NO_NEEDS, openFor, readSaved, withAccount, type Need, type SavedNeeds } from '@/lib/needs';
import * as server from '@/lib/server';
import { useAppStore } from '@/store/AppStore';
import { useView } from '@/store/useView';

// My needs, and my answers about what bathrooms have. Kept out of the app's main state,
// and under a key of their own, so nothing that shares or shows other things can pick
// them up. Signing out, deleting the account or someone else signing in clears them off
// the phone.

const STORAGE_KEY = 'the-loo/needs/v1';

function useNeedsValue() {
  const { meId, signedIn, hasServer, ready, onRefresh, answerAmenity } = useAppStore();
  const [saved, setSaved] = useState<SavedNeeds | null>(null);
  const latest = useRef<SavedNeeds>(NO_NEEDS);
  /** The account we've heard back from, and whether the last try didn't work. */
  const [heardFrom, setHeardFrom] = useState('');
  const [failed, setFailed] = useState(false);
  const account = hasServer && signedIn ? meId : '';
  const who = useRef(account);
  who.current = account;

  const put = useCallback((next: SavedNeeds) => {
    latest.current = next;
    setSaved(next);
    const empty = next.needs.length === 0 && !next.unsent && Object.keys(next.answers).length === 0;
    (empty ? AsyncStorage.removeItem(STORAGE_KEY) : AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next))).catch(() => {});
  }, []);

  // Not until we know who's here: before that, everyone looks signed out.
  useEffect(() => {
    if (!ready) return;
    if (saved) {
      const mine = openFor(latest.current, meId);
      if (mine !== latest.current) put(mine);
      return;
    }
    let stale = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null)
      .then((raw) => !stale && put(openFor(readSaved(raw), meId)));
    return () => {
      stale = true;
    };
  }, [ready, meId, saved, put]);
  // Worked out here too, so the last person's never show for even one frame.
  const current = useMemo(() => (saved ? openFor(saved, meId) : NO_NEEDS), [saved, meId]);

  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** Sends the account whatever is on the phone by the time it's this one's turn. */
  const send = useCallback((): Promise<boolean> => {
    const to = who.current;
    const task = queue.current.then(async () => {
      const { needs, unsent, owner } = latest.current;
      if (!to || to !== who.current || owner !== to || !unsent) return true;
      try {
        await server.saveNeeds(to, needs);
      } catch {
        setFailed(true);
        return false;
      }
      setFailed(false);
      setHeardFrom(to);
      if (latest.current.owner === to && latest.current.needs === needs) put({ ...latest.current, unsent: false });
      return true;
    });
    queue.current = task;
    return task;
  }, [put]);

  const load = useCallback(async (): Promise<boolean> => {
    const from = who.current;
    if (!from) return true;
    if (latest.current.unsent) return send();
    const before = latest.current.needs;
    try {
      const needs = await server.loadNeeds(from);
      // Someone else by now, or I've changed them since.
      if (who.current !== from || latest.current.needs !== before) return true;
      setFailed(false);
      setHeardFrom(from);
      put(withAccount(openFor(latest.current, from), from, needs));
      return true;
    } catch {
      if (who.current === from) setFailed(true);
      return false;
    }
  }, [put, send]);

  const opened = saved != null;
  useEffect(() => {
    if (!account || !opened) return;
    setFailed(false);
    void load();
    return onRefresh(load);
  }, [account, opened, load, onRefresh]);

  const actions = useMemo(() => {
    const change = (needs: Need[]) => {
      put({ ...latest.current, owner: meId, needs, only: latest.current.only && needs.length > 0, unsent: hasServer && meId !== '' });
      void send();
    };
    return {
      toggleNeed: (id: Need) => {
        const { needs } = latest.current;
        change(knownNeeds(needs.includes(id) ? needs.filter((x) => x !== id) : [...needs, id]));
      },
      clearNeeds: () => change([]),
      /** Saves needs picked before signing in to the account. */
      keepNeeds: () => change([...latest.current.needs]),
      setOnlyMatches: (only: boolean) => put({ ...latest.current, only }),
      /** For the demo's reset: my answers too. */
      forgetNeeds: () => put(openFor(NO_NEEDS, meId)),
      retryNeeds: () => {
        setFailed(false);
        void load();
      },
      /** Finds out what I've said about a bathroom before, perhaps on another phone. */
      loadAnswers: async (bathroomId: string) => {
        const from = who.current;
        if (!from) return;
        const before = latest.current.answers[bathroomId];
        const mine = await server.myAnswers(bathroomId).catch(() => null);
        if (!mine || who.current !== from || latest.current.answers[bathroomId] !== before) return;
        put({ ...latest.current, answers: { ...latest.current.answers, [bathroomId]: mine } });
      },
      /** Says whether a bathroom has something. Giving the same answer again takes it back. */
      answer: async (bathroomId: string, id: Need, has: boolean) => {
        const before = latest.current.answers[bathroomId]?.[id] ?? null;
        const after = before === has ? null : has;
        const set = (value: boolean | null) => {
          const { [id]: _, ...rest } = latest.current.answers[bathroomId] ?? {};
          put({ ...latest.current, answers: { ...latest.current.answers, [bathroomId]: value == null ? rest : { ...rest, [id]: value } } });
        };
        set(after);
        const worked = await answerAmenity(bathroomId, id, before, after);
        // Unless I've signed out or answered again meanwhile.
        if (!worked && latest.current.answeredBy === meId && (latest.current.answers[bathroomId]?.[id] ?? null) === after) set(before);
      },
    };
  }, [meId, hasServer, put, send, load, answerAmenity]);

  const waiting = account !== '' && current.owner !== account && heardFrom !== account;
  return useMemo(
    () => ({
      needs: current.needs,
      onlyMatches: current.only && current.needs.length > 0,
      answersFor: (bathroomId: string) => current.answers[bathroomId] ?? {},
      /** loading and failed: the account hasn't said what it has. phone: changed here, and not sent yet. */
      needsStatus: waiting ? (failed ? ('failed' as const) : ('loading' as const)) : current.unsent && failed ? ('phone' as const) : ('saved' as const),
      /** Picked before signing in, and not in the account. */
      needsUnclaimed: account !== '' && !waiting && current.owner === '' && current.needs.length > 0,
      ...actions,
    }),
    [current, waiting, failed, account, actions],
  );
}

type NeedsValue = ReturnType<typeof useNeedsValue>;

const NeedsContext = createContext<NeedsValue | null>(null);

export function NeedsProvider({ children }: { children: ReactNode }) {
  return <NeedsContext.Provider value={useNeedsValue()}>{children}</NeedsContext.Provider>;
}

export function useNeeds(): NeedsValue {
  const value = useContext(NeedsContext);
  if (!value) throw new Error('useNeeds must be used inside NeedsProvider');
  return value;
}

/** Adds the closest bathrooms known to have things people need, which may be past the few hundred around a point. */
export function useKnownNear(origin: LatLng | null) {
  const { needs } = useNeeds();
  const lat = origin?.lat.toFixed(2);
  const lng = origin?.lng.toFixed(2);
  return useView(needs.length === 0 || lat == null || lng == null ? null : `known/${lat},${lng}`, () => server.knownNear({ lat: Number(lat), lng: Number(lng) }));
}
