import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openNowNote, UnknownHeading, urgentLine } from '@/components/hours/OpenNow';
import LooMap from '@/components/map/LooMap';
import { useMapPlaces, usePlacesOfKind } from '@/components/map/useMapPlaces';
import { OnlyMatches } from '@/components/needs/OnlyMatches';
import { PlaceRow, PromotedRow } from '@/components/place/PlaceRow';
import { TypePicker } from '@/components/place/TypePicker';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Divider, EmptyState, LinkRow } from '@/components/ui/Layout';
import { LocationHelp } from '@/components/ui/LocationHelp';
import { Txt } from '@/components/ui/Txt';
import { COMMON_TYPES, PLACE_TYPES } from '@/constants/places';
import { AMENITY_TAGS } from '@/constants/tags';
import { usePullToRefresh } from '@/components/ui/refresh';
import { FEATURED_CITIES } from '@/lib/cities';
import { plural } from '@/lib/format';
import { distanceMeters, type LatLng } from '@/lib/geo';
import { noUseNow } from '@/lib/hours';
import { arrange, describeMatch, MATCH_HEADING, urgentOrder } from '@/lib/needs';
import { isUnconfirmed, spreadPins } from '@/lib/places';
import type { PlaceType } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useHours, useOpenNow } from '@/store/hours';
import { useKnownNear, useNeeds } from '@/store/needs';
import { useFirstUsable } from '@/store/status';
import { Colors, Radius, Space } from '@/theme';

const NEARBY_RADIUS_M = 40_000;
/** The urgent pick is the closest place open to anyone that isn't known to be worse than this. */
const DECENT_SCORE = 5;
/** How many of those to check for being closed or out of order right now. */
const URGENT_CHOICES = 20;
/** More than this and the map is all pins. */
const MAX_PINS = 100;
/** Drag the map further than this and it offers to look there. */
const MOVED_M = 1000;

type Sort = 'closest' | 'best';

interface BrowseProps {
  /** The chip for wherever the phone is. */
  here: string;
  area: string;
  homeCity: string;
  origin: LatLng;
  /** False until we know where to look, so it doesn't load one city and then another. */
  settled: boolean;
  /** Working out where the phone is, because they asked. */
  finding: boolean;
  /** They asked, so say why if it didn't work. */
  explain: boolean;
  showsUserLocation: boolean;
  /** Moves the map whenever it changes. */
  mapKey: string;
  kinds: ReadonlySet<PlaceType>;
  onKinds: (kinds: ReadonlySet<PlaceType>) => void;
  onArea: (name: string) => void;
  onSearchHere: (at: LatLng) => void;
}

/** The map and list around one spot. Memoized, so typing in the search box never redraws it. */
export const Browse = memo(function Browse({
  here,
  area,
  homeCity,
  origin,
  settled,
  finding,
  explain,
  showsUserLocation,
  mapKey,
  kinds,
  onKinds,
  onArea,
  onSearchHere,
}: BrowseProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { bathrooms, statsFor, promotionFor } = useAppStore();
  const { needs, onlyMatches, setOnlyMatches } = useNeeds();
  const [filters, setFilters] = useState<ReadonlySet<string>>(new Set<string>());
  const [sort, setSort] = useState<Sort>('closest');
  const [bigMap, setBigMap] = useState(false);
  const [picking, setPicking] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The middle of the map, once it has been dragged. */
  const [middle, setMiddle] = useState<LatLng | null>(null);
  useEffect(() => setMiddle(null), [mapKey]);
  const refreshControl = usePullToRefresh();
  const map = useMapPlaces(settled ? origin : null);
  usePlacesOfKind(settled ? origin : null, kinds);
  useKnownNear(settled ? origin : null);

  const { statusOf, clockOf } = useHours();
  const around = useMemo(() => {
    return bathrooms
      .map((bathroom) => ({
        bathroom,
        stats: statsFor(bathroom.id),
        distanceM: distanceMeters(origin, bathroom),
      }))
      .filter(({ bathroom, stats, distanceM }) => {
        if (distanceM > NEARBY_RADIUS_M) return false;
        if (kinds.size > 0 && !kinds.has(bathroom.placeType)) return false;
        for (const id of filters) {
          if (id === 'opennow') continue; // See useOpenNow.
          if (id === 'confirmed' ? isUnconfirmed(bathroom, stats.ratingCount) : id === 'open' ? bathroom.access !== 'public' : !stats.amenities.includes(id)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sort === 'closest'
          ? a.distanceM - b.distanceM
          : (b.stats.avgScore ?? -1) - (a.stats.avgScore ?? -1),
      );
  }, [bathrooms, statsFor, origin, filters, kinds, sort]);
  const openNow = filters.has('opennow');
  const { items: found, open: openCount } = useOpenNow(around, openNow);
  // By what I need first. In each group, what's known to be open stays ahead of the rest.
  const all = useMemo(() => arrange(found, needs), [found, needs]);
  const matching = useMemo(() => all.filter((p) => p.match === 'all'), [all]);
  const items = onlyMatches ? matching : all;

  const pins = useMemo(
    () =>
      spreadPins(items, MAX_PINS).map(
        ({ bathroom, stats }) => ({
          id: bathroom.id,
          lat: bathroom.lat,
          lng: bathroom.lng,
          score: stats.avgScore,
          promoted: !!promotionFor(bathroom.id),
        }),
      ),
    [items, promotionFor],
  );
  const promoted = items.find(({ bathroom }) => promotionFor(bathroom.id));
  const selected = items.find(({ bathroom }) => bathroom.id === selectedId);
  const urgent = useFirstUsable(
    urgentOrder(
      items.filter(({ bathroom, stats }) => bathroom.access === 'public' && !noUseNow(statusOf(bathroom)) && !isUnconfirmed(bathroom, stats.ratingCount)),
      ({ stats }) => (stats.avgScore ?? DECENT_SCORE) >= DECENT_SCORE,
    ).slice(0, URGENT_CHOICES),
  );

  const toggleFilter = (id: string) =>
    setFilters((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const toggleKind = (id: PlaceType) => {
    const next = new Set(kinds);
    if (!next.delete(id)) next.add(id);
    onKinds(next);
  };

  // Whatever is picked shows first, even when it isn't one of the usual choices.
  const cityChips = [here, ...new Set([...(area === here ? [] : [area]), homeCity, ...FEATURED_CITIES])];
  const typeChips = [...new Set([...kinds, ...COMMON_TYPES])];
  const addPlace = () => router.push({ pathname: '/rank', params: { add: '1' } });

  return (
    <View style={styles.flex}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.stripContent}>
        {cityChips.map((name) => (
          <Chip
            key={name}
            label={name === here && finding ? 'Finding you…' : name}
            icon={name === here ? 'navigate-outline' : undefined}
            selected={area === name}
            onPress={() => {
              setSelectedId(null);
              onArea(name);
            }}
          />
        ))}
      </ScrollView>
      {explain ? (
        <View style={styles.links}>
          <LocationHelp />
        </View>
      ) : null}

      <View style={bigMap ? styles.mapBig : styles.map}>
        <LooMap
          center={origin}
          centerKey={mapKey}
          pins={pins}
          span={0.012}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onCenterChange={setMiddle}
          showsUserLocation={showsUserLocation}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={bigMap ? 'Show list' : 'Expand map'}
          onPress={() => setBigMap((v) => !v)}
          style={({ pressed }) => [styles.mapToggle, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name={bigMap ? 'list' : 'expand'} size={20} color={Colors.primaryText} />
        </Pressable>
        {middle && distanceMeters(middle, origin) > MOVED_M ? (
          <Button
            small
            icon="search"
            label="Search this area"
            style={styles.searchHere}
            onPress={() => {
              setSelectedId(null);
              onSearchHere(middle);
            }}
          />
        ) : null}
        {selected ? (
          <View style={styles.preview}>
            <PlaceRow bathroom={selected.bathroom} distanceM={selected.distanceM} showNeeds />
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
                <Chip icon="time-outline" label="Open now" selected={openNow} onPress={() => toggleFilter('opennow')} />
                <Chip
                  icon="options-outline"
                  label={kinds.size > 0 ? plural(kinds.size, 'type') : 'All types'}
                  selected={kinds.size > 0}
                  onPress={() => setPicking(true)}
                />
                <Chip
                  icon="checkbox-outline"
                  label={needs.length > 0 ? `My needs, ${needs.length}` : 'My needs'}
                  selected={needs.length > 0}
                  onPress={() => router.push('/needs')}
                />
                {typeChips.map((id) => (
                  <Chip key={id} label={PLACE_TYPES[id].label} icon={PLACE_TYPES[id].icon} selected={kinds.has(id)} onPress={() => toggleKind(id)} />
                ))}
                <Chip label="Confirmed" selected={filters.has('confirmed')} onPress={() => toggleFilter('confirmed')} />
                <Chip label="Open to anyone" selected={filters.has('open')} onPress={() => toggleFilter('open')} />
                {AMENITY_TAGS.map((tag) => (
                  <Chip key={tag.id} label={tag.label} selected={filters.has(tag.id)} onPress={() => toggleFilter(tag.id)} />
                ))}
              </ScrollView>
              <OnlyMatches matches={matching.length} others={all.length - matching.length} />
              {map.state === 'loading' || map.state === 'error' ? (
                <View style={styles.mapNote}>
                  <Txt variant="meta" tone="soft" accessibilityLiveRegion="polite" style={styles.flex}>
                    {map.state === 'loading' ? 'Looking for more bathrooms here…' : "Couldn't load the map's bathrooms."}
                  </Txt>
                  {map.state === 'error' ? <Button small kind="quiet" label="Try again" onPress={map.retry} /> : null}
                </View>
              ) : null}
              {urgent ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push(`/bathroom/${urgent.bathroom.id}`)}
                  style={({ pressed }) => [styles.urgent, pressed && { opacity: 0.75 }]}
                >
                  <View style={styles.flex}>
                    <Txt variant="strong" tone="onPrimary">
                      Need to go now?
                    </Txt>
                    <Txt variant="meta" tone="onPrimarySoft" numberOfLines={2}>
                      {urgentLine(urgent, statusOf(urgent.bathroom), clockOf(urgent.bathroom))}
                    </Txt>
                    {urgent.match ? (
                      <Txt variant="meta" tone="onPrimarySoft">
                        {describeMatch(needs, urgent.stats)}
                      </Txt>
                    ) : null}
                  </View>
                  <Ionicons name="arrow-forward" size={20} color={Colors.onPrimary} />
                </Pressable>
              ) : null}
              {openNow && items.length > 0 ? (
                <Txt variant="meta" tone="soft" accessibilityLiveRegion="polite" style={styles.openNote}>
                  {openNowNote(needs.length ? items.filter(({ bathroom }) => statusOf(bathroom)?.open).length : openCount, items.length, needs.length > 0)}
                </Txt>
              ) : null}
              {promoted ? <PromotedRow bathroom={promoted.bathroom} distanceM={promoted.distanceM} showNeeds /> : null}
            </>
          }
          renderItem={({ item, index }) => (
            <>
              {item.match && item.match !== items[index - 1]?.match ? (
                <Txt variant="heading" style={styles.group}>
                  {MATCH_HEADING[item.match]}
                </Txt>
              ) : null}
              {openNow && !item.match && index === openCount && index > 0 ? <UnknownHeading /> : null}
              <PlaceRow bathroom={item.bathroom} distanceM={item.distanceM} showNeeds />
            </>
          )}
          ItemSeparatorComponent={Divider}
          ListFooterComponent={
            items.length > 0 ? (
              <View style={styles.links}>
                <LinkRow
                  icon="add-circle-outline"
                  title="Know one that isn't here?"
                  detail="Put a bathroom on the map"
                  onPress={addPlace}
                />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            onlyMatches && all.length > 0 ? (
              <EmptyState
                title="No confirmed matches here"
                body={`Nobody has confirmed what you need at the ${plural(all.length, 'place')} here. Most haven't been checked.`}
                action={{ label: 'Show them anyway', onPress: () => setOnlyMatches(false) }}
              />
            ) : filters.size + kinds.size > 0 ? (
              <EmptyState
                title="Nothing matches"
                body="No bathroom here has everything you picked."
                action={{ label: 'Clear filters', onPress: () => (setFilters(new Set()), onKinds(new Set())) }}
              />
            ) : map.state === 'loading' ? undefined : (
              <EmptyState
                title="No bathrooms here yet"
                body="Add the first one, or pick a city to look around."
                action={{ label: 'Add a bathroom', onPress: addPlace }}
              />
            )
          }
        />
      )}
      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <View style={[styles.sheet, { paddingTop: insets.top + Space.sm }]}>
          <View style={styles.sheetHead}>
            <Txt variant="title" style={styles.flex}>
              Kinds of place
            </Txt>
            {kinds.size > 0 ? <Button small kind="quiet" label="Clear" onPress={() => onKinds(new Set())} /> : null}
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <TypePicker selected={kinds} onPress={toggleKind} />
          </ScrollView>
          <View style={[styles.sheetFoot, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
            <Button label={kinds.size > 0 ? `Show ${plural(items.length, 'place')}` : 'Show everything'} onPress={() => setPicking(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  searchHere: { position: 'absolute', top: Space.md, alignSelf: 'center' },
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
  sheet: { flex: 1, backgroundColor: Colors.background },
  sheetHead: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: Space.lg },
  sheetBody: { padding: Space.lg, paddingBottom: Space.xl },
  sheetFoot: { padding: Space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.line },
  links: { paddingHorizontal: Space.lg },
  group: { paddingHorizontal: Space.lg, paddingTop: Space.lg, paddingBottom: Space.xs },
  openNote: { paddingHorizontal: Space.lg, paddingVertical: Space.sm },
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
