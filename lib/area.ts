import * as Location from 'expo-location';

import { CITIES, CITY_NAMES } from '@/constants/places';
import { distanceMeters, type LatLng } from '@/lib/geo';
import { fetchCityName } from '@/lib/restrooms';

const CITY_RADIUS_M = 40_000;

/** Best-effort city name for a point. Phones can look it up; browsers can't. */
export async function cityAt(spot: LatLng): Promise<string | null> {
  try {
    const [place] = await Location.reverseGeocodeAsync({ latitude: spot.lat, longitude: spot.lng });
    return place?.city ?? place?.district ?? place?.region ?? null;
  } catch {
    return null;
  }
}

/** A city name for anywhere: one of ours if it's near, or else whatever the phone or the map says. */
export async function areaName(spot: LatLng): Promise<string> {
  const known = CITY_NAMES.find((name) => distanceMeters(CITIES[name], spot) < CITY_RADIUS_M);
  return known ?? (await cityAt(spot)) ?? (await fetchCityName(spot)) ?? 'Elsewhere';
}
