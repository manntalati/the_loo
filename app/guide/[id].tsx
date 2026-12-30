import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View, useWindowDimensions } from 'react-native';

import LooMap from '@/components/map/LooMap';
import { PlaceRow } from '@/components/place/PlaceRow';
import { ReportButton } from '@/components/people/ReportButton';
import { Button, IconButton } from '@/components/ui/Button';
import { Divider, EmptyState, Screen } from '@/components/ui/Layout';
import { Nothing } from '@/components/ui/Loading';
import { TileCover } from '@/components/ui/TileCover';
import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { useAppStore } from '@/store/AppStore';
import { useGuide } from '@/store/views';
import { Colors, Radius, Space } from '@/theme';

export default function GuideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { meId, savedGuideIds, user, bathroom, statsFor, scoreOf, toggleSavedGuide } = useAppStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { guide, ...view } = useGuide(id);

  if (!guide) {
    return (
      <Screen>
        <Nothing view={view} empty={<EmptyState title="This guide is gone" body="Its author may have deleted it." />} />
      </Screen>
    );
  }

  const mine = guide.ownerId === meId;
  const saved = savedGuideIds.includes(guide.id);
  const owner = user(guide.ownerId);
  const stops = guide.stops.flatMap((stop) => {
    const place = bathroom(stop.bathroomId);
    return place ? [{ ...stop, place }] : [];
  });
  const lats = stops.map((s) => s.place.lat);
  const lngs = stops.map((s) => s.place.lng);
  const middle = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
  const span = Math.max(0.01, (Math.max(...lats) - Math.min(...lats)) * 1.7, (Math.max(...lngs) - Math.min(...lngs)) * 1.7);

  const share = () => {
    const list = stops.map((s, i) => `${i + 1}. ${s.place.venue} (${s.place.name})`).join('\n');
    Share.share({ message: `${guide.title}: the best bathrooms in ${guide.area}\n\n${list}\n\nMade with The Loo` }).catch(() => {});
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <View style={styles.headerRight}>
              <ReportButton type="guide" id={guide.id} by={guide.ownerId} />
              <IconButton icon="share-outline" label="Share guide" color={Colors.primaryText} onPress={share} />
            </View>
          ),
        }}
      />
      <Screen>
        <View style={styles.cover}>
          <TileCover seed={guide.id} columns={Math.ceil(width / 34)} rows={3} size={32} />
        </View>
        <View style={styles.head}>
          <Txt variant="display">{guide.title}</Txt>
          <Txt tone="soft">
            {guide.area} · {plural(guide.stops.length, 'stop')} · by{' '}
            <Txt variant="strong" tone="primary" onPress={() => router.push(mine ? '/you' : `/user/${guide.ownerId}`)}>
              {mine ? 'you' : owner?.name}
            </Txt>
          </Txt>
          {guide.description ? <Txt style={styles.description}>{guide.description}</Txt> : null}
        </View>
        {mine ? (
          <Button kind="outline" icon="create-outline" label="Edit guide" onPress={() => router.push({ pathname: '/guide/edit', params: { id: guide.id } })} />
        ) : (
          <Button
            kind={saved ? 'outline' : 'primary'}
            icon={saved ? 'bookmark' : 'bookmark-outline'}
            label={saved ? 'Saved' : 'Save guide'}
            onPress={() => toggleSavedGuide(guide.id)}
          />
        )}
        {stops.length ? (
          <View style={styles.map}>
            <LooMap
              center={middle}
              centerKey={`${guide.id}-${stops.length}`}
              span={span}
              selectedId={selectedId}
              onSelect={setSelectedId}
              pins={stops.map(({ place }) => ({ id: place.id, lat: place.lat, lng: place.lng, score: statsFor(place.id).avgScore }))}
            />
          </View>
        ) : (
          <Nothing view={view} empty={<EmptyState title="No stops yet" body="Edit this guide to add some bathrooms." />} />
        )}
        <View style={styles.bleed}>
          {stops.map((stop, i) => (
            <View key={stop.bathroomId} style={stop.bathroomId === selectedId && { backgroundColor: Colors.tintWash }}>
              {i > 0 ? <Divider /> : null}
              <PlaceRow bathroom={stop.place} rank={i + 1} note={stop.note} showNeeds score={scoreOf(guide.ownerId, stop.bathroomId) ?? undefined} />
            </View>
          ))}
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row' },
  cover: { marginHorizontal: -Space.lg, marginTop: -Space.lg, overflow: 'hidden' },
  head: { gap: Space.xs },
  description: { marginTop: Space.sm },
  map: { height: 200, borderRadius: Radius.lg, overflow: 'hidden' },
  bleed: { marginHorizontal: -Space.lg },
});
