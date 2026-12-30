export type AccessType = 'public' | 'customers' | 'code';

export type PlaceType =
  | 'restaurant'
  | 'fastfood'
  | 'cafe'
  | 'dessert'
  | 'bar'
  | 'pub'
  | 'brewery'
  | 'club'
  | 'gas'
  | 'reststop'
  | 'convenience'
  | 'mall'
  | 'department'
  | 'grocery'
  | 'market'
  | 'pharmacy'
  | 'shop'
  | 'transit'
  | 'airport'
  | 'hotel'
  | 'campground'
  | 'museum'
  | 'cinema'
  | 'theater'
  | 'music'
  | 'stadium'
  | 'arcade'
  | 'casino'
  | 'attraction'
  | 'venue'
  | 'park'
  | 'beach'
  | 'gym'
  | 'sports'
  | 'spa'
  | 'public'
  | 'library'
  | 'community'
  | 'government'
  | 'hospital'
  | 'campus'
  | 'worship';

export interface Bathroom {
  id: string;
  /** Which bathroom within the venue, e.g. "Basement, quiet floor". */
  name: string;
  /** Host venue, e.g. "Grainger Engineering Library". */
  venue: string;
  placeType: PlaceType;
  /** Display area, e.g. "Champaign". Guides and filters group by this. */
  city: string;
  lat: number;
  lng: number;
  access: AccessType;
  /** How to get in, e.g. "Code on receipt". Never put the code itself here. */
  accessNote?: string;
  /** How to find it once inside. */
  directionsNote?: string;
  /** Listed on a map, but nobody has said there's a bathroom. Ranking it settles that. */
  unconfirmed?: boolean;
  /** When the place is open, as the map says it. See lib/hours.ts. */
  hours?: string;
  /** Known from the map before anyone has ranked it. Raters' tags are added to these. */
  amenities?: string[];
  /** The map says it doesn't have these. */
  lacks?: string[];
  /** How many people said yes and no when asked if it has something. */
  answers?: Record<string, [yes: number, no: number]>;
  /** The venue asked us not to share its door code. */
  codeOptOut?: boolean;
  createdBy: string;
  createdAt: string; // ISO 8601
}

/** How a visit went, 1 to 5 for each. */
export interface Taps {
  clean: number;
  supplies: number;
  smell: number;
  privacy: number;
}

/** One visit, as shown. */
export interface Rating {
  id: string;
  bathroomId: string;
  userId: string;
  /** The date where they were, like 2026-12-31. One visit a day to each place. */
  day: string;
  /** Missing on visits from before these were asked for. */
  taps?: Taps;
  /** What they gave it that day. What they make of the place overall is `scoreOf`. */
  score: number;
  /** Which time this was: 3 for their third visit there. */
  nth: number;
  amenities: string[];
  conditions: string[];
  caption?: string;
  photoUri?: string;
  /** People they went with. */
  withUserIds?: string[];
  /** Nobody else can see it. */
  onlyMe?: boolean;
  createdAt: string;
}

/** One place in someone's list. See lib/ranking.ts. */
export interface Ranked {
  /** The bathroom. */
  id: string;
  /** The average of their visits, newer ones counting more. */
  score: number;
  visits: number;
  lastDay: string;
  /** What the average is made of, so a visit can be added without having the rest. */
  total: number;
  weight: number;
  /** What they last said it has. */
  amenities: string[];
  /** Every visit there is, so nobody else sees this either. */
  onlyMe: boolean;
}

/** Someone's list, best first. */
export type Ranking = Ranked[];

/** What other people did with a visit. */
export interface Reactions {
  likes: number;
  liked: boolean;
  comments: number;
}

/** What everyone but me made of a bathroom. My own score is added on the phone. */
export interface Totals {
  /** How many ranked it, and what their scores add up to. */
  count: number;
  sum: number;
  /** How many of them ticked each amenity. */
  tags: Record<string, number>;
  /** People I follow who ranked it. */
  friends: { id: string; score: number }[];
}

/** The numbers shown beside a person. */
export interface PersonFacts {
  ranked: number;
  cities: number;
  followers: number;
  following: number;
  /** How many people I follow also follow them. */
  mutual: number;
  followsMe: boolean;
}

export interface Comment {
  id: string;
  ratingId: string;
  userId: string;
  text: string;
  createdAt: string;
}

export interface User {
  id: string;
  name: string;
  handle: string;
  city: string;
  bio?: string;
  avatarUri?: string;
  /** A name from theme/profile.ts. */
  color?: string;
  /** Bathrooms they show off first, at most MAX_FAVORITES. */
  favoriteIds?: string[];
  /** Only people they've let follow them see where they go. */
  private?: boolean;
}

export const MAX_FAVORITES = 3;

export interface GuideStop {
  bathroomId: string;
  note?: string;
}

export interface Guide {
  id: string;
  ownerId: string;
  title: string;
  /** Area the guide covers. Free text, so a neighborhood or road trip works too. */
  area: string;
  description?: string;
  stops: GuideStop[];
  createdAt: string;
}

export interface CodeVote {
  mine: boolean;
  worked: boolean;
  at: string;
}

export interface DoorCode {
  id: string;
  bathroomId: string;
  /** null when the server is holding it back because I don't have Plus. */
  code: string | null;
  /** I added it. Who added the others is never shown. */
  mine: boolean;
  createdAt: string;
  votes: CodeVote[];
}

export interface Promotion {
  id: string;
  bathroomId: string;
  headline: string;
  /** What the visitor gets, e.g. "Free coffee refill". */
  offer: string;
  createdBy: string;
  startsAt: string;
  endsAt: string;
  views: number;
  directions: number;
  offersShown: number;
}

export type ReportTarget = 'rating' | 'comment' | 'guide' | 'profile' | 'bathroom';
export type ReportReason = 'privacy' | 'harassment' | 'sexual' | 'hate' | 'spam' | 'wrong' | 'other';

/** One reported thing, as a moderator sees it. */
export interface OpenReport {
  type: ReportTarget;
  targetId: string;
  authorId: string | null;
  /** null if they've since left. */
  author: { name: string; handle: string } | null;
  /** What it said when it was reported. */
  copy: string;
  photoUri?: string;
  photoPath?: string;
  reasons: ReportReason[];
  notes: string[];
  count: number;
  firstAt: string;
}
