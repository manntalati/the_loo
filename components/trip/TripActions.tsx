import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import type { LatLng } from '@/lib/geo';
import { guideStops, mapsLinks, type MapsApp, type Stop } from '@/lib/trips';
import { useAppStore } from '@/store/AppStore';
import type { TripPoint } from '@/store/trips';
import { Space } from '@/theme';

/** Guides group by area, so trips get one of their own. */
const AREA = 'Road trips';
const MAX_TITLE = 60;

interface TripActionsProps {
  points: TripPoint[];
  /** Everywhere after the start, in order: chosen bathrooms, places on the way, the end. */
  rest: LatLng[];
  stops: Stop[];
  onKeep: (ids: string[]) => void;
}

/** Takes the finished trip somewhere: a maps app, or a guide. */
export function TripActions({ points, rest, stops, onKeep }: TripActionsProps) {
  const router = useRouter();
  const { signedIn, saveGuide } = useAppStore();
  const [part, setPart] = useState(0);
  const [saving, setSaving] = useState(false);
  const [start, end] = [points[0], points[points.length - 1]];
  // Saying where you set off from could say where you live.
  const [title, setTitle] = useState((start.here ? `Road trip to ${end.name}` : `${start.name} to ${end.name}`).slice(0, MAX_TITLE));

  const links = (app: MapsApp) => mapsLinks(app, start.here ? null : start, rest);
  const parts = links('google').length;
  const shown = Math.min(part, parts - 1);
  const open = (app: MapsApp) => Linking.openURL(links(app)[shown]).catch(() => {});

  const save = () => {
    const chosen = guideStops(stops, !start.here);
    onKeep(chosen.map((s) => s.bathroomId));
    const id = saveGuide({ title: title.trim(), area: AREA, stops: chosen });
    setSaving(false);
    router.push(`/guide/${id}`);
  };

  return (
    <>
      <Section title="Open in Maps" hint={parts > 1 ? 'Maps apps take about ten places at a time, so this trip opens in parts.' : undefined}>
        {parts > 1 ? (
          <View style={styles.wrap}>
            {Array.from({ length: parts }, (_, i) => (
              <Chip key={i} label={`Part ${i + 1}`} selected={i === shown} onPress={() => setPart(i)} />
            ))}
          </View>
        ) : null}
        <View style={styles.wrap}>
          {Platform.OS === 'android' ? null : <Button kind="outline" icon="navigate-outline" label="Apple Maps" onPress={() => open('apple')} style={styles.grow} />}
          <Button kind="outline" icon="navigate-outline" label="Google Maps" onPress={() => open('google')} style={styles.grow} />
        </View>
      </Section>
      {stops.length === 0 ? null : saving ? (
        <Section title="Save as a guide" hint="Anyone on The Loo can see a guide. Leave out when you're going.">
          <Field label="Title" value={title} onChangeText={setTitle} maxLength={MAX_TITLE} />
          <Button label="Save guide" disabled={!title.trim()} onPress={save} />
          <Button kind="outline" label="Not now" onPress={() => setSaving(false)} />
        </Section>
      ) : (
        <Button icon="bookmark-outline" label="Save as a guide" onPress={() => (signedIn ? setSaving(true) : router.push('/welcome'))} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  grow: { flexGrow: 1 },
});
