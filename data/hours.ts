import type { HoursAnswer } from '@/lib/server';

// Demo opening hours, like the rest of data/mock.ts. Only for the made-up venues.
const HOURS: [id: string, hours: string, days: number][] = [
  ['b-prairie', '24/7', 12],
  ['b-secondcup', 'Mo-Fr 07:00-22:00; Sa-Su 08:00-15:00', 5],
  ['b-kernel', 'Mo-Fr 07:00-18:00; Sa-Su 08:00-17:00', 20],
  ['b-juniper', '24/7', 40],
  ['b-lakeline', 'Mo-Su 05:00-24:00', 9],
  ['b-corner', 'Mo-Fr 06:30-19:00; Sa-Su off', 3],
  ['b-fogline', 'Mo-Su 07:00-17:00', 31],
];

export const seedHours = (): Record<string, HoursAnswer> =>
  Object.fromEntries(HOURS.map(([id, hours, days]) => [id, { hours, setAt: new Date(Date.now() - days * 86_400_000).toISOString(), mine: false }]));
