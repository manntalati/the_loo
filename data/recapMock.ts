import type { RecapVisit } from '@/lib/recap';

// Earlier visits to the places I've ranked in the demo, so looking back has something to
// look at. Counted back from today, so there is always this year and last.

type Tuple = [bathroomId: string, daysAgo: number, clean: number, supplies: number, smell: number, privacy: number, onlyMe?: true];

const VISITS: Tuple[] = [
  ['b-arc', 26, 4, 4, 3, 2],
  ['b-union', 33, 3, 4, 3, 2],
  ['b-grainger', 40, 5, 5, 5, 4],
  ['b-union', 45, 3, 3, 3, 2],
  ['b-grainger', 54, 5, 5, 4, 5],
  ['b-krannert', 60, 5, 5, 5, 4],
  ['b-grainger', 75, 4, 5, 5, 4],
  ['b-union', 77, 3, 3, 2, 2],
  ['b-grainger', 82, 5, 4, 5, 4],
  ['b-washington', 88, 4, 4, 4, 4, true],
  ['b-grainger', 96, 4, 5, 4, 4],
  ['b-arc', 103, 3, 4, 3, 2],
  ['b-starbucks', 131, 2, 2, 3, 4],
  ['b-union', 160, 2, 3, 2, 2],
  ['b-washington', 187, 4, 4, 5, 3],
  ['b-grainger', 214, 3, 4, 4, 4],
  ['b-arc', 236, 3, 3, 2, 2],
  ['b-union', 251, 1, 2, 2, 2],
  ['b-krannert', 268, 4, 5, 4, 4],
  ['b-grainger', 293, 2, 3, 3, 4],
  ['b-starbucks', 317, 3, 3, 3, 4],
  ['b-union', 351, 2, 2, 2, 2],
  ['b-grainger', 384, 3, 3, 4, 4],
  ['b-krannert', 391, 5, 4, 4, 4],
  ['b-union', 399, 2, 3, 3, 2],
  ['b-grainger', 420, 3, 4, 3, 4],
  ['b-arc', 447, 2, 3, 2, 2],
  ['b-starbucks', 480, 2, 3, 2, 3],
  ['b-washington', 512, 4, 4, 4, 3],
  ['b-union', 560, 2, 2, 3, 2],
];

/** `dayOf` is passed in so this follows the same dates as everything else. */
export const pastVisits = (dayOf: (date: Date) => string): RecapVisit[] =>
  VISITS.map(([bathroomId, daysAgo, clean, supplies, smell, privacy, onlyMe]) => {
    const at = new Date(Date.now() - daysAgo * 86_400_000);
    const score = (clean + supplies + smell + privacy) / 2;
    return { id: `past-${bathroomId}-${daysAgo}`, bathroomId, day: dayOf(at), createdAt: at.toISOString(), clean, supplies, smell, privacy, score, onlyMe };
  });
