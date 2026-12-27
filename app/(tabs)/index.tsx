import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import LooMap from '@/components/map/LooMap';
import { PlaceRow, PromotedRow } from '@/components/place/PlaceRow';
import { Button, IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Divider, EmptyState, LinkRow } from '@/components/ui/Layout';
import { usePullToRefresh } from '@/components/ui/refresh';
import { Txt } from '@/components/ui/Txt';
import { Wordmark } from '@/components/ui/Eyes';
import { PLACE_TYPES } from '@/constants/places';
import { AMENITY_TAGS } from '@/constants/tags';
import { findSpot } from '@/lib/area';
import { FEATURED_CITIES, findCity, fold, searchCities } from '@/lib/cities';
import { distanceMeters, type LatLng } from '@/lib/geo';
import { isUnconfirmed } from '@/lib/places';
import type { PlaceType } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useMapPlaces, usePlaceSearch } from '@/components/map/useMapPlaces';
import { useLocation } from '@/store/LocationContext';
import { Colors, Font, Radius, Space } from '@/theme';

const HERE = 'Near me';
const NEARBY_RADIUS_M = 40_000;
/** The urgent pick is the closest place open to anyone that isn't known to be worse than this. */
const DECENT_SCORE = 5;
/** More than this and the map is all pins. */
const MAX_PINS = 80;
const KIND_FILTERS: PlaceType[] = ['gas', 'restaurant', 'cafe', 'shop', 'transit', 'library', 'hotel', 'venue'];

type Sort = 'closest' | 'best';

export default function NearbyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { bathrooms, statsFor, promotionFor, me } = useAppStore();
  const { location, status, locate } = useLocation();

  const [area, setArea] = useState(HERE);
  /** Where `area` is, when it's a place we looked up instead of one of our cities. */
  const [spot, setSpot] = useState<LatLng | null>(null);
  const [kinds, setKinds] = useState<ReadonlySet<PlaceType>>(new Set<PlaceType>());
  const [notFound, setNotFound] = useState(false);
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
  const homeCity = findCity(me.city)?.name ?? FEATURED_CITIES[0];
  const usingLocation = area === HERE && location != null;
  const shownArea = area === HERE && status === 'unavailable' ? homeCity : area;
  const origin = usingLocation ? location : (spot ?? findCity(shownArea) ?? findCity(homeCity)!);
  const searching = query.trim().length > 0;
  const cityMatches = searchCities(query);
  usePlaceSearch(query, origin);

  const goTo = (name: string, at: LatLng | null = null) => {
    if (name === HERE) locate();
    setArea(name);
    setSpot(at);
    setSelectedId(null);
    setNotFound(false);
    setQuery('');
  };
  const lookUp = async () => {
    const name = query.trim();
    const found = await findSpot(name);
    if (found) goTo(name, found);
    else setNotFound(true);
  };

  // Wait to know where we are, so it doesn't load the home city first and then here.
  const settled = area !== HERE || usingLocation || status === 'unavailable';
  const map = useMapPlaces(settled ? origin : null);

  const items = useMemo(() => {
    const q = fold(query);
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
          if (!fold(text).includes(q)) return false;
        } else if (distanceM > NEARBY_RADIUS_M) {
          return false;
        }
        if (kinds.size > 0 && !kinds.has(bathroom.placeType)) return false;
        for (const id of filters) {
          if (id === 'confirmed' ? isUnconfirmed(bathroom, stats.ratingCount) : id === 'open' ? bathroom.access !== 'public' : !stats.amenities.includes(id)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sort === 'closest'
          ? a.distanceM - b.distanceM
          : (b.stats.avgScore ?? -1) - (a.stats.avgScore ?? -1),
      );
  }, [bathrooms, statsFor, origin, query, filters, kinds, sort]);

  const pins = useMemo(
    () => (items.length > MAX_PINS ? [...items].sort((a, b) => a.distanceM - b.distanceM).slice(0, MAX_PINS) : items),
    [items],
  );
  const promoted = searching ? undefined : items.find(({ bathroom }) => promotionFor(bathroom.id));
  const selected = items.find(({ bathroom }) => bathroom.id === selectedId);
  const urgent = [...items]
    .sort((a, b) => a.distanceM - b.distanceM)
    .find(({ bathroom, stats }) => bathroom.access === 'public' && !isUnconfirmed(bathroom, stats.ratingCount) && (stats.avgScore ?? DECENT_SCORE) >= DECENT_SCORE);

  const toggleFilter = (id: string) =>
    setFilters((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const toggleKind = (id: PlaceType) =>
    setKinds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // The one you're looking at stays first, even if it isn't a featured one.
  const chips = [HERE, ...new Set([...(shownArea === HERE ? [] : [shownArea]), homeCity, ...FEATURED_CITIES])];
  const addPlace = () => router.push({ pathname: '/rank', params: { add: query.trim() || '1' } });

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
            onChangeText={(text) => {
              setQuery(text);
              setNotFound(false);
            }}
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
        {chips.map((name) => (
          <Chip
            key={name}
            label={name}
            icon={name === HERE ? 'navigate-outline' : undefined}
            selected={shownArea === name}
            onPress={() => goTo(name, name === area ? spot : null)}
          />
        ))}
      </ScrollView>

      <View style={bigMap ? styles.mapBig : styles.map}>
        <LooMap
          center={origin}
          centerKey={`${shownArea}-${usingLocation}`}
          pins={pins.map(({ bathroom, stats }) => ({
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
                <Chip label="Confirmed" selected={filters.has('confirmed')} onPress={() => toggleFilter('confirmed')} />
                <Chip label="Open to anyone" selected={filters.has('open')} onPress={() => toggleFilter('open')} />
                {KIND_FILTERS.map((id) => (
                  <Chip key={id} label={PLACE_TYPES[id].label} icon={PLACE_TYPES[id].icon} selected={kinds.has(id)} onPress={() => toggleKind(id)} />
                ))}
                {AMENITY_TAGS.map((tag) => (
                  <Chip key={tag.id} label={tag.label} selected={filters.has(tag.id)} onPress={() => toggleFilter(tag.id)} />
                ))}
              </ScrollView>
              <View style={styles.links}>
                {cityMatches.map((city) => (
                  <LinkRow key={`${city.name}-${city.region}`} icon="business-outline" title={`Go to ${city.name}`} detail={city.region} onPress={() => goTo(city.name)} />
                ))}
                {searching && cityMatches.length === 0 && Platform.OS !== 'web' ? (
                  <LinkRow
                    icon="map-outline"
                    title={`Look around "${query.trim()}"`}
                    detail={notFound ? "Couldn't find that on the map" : 'A town, address or landmark'}
                    onPress={lookUp}
                  />
                ) : null}
              </View>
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
          ListFooterComponent={
            items.length > 0 ? (
              <View style={styles.links}>
                <LinkRow
                  icon="add-circle-outline"
                  title={searching ? `Add "${query.trim()}"` : 'Know one that isn\'t here?'}
                  detail="Put a bathroom on the map"
                  onPress={addPlace}
                />
              </View>
            ) : null
          }
          ListEmptyComponent={
            filters.size + kinds.size > 0 ? (
              <EmptyState
                title="Nothing matches"
                body="No bathroom here has everything you picked."
                action={{ label: 'Clear filters', onPress: () => (setFilters(new Set()), setKinds(new Set())) }}
              />
            ) : map.state === 'loading' ? null : (
              <EmptyState
                title={searching ? 'Not on the map yet' : 'No bathrooms here yet'}
                body="Add the first one, or pick a city to look around."
                action={{ label: 'Add a bathroom', onPress: addPlace }}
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
  links: { paddingHorizontal: Space.lg },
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
