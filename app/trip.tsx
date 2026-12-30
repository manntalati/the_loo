import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import LooMap from '@/components/map/LooMap';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Timeline, type Milestone } from '@/components/trip/Timeline';
import { TripActions } from '@/components/trip/TripActions';
import { TripForm } from '@/components/trip/TripForm';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState, Screen, Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import type { LatLng } from '@/lib/geo';
import { routeLength, timeAt, type Route, type RouteProblem } from '@/lib/route';
import { driveTime, miles, suggest, type Every, type Stop } from '@/lib/trips';
import { useAppStore } from '@/store/AppStore';
import { useLocation } from '@/store/LocationContext';
import { offRoute, useTrip, type TripPoint } from '@/store/trips';
import { Colors, Radius, Space } from '@/theme';

const EVERY: { label: string; every: Every }[] = [
  { label: '1 hour', every: { unit: 'hours', amount: 1 } },
  { label: '2 hours', every: { unit: 'hours', amount: 2 } },
  { label: '3 hours', every: { unit: 'hours', amount: 3 } },
  { label: '50 miles', every: { unit: 'miles', amount: 50 } },
  { label: '100 miles', every: { unit: 'miles', amount: 100 } },
  { label: '150 miles', every: { unit: 'miles', amount: 150 } },
];

const PROBLEMS: Record<RouteProblem, { title: string; body: string }> = {
  'same-place': { title: 'Those are the same spot', body: 'Two of your places are next to each other. Change one of them.' },
  'no-road': { title: 'No road goes there', body: "We couldn't find a way to drive between these places." },
  'too-long': { title: "That's a long way", body: 'Trips can be up to 4,000 miles. Try splitting it in two.' },
  'date-line': { title: "We can't plan that one", body: 'Trips across the date line in the Pacific are not supported.' },
};

/** Where the line came from, and how far to trust it. */
const SOURCE: Record<Route['source'], string> = {
  osrm: 'Route by OSRM, from OpenStreetMap data (ODbL).',
  straight: '',
  demo: "Made up for the demo. It doesn't follow real roads, and some places are invented.",
};

/** Bathroom stops along a drive. */
export default function TripScreen() {
  const router = useRouter();
  const { hasServer } = useAppStore();
  const { location } = useLocation();
  const [picked, setPicked] = useState<TripPoint | null>(null);
  const [via, setVia] = useState<TripPoint[]>([]);
  const [to, setTo] = useState<TripPoint | null>(null);
  /** Which of EVERY. null until they say. */
  const [wanted, setEvery] = useState<number | null>(null);
  /** What they changed: another stop for a stretch, or null to skip it. */
  const [changes, setChanges] = useState<Record<number, Stop['key'] | null>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { trip, state, problem, stops, plan, clear, keep } = useTrip();

  const from = picked ?? (location ? { ...location, name: 'My location', here: true } : null);
  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setChanges({});
    setSelectedId(null);
    clear();
  };
  const find = () => {
    if (!from || !to) return;
    setChanges({});
    setSelectedId(null);
    void plan([from, ...via, to]);
  };

  // Every two hours, or one when the drive is about that long.
  const every = wanted ?? (trip && timeAt(trip.route, routeLength(trip.route)) < 2.2 * 3600 ? 0 : 1);
  const stretches = useMemo(() => (trip ? suggest(stops, trip.route, EVERY[every].every) : []), [trip, stops, every]);
  const milestones = useMemo((): Milestone[] => {
    if (!trip) return [];
    const { points, route } = trip;
    let along = 0;
    const places = points.map((p, i): Milestone => {
      if (i > 0) along += route.legs[i - 1].lengthM;
      const icon = i === 0 ? 'ellipse-outline' : i === points.length - 1 ? 'flag-outline' : 'ellipsis-vertical';
      return { key: `place-${i}`, alongM: along, place: { name: p.name, icon } };
    });
    const picks = stretches.map((stretch, index): Milestone => {
      const change = changes[index];
      const chosen = change === null ? null : (stretch.options.find((s) => s.key === change) ?? stretch.options[0]);
      return { key: `stretch-${index}`, alongM: (chosen ?? stretch.options[0]).alongM, stretch: { index, stretch, chosen } };
    });
    // Sorting is stable, but a stop right at either end still belongs between them.
    return [places[0], ...[...places.slice(1, -1), ...picks].sort((a, b) => a.alongM - b.alongM), places[places.length - 1]];
  }, [trip, stretches, changes]);

  const chosen = milestones.flatMap((m) => m.stretch?.chosen ?? []);
  const rest = trip
    ? milestones.slice(1).flatMap((m): LatLng[] => {
        if (m.stretch) return m.stretch.chosen ? [m.stretch.chosen.bathroom] : [];
        return [trip.points[Number(m.key.slice(6))]];
      })
    : [];
  const pins = useMemo(() => {
    const paid = stretches.flatMap((s) => s.promoted ?? []);
    const picks = milestones.flatMap((m) => m.stretch?.chosen ?? []);
    return [...new Map([...paid, ...picks].map((s) => [s.bathroom.id, s])).values()].map(({ bathroom, score, promoted }) => ({
      id: bathroom.id,
      lat: bathroom.lat,
      lng: bathroom.lng,
      score,
      promoted,
    }));
  }, [milestones, stretches]);
  const selected = selectedId ? stops.find((s) => s.bathroom.id === selectedId) : undefined;

  const view = useMemo(() => {
    const lats = trip?.route.line.map((p) => p.lat) ?? [0];
    const lngs = trip?.route.line.map((p) => p.lng) ?? [0];
    const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    return { center: { lat: (south + north) / 2, lng: (west + east) / 2 }, span: Math.max(0.05, (north - south) * 1.2, (east - west) * 1.1) };
  }, [trip]);

  const open = (stop: Stop) => {
    keep([stop.bathroom.id]);
    router.push(`/bathroom/${stop.bathroom.id}`);
  };
  const lengthM = trip ? routeLength(trip.route) : 0;
  const rough = trip?.route.source === 'straight';

  return (
    <Screen>
      <TripForm from={from} via={via} to={to} onFrom={changed(setPicked)} onVia={changed(setVia)} onTo={changed(setTo)} />
      {trip ? null : (
        <View style={styles.group}>
          <Button label="Find bathrooms on the way" icon="search" disabled={!from || !to} busy={state === 'loading'} onPress={find} />
          <Txt variant="meta" tone="soft">
            {hasServer
              ? 'To draw the route, we send these places to OSRM, a free route service, rounded to about half a mile. We never send your name or account.'
              : 'This is the demo, so the route is made up and nothing is sent anywhere.'}
          </Txt>
        </View>
      )}

      {state === 'failed' ? (
        problem ? (
          <EmptyState {...PROBLEMS[problem]} />
        ) : (
          <EmptyState title="Couldn't look for stops" body="Check your connection." action={{ label: 'Try again', onPress: find }} />
        )
      ) : null}

      {trip ? (
        <>
          <View style={styles.group}>
            <View style={styles.map}>
              <LooMap
                center={view.center}
                centerKey={`${view.center.lat},${view.center.lng}`}
                span={view.span}
                route={trip.route.line}
                routeIsRough={rough}
                pins={pins}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            </View>
            {selected ? (
              <View style={styles.selected}>
                {selected.promoted ? (
                  <Txt variant="metaStrong" tone="onPromo" style={styles.selectedLabel}>
                    Promoted
                  </Txt>
                ) : null}
                <PlaceRow bathroom={selected.bathroom} totals={trip.found.totals[selected.bathroom.id]} note={offRoute(selected.offM)} onPress={() => open(selected)} />
              </View>
            ) : null}
            <Txt variant="heading">
              {miles(lengthM)}, about {driveTime(timeAt(trip.route, lengthM))}
            </Txt>
            {rough ? (
              <View style={styles.rough}>
                <Txt variant="strong">Approximate: this is a straight line</Txt>
                <Txt variant="meta" tone="soft">
                  We couldn&apos;t reach the route service. The real drive is longer, and some of these stops may be miles from your road.
                </Txt>
                <Button small kind="quiet" label="Try the route again" onPress={find} style={styles.start} />
              </View>
            ) : (
              <Txt variant="meta" tone="soft">
                {SOURCE[trip.route.source]}
              </Txt>
            )}
          </View>

          <Section title="Stop about every">
            <View style={styles.wrap}>
              {EVERY.map(({ label }, i) => (
                <Chip
                  key={label}
                  label={label}
                  selected={i === every}
                  onPress={() => {
                    setEvery(i);
                    setChanges({});
                    setSelectedId(null);
                  }}
                />
              ))}
            </View>
            {stretches.length ? null : (
              <Txt tone="soft" accessibilityLiveRegion="polite">
                {stops.length === 0 ? "We don't know of any bathrooms along this route yet." : "You'd be there before the first stop. Pick a shorter stretch to see some."}
              </Txt>
            )}
            <Timeline
              // Another set of stops shouldn't keep the last one's open lists.
              key={`${every}`}
              route={trip.route}
              milestones={milestones}
              gaps={trip.gaps}
              totals={trip.found.totals}
              onChoose={(index, stop) => setChanges((before) => ({ ...before, [index]: stop?.key ?? null }))}
              onOpen={open}
            />
            <Txt variant="meta" tone="faint">
              Places marked &quot;not confirmed&quot; probably have a bathroom, but nobody here has checked.
            </Txt>
          </Section>

          <TripActions key={trip.points.map((p) => p.name).join()} points={trip.points} rest={rest} stops={chosen} onKeep={keep} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Space.md },
  map: { height: 260, borderRadius: Radius.lg, overflow: 'hidden' },
  selected: { borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface, overflow: 'hidden' },
  selectedLabel: { paddingHorizontal: Space.lg, paddingTop: Space.md },
  rough: { gap: Space.sm, padding: Space.lg, borderRadius: Radius.lg, backgroundColor: Colors.sunken },
  start: { alignSelf: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
