import type { Bathroom } from '@/lib/types';

// Invented places between Champaign and Chicago, so the demo has a road trip to show.
// There's a long empty stretch in the middle on purpose.

type Seed = Pick<Bathroom, 'id' | 'venue' | 'name' | 'placeType' | 'city' | 'lat' | 'lng' | 'access'> & Partial<Bathroom>;

const PLACES: Seed[] = [
  { id: 'b-road-meadow', venue: 'Meadowlark Rest Area', name: 'Main building', placeType: 'reststop', city: 'Rantoul', lat: 40.3135, lng: -88.1835, access: 'public' },
  { id: 'b-road-corncrib', venue: 'Corncrib Fuel', name: 'Exit 250', placeType: 'gas', city: 'Rantoul', lat: 40.3187, lng: -88.1702, access: 'customers', unconfirmed: true },
  { id: 'b-road-paxton', venue: 'Two Silos Diner', name: 'By the pie case', placeType: 'restaurant', city: 'Paxton', lat: 40.4598, lng: -88.1064, access: 'customers' },
  { id: 'b-road-lantern', venue: 'Lantern Gas & Snacks', name: 'Route 9', placeType: 'gas', city: 'Paxton', lat: 40.4615, lng: -88.1204, access: 'customers', unconfirmed: true },
  { id: 'b-road-kankakee', venue: 'River Bend Travel Plaza', name: 'Past the showers', placeType: 'reststop', city: 'Kankakee', lat: 41.1548, lng: -87.8693, access: 'public' },
  { id: 'b-road-patty', venue: 'Patty Wagon', name: 'Schuyler Ave', placeType: 'fastfood', city: 'Kankakee', lat: 41.1619, lng: -87.8534, access: 'customers', unconfirmed: true },
  { id: 'b-road-monee', venue: 'Prairie Oak Fuel', name: 'Exit 335', placeType: 'gas', city: 'Monee', lat: 41.4609, lng: -87.785, access: 'customers', unconfirmed: true },
  { id: 'b-road-matteson', venue: 'Blue Heron Market', name: 'Next to the bakery', placeType: 'grocery', city: 'Matteson', lat: 41.529, lng: -87.7543, access: 'public', unconfirmed: true },
];

export const roadsidePlaces = (): Bathroom[] => PLACES.map((p) => ({ ...p, createdBy: '', createdAt: '' }));
