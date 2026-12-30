import type { IoniconName } from '@/constants/tags';
import type { Bathroom, Comment, Guide, Rating } from './types';

export type NotificationKind = 'follow' | 'request' | 'accepted' | 'like' | 'comment' | 'tag' | 'guide';

/** One line on the notifications screen. Likes on one visit share a line. */
export interface Notification {
  /** Stays the same as more people join the line. */
  id: string;
  /** The newest thing on it, which is what gets marked as seen. */
  last: string;
  kind: NotificationKind;
  at: string;
  /** Who did it, latest first. At most two, however many `people` there are. */
  actors: string[];
  people: number;
  seen: boolean;
  /** For likes, comments and tags: the visit, and the venue it was to. */
  visit?: string;
  place?: string;
  comment?: string;
  text?: string;
  guide?: string;
  title?: string;
}

/** Everything someone can turn off, in the order settings lists it. */
export const NOTIFICATION_KINDS: { id: NotificationKind; label: string; detail: string; icon: IoniconName }[] = [
  { id: 'follow', label: 'New followers', detail: 'Someone follows you', icon: 'person-add' },
  { id: 'request', label: 'Follow requests', detail: 'Someone asks to follow you', icon: 'hand-right' },
  { id: 'accepted', label: 'Accepted requests', detail: 'Someone lets you follow them', icon: 'checkmark-circle' },
  { id: 'like', label: 'Likes', detail: 'Someone likes your visit', icon: 'heart' },
  { id: 'comment', label: 'Comments', detail: 'Someone comments on your visit', icon: 'chatbubble' },
  { id: 'tag', label: 'Tags', detail: 'Someone says they went with you', icon: 'people' },
  { id: 'guide', label: 'Saved guides', detail: 'Someone saves a guide you made', icon: 'bookmark' },
];

export const kindIcon = (kind: NotificationKind): IoniconName =>
  NOTIFICATION_KINDS.find((k) => k.id === kind)?.icon ?? 'notifications';

/** "Ben", "Ben and Cat", "Ben and 3 others". `names` are the ones we know, latest first. */
export function whoText(names: string[], people: number): string {
  const others = Math.max(people, names.length) - 1;
  if (others < 1) return names[0];
  if (others === 1) return `${names[0]} and ${names[1] ?? '1 other'}`;
  return `${names[0]} and ${others} others`;
}

/** The line in three parts, so names can stand out: "Ben", "liked your visit to", "Grainger". */
export function sentence(line: Notification, names: string[]): { who: string; did: string; what?: string } {
  const who = whoText(names, line.people);
  switch (line.kind) {
    case 'follow':
      return { who, did: 'started following you' };
    case 'request':
      return { who, did: 'asked to follow you' };
    case 'accepted':
      return { who, did: 'said yes to your follow request' };
    case 'like':
      return { who, did: 'liked your visit to', what: line.place };
    case 'comment':
      return { who, did: 'commented on your visit to', what: line.place };
    case 'tag':
      return { who, did: 'went with you to', what: line.place };
    case 'guide':
      return { who, did: 'saved your guide', what: line.title };
  }
}

/** Where tapping a line goes. */
export function opens(line: Notification) {
  if (line.visit) return `/activity/${line.visit}` as const;
  if (line.guide) return `/guide/${line.guide}` as const;
  if (line.kind === 'request') return '/requests' as const;
  return `/user/${line.actors[0]}` as const;
}

/** An app from before a kind was added can't say what it is, and one about something gone has nothing to open. */
export const canShow = (line: Notification): boolean => {
  if (!NOTIFICATION_KINDS.some((k) => k.id === line.kind)) return false;
  if (line.kind === 'guide') return line.guide != null;
  return line.visit != null || line.kind === 'follow' || line.kind === 'request' || line.kind === 'accepted';
};

/** What fits in a badge. */
export const badgeText = (count: number): string => (count > 99 ? '99+' : String(count));

/** An invented one. The place and words come from the demo data it's about. */
export type NotificationSeed = Pick<Notification, 'id' | 'kind' | 'at' | 'actors' | 'seen' | 'visit' | 'comment' | 'guide'>;

interface Known {
  rating: (id: string) => Rating | undefined;
  bathroom: (id: string) => Bathroom | undefined;
  guide: (id: string) => Guide | undefined;
  comments: Comment[];
}

/** The demo's own list. Leaves out anything about something I've since deleted. */
export function demoNotifications(seeds: NotificationSeed[], known: Known, seen: string[]): Notification[] {
  return seeds.flatMap((seed) => {
    const visit = seed.visit ? known.rating(seed.visit) : undefined;
    const place = visit && known.bathroom(visit.bathroomId);
    const comment = known.comments.find((c) => c.id === seed.comment);
    const guide = seed.guide ? known.guide(seed.guide) : undefined;
    if ((seed.visit && !place) || (seed.comment && !comment) || (seed.guide && !guide)) return [];
    return {
      ...seed,
      last: seed.id,
      people: seed.actors.length,
      seen: seed.seen || seen.includes(seed.id),
      place: place?.venue,
      text: comment?.text,
      title: guide?.title,
    };
  });
}
