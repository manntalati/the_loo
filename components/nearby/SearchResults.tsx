import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Platform, StyleSheet, View } from 'react-native';

import { usePlaceSearch } from '@/components/map/useMapPlaces';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Divider, EmptyState, LinkRow } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { PLACE_TYPE_IDS, PLACE_TYPES } from '@/constants/places';
import { findSpot } from '@/lib/area';
import { FEATURED_CITIES, findCity, fold, searchCities, type City } from '@/lib/cities';
import type { LatLng } from '@/lib/geo';
import { matchesFirst } from '@/lib/needs';
import type { PlaceType } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useNeeds } from '@/store/needs';
import { Colors, Space } from '@/theme';

interface SearchResultsProps {
  query: string;
  origin: LatLng;
  onCity: (name: string, at?: LatLng) => void;
  onType: (type: PlaceType) => void;
}

const POPULAR = FEATURED_CITIES.flatMap((name) => findCity(name) ?? []);

const matchingTypes = (query: string) => {
  const q = fold(query);
  return q.length < 2 ? [] : PLACE_TYPE_IDS.filter((id) => fold(PLACE_TYPES[id].label).split(' ').some((w) => w.startsWith(q))).slice(0, 2);
};

/** Takes over the Nearby screen while someone is searching. */
export function SearchResults({ query, origin, onCity, onType }: SearchResultsProps) {
  const router = useRouter();
  const { results: found, totals, pick, searching, failed } = usePlaceSearch(query, origin);
  const { statsFor } = useAppStore();
  const { needs } = useNeeds();
  const results = matchesFirst(found ?? [], needs, ({ bathroom }) => statsFor(bathroom.id, totals[bathroom.id] && { bathroom, totals: totals[bathroom.id] }));
  const [notFound, setNotFound] = useState<string | null>(null);
  const typed = query.trim();
  const cities = typed ? searchCities(typed) : POPULAR;

  const cityRow = (city: City) => (
    <LinkRow key={`${city.name}-${city.region}`} icon="business-outline" title={`Go to ${city.name}`} detail={city.region} onPress={() => onCity(city.name)} />
  );
  const lookUp = async () => {
    const found = await findSpot(typed);
    if (found) onCity(typed, found);
    else setNotFound(typed);
  };
  const add = () => router.push({ pathname: '/rank', params: { add: typed || '1' } });

  return (
    <FlatList
      style={styles.list}
      data={results}
      keyExtractor={({ bathroom }) => bathroom.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={10}
      ItemSeparatorComponent={Divider}
      renderItem={({ item: { bathroom, distanceM } }) => (
        <PlaceRow
          bathroom={bathroom}
          totals={totals[bathroom.id]}
          distanceM={distanceM}
          showCity
          showNeeds
          onPress={() => {
            pick(bathroom);
            router.push(`/bathroom/${bathroom.id}`);
          }}
        />
      )}
      ListHeaderComponent={
        <View style={styles.links}>
          {typed ? null : (
            <Txt variant="metaStrong" tone="soft" style={styles.heading}>
              Popular cities
            </Txt>
          )}
          {matchingTypes(typed).map((id) => (
            <LinkRow key={id} icon={PLACE_TYPES[id].icon} title={PLACE_TYPES[id].label} detail="Show the ones around here" onPress={() => onType(id)} />
          ))}
          {cities.map(cityRow)}
          {typed && cities.length === 0 && Platform.OS !== 'web' ? (
            <LinkRow
              icon="map-outline"
              title={`Look around "${typed}"`}
              detail={notFound === typed ? "Couldn't find that on the map" : 'A town, address or landmark'}
              onPress={lookUp}
            />
          ) : null}
        </View>
      }
      ListFooterComponent={
        typed && results.length > 0 ? (
          <View style={styles.links}>
            <LinkRow icon="add-circle-outline" title={`Add "${typed}"`} detail="Put a bathroom on the map" onPress={add} />
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        !typed ? undefined : searching ? (
          <Txt tone="soft" accessibilityLiveRegion="polite" style={styles.note}>
            Searching…
          </Txt>
        ) : failed ? (
          <EmptyState title="Couldn't search every place" body="Check your connection, then try again." />
        ) : (
          <EmptyState title="Not on the map yet" body="Check the spelling, or add it yourself." action={{ label: 'Add a bathroom', onPress: add }} />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: Colors.background },
  links: { paddingHorizontal: Space.lg },
  heading: { paddingTop: Space.lg },
  note: { padding: Space.lg },
});
