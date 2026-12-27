import * as Location from 'expo-location';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { LatLng } from '@/lib/geo';

export type LocationStatus = 'idle' | 'locating' | 'granted' | 'unavailable';

interface LocationValue {
  location: LatLng | null;
  status: LocationStatus;
  /** Asks for permission the first time, then refreshes the fix. Never throws. */
  locate: () => Promise<void>;
}

const LocationContext = createContext<LocationValue | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<LatLng | null>(null);
  const [status, setStatus] = useState<LocationStatus>('idle');
  const busy = useRef(false);

  const locate = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setStatus('locating');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setStatus('unavailable');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({});
      setLocation({ lat: coords.latitude, lng: coords.longitude });
      setStatus('granted');
    } catch {
      setStatus('unavailable');
    } finally {
      busy.current = false;
    }
  }, []);

  const value = useMemo(() => ({ location, status, locate }), [location, status, locate]);
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationValue {
  const value = useContext(LocationContext);
  if (!value) throw new Error('useLocation must be used inside LocationProvider');
  return value;
}
