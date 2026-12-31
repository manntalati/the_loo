import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Browse } from '@/components/nearby/Browse';
import { SearchResults } from '@/components/nearby/SearchResults';
import { IconButton } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import { Wordmark } from '@/components/ui/Eyes';
import { FEATURED_CITIES, findCity } from '@/lib/cities';
import type { LatLng } from '@/lib/geo';
import type { PlaceType } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useLocation } from '@/store/LocationContext';
import { Colors, Font, Radius, Space } from '@/theme';

const HERE = 'Near me';
const THIS_AREA = 'This area';

/** The home screen: what's around, or search results once someone taps the search box. */
export default function NearbyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { me } = useAppStore();
  const { location, status, locate } = useLocation();
  const input = useRef<TextInputInstance>(null);

  const [area, setArea] = useState(HERE);
  /** Where `area` is, when it's a place we looked up instead of one of our cities. */
  const [spot, setSpot] = useState<LatLng | null>(null);
  const [kinds, setKinds] = useState<ReadonlySet<PlaceType>>(new Set<PlaceType>());
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [moves, setMoves] = useState(0);
  /** They tapped Near me, and we haven't got them there yet. */
  const [wantsHere, setWantsHere] = useState(false);

  // Never blocked on permission: the home city until there's a location.
  const homeCity = findCity(me.city)?.name ?? FEATURED_CITIES[0];
  const usingLocation = area === HERE && location != null;
  const shownArea = area === HERE && !location && status !== 'checking' ? homeCity : area;
  const origin = useMemo(
    () => (usingLocation ? location : (spot ?? findCity(shownArea) ?? findCity(homeCity)!)),
    [usingLocation, location, spot, shownArea, homeCity],
  );

  const stopSearching = useCallback(() => {
    input.current?.blur();
    setSearching(false);
    setQuery('');
  }, []);
  const moveTo = useCallback(
    (name: string, at?: LatLng) => {
      // Tapping the chip for a looked-up place again shouldn't lose where it is.
      if (at || name !== area) setSpot(at ?? null);
      setArea(name);
      // Even for the same place again, in case the map has been dragged away from it.
      setMoves((n) => n + 1);
      setWantsHere(false);
    },
    [area],
  );
  const goTo = useCallback(
    (name: string, at?: LatLng) => {
      stopSearching();
      if (name !== HERE) return moveTo(name, at);
      // Stays where it is until there's somewhere to go.
      setWantsHere(true);
      locate();
    },
    [locate, moveTo, stopSearching],
  );
  // Also when they come back from Settings, having allowed it there.
  useEffect(() => {
    if (wantsHere && status === 'granted') moveTo(HERE);
  }, [wantsHere, status, moveTo]);
  /** Looks around wherever the map has been dragged to, and leaves the map alone. */
  const searchHere = useCallback((at: LatLng) => {
    setSpot(at);
    setArea(THIS_AREA);
    setWantsHere(false);
  }, []);
  const mapKey = useRef('');
  if (area !== THIS_AREA) mapKey.current = `${shownArea}-${usingLocation}-${moves}`;

  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + Space.sm }]}>
        <View style={styles.titleRow}>
          <Wordmark size={30} />
          <View style={styles.titleActions}>
            <IconButton icon="car-outline" label="Plan a road trip" color={Colors.primaryText} onPress={() => router.push('/trip')} />
            <IconButton icon="keypad-outline" label="Door codes" color={Colors.primaryText} onPress={() => router.push('/codes')} />
          </View>
        </View>
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={Colors.inkFaint} />
            <TextInput
              ref={input}
              value={query}
              onFocus={() => setSearching(true)}
              onPressIn={() => setSearching(true)}
              onChangeText={setQuery}
              placeholder="Search a place or city"
              placeholderTextColor={Colors.inkFaint}
              accessibilityLabel="Search bathrooms"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.searchInput}
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12} onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={18} color={Colors.inkFaint} />
              </Pressable>
            ) : null}
          </View>
          {searching ? (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={stopSearching}>
              <Txt variant="strong" tone="primary">
                Cancel
              </Txt>
            </Pressable>
          ) : null}
        </View>
      </View>
      {/* Hidden, not removed, so leaving search doesn't reload the map. */}
      <View style={[styles.body, searching && styles.hidden]}>
        <Browse
          here={HERE}
          area={shownArea}
          homeCity={homeCity}
          origin={origin}
          settled={area !== HERE || usingLocation || status !== 'checking'}
          finding={wantsHere && status === 'locating'}
          explain={wantsHere}
          showsUserLocation={location != null}
          mapKey={mapKey.current}
          kinds={kinds}
          onKinds={setKinds}
          onArea={goTo}
          onSearchHere={searchHere}
        />
      </View>
      {searching ? (
        <SearchResults
          query={query}
          origin={origin}
          onCity={goTo}
          onType={(type) => {
            setKinds(new Set([type]));
            stopSearching();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  top: { paddingHorizontal: Space.lg, gap: Space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -Space.sm },
  titleActions: { flexDirection: 'row' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    height: 46,
    paddingHorizontal: Space.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.sunken,
  },
  searchInput: { flex: 1, height: 46, fontFamily: Font.regular, fontSize: 16, color: Colors.ink },
  body: { flex: 1 },
  hidden: { display: 'none' },
});
