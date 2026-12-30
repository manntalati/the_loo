import { afterMySay, type PlaceStatus, type StatusKind } from './status.ts';

// Keeps the live status of whatever is on screen. Every row and banner says which places
// it's showing, and one call asks about all of them: at once for places we haven't asked
// about lately, then once a minute for as long as they stay on screen.

const POLL_MS = 60_000;
/** Lets a screen finish appearing, or a list keep scrolling, before asking. */
const SETTLE_MS = 300;
const PER_CALL = 200;
const NONE: PlaceStatus[] = [];

type Ask = (ids: string[]) => Promise<Record<string, PlaceStatus[]>>;

/** `awake` is false while the app is in the background, when nothing is asked. */
export function createStatusBoard(ask: Ask, awake: () => boolean = () => true) {
  let who: string | null = null;
  const known = new Map<string, PlaceStatus[]>();
  const wanted = new Map<string, number>();
  const askedAt = new Map<string, number>();
  /** Counts my taps at a place, so an answer from before one never undoes it. */
  const taps = new Map<string, number>();
  const saving = new Map<string, number>();
  const listeners = new Set<() => void>();
  let failed = false;
  let looking: ReturnType<typeof setTimeout> | undefined;
  let polling: ReturnType<typeof setTimeout> | undefined;
  let fading: ReturnType<typeof setTimeout> | undefined;

  const tell = () => {
    for (const listener of [...listeners]) listener();
  };
  /** Takes down whatever has run out, now and at the moment the next one does. */
  const fade = () => {
    clearTimeout(fading);
    const now = Date.now();
    let next = Infinity;
    for (const [id, list] of known) {
      const left = list.filter((s) => s.endsAt > now);
      if (left.length === 0) known.delete(id);
      else if (left.length < list.length) known.set(id, left);
      for (const s of left) next = Math.min(next, s.endsAt);
    }
    if (next < Infinity) {
      fading = setTimeout(() => {
        fade();
        tell();
      }, next - now);
    }
  };
  const put = (id: string, list: PlaceStatus[]) => void (list.length ? known.set(id, list) : known.delete(id));

  /** Asks about some places. Resolves to whether it worked. */
  const load = async (ids: string[]): Promise<boolean> => {
    if (ids.length === 0) return true;
    const [asker, now] = [who, Date.now()];
    const before = new Map(ids.map((id) => [id, taps.get(id)]));
    for (const id of ids) askedAt.set(id, now);
    try {
      const calls = [];
      for (let i = 0; i < ids.length; i += PER_CALL) calls.push(ask(ids.slice(i, i + PER_CALL)));
      const found = Object.assign({}, ...(await Promise.all(calls))) as Record<string, PlaceStatus[]>;
      if (who !== asker) return true;
      for (const id of ids) if (!saving.has(id) && taps.get(id) === before.get(id)) put(id, found[id] ?? NONE);
      failed = false;
    } catch {
      if (who !== asker) return true;
      for (const id of ids) askedAt.delete(id);
      failed = true;
    }
    fade();
    tell();
    return !failed;
  };

  const poll = () => {
    clearTimeout(polling);
    polling = undefined;
    if (wanted.size === 0) return;
    polling = setTimeout(() => {
      for (const id of askedAt.keys()) if (!wanted.has(id)) askedAt.delete(id);
      if (awake()) void load([...wanted.keys()]);
      poll();
    }, POLL_MS);
  };
  const look = () => {
    looking ??= setTimeout(() => {
      looking = undefined;
      const now = Date.now();
      void load([...wanted.keys()].filter((id) => now - (askedAt.get(id) ?? -Infinity) >= POLL_MS));
    }, SETTLE_MS);
  };

  let refreshing: Promise<boolean> | undefined;

  return {
    /** Whose phone it is. Someone else starts with nothing. */
    setPerson(id: string) {
      if (who === id) return;
      who = id;
      for (const map of [known, askedAt, taps, saving]) map.clear();
      failed = false;
      if (wanted.size) look();
      tell();
    },
    /** Keeps these up to date until the function it returns is called. */
    watch(ids: string[]): () => void {
      for (const id of ids) wanted.set(id, (wanted.get(id) ?? 0) + 1);
      if (ids.length) look();
      if (!polling) poll();
      return () => {
        for (const id of ids) {
          const left = (wanted.get(id) ?? 1) - 1;
          if (left) wanted.set(id, left);
          else wanted.delete(id);
        }
        if (wanted.size === 0) poll();
      };
    },
    /** Asks again now, for pull to refresh. However many ask together, it's one call. */
    refresh(): Promise<boolean> {
      refreshing ??= load([...wanted.keys()]).finally(() => (refreshing = undefined));
      return refreshing;
    },
    at: (id: string): PlaceStatus[] => known.get(id) ?? NONE,
    failed: () => failed,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Shows my say at once. `save` resolves to what the server shows after, or null if it wasn't saved. */
    async say(id: string, kind: StatusKind, still: boolean, save: () => Promise<PlaceStatus[] | null>): Promise<boolean> {
      const [asker, before] = [who, known.get(id) ?? NONE];
      const tap = (taps.get(id) ?? 0) + 1;
      taps.set(id, tap);
      saving.set(id, (saving.get(id) ?? 0) + 1);
      put(id, afterMySay(before, kind, still, Date.now()));
      fade();
      tell();
      const after = await save();
      if (who !== asker) return after != null;
      const left = (saving.get(id) ?? 1) - 1;
      if (left) saving.set(id, left);
      else saving.delete(id);
      // Tapped again since: that one's answer is the one to show.
      if (taps.get(id) === tap) {
        put(id, after ?? before);
        if (!after) {
          askedAt.delete(id);
          look();
        }
        fade();
        tell();
      }
      return after != null;
    },
  };
}

export type StatusBoard = ReturnType<typeof createStatusBoard>;
