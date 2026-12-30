import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { roadsidePlaces } from '@/data/roadside';
import type { Found } from '@/lib/cache';
import { formatDistance, type LatLng } from '@/lib/geo';
import { matchFor } from '@/lib/needs';
import { mergePlaces } from '@/lib/places';
import { beside, findRoute, lineLength, REACH_M, RouteError, routeLength, WIDE_REACH_M, type Beside, type Route, type RouteProblem } from '@/lib/route';
import * as server from '@/lib/server';
import { gapsIn, ROADSIDE, type Gap, type Stop } from '@/lib/trips';
import type { Bathroom } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useNeeds } from '@/store/needs';

/** Somewhere the trip goes. */
export interface TripPoint extends LatLng {
  name: string;
  /** It's where the phone is, so maps apps can work it out themselves. */
  here?: boolean;
}

interface Trip {
  points: TripPoint[];
  route: Route;
  places: (Beside & { bathroom: Bathroom })[];
  gaps: Gap[];
  /** What came with them. Kept out of the store, which only needs the ones someone picks. */
  found: Found;
}

const nothing = (): Found => ({
  users: [], facts: {}, bathrooms: [], totals: {}, promotions: [], mapPlaces: [], ratings: [], scores: {}, reactions: {}, comments: [], guides: [], codes: [],
  codesFor: [], missing: [],
});

/** The part of what came back that's about these places. */
const only = (found: Found, ids: Set<string>): Found => ({
  ...found,
  bathrooms: found.bathrooms.filter((b) => ids.has(b.id)),
  mapPlaces: found.mapPlaces.filter((b) => ids.has(b.id)),
  totals: Object.fromEntries(Object.entries(found.totals).filter(([id]) => ids.has(id))),
  promotions: found.promotions.filter((p) => ids.has(p.bathroomId)),
});

export type TripState = 'idle' | 'loading' | 'done' | 'failed';

/** Finds the drive through some points, and the bathrooms beside it. */
export function useTrip() {
  const { hasServer, bathrooms, statsFor, promotionFor, removedPlaceIds, take } = useAppStore();
  const { needs } = useNeeds();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [state, setState] = useState<TripState>('idle');
  const [problem, setProblem] = useState<RouteProblem | null>(null);
  const turn = useRef(0);
  useEffect(() => () => void (turn.current += 1), []);

  const lookAlong = useCallback(
    async (route: Route): Promise<Omit<Trip, 'points' | 'route'>> => {
      // The line is thinned and a road isn't, so the line comes out a little short.
      const scale = routeLength(route) / lineLength(route.line);
      const reach = route.source === 'straight' ? WIDE_REACH_M : REACH_M;
      if (hasServer) {
        const { stops, gaps, found } = await server.alongRoute(route.line, reach);
        const known = new Map([...found.mapPlaces, ...found.bathrooms].map((b) => [b.id, b]));
        return {
          found,
          gaps: gaps.map((g) => ({ fromM: g.from * scale, toM: g.to * scale })),
          places: stops.flatMap(({ id, along, off }) => {
            const bathroom = known.get(id);
            return bathroom ? [{ bathroom, alongM: along * scale, offM: off }] : [];
          }),
        };
      }
      const roadside = roadsidePlaces();
      const places = mergePlaces(bathrooms, roadside, removedPlaceIds)
        .filter((b) => !b.unconfirmed || ROADSIDE.includes(b.placeType))
        .flatMap((bathroom) => beside(route.line, bathroom, reach).map(({ alongM, offM }) => ({ bathroom, alongM: alongM * scale, offM })));
      return { places, gaps: gapsIn(places.map((p) => p.alongM), routeLength(route)), found: { ...nothing(), mapPlaces: roadside } };
    },
    [hasServer, bathrooms, removedPlaceIds],
  );

  const plan = useCallback(
    async (points: TripPoint[]) => {
      const mine = ++turn.current;
      setTrip(null);
      setProblem(null);
      setState('loading');
      try {
        const route = await findRoute(points, !hasServer);
        const along = await lookAlong(route);
        if (mine !== turn.current) return;
        // Promoted ones are shown with their offer, which comes from the store.
        const paid = new Set(along.found.promotions.map((p) => p.bathroomId));
        if (paid.size) take(only(along.found, paid));
        setTrip({ points, route, ...along });
        setState('done');
      } catch (error) {
        if (mine !== turn.current) return;
        setProblem(error instanceof RouteError ? error.problem : null);
        setState('failed');
      }
    },
    [hasServer, lookAlong, take],
  );
  /** The points changed, so what's on screen is for another trip. */
  const clear = useCallback(() => {
    turn.current += 1;
    setTrip(null);
    setProblem(null);
    setState('idle');
  }, []);

  const stops = useMemo((): Stop[] => {
    if (!trip) return [];
    const { found, places } = trip;
    const promoted = new Set(found.promotions.map((p) => p.bathroomId));
    return places.map(({ bathroom, alongM, offM }) => {
      const totals = found.totals[bathroom.id];
      const stats = statsFor(bathroom.id, totals && { bathroom, totals });
      return {
        key: `${bathroom.id}@${Math.round(alongM)}`,
        bathroom,
        alongM,
        offM,
        score: stats.avgScore,
        confirmed: stats.ratingCount > 0 || !bathroom.unconfirmed,
        promoted: promoted.has(bathroom.id) || promotionFor(bathroom.id) != null,
        match: matchFor(needs, stats),
      };
    });
  }, [trip, statsFor, promotionFor, needs]);

  /** Puts these in the store, for a screen that's about to need them. */
  const keep = useCallback((ids: string[]) => trip && take(only(trip.found, new Set(ids))), [trip, take]);

  return { trip, state, problem, stops, plan, clear, keep };
}

/** "0.4 mi off the route", or "On the route". */
export const offRoute = (offM: number) => (offM < 150 ? 'On the route' : `${formatDistance(offM)} off the route`);
