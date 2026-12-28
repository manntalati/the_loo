import type { IoniconName } from '@/constants/tags';
import type { AccessType, Bucket, PlaceType } from '@/lib/types';

/**
 * Everywhere people find a bathroom, grouped for picking from. A new one also goes in
 * PlaceType, the database checks and scripts/places/build.py; places.test.ts compares them.
 */
export const PLACE_GROUPS: { title: string; types: PlaceType[] }[] = [
  { title: 'Food', types: ['restaurant', 'fastfood', 'cafe', 'dessert'] },
  { title: 'Drinks and nightlife', types: ['bar', 'pub', 'brewery', 'club'] },
  { title: 'On the road', types: ['gas', 'reststop', 'convenience'] },
  { title: 'Shopping', types: ['mall', 'department', 'grocery', 'market', 'pharmacy', 'shop'] },
  { title: 'Travel and stays', types: ['transit', 'airport', 'hotel', 'campground'] },
  { title: 'Arts and fun', types: ['museum', 'cinema', 'theater', 'music', 'stadium', 'arcade', 'casino', 'attraction', 'venue'] },
  { title: 'Outdoors and sport', types: ['park', 'beach', 'gym', 'sports', 'spa'] },
  { title: 'Public buildings', types: ['public', 'library', 'community', 'government', 'hospital', 'campus', 'worship'] },
];

export const PLACE_TYPES: Record<PlaceType, { label: string; icon: IoniconName }> = {
  restaurant: { label: 'Restaurant', icon: 'restaurant-outline' },
  fastfood: { label: 'Fast food', icon: 'fast-food-outline' },
  cafe: { label: 'Cafe', icon: 'cafe-outline' },
  dessert: { label: 'Bakery or sweets', icon: 'ice-cream-outline' },
  bar: { label: 'Bar', icon: 'wine-outline' },
  pub: { label: 'Pub', icon: 'beer-outline' },
  brewery: { label: 'Brewery or winery', icon: 'flask-outline' },
  club: { label: 'Nightclub', icon: 'musical-notes-outline' },
  gas: { label: 'Gas station', icon: 'car-outline' },
  reststop: { label: 'Rest stop', icon: 'trail-sign-outline' },
  convenience: { label: 'Convenience store', icon: 'basket-outline' },
  mall: { label: 'Mall', icon: 'bag-handle-outline' },
  department: { label: 'Department store', icon: 'shirt-outline' },
  grocery: { label: 'Grocery store', icon: 'cart-outline' },
  market: { label: 'Market', icon: 'nutrition-outline' },
  pharmacy: { label: 'Pharmacy', icon: 'medkit-outline' },
  shop: { label: 'Shop', icon: 'bag-outline' },
  transit: { label: 'Station', icon: 'train-outline' },
  airport: { label: 'Airport', icon: 'airplane-outline' },
  hotel: { label: 'Hotel', icon: 'bed-outline' },
  campground: { label: 'Campground', icon: 'bonfire-outline' },
  museum: { label: 'Museum', icon: 'easel-outline' },
  cinema: { label: 'Movie theater', icon: 'film-outline' },
  theater: { label: 'Theater', icon: 'happy-outline' },
  music: { label: 'Live music', icon: 'mic-outline' },
  stadium: { label: 'Stadium', icon: 'trophy-outline' },
  arcade: { label: 'Games or bowling', icon: 'game-controller-outline' },
  casino: { label: 'Casino', icon: 'dice-outline' },
  attraction: { label: 'Attraction', icon: 'camera-outline' },
  venue: { label: 'Event venue', icon: 'ticket-outline' },
  park: { label: 'Park', icon: 'leaf-outline' },
  beach: { label: 'Beach', icon: 'umbrella-outline' },
  gym: { label: 'Gym', icon: 'barbell-outline' },
  sports: { label: 'Sports center', icon: 'tennisball-outline' },
  spa: { label: 'Spa or bathhouse', icon: 'water-outline' },
  public: { label: 'Public restroom', icon: 'male-female-outline' },
  library: { label: 'Library', icon: 'book-outline' },
  community: { label: 'Community center', icon: 'people-outline' },
  government: { label: 'Town hall or court', icon: 'business-outline' },
  hospital: { label: 'Hospital', icon: 'medical-outline' },
  campus: { label: 'Campus', icon: 'school-outline' },
  worship: { label: 'Place of worship', icon: 'home-outline' },
};

export const PLACE_TYPE_IDS = PLACE_GROUPS.flatMap((group) => group.types);

/** Shown as filters without opening the full list. */
export const COMMON_TYPES: PlaceType[] = ['bar', 'restaurant', 'cafe', 'gas', 'fastfood', 'hotel', 'mall', 'transit'];

export const ACCESS: Record<AccessType, { label: string; icon: IoniconName }> = {
  public: { label: 'Open to anyone', icon: 'lock-open-outline' },
  customers: { label: 'Customers only', icon: 'storefront-outline' },
  code: { label: 'Door code', icon: 'keypad-outline' },
};

export const BUCKET_LABEL: Record<Bucket, string> = {
  liked: 'I liked it',
  fine: 'It was fine',
  disliked: "I didn't like it",
};
