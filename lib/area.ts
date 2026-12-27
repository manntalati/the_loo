import * as Location from 'expo-location';

import { nearestCity } from '@/lib/cities';
import type { LatLng } from '@/lib/geo';
import { fetchCityName } from '@/lib/restrooms';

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
  return nearestCity(spot)?.name ?? (await cityAt(spot)) ?? (await fetchCityName(spot)) ?? 'Elsewhere';
}

/** Where a place name or address is. Phones can look it up; browsers can't. */
export async function findSpot(query: string): Promise<LatLng | null> {
  try {
    const [hit] = await Location.geocodeAsync(query);
    return hit ? { lat: hit.latitude, lng: hit.longitude } : null;
  } catch {
    return null;
  }
}
