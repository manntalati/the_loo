import { localDay } from '../lib/days.ts';
import { rankingsFrom, visitScore } from '../lib/ranking.ts';
import type {
  Bathroom,
  Comment,
  DoorCode,
  Guide,
  Promotion,
  Ranking,
  Rating,
  Reactions,
  User,
} from '../lib/types.ts';
import type { StatusVote } from '../lib/status.ts';

// Demo data so every screen has something in it before there is a backend.
// People, ratings, promotions and door codes are all invented. Codes and
// promotions sit only on made-up venues, never on a real business.

export const ME = 'u-you';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

export const seedUsers = (): User[] => [
  { id: ME, name: 'You', handle: 'you', city: 'Champaign' },
  { id: 'u-alex', name: 'Alex Moreno', handle: 'alexm', city: 'Champaign', bio: 'Will walk four blocks for a good hand dryer.', color: 'sage', favoriteIds: ['b-krannert', 'b-prairie', 'b-union'] },
  { id: 'u-priya', name: 'Priya Raman', handle: 'priyar', city: 'Champaign', bio: 'Engineering campus correspondent.' },
  { id: 'u-jordan', name: 'Jordan Ellis', handle: 'jellis', city: 'Chicago', bio: 'Theaters, hotels, anywhere with marble.', color: 'lilac' },
  { id: 'u-sam', name: 'Sam Okafor', handle: 'samo', city: 'New York', bio: 'Two kids. I know every changing table in Midtown.' },
  { id: 'u-mei', name: 'Mei Tanaka', handle: 'meit', city: 'San Francisco', bio: 'Bidet or bust.', color: 'sky' },
  { id: 'u-theo', name: 'Theo Lindqvist', handle: 'theol', city: 'Chicago', private: true },
];

type BathroomSeed = Omit<Bathroom, 'createdAt' | 'createdBy'>;

const BATHROOMS: BathroomSeed[] = [
  // Champaign
  { id: 'b-grainger', venue: 'Grainger Engineering Library', name: 'Basement, quiet floor', placeType: 'library', city: 'Champaign', lat: 40.11247, lng: -88.2268, access: 'public', directionsNote: 'Down both flights, left past the group study rooms.' },
  { id: 'b-union', venue: 'Illini Union', name: '1st floor, north wing', placeType: 'campus', city: 'Champaign', lat: 40.10925, lng: -88.22717, access: 'public', directionsNote: 'Past the info desk, near the stairs down to the bowling alley.' },
  { id: 'b-eceb', venue: 'ECE Building', name: '2nd floor', placeType: 'campus', city: 'Champaign', lat: 40.11497, lng: -88.22808, access: 'public' },
  { id: 'b-krannert', venue: 'Krannert Center', name: 'Lobby level', placeType: 'venue', city: 'Champaign', lat: 40.10797, lng: -88.22405, access: 'public', directionsNote: 'Behind the ticket office, by the coat check.' },
  { id: 'b-starbucks', venue: 'Starbucks, Green St', name: 'Back hallway', placeType: 'cafe', city: 'Champaign', lat: 40.11015, lng: -88.23138, access: 'code', accessNote: 'Code is printed on your receipt.' },
  { id: 'b-target', venue: 'Target, Campustown', name: '1st floor, by the pharmacy', placeType: 'shop', city: 'Champaign', lat: 40.11017, lng: -88.23811, access: 'public' },
  { id: 'b-arc', venue: 'ARC', name: 'Main level locker rooms', placeType: 'campus', city: 'Champaign', lat: 40.10108, lng: -88.23612, access: 'customers', accessNote: 'i-card tap at the entrance.' },
  { id: 'b-foellinger', venue: 'Foellinger Auditorium', name: 'Ground floor', placeType: 'campus', city: 'Champaign', lat: 40.10585, lng: -88.22723, access: 'public', directionsNote: 'Side entrance, down the ramp.' },
  { id: 'b-prairie', venue: 'Prairie Pump & Go', name: 'Inside, past the coolers', placeType: 'gas', city: 'Champaign', lat: 40.11635, lng: -88.23405, access: 'public', directionsNote: 'Straight back from the front door.', lacks: ['gender-neutral'] },
  { id: 'b-secondcup', venue: 'Second Cup Diner', name: 'Down the back stairs', placeType: 'restaurant', city: 'Champaign', lat: 40.11302, lng: -88.23312, access: 'code', accessNote: 'Keypad on the door.', answers: { accessible: [0, 3], 'changing-table': [1, 0] } },
  { id: 'b-kernel', venue: 'Kernel Coffee', name: 'Single room by the bar', placeType: 'cafe', city: 'Champaign', lat: 40.10672, lng: -88.23188, access: 'code', accessNote: 'Keypad on the door.', answers: { 'period-products': [3, 0], accessible: [1, 1] } },
  // Chicago
  { id: 'b-culturalcenter', venue: 'Chicago Cultural Center', name: '1st floor, Randolph side', placeType: 'venue', city: 'Chicago', lat: 41.8838, lng: -87.6249, access: 'public' },
  { id: 'b-washington', venue: 'Harold Washington Library', name: '3rd floor', placeType: 'library', city: 'Chicago', lat: 41.8763, lng: -87.6282, access: 'public', directionsNote: 'Take the escalator, then right at the top.' },
  { id: 'b-unionstation', venue: 'Union Station', name: 'Off the Great Hall', placeType: 'transit', city: 'Chicago', lat: 41.8787, lng: -87.6403, access: 'public' },
  { id: 'b-juniper', venue: 'Juniper Hotel', name: 'Lobby, behind the bar', placeType: 'hotel', city: 'Chicago', lat: 41.8892, lng: -87.6291, access: 'public', directionsNote: 'Walk in like you have a reservation.' },
  { id: 'b-lakeline', venue: 'Lakeline Fuel', name: 'Side door', placeType: 'gas', city: 'Chicago', lat: 41.8712, lng: -87.6251, access: 'code', accessNote: 'Keypad on the outside door.' },
  // New York
  { id: 'b-bryant', venue: 'Bryant Park', name: '42nd St entrance', placeType: 'park', city: 'New York', lat: 40.7541, lng: -73.9831, access: 'public' },
  { id: 'b-nypl', venue: 'New York Public Library', name: 'Ground floor', placeType: 'library', city: 'New York', lat: 40.7532, lng: -73.9822, access: 'public' },
  { id: 'b-grandcentral', venue: 'Grand Central Terminal', name: 'Dining concourse', placeType: 'transit', city: 'New York', lat: 40.7527, lng: -73.9772, access: 'public' },
  { id: 'b-corner', venue: 'Corner Press Cafe', name: 'End of the hall', placeType: 'cafe', city: 'New York', lat: 40.7499, lng: -73.9876, access: 'code', accessNote: 'Keypad on the door.' },
  // San Francisco
  { id: 'b-ferry', venue: 'Ferry Building', name: 'North end, 1st floor', placeType: 'transit', city: 'San Francisco', lat: 37.7955, lng: -122.3937, access: 'public' },
  { id: 'b-sfmain', venue: 'SF Main Library', name: '5th floor', placeType: 'library', city: 'San Francisco', lat: 37.779, lng: -122.4158, access: 'public', directionsNote: 'Upper floors are quieter than the lobby.' },
  { id: 'b-fogline', venue: 'Fogline Coffee', name: 'Through the patio', placeType: 'cafe', city: 'San Francisco', lat: 37.7871, lng: -122.4021, access: 'code', accessNote: 'Keypad on the door.' },
];

export const seedBathrooms = (): Bathroom[] =>
  BATHROOMS.map((b, i) => ({ ...b, createdBy: 'u-alex', createdAt: daysAgo(240 - i) }));

type RatingSeed = [
  bathroomId: string,
  userId: string,
  daysAgo: number,
  /** Cleanliness, supplies, smell and privacy, 1 to 5 each. */
  taps: string,
  amenities: string[],
  conditions: string[],
  caption?: string,
  withUserIds?: string[],
  onlyMe?: boolean,
];

const RATINGS: RatingSeed[] = [
  ['b-prairie', 'u-alex', 0.1, '5553', ['paper-towels', 'changing-table', 'accessible', 'period-products'], ['spotless', 'stocked'], 'A gas station bathroom with fresh flowers. I bought a coffee out of respect.'],
  ['b-kernel', 'u-priya', 0.6, '5453', ['single-occupancy', 'gender-neutral', 'plush-tp'], ['smells-great', 'no-line'], 'Good soap. Suspiciously good soap.'],
  ['b-juniper', 'u-jordan', 1.2, '5555', ['plush-tp', 'single-occupancy', 'accessible'], ['spotless', 'smells-great'], 'Rolled cloth towels. Nobody asked if I was a guest.', ['u-theo']],
  ['b-secondcup', 'u-alex', 2, '3443', ['hand-dryer'], ['stocked'], 'Steep stairs, decent payoff.', [ME]],
  ['b-bryant', 'u-sam', 2.4, '5544', ['changing-table', 'accessible', 'paper-towels'], ['spotless', 'long-line'], 'There is an attendant and classical music. The line moves fast.'],
  ['b-krannert', ME, 3, '5454', ['plush-tp', 'accessible'], ['spotless'], 'Go at intermission minus five.'],
  ['b-fogline', 'u-mei', 3.5, '5555', ['bidet', 'single-occupancy', 'gender-neutral'], ['spotless'], 'Heated seat. Heated. Seat.'],
  ['b-culturalcenter', 'u-theo', 4, '5454', ['accessible', 'paper-towels'], ['no-line'], 'See the Tiffany dome after.'],
  ['b-eceb', 'u-priya', 5, '5555', ['gender-neutral', 'paper-towels'], ['spotless', 'no-line'], 'New building perks. Motion-sensor everything.'],
  ['b-union', 'u-alex', 6, '4443', ['accessible', 'hand-dryer', 'changing-table'], ['stocked'], 'Reliable but busy between classes.'],
  ['b-culturalcenter', 'u-jordan', 7, '5444', ['accessible', 'paper-towels'], ['stocked']],
  ['b-grainger', 'u-priya', 8, '5554', ['plush-tp', 'paper-towels'], ['spotless', 'stocked'], 'The hidden gem of engineering campus.'],
  ['b-washington', 'u-theo', 9, '3433', ['accessible', 'hand-dryer'], ['no-line']],
  ['b-washington', ME, 10, '4445', ['accessible', 'hand-dryer'], ['no-line', 'stocked'], 'Third floor is empty before noon.'],
  ['b-krannert', 'u-jordan', 12, '5554', ['plush-tp', 'single-occupancy', 'accessible'], ['spotless', 'smells-great'], 'Marble sinks. Applause outside, applause inside.'],
  ['b-lakeline', 'u-jordan', 13, '2221', [], ['messy', 'broken-lock'], 'Hold the door with your foot.'],
  ['b-nypl', 'u-sam', 14, '4445', ['accessible', 'changing-table'], ['stocked']],
  ['b-grainger', ME, 15, '5545', ['plush-tp', 'paper-towels', 'accessible'], ['spotless', 'no-line'], 'Silent, spotless, empty during lecture hours.'],
  ['b-target', 'u-priya', 16, '4343', ['changing-table', 'accessible', 'hand-dryer'], ['stocked'], 'Standard Target. You know exactly what you are getting.'],
  ['b-juniper', 'u-theo', 17, '5444', ['plush-tp', 'single-occupancy'], ['spotless']],
  ['b-arc', ME, 18, '4343', ['accessible', 'hand-dryer', 'gender-neutral'], ['stocked', 'no-line'], 'Post-workout essential.'],
  ['b-foellinger', 'u-alex', 19, '2122', [], ['long-line', 'out-of-tp'], 'Century-old building, century-old plumbing.'],
  ['b-union', ME, 20, '4332', ['accessible', 'hand-dryer'], ['long-line']],
  ['b-starbucks', ME, 21, '2222', ['single-occupancy'], ['messy', 'long-line'], 'Fine in a pinch if you already bought a drink.'],
  ['b-krannert', 'u-alex', 22, '5545', ['plush-tp', 'accessible'], ['spotless']],
  ['b-starbucks', 'u-alex', 23, '3323', ['single-occupancy'], ['out-of-tp']],
  ['b-corner', 'u-sam', 24, '4333', ['single-occupancy'], ['stocked']],
  ['b-sfmain', 'u-mei', 25, '4444', ['accessible', 'paper-towels'], ['no-line']],
  ['b-ferry', 'u-mei', 26, '3333', ['accessible', 'changing-table'], ['long-line']],
  ['b-krannert', 'u-priya', 27, '4444', ['plush-tp', 'accessible'], ['stocked']],
  ['b-union', 'u-priya', 28, '3333', ['accessible', 'hand-dryer'], ['long-line']],
  ['b-union', 'u-jordan', 29, '3343', ['accessible', 'hand-dryer'], ['long-line']],
  ['b-arc', 'u-jordan', 30, '3332', ['hand-dryer'], ['messy'], 'Depends on the hour. Avoid 5 to 7pm.'],
  ['b-washington', 'u-jordan', 31, '4444', ['accessible'], ['stocked']],
  ['b-unionstation', 'u-jordan', 32, '1212', ['accessible'], ['long-line', 'smelly']],
  ['b-unionstation', 'u-theo', 33, '2222', ['accessible'], ['long-line']],
  ['b-lakeline', 'u-theo', 34, '3332', [], ['stocked']],
  ['b-grandcentral', 'u-sam', 35, '2112', ['accessible'], ['long-line', 'smelly'], 'Only if you truly cannot make it to the library.'],
  // Earlier visits to some of the same places.
  ['b-prairie', 'u-alex', 41, '5443', ['paper-towels', 'changing-table'], ['stocked'], 'Better than the one at my apartment.'],
  ['b-prairie', 'u-alex', 190, '4343', ['paper-towels'], []],
  ['b-kernel', 'u-priya', 64, '4443', ['single-occupancy', 'gender-neutral'], ['no-line']],
  ['b-union', 'u-alex', 75, '3432', ['accessible', 'hand-dryer'], ['long-line'], 'Avoid passing period.'],
  ['b-grainger', ME, 118, '4454', ['plush-tp', 'accessible'], ['no-line'], 'Quiet, even during finals.'],
  ['b-grainger', ME, 296, '3435', ['plush-tp'], ['messy'], 'Someone had a rough night before the exam.'],
  ['b-union', ME, 160, '4443', ['accessible', 'hand-dryer'], ['stocked']],
  // Enough of mine for a look back at this year and last.
  ['b-arc', ME, 26, '4432', [], []],
  ['b-union', ME, 33, '3432', [], []],
  ['b-grainger', ME, 40, '5554', [], []],
  ['b-union', ME, 45, '3332', [], []],
  ['b-grainger', ME, 54, '5545', [], []],
  ['b-krannert', ME, 60, '5554', [], []],
  ['b-grainger', ME, 75, '4554', [], []],
  ['b-union', ME, 77, '3322', [], []],
  ['b-grainger', ME, 82, '5454', [], []],
  ['b-washington', ME, 88, '4444', [], [], undefined, undefined, true],
  ['b-grainger', ME, 96, '4544', [], []],
  ['b-arc', ME, 103, '3432', [], []],
  ['b-starbucks', ME, 131, '2234', [], []],
  ['b-washington', ME, 187, '4453', [], []],
  ['b-grainger', ME, 214, '3444', [], []],
  ['b-arc', ME, 236, '3322', [], []],
  ['b-union', ME, 251, '1222', [], []],
  ['b-krannert', ME, 268, '4544', [], []],
  ['b-starbucks', ME, 317, '3334', [], []],
  ['b-union', ME, 351, '2222', [], []],
  ['b-grainger', ME, 384, '3344', [], []],
  ['b-krannert', ME, 391, '5444', [], []],
  ['b-union', ME, 399, '2332', [], []],
  ['b-grainger', ME, 420, '3434', [], []],
  ['b-arc', ME, 447, '2322', [], []],
  ['b-starbucks', ME, 480, '2323', [], []],
  ['b-washington', ME, 512, '4443', [], []],
  ['b-union', ME, 560, '2232', [], []],
];

export const seedRatings = (): Rating[] =>
  RATINGS.map(([bathroomId, userId, days, taps, amenities, conditions, caption, withUserIds, onlyMe], i) => {
    const [clean, supplies, smell, privacy] = [...taps].map(Number);
    const visits = RATINGS.filter(([b, u]) => b === bathroomId && u === userId);
    const createdAt = daysAgo(days);
    return {
      // The newest one there keeps the plain id. The comments and likes below use it.
      id: RATINGS.findIndex(([b, u]) => b === bathroomId && u === userId) === i ? `r-${bathroomId}-${userId}` : `r-${bathroomId}-${userId}-${days}`,
      bathroomId,
      userId,
      day: localDay(new Date(createdAt)),
      taps: { clean, supplies, smell, privacy },
      score: visitScore({ clean, supplies, smell, privacy }),
      nth: visits.filter(([, , ago]) => ago >= days).length,
      amenities,
      conditions,
      caption,
      withUserIds,
      ...(onlyMe ? { onlyMe } : {}),
      createdAt,
    };
  });

export const seedRankings = (): Record<string, Ranking> => rankingsFrom(seedRatings());

export const seedFollows = (): Record<string, string[]> => ({
  [ME]: ['u-alex', 'u-priya', 'u-jordan'],
  'u-alex': [ME, 'u-priya'],
  'u-priya': [ME, 'u-alex', 'u-mei'],
  'u-jordan': ['u-theo', 'u-alex'],
  'u-sam': [ME, 'u-jordan'],
  'u-mei': ['u-priya', 'u-sam'],
  'u-theo': ['u-jordan'],
});

export const seedComments = (): Comment[] => [
  { id: 'c-1', ratingId: 'r-b-prairie-u-alex', userId: 'u-priya', text: 'Real flowers or fake flowers?', createdAt: daysAgo(0.08) },
  { id: 'c-2', ratingId: 'r-b-prairie-u-alex', userId: 'u-alex', text: 'Real. I checked.', createdAt: daysAgo(0.05) },
  { id: 'c-3', ratingId: 'r-b-juniper-u-jordan', userId: 'u-alex', text: 'Adding this to my Chicago list.', createdAt: daysAgo(1) },
  { id: 'c-4', ratingId: `r-b-krannert-${ME}`, userId: 'u-priya', text: 'Minus five is exactly right.', createdAt: daysAgo(2.5) },
];

const LIKES: Record<string, string[]> = {
  'r-b-prairie-u-alex': ['u-priya', 'u-jordan', 'u-mei'],
  'r-b-juniper-u-jordan': ['u-theo', 'u-alex'],
  'r-b-kernel-u-priya': ['u-alex'],
  [`r-b-krannert-${ME}`]: ['u-jordan', 'u-priya'],
};

export const seedReactions = (): Record<string, Reactions> => {
  const all: Record<string, Reactions> = {};
  const at = (id: string) => (all[id] ??= { likes: 0, liked: false, comments: 0 });
  for (const [id, people] of Object.entries(LIKES)) at(id).likes = people.length;
  for (const comment of seedComments()) at(comment.ratingId).comments += 1;
  return all;
};

export const seedGuides = (): Guide[] => [
  {
    id: 'g-campus', ownerId: 'u-priya', title: 'Between classes', area: 'Champaign',
    description: 'All within a ten minute walk of the quad, ordered by how likely you are to get in without waiting.',
    stops: [
      { bathroomId: 'b-eceb', note: 'North end of campus. Always empty after 4.' },
      { bathroomId: 'b-grainger', note: 'Two floors down, worth the stairs.' },
      { bathroomId: 'b-krannert' },
      { bathroomId: 'b-union', note: 'Backup only at noon.' },
    ],
    createdAt: daysAgo(5),
  },
  {
    id: 'g-loop', ownerId: 'u-jordan', title: 'The Loop, in comfort', area: 'Chicago',
    description: 'For visitors, matinee crowds, and anyone who just got off a train.',
    stops: [
      { bathroomId: 'b-juniper', note: 'Lobby is open to anyone. Act natural.' },
      { bathroomId: 'b-culturalcenter' },
      { bathroomId: 'b-washington', note: 'Third floor, not the first.' },
    ],
    createdAt: daysAgo(11),
  },
  {
    id: 'g-midtown', ownerId: 'u-sam', title: 'Midtown with a stroller', area: 'New York',
    description: 'Every stop has a changing table or enough room to manage without one.',
    stops: [{ bathroomId: 'b-bryant', note: 'Best public bathroom in the city.' }, { bathroomId: 'b-nypl' }],
    createdAt: daysAgo(13),
  },
  {
    id: 'g-sf', ownerId: 'u-mei', title: 'Downtown SF, no purchase needed', area: 'San Francisco',
    stops: [{ bathroomId: 'b-sfmain' }, { bathroomId: 'b-ferry', note: 'Skip it on market Saturdays.' }],
    createdAt: daysAgo(20),
  },
];

export const seedCodes = (): DoorCode[] => [
  { id: 'k-secondcup', bathroomId: 'b-secondcup', code: '2413', mine: false, createdAt: daysAgo(20), votes: [
    { mine: false, worked: true, at: daysAgo(6) }, { mine: false, worked: true, at: daysAgo(2) } ] },
  { id: 'k-kernel', bathroomId: 'b-kernel', code: '7070#', mine: false, createdAt: daysAgo(9), votes: [
    { mine: false, worked: true, at: daysAgo(0.6) } ] },
  { id: 'k-lakeline', bathroomId: 'b-lakeline', code: '1899', mine: false, createdAt: daysAgo(60), votes: [
    { mine: false, worked: true, at: daysAgo(34) }, { mine: false, worked: false, at: daysAgo(13) }, { mine: false, worked: false, at: daysAgo(10) } ] },
  { id: 'k-corner', bathroomId: 'b-corner', code: '5512', mine: false, createdAt: daysAgo(24), votes: [
    { mine: false, worked: true, at: daysAgo(4) } ] },
  { id: 'k-fogline', bathroomId: 'b-fogline', code: '0415', mine: false, createdAt: daysAgo(12), votes: [
    { mine: false, worked: true, at: daysAgo(3) } ] },
];

export const seedPromotions = (): Promotion[] => [
  { id: 'p-prairie', bathroomId: 'b-prairie', headline: 'Cleaned every hour, on the hour', offer: '$1 off any coffee', createdBy: 'u-business-demo',
    startsAt: daysAgo(4), endsAt: daysAgo(-26), views: 0, directions: 0, offersShown: 0 },
  { id: 'p-juniper', bathroomId: 'b-juniper', headline: 'Stop in, then stay for a drink', offer: 'Free snack at the lobby bar', createdBy: 'u-business-demo',
    startsAt: daysAgo(2), endsAt: daysAgo(-12), views: 0, directions: 0, offersShown: 0 },
];

const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;

/** What a few places are like right now. Only on made-up venues, like the codes. */
export const seedStatus = (): StatusVote[] => [
  { bathroomId: 'b-kernel', kind: 'line', userId: 'u-priya', still: true, at: minutesAgo(12) },
  { bathroomId: 'b-secondcup', kind: 'broken', userId: 'u-alex', still: true, at: minutesAgo(130) },
  { bathroomId: 'b-secondcup', kind: 'broken', userId: 'u-priya', still: true, at: minutesAgo(40) },
  { bathroomId: 'b-lakeline', kind: 'paper', userId: 'u-theo', still: true, at: minutesAgo(25) },
];
