import { useCallback, useEffect, useRef, useState } from 'react';

import { areaName } from '@/lib/area';
import type { LatLng } from '@/lib/geo';
import { fetchNearbyBathrooms } from '@/lib/restrooms';
import { useAppStore } from '@/store/AppStore';

type LoadState = 'idle' | 'loading' | 'done' | 'error';

/**
 * Adds OpenStreetMap's bathrooms around a point to the store, anywhere in the world.
 * Looks again only after moving about a kilometer, to go easy on a free service.
 */
export function useMapPlaces(origin: LatLng | null): { state: LoadState; retry: () => void } {
  const { addMapPlaces } = useAppStore();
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
    areaName(spot)
      .then((area) => fetchNearbyBathrooms(spot, area))
      .then(
        (places) => {
          loaded.current.add(key);
          addMapPlaces(places);
          if (!stale) setState('done');
        },
        () => {
          if (!stale) setState('error');
        },
      );
    return () => {
      stale = true;
    };
  }, [lat, lng, tries, addMapPlaces]);

  const retry = useCallback(() => setTries((n) => n + 1), []);
  return { state, retry };
}
