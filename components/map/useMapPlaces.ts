import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';

import { areaName } from '@/lib/area';
import { findCity, FEATURED_CITIES, fold } from '@/lib/cities';
import type { LatLng } from '@/lib/geo';
import { indexPlaces, matchPlaces, mergePlaces } from '@/lib/places';
import { fetchNearbyBathrooms, fetchNearbyVenues } from '@/lib/restrooms';
import { placeById, placesNear, searchPlaces } from '@/lib/server';
import type { Bathroom, PlaceType } from '@/lib/types';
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

/** Gets more of the kinds being filtered for than the general mix around a point has. */
export function usePlacesOfKind(origin: LatLng | null, kinds: ReadonlySet<PlaceType>) {
  const { addMapPlaces, hasServer } = useAppStore();
  const lat = origin?.lat.toFixed(2);
  const lng = origin?.lng.toFixed(2);
  const wanted = [...kinds].sort().join();

  useEffect(() => {
    if (!hasServer || !wanted || lat == null || lng == null) return;
    let stale = false;
    placesNear({ lat: Number(lat), lng: Number(lng) }, wanted.split(',') as PlaceType[]).then(
      (found) => !stale && found.length && addMapPlaces(found),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [lat, lng, wanted, hasServer, addMapPlaces]);
}

/** A bathroom by id, looked up if this phone doesn't have it, as when someone opens a shared link. */
export function useBathroom(id: string): { bathroom: Bathroom | undefined; loading: boolean } {
  const { bathroom: find, addMapPlaces, hasServer } = useAppStore();
  const bathroom = find(id);
  const known = bathroom != null;
  const [loading, setLoading] = useState(hasServer);

  useEffect(() => {
    if (known || !hasServer) return setLoading(false);
    let stale = false;
    setLoading(true);
    placeById(id)
      .then(
        (place) => !stale && place && addMapPlaces([place]),
        () => {},
      )
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [id, known, hasServer, addMapPlaces]);

  return { bathroom, loading };
}

const SEARCH_DELAY_MS = 200;

/**
 * Finds places by name, everywhere we have a list for. What's on the phone shows on every
 * key press and the server's matches join a moment later. They stay out of the store, so
 * typing never touches the rest of the app: call `addMapPlaces` with the one picked.
 */
export function usePlaceSearch(query: string, near?: LatLng, limit = 40) {
  const { bathrooms, hasServer, me } = useAppStore();
  const { location } = useLocation();
  const { lat, lng } = near ?? location ?? findCity(me.city) ?? findCity(FEATURED_CITIES[0])!;
  const [remote, setRemote] = useState<Bathroom[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  // Lets the letters appear first when a phone can't keep up.
  const q = useDeferredValue(fold(query));

  useEffect(() => {
    if (!hasServer || q.length < 3) return setSearching(false);
    let stale = false;
    setSearching(true);
    setFailed(false);
    const look = () => searchPlaces(q, { lat, lng });
    const timer = setTimeout(() => {
      look()
        .catch(() => (stale ? [] : look()))
        .then(
          (found) => !stale && setRemote((before) => [...found, ...before.filter((b) => !found.some((f) => f.id === b.id))].slice(0, 200)),
          // Offline, search still covers what's already on the phone.
          () => !stale && setFailed(true),
        )
        .finally(() => !stale && setSearching(false));
    }, SEARCH_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q, lat, lng, hasServer]);

  const index = useMemo(() => indexPlaces(mergePlaces(bathrooms, remote, [])), [bathrooms, remote]);
  const results = useMemo(() => (q ? matchPlaces(index, q, { lat, lng }, limit) : []), [index, q, lat, lng, limit]);
  // Until the first letters are looked up there are no results, which isn't the same as none.
  return { results: q ? results : null, searching: searching || q !== fold(query), failed };
}
