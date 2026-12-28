import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { joinPages } from '@/lib/cache';
import type { Cursor, Page } from '@/lib/server';
import { useAppStore } from '@/store/AppStore';

/** Coming back to a screen sooner than this shows what it had, unless I've changed something. */
const FRESH_MS = 30_000;

type Shown = Omit<Page, 'found'> & { key: string; at: number };

export interface View {
  /** null until the first page arrives, and always in the demo. */
  page: Omit<Page, 'found'> | null;
  /** Waiting for the first page. */
  loading: boolean;
  /** The last try didn't work. */
  failed: boolean;
  loadingMore: boolean;
  /** Gets the next page. Missing when there isn't one. */
  more?: () => void;
  retry: () => void;
}

/**
 * Loads what one screen shows while it's on screen, and again when it's come back to or
 * refreshed. What it finds goes in the store, and `page.ids` says which of it to list.
 * A new `key` starts over. null loads nothing.
 */
export function useView(key: string | null, get: (after: Cursor | null) => Promise<Page>): View {
  const { loadPage, savedSince, onRefresh, hasServer, meId } = useAppStore();
  // Someone else would see different things.
  const id = hasServer && key != null ? `${meId}/${key}` : null;
  const [shown, setShown] = useState<Shown | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const latest = useRef({ id, get, shown });
  latest.current = { id, get, shown };
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const run = useCallback(
    async (after: Cursor | null): Promise<boolean> => {
      const wanted = latest.current.id;
      const at = Date.now();
      const current = () => mounted.current && latest.current.id === wanted;
      try {
        const page = await loadPage(() => latest.current.get(after));
        if (!page || !wanted || !current()) return true;
        const { found: _, ...rest } = page;
        setFailedKey(null);
        setShown((before) => {
          if (before?.key !== wanted) return { ...rest, key: wanted, at };
          if (after) {
            // Refreshed while this was on its way: it no longer follows on.
            if (before.next !== after) return before;
            const known = new Set(before.ids);
            return { ...before, ids: [...before.ids, ...rest.ids.filter((x) => !known.has(x))], next: rest.next };
          }
          const joined = before.ids.length > rest.ids.length ? joinPages(rest.ids, before.ids) : null;
          return joined ? { ...rest, ids: joined, next: before.next, key: wanted, at } : { ...rest, key: wanted, at };
        });
        return true;
      } catch {
        if (current()) setFailedKey(wanted);
        return false;
      }
    },
    [loadPage],
  );

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      const before = latest.current.shown;
      if (before?.key !== id || savedSince(before.at) || Date.now() - before.at > FRESH_MS) void run(null);
      return onRefresh(() => run(null));
    }, [id, run, savedSince, onRefresh]),
  );

  const page = shown?.key === id ? shown : null;
  const next = page?.next;
  const more = useCallback(() => {
    if (!next) return;
    setLoadingMore(true);
    void run(next).finally(() => mounted.current && setLoadingMore(false));
  }, [next, run]);
  const failed = id != null && failedKey === id;
  return {
    page,
    loading: id != null && !page && !failed,
    failed,
    loadingMore,
    more: next && !loadingMore ? more : undefined,
    retry: useCallback(() => {
      setFailedKey(null);
      void run(null);
    }, [run]),
  };
}
