import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import LooMap from '@/components/map/LooMap';
import { PlaceRow, PromotedRow } from '@/components/place/PlaceRow';
import { Button, IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Divider, EmptyState } from '@/components/ui/Layout';
import { usePullToRefresh } from '@/components/ui/refresh';
import { Txt } from '@/components/ui/Txt';
import { Wordmark } from '@/components/ui/Eyes';
import { CITIES, CITY_NAMES, PLACE_TYPES } from '@/constants/places';
import { AMENITY_TAGS } from '@/constants/tags';
import { distanceMeters } from '@/lib/geo';
import { useAppStore } from '@/store/AppStore';
import { useMapPlaces } from '@/components/map/useMapPlaces';
import { useLocation } from '@/store/LocationContext';
import { Colors, Font, Radius, Space } from '@/theme';

const HERE = 'Near me';
const NEARBY_RADIUS_M = 40_000;
/** The urgent pick is the closest place open to anyone that isn't known to be worse than this. */
const DECENT_SCORE = 5;

type Sort = 'closest' | 'best';

export default function NearbyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { bathrooms, statsFor, promotionFor, me } = useAppStore();
  const { location, status, locate } = useLocation();

  const [area, setArea] = useState(HERE);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<ReadonlySet<string>>(new Set<string>());
  const [sort, setSort] = useState<Sort>('closest');
  const [bigMap, setBigMap] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const refreshControl = usePullToRefresh();

  useEffect(() => {
    locate();
  }, [locate]);

  // Never blocked on permission: fall back to the home city until a fix arrives.
  const homeCity = CITIES[me.city] ? me.city : CITY_NAMES[0];
  const usingLocation = area === HERE && location != null;
  const shownArea = area === HERE && status === 'unavailable' ? homeCity : area;
  const origin = usingLocation ? location : (CITIES[shownArea] ?? CITIES[homeCity]);
  const searching = query.trim().length > 0;

  // Wait to know where we are, so it doesn't load the home city first and then here.
  const settled = area !== HERE || usingLocation || status === 'unavailable';
  const map = useMapPlaces(settled ? origin : null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bathrooms
      .map((bathroom) => ({
        bathroom,
        stats: statsFor(bathroom.id),
        distanceM: distanceMeters(origin, bathroom),
      }))
      .filter(({ bathroom, stats, distanceM }) => {
        // Search covers everywhere. Browsing covers around here.
        if (q) {
          const text = `${bathroom.venue} ${bathroom.name} ${bathroom.city} ${PLACE_TYPES[bathroom.placeType].label}`;
          if (!text.toLowerCase().includes(q)) return false;
        } else if (distanceM > NEARBY_RADIUS_M) {
          return false;
        }
        for (const id of filters) {
          if (id === 'open' ? bathroom.access !== 'public' : !stats.amenities.includes(id)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sort === 'closest'
          ? a.distanceM - b.distanceM
          : (b.stats.avgScore ?? -1) - (a.stats.avgScore ?? -1),
      );
  }, [bathrooms, statsFor, origin, query, filters, sort]);

  const promoted = searching ? undefined : items.find(({ bathroom }) => promotionFor(bathroom.id));
  const selected = items.find(({ bathroom }) => bathroom.id === selectedId);
  const urgent = [...items]
    .sort((a, b) => a.distanceM - b.distanceM)
    .find(({ bathroom, stats }) => bathroom.access === 'public' && (stats.avgScore ?? DECENT_SCORE) >= DECENT_SCORE);

  const toggleFilter = (id: string) =>
    setFilters((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + Space.sm }]}>
        <View style={styles.titleRow}>
          <Wordmark size={30} />
          <IconButton icon="keypad-outline" label="Door codes" color={Colors.primaryText} onPress={() => router.push('/codes')} />
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={Colors.inkFaint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search a place or city"
            placeholderTextColor={Colors.inkFaint}
            accessibilityLabel="Search bathrooms"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {searching ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12} onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={Colors.inkFaint} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.stripContent}>
        {[HERE, ...CITY_NAMES].map((name) => (
          <Chip
            key={name}
            label={name}
            icon={name === HERE ? 'navigate-outline' : undefined}
            selected={shownArea === name}
            onPress={() => {
              if (name === HERE) locate();
              setArea(name);
              setSelectedId(null);
            }}
          />
        ))}
      </ScrollView>

      <View style={bigMap ? styles.mapBig : styles.map}>
        <LooMap
          center={origin}
          centerKey={`${shownArea}-${usingLocation}`}
          pins={items.map(({ bathroom, stats }) => ({
            id: bathroom.id,
            lat: bathroom.lat,
            lng: bathroom.lng,
            score: stats.avgScore,
            promoted: !!promotionFor(bathroom.id),
          }))}
          selectedId={selectedId}
          onSelect={setSelectedId}
          showsUserLocation={status === 'granted'}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={bigMap ? 'Show list' : 'Expand map'}
          onPress={() => setBigMap((v) => !v)}
          style={({ pressed }) => [styles.mapToggle, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name={bigMap ? 'list' : 'expand'} size={20} color={Colors.primaryText} />
        </Pressable>
        {selected ? (
          <View style={styles.preview}>
            <PlaceRow bathroom={selected.bathroom} distanceM={selected.distanceM} />
          </View>
        ) : null}
      </View>

      {bigMap ? null : (
        <FlatList
          data={items}
          refreshControl={refreshControl}
          keyExtractor={({ bathroom }) => bathroom.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stripContent}>
                <Chip
                  icon="swap-vertical"
                  label={sort === 'closest' ? 'Closest' : 'Best rated'}
                  onPress={() => setSort((s) => (s === 'closest' ? 'best' : 'closest'))}
                />
                <Chip label="Open to anyone" selected={filters.has('open')} onPress={() => toggleFilter('open')} />
                {AMENITY_TAGS.map((tag) => (
                  <Chip key={tag.id} label={tag.label} selected={filters.has(tag.id)} onPress={() => toggleFilter(tag.id)} />
                ))}
              </ScrollView>
              {map.state === 'loading' || map.state === 'error' ? (
                <View style={styles.mapNote}>
                  <Txt variant="meta" tone="soft" accessibilityLiveRegion="polite" style={styles.flex}>
                    {map.state === 'loading' ? 'Looking for more bathrooms here…' : "Couldn't load the map's bathrooms."}
                  </Txt>
                  {map.state === 'error' ? <Button small kind="quiet" label="Try again" onPress={map.retry} /> : null}
                </View>
              ) : null}
              {urgent && !searching ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push(`/bathroom/${urgent.bathroom.id}`)}
                  style={({ pressed }) => [styles.urgent, pressed && { opacity: 0.75 }]}
                >
                  <View style={styles.flex}>
                    <Txt variant="strong" tone="onPrimary">
                      Need to go now?
                    </Txt>
                    <Txt variant="meta" tone="onPrimarySoft" numberOfLines={1}>
                      {urgent.bathroom.venue}
                      {urgent.stats.avgScore == null ? ' is the closest open one' : ' is close, open and decent'}
                    </Txt>
                  </View>
                  <Ionicons name="arrow-forward" size={20} color={Colors.onPrimary} />
                </Pressable>
              ) : null}
              {promoted ? <PromotedRow bathroom={promoted.bathroom} distanceM={promoted.distanceM} /> : null}
            </>
          }
          renderItem={({ item }) => <PlaceRow bathroom={item.bathroom} distanceM={item.distanceM} />}
          ItemSeparatorComponent={Divider}
          ListEmptyComponent={
            filters.size > 0 ? (
              <EmptyState
                title="Nothing matches"
                body="No bathroom here has everything you picked."
                action={{ label: 'Clear filters', onPress: () => setFilters(new Set()) }}
              />
            ) : map.state === 'loading' ? null : (
              <EmptyState
                title={searching ? 'Not on the map yet' : 'No bathrooms here yet'}
                body="Add the first one, or pick a city above to look around."
                action={{ label: 'Add a bathroom', onPress: () => router.push('/rank') }}
              />
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: Colors.background },
  top: { paddingHorizontal: Space.lg, gap: Space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -Space.sm },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    height: 46,
    paddingHorizontal: Space.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.sunken,
  },
  searchInput: { flex: 1, height: 46, fontFamily: Font.regular, fontSize: 16, color: Colors.ink },
  strip: { flexGrow: 0, flexShrink: 0 },
  stripContent: { gap: Space.sm, paddingHorizontal: Space.lg, paddingVertical: Space.md },
  map: { height: '30%', minHeight: 180, overflow: 'hidden' },
  mapBig: { flex: 1, overflow: 'hidden' },
  mapToggle: {
    position: 'absolute',
    top: Space.md,
    right: Space.md,
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  preview: {
    position: 'absolute',
    left: Space.md,
    right: Space.md,
    bottom: Space.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
    overflow: 'hidden',
  },
  mapNote: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 36, paddingHorizontal: Space.lg, paddingBottom: Space.sm },
  urgent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginHorizontal: Space.md,
    padding: Space.md,
    paddingHorizontal: Space.lg,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
  },
});
