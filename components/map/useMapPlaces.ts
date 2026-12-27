import { useCallback, useEffect, useRef, useState } from 'react';

import { areaName } from '@/lib/area';
import { findCity, FEATURED_CITIES, fold } from '@/lib/cities';
import type { LatLng } from '@/lib/geo';
import { fetchNearbyBathrooms, fetchNearbyVenues } from '@/lib/restrooms';
import { placesNear, searchPlaces } from '@/lib/server';
import type { Bathroom } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useLocation } from '@/store/LocationContext';

type LoadState = 'idle' | 'loading' | 'done' | 'error';

/** Fewer than this near you means our list doesn't cover the area. */
const THIN = 20;

/**
 * Adds bathrooms around a point to the store, anywhere in the world: public toilets
 * from OpenStreetMap, and likely places from our own list or else OpenStreetMap too.
 * Looks again only after moving about a kilometer, to go easy on a free service.
 */
export function useMapPlaces(origin: LatLng | null): { state: LoadState; retry: () => void } {
  const { addMapPlaces, hasServer } = useAppStore();
  const [state, setState] = useState<LoadState>('idle');
  const loaded = useRef(new Set<string>());
  const [tries, setTries] = useState(0);
  const lat = origin?.lat.toFixed(2);
  const lng = origin?.lng.toFixed(2);

  useEffect(() => {
    if (lat == null || lng == null) return;
    const key = `${lat},${lng}`;
    if (loaded.current.has(key)) return setState('done');
    const spot = { lat: Number(lat), lng: Number(lng) };
    let stale = false;
    setState('loading');

    const toilets = areaName(spot).then((area) => fetchNearbyBathrooms(spot, area));
    const venues = (hasServer ? placesNear(spot).catch((): Bathroom[] => []) : Promise.resolve([])).then(
      async (listed) => {
        // Show ours straight away. OpenStreetMap can take several seconds.
        if (listed.length) addMapPlaces(listed);
        if (listed.length < THIN) addMapPlaces(await fetchNearbyVenues(spot, await areaName(spot)));
      },
    );

    Promise.allSettled([toilets.then(addMapPlaces), venues]).then((results) => {
      const failed = results.some((r) => r.status === 'rejected');
      if (!failed) loaded.current.add(key);
      if (!stale) setState(failed ? 'error' : 'done');
    });
    return () => {
      stale = true;
    };
  }, [lat, lng, tries, hasServer, addMapPlaces]);

  const retry = useCallback(() => setTries((n) => n + 1), []);
  return { state, retry };
}

/** Finds places by name in every city we have a list for, and adds them to the store. */
export function usePlaceSearch(query: string, near?: LatLng) {
  const { addMapPlaces, hasServer, me } = useAppStore();
  const { location } = useLocation();
  const { lat, lng } = near ?? location ?? findCity(me.city) ?? findCity(FEATURED_CITIES[0])!;
  const q = fold(query);

  useEffect(() => {
    if (!hasServer || q.length < 3) return;
    let stale = false;
    const timer = setTimeout(() => {
      // Offline, search still covers what's already on the phone.
      searchPlaces(q, { lat, lng }).then((found) => !stale && found.length && addMapPlaces(found), () => {});
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q, lat, lng, hasServer, addMapPlaces]);
}
