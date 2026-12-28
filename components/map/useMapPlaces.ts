import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';

import { areaName } from '@/lib/area';
import { absorb, type Found } from '@/lib/cache';
import { fold, startingPoint } from '@/lib/cities';
import type { LatLng } from '@/lib/geo';
import { indexPlaces, matchPlaces, mergePlaces } from '@/lib/places';
import { fetchNearbyBathrooms, fetchNearbyVenues } from '@/lib/restrooms';
import { bathroomsNear, placesNear, searchBathrooms, searchPlaces } from '@/lib/server';
import type { Bathroom, PlaceType, Totals } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useLocation } from '@/store/LocationContext';
import { useView } from '@/store/useView';

type LoadState = 'idle' | 'loading' | 'done' | 'error';

const ANY: ReadonlySet<PlaceType> = new Set();

/** Fewer than this near you means our list doesn't cover the area. */
const THIN = 20;

/**
 * Adds bathrooms around a point to the store, anywhere in the world: public toilets
 * from OpenStreetMap, and likely places from our own list or else OpenStreetMap too.
 * Looks again only after moving about a kilometer, to go easy on a free service.
 */
export function useMapPlaces(origin: LatLng | null): { state: LoadState; retry: () => void } {
  const { addMapPlaces, hasServer } = useAppStore();
  const used = useBathroomsNear(origin);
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

  const { failed, retry: retryUsed } = used;
  const retry = useCallback(() => {
    setTries((n) => n + 1);
    if (failed) retryUsed();
  }, [failed, retryUsed]);
  return { state: failed ? 'error' : state, retry };
}

/** Adds the bathrooms people have used around a point, with their scores. */
export function useBathroomsNear(origin: LatLng | null, kinds: ReadonlySet<PlaceType> = ANY) {
  const lat = origin?.lat.toFixed(2);
  const lng = origin?.lng.toFixed(2);
  const wanted = [...kinds].sort();
  return useView(lat == null || lng == null ? null : `near/${lat},${lng}/${wanted.join()}`, () =>
    bathroomsNear({ lat: Number(lat), lng: Number(lng) }, wanted),
  );
}

/** Gets more of the kinds being filtered for than the general mix around a point has. */
export function usePlacesOfKind(origin: LatLng | null, kinds: ReadonlySet<PlaceType>) {
  const { addMapPlaces, hasServer } = useAppStore();
  const lat = origin?.lat.toFixed(2);
  const lng = origin?.lng.toFixed(2);
  const wanted = [...kinds].sort().join();
  useBathroomsNear(wanted ? origin : null, kinds);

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

const NO_TOTALS: Record<string, Totals> = {};
const SEARCH_DELAY_MS = 200;

/**
 * Finds places by name, everywhere we have a list for. What's on the phone shows on every
 * key press and the server's matches join a moment later. They stay out of the store, so
 * typing never touches the rest of the app: call `pick` with the one chosen.
 */
export function usePlaceSearch(query: string, near?: LatLng, limit = 40) {
  const { bathrooms, hasServer, me, addMapPlaces, take } = useAppStore();
  const { location } = useLocation();
  const { lat, lng } = near ?? startingPoint(location, me.city);
  const [remote, setRemote] = useState<Bathroom[]>([]);
  /** For the ones people have used: what they made of them. */
  const [used, setUsed] = useState<Found | null>(null);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  // Lets the letters appear first when a phone can't keep up.
  const q = useDeferredValue(fold(query));

  useEffect(() => {
    if (!hasServer || q.length < 3) return setSearching(false);
    let stale = false;
    setSearching(true);
    setFailed(false);
    const look = async () => {
      const [people, listed] = await Promise.all([searchBathrooms(q, { lat, lng }), searchPlaces(q, { lat, lng })]);
      if (!stale) setUsed((before) => (before ? absorb(before, people.found) : people.found));
      return [...people.found.bathrooms, ...listed];
    };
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
  const pick = useCallback(
    (bathroom: Bathroom) => {
      const saved = used?.bathrooms.find((b) => b.id === bathroom.id);
      if (!saved || !used) return addMapPlaces([bathroom]);
      take({
        ...used,
        bathrooms: [saved],
        totals: { [saved.id]: used.totals[saved.id] },
        promotions: used.promotions.filter((p) => p.bathroomId === saved.id),
      });
    },
    [used, addMapPlaces, take],
  );
  // Until the first letters are looked up there are no results, which isn't the same as none.
  return { results: q ? results : null, totals: used?.totals ?? NO_TOTALS, pick, searching: searching || q !== fold(query), failed };
}
