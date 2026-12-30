import { ME } from '@/data/mock';
import type { NotificationSeed } from '@/lib/notifications';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** What the demo's people did, to match what mock.ts shows when you open them. Newest first. */
export const seedNotifications = (): NotificationSeed[] => [
  { id: 'n-sam', kind: 'follow', at: daysAgo(0.3), actors: ['u-sam'], seen: false },
  { id: 'n-tag', kind: 'tag', at: daysAgo(2), actors: ['u-alex'], seen: false, visit: 'r-b-secondcup-u-alex' },
  { id: 'n-comment', kind: 'comment', at: daysAgo(2.5), actors: ['u-priya'], seen: false, visit: `r-b-krannert-${ME}`, comment: 'c-4' },
  { id: 'n-likes', kind: 'like', at: daysAgo(2.8), actors: ['u-jordan', 'u-priya'], seen: true, visit: `r-b-krannert-${ME}` },
  { id: 'n-priya', kind: 'follow', at: daysAgo(26), actors: ['u-priya'], seen: true },
  { id: 'n-alex', kind: 'follow', at: daysAgo(31), actors: ['u-alex'], seen: true },
];
