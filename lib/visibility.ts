import type { Comment, Guide, Rating, Ranking, User } from './types';

interface Content {
  users: User[];
  ratings: Rating[];
  rankings: Record<string, Ranking>;
  follows: Record<string, string[]>;
  likes: Record<string, string[]>;
  comments: Comment[];
  guides: Guide[];
}

const without = (lists: Record<string, string[]>, hidden: Set<string>) =>
  Object.fromEntries(Object.entries(lists).map(([key, ids]) => [key, ids.filter((id) => !hidden.has(id))]));
const dropKeys = <T>(record: Record<string, T>, hidden: Set<string>) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => !hidden.has(key)));

/**
 * Takes out people I've blocked and posts I've reported, so they vanish the moment I
 * do it. The server separately keeps blocked people from loading each other at all.
 */
export function hideContent<T extends Content>(content: T, blockedIds: string[], reportedIds: string[]): T {
  if (!blockedIds.length && !reportedIds.length) return content;
  const people = new Set(blockedIds);
  const posts = new Set(reportedIds);
  return {
    ...content,
    users: content.users.filter((u) => !people.has(u.id)),
    ratings: content.ratings.filter((r) => !people.has(r.userId) && !posts.has(r.id)),
    rankings: dropKeys(content.rankings, people),
    follows: without(dropKeys(content.follows, people), people),
    likes: without(content.likes, people),
    comments: content.comments.filter((c) => !people.has(c.userId) && !posts.has(c.id)),
    guides: content.guides.filter((g) => !people.has(g.ownerId) && !posts.has(g.id)),
  };
}
