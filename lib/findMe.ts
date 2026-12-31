import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';

import type { LatLng } from '@/lib/geo';

/**
 * Why there's no location:
 *   ask      nobody has asked for permission yet
 *   blocked  this app isn't allowed to have it
 *   off      it's turned off for the whole device
 *   lost     allowed, but it couldn't be worked out
 */
export type LocationProblem = 'ask' | 'blocked' | 'off' | 'lost';
export type Fix = { spot: LatLng } | { problem: LocationProblem };

const TIMEOUT_MS = 15_000;
const MINUTE_MS = 60_000;

const orNull = <T>(promise: Promise<T>): Promise<T | null> =>
  Promise.race([promise.catch(() => null), new Promise<null>((resolve) => setTimeout(resolve, TIMEOUT_MS, null))]);

/** Where the phone is. Only shows the system's permission question when `ask` is set. Never throws. */
export async function findMe(ask: boolean): Promise<Fix> {
  try {
    const permission = await (ask ? Location.requestForegroundPermissionsAsync() : Location.getForegroundPermissionsAsync());
    if (!permission.granted) {
      if (!(await Location.hasServicesEnabledAsync())) return { problem: 'off' };
      return { problem: permission.status === 'undetermined' ? 'ask' : 'blocked' };
    }
    const at =
      (await orNull(Location.getLastKnownPositionAsync({ maxAge: MINUTE_MS, requiredAccuracy: 500 }))) ??
      // On Android this also offers to turn location on.
      (await orNull(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: ask }))) ??
      // Indoors a new one can fail. Somewhere from the last half hour is still the right part of town.
      (await orNull(Location.getLastKnownPositionAsync({ maxAge: 30 * MINUTE_MS })));
    if (at) return { spot: { lat: at.coords.latitude, lng: at.coords.longitude } };
    return { problem: (await Location.hasServicesEnabledAsync()) ? 'lost' : 'off' };
  } catch {
    return { problem: 'lost' };
  }
}

/** Opens this app's page in Settings. Browsers have no such thing. */
export const openLocationSettings: (() => void) | null = () => void Linking.openSettings().catch(() => {});

export const LOCATION_HELP: Record<Exclude<LocationProblem, 'ask'>, string> = {
  blocked: "Location is turned off for this app. Allow it in Settings to see what's near you.",
  off:
    Platform.OS === 'ios'
      ? 'Location Services are off. Turn them on in Settings, under Privacy & Security.'
      : "Location is off on this phone. Turn it on to see what's near you.",
  lost: "Couldn't find where you are. Try again, or pick a city.",
};
