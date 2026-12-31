import type { Fix, LocationProblem } from '@/lib/findMe';

export type { Fix, LocationProblem };

const TIMEOUT_MS = 15_000;

/**
 * Where the browser is. Asks the browser itself, because expo-location waits forever for an
 * answer, accepts a position of any age, and gives up in browsers that can't look up permissions.
 */
export async function findMe(ask: boolean): Promise<Fix> {
  if (!window.isSecureContext || !navigator.geolocation) return { problem: 'off' };
  if (!ask) {
    const state = await navigator.permissions?.query({ name: 'geolocation' }).then(
      (p) => p.state,
      () => 'prompt',
    );
    if (state !== 'granted') return { problem: state === 'denied' ? 'blocked' : 'ask' };
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ spot: { lat: coords.latitude, lng: coords.longitude } }),
      (error) => resolve({ problem: error.code === error.PERMISSION_DENIED ? 'blocked' : 'lost' }),
      { maximumAge: 60_000, timeout: TIMEOUT_MS },
    );
  });
}

/** Pages can't open the browser's settings. */
export const openLocationSettings: (() => void) | null = null;

export const LOCATION_HELP: Record<Exclude<LocationProblem, 'ask'>, string> = {
  blocked: 'Your browser is blocking location. Allow it for this site, next to the address, then try again.',
  off: 'Browsers only share your location with secure (https) sites. Pick a city instead.',
  // Often it's the computer that isn't sharing with the browser, which looks the same from here.
  lost: "Couldn't find where you are. Check that your computer or phone lets this browser use location, then try again.",
};
