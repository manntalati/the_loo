import type { Guide, Ranking, Rating, User } from './types';

export interface Privacy {
  /** What the "Only me" switch starts as for a new visit. */
  onlyMe: boolean;
  /** People I've asked to follow, who haven't answered. */
  requested: string[];
  /** People waiting for my answer. */
  waiting: string[];
  /** Places I added by hand. Nobody else is told who did. */
  added: string[];
}

export const NO_PRIVACY: Privacy = { onlyMe: false, requested: [], waiting: [], added: [] };

/** A private profile I don't follow. I get their name and photo, and that's all. */
export const isLocked = (user: User | undefined, meId: string, following: string[]): boolean =>
  !!user?.private && user.id !== meId && !following.includes(user.id);

interface Content {
  users: User[];
  ratings: Rating[];
  rankings: Record<string, Ranking>;
  follows: Record<string, string[]>;
  guides: Guide[];
}

/**
 * Takes out what locked people have done. The server never sends it, but this phone may
 * still have it from before I stopped following them. The demo has everyone's.
 */
export function hideLocked<T extends Content>(content: T, meId: string): T {
  const mine = content.follows[meId] ?? [];
  const locked = new Set(content.users.filter((u) => isLocked(u, meId, mine)).map((u) => u.id));
  if (!locked.size) return content;
  const open = <V>(record: Record<string, V>) => Object.fromEntries(Object.entries(record).filter(([id]) => !locked.has(id)));
  return {
    ...content,
    users: content.users.map((u) =>
      locked.has(u.id) ? { id: u.id, name: u.name, handle: u.handle, city: '', avatarUri: u.avatarUri, color: u.color, private: true } : u,
    ),
    ratings: content.ratings
      .filter((r) => !locked.has(r.userId))
      .map((r) => (r.withUserIds?.some((id) => locked.has(id)) ? { ...r, withUserIds: r.withUserIds.filter((id) => !locked.has(id)) } : r)),
    rankings: open(content.rankings),
    // They still show up as following me, but not as following anyone else.
    follows: Object.fromEntries(
      Object.entries(content.follows)
        .map(([id, them]): [string, string[]] => [id, id === meId ? them : them.filter((x) => (locked.has(id) ? x === meId : !locked.has(x)))])
        .filter(([, them]) => them.length),
    ),
    guides: content.guides.filter((g) => !locked.has(g.ownerId)),
  };
}

/**
 * Who I may say I went with: people who follow me back, since they chose to know me, and
 * not private profiles, since everyone who sees my visit would see their name.
 */
export const canName = (user: User, followsMe: boolean | undefined): boolean => !!followsMe && !user.private;

const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;

/**
 * How long ago a visit was, in days and never closer: "today", "yesterday", "3d ago". The
 * server only keeps the day, as midnight UTC on the date it was where they were.
 */
export function dayAgo(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const days = day(now) - (at.getTime() % 86_400_000 === 0 ? at.getTime() / 86_400_000 : day(at));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days}d ago`;
  if (days < 63) return `${Math.floor(days / 7)}w ago`;
  return at.toLocaleDateString(undefined, at.getTime() % 86_400_000 === 0 ? { timeZone: 'UTC' } : undefined);
}
