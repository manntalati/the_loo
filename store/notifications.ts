import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { seedNotifications } from '@/data/mockNotifications';
import { canShow, demoNotifications, type Notification, type NotificationKind } from '@/lib/notifications';
import * as server from '@/lib/server';
import { useAppStore } from '@/store/AppStore';
import { useView, type View } from '@/store/useView';

// The number on the bell is shared by the tab bar, the Friends screen and the list, so
// it lives here rather than in any of them. The lines themselves are loaded by their screen.

/** Coming back to Friends sooner than this keeps the number it had. */
const FRESH_MS = 30_000;

interface Shared {
  /** Whose number this is. */
  owner: string;
  unread: number;
  at: number;
  /** The demo has no server to remember these. null until they're read from the phone. */
  demo: { seen: string[]; muted: NotificationKind[] } | null;
}

let shared: Shared = { owner: '', unread: 0, at: 0, demo: null };
const listeners = new Set<() => void>();
const share = (next: Partial<Shared>) => {
  shared = { ...shared, ...next };
  listeners.forEach((tell) => tell());
};
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
const useShared = () => useSyncExternalStore(subscribe, () => shared, () => shared);

// Only the latest answer counts, so a slow one from before never brings an old number back.
let asked = 0;
async function ask(owner: string, get: () => Promise<number>): Promise<void> {
  const turn = ++asked;
  try {
    const unread = await get();
    if (turn === asked) share({ owner, unread, at: Date.now() });
  } catch {
    // Not worth a message. The next refresh asks again.
  }
}

const DEMO_KEY = 'the-loo/demo/notifications';
const NEW_DEMO: NonNullable<Shared['demo']> = { seen: [], muted: [] };
function saveDemo(demo: NonNullable<Shared['demo']>) {
  share({ demo });
  AsyncStorage.setItem(DEMO_KEY, JSON.stringify(demo)).catch(() => {});
}
function readDemo() {
  AsyncStorage.getItem(DEMO_KEY)
    .then((raw) => (raw ? { ...NEW_DEMO, ...JSON.parse(raw) } : NEW_DEMO))
    .catch(() => NEW_DEMO)
    .then((demo) => shared.demo ?? share({ demo }));
}
export const resetDemoNotifications = () => saveDemo(NEW_DEMO);

function useDemo() {
  const { hasServer, rating, bathroom, guide, comments } = useAppStore();
  const { demo } = useShared();
  useEffect(() => {
    if (!hasServer && !demo) readDemo();
  }, [hasServer, demo]);
  const lines = useMemo(
    () => (hasServer || !demo ? [] : demoNotifications(seedNotifications(), { rating, bathroom, guide, comments }, demo.seen)),
    [hasServer, demo, rating, bathroom, guide, comments],
  );
  return { demo, lines };
}

/** How many are new. */
export function useUnread(): number {
  const { meId, hasServer } = useAppStore();
  const { owner, unread } = useShared();
  const { lines } = useDemo();
  if (!hasServer) return lines.filter((l) => !l.seen).length;
  return owner === meId ? unread : 0;
}

/**
 * Keeps the number up to date: when the app opens, comes back to the front or is pulled
 * to refresh. For the tab bar, which is always there.
 */
export function useKeepUnread() {
  const { meId, hasServer, onRefresh } = useAppStore();
  useEffect(() => {
    if (!hasServer || !meId) return;
    // Opening the app gives two reasons to ask at once.
    let asking: Promise<void> | null = null;
    const count = () => (asking ??= ask(meId, server.unreadNotifications).finally(() => void (asking = null)));
    void count();
    return onRefresh(() => count().then(() => true));
  }, [hasServer, meId, onRefresh]);
}

/** For a screen with the bell on it: asks again on coming back after a while. */
export function useUnreadOnFocus() {
  const { meId, hasServer } = useAppStore();
  useFocusEffect(
    useCallback(() => {
      if (hasServer && meId && shared.at && Date.now() - shared.at > FRESH_MS) void ask(meId, server.unreadNotifications);
    }, [hasServer, meId]),
  );
}

/** The list. Whatever is listed gets marked as seen, but stays marked new until I leave. */
export function useNotifications(): View & { lines: Notification[] } {
  const { meId, hasServer, user, reportedIds } = useAppStore();
  const loaded = useRef(new Map<string, Notification>());
  const view = useView('notifications', async (after) => {
    const { page, lines } = await server.notificationsPage(after);
    for (const line of lines) loaded.current.set(line.id, line);
    return page;
  });
  const { page } = view;

  const { demo, lines: demoLines } = useDemo();
  const [seenBefore, setSeenBefore] = useState(demo?.seen);
  if (demo && !seenBefore) setSeenBefore(demo.seen);

  const known = hasServer
    ? (page?.ids ?? []).flatMap((id) => loaded.current.get(id) ?? [])
    : demoLines.map((l) => (seenBefore?.includes(l.id) ? l : { ...l, seen: demo!.seen.includes(l.id) ? false : l.seen }));
  // Someone I've just blocked, or a comment I've just reported, goes straight away.
  const lines = known.filter((l) => canShow(l) && l.actors.some(user) && !(l.comment && reportedIds.includes(l.comment)));

  const told = useRef(new Set<string>());
  const fresh = known.filter((l) => !l.seen && !told.current.has(l.last)).map((l) => l.last);
  const key = fresh.join();
  useEffect(() => {
    if (!key) return;
    const ids = key.split(',');
    ids.forEach((id) => told.current.add(id));
    if (hasServer) void ask(meId, () => server.seeNotifications(ids));
    else if (shared.demo) saveDemo({ ...shared.demo, seen: [...new Set([...shared.demo.seen, ...ids])] });
  }, [key, hasServer, meId]);

  return { ...view, loading: hasServer ? view.loading : !demo, lines };
}

/** Which kinds are off, for settings. null while finding out. */
export function useMuted() {
  const { meId, hasServer } = useAppStore();
  const { demo } = useDemo();
  const [remote, setRemote] = useState<NotificationKind[] | null>(null);
  const [failed, setFailed] = useState<'load' | 'save' | null>(null);
  const load = useCallback(() => {
    if (!hasServer) return;
    setFailed(null);
    server.mutedNotifications().then(setRemote, () => setFailed('load'));
  }, [hasServer]);
  useEffect(load, [load]);

  const put = (list: NotificationKind[], kind: NotificationKind, off: boolean) => [...list.filter((k) => k !== kind), ...(off ? [kind] : [])];
  const setMuted = (kind: NotificationKind, off: boolean) => {
    if (!hasServer) {
      if (shared.demo) saveDemo({ ...shared.demo, muted: put(shared.demo.muted, kind, off) });
      return;
    }
    setFailed(null);
    setRemote((list) => list && put(list, kind, off));
    server.muteNotifications(meId, kind, off).catch(() => {
      setRemote((list) => list && put(list, kind, !off));
      setFailed('save');
    });
  };
  return { muted: hasServer ? remote : (demo?.muted ?? null), failed, retry: load, setMuted };
}
