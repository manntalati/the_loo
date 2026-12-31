import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { findMe, type LocationProblem } from '@/lib/findMe';
import type { LatLng } from '@/lib/geo';

/** checking: looking whether we're already allowed, when the app opens. locating: someone asked. */
export type LocationStatus = 'checking' | 'locating' | 'granted' | LocationProblem;

interface LocationValue {
  location: LatLng | null;
  status: LocationStatus;
  /** Finds the phone, asking for permission if nobody has yet. Never throws. */
  locate: () => void;
}

const LocationContext = createContext<LocationValue | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<LatLng | null>(null);
  const [status, setStatus] = useState<LocationStatus>('checking');
  const current = useRef<LocationStatus>(status);
  current.current = status;
  /** Only the latest search counts. */
  const latest = useRef(0);
  const asking = useRef(false);

  const find = useCallback(async (ask: boolean) => {
    const run = ++latest.current;
    const fix = await findMe(ask);
    if (ask) asking.current = false;
    if (run !== latest.current) return;
    if ('spot' in fix) {
      setLocation(fix.spot);
      setStatus('granted');
    } else {
      // A weak signal doesn't make the last place wrong. Losing permission does.
      if (fix.problem !== 'lost') setLocation(null);
      setStatus(fix.problem);
    }
  }, []);

  const locate = useCallback(() => {
    if (asking.current) return;
    asking.current = true;
    setStatus('locating');
    void find(true);
  }, [find]);

  // Phones only show the permission question once, so it waits until someone asks for
  // something near them.
  useEffect(() => void find(false), [find]);

  // Back from Settings, where they may have allowed it.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && (current.current === 'blocked' || current.current === 'off')) void find(false);
    });
    return () => listener.remove();
  }, [find]);

  const value = useMemo(() => ({ location, status, locate }), [location, status, locate]);
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationValue {
  const value = useContext(LocationContext);
  if (!value) throw new Error('useLocation must be used inside LocationProvider');
  return value;
}
