import type { IoniconName } from '@/constants/tags';
import type { LatLng } from '@/lib/geo';
import type { AccessType, Bucket, PlaceType } from '@/lib/types';

export const PLACE_TYPES: Record<PlaceType, { label: string; icon: IoniconName }> = {
  gas: { label: 'Gas station', icon: 'car-outline' },
  restaurant: { label: 'Restaurant', icon: 'restaurant-outline' },
  cafe: { label: 'Cafe', icon: 'cafe-outline' },
  shop: { label: 'Shop', icon: 'bag-outline' },
  library: { label: 'Library', icon: 'book-outline' },
  transit: { label: 'Transit', icon: 'train-outline' },
  park: { label: 'Park', icon: 'leaf-outline' },
  hotel: { label: 'Hotel', icon: 'bed-outline' },
  venue: { label: 'Venue', icon: 'ticket-outline' },
  public: { label: 'Public restroom', icon: 'male-female-outline' },
  campus: { label: 'Campus', icon: 'school-outline' },
};

export const PLACE_TYPE_IDS = Object.keys(PLACE_TYPES) as PlaceType[];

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

/** Areas you can jump to without being there. Anywhere else works by location or map. */
export const CITIES: Record<string, LatLng> = {
  Champaign: { lat: 40.1092, lng: -88.2272 },
  Chicago: { lat: 41.8806, lng: -87.6298 },
  'New York': { lat: 40.7527, lng: -73.9832 },
  'San Francisco': { lat: 37.7875, lng: -122.4045 },
};

export const CITY_NAMES = Object.keys(CITIES);
