import { useEffect, useState } from 'react';
import { FlatList, Modal, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlaceSearch } from '@/components/map/useMapPlaces';
import { PlaceRow } from '@/components/place/PlaceRow';
import { IconButton } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Divider, LinkRow } from '@/components/ui/Layout';
import { LocationHelp } from '@/components/ui/LocationHelp';
import { Txt } from '@/components/ui/Txt';
import { findSpot } from '@/lib/area';
import { searchCities } from '@/lib/cities';
import type { LatLng } from '@/lib/geo';
import { useLocation } from '@/store/LocationContext';
import type { TripPoint } from '@/store/trips';
import { Colors, Space } from '@/theme';

interface PointPickerProps {
  title: string;
  /** Searches the closest places to here first. */
  near?: LatLng;
  onPick: (point: TripPoint) => void;
  onClose: () => void;
}

/** Full screen search for one end of a trip: where the phone is, a city, or any place we know. */
export function PointPicker({ title, near, onPick, onClose }: PointPickerProps) {
  const insets = useSafeAreaInsets();
  const { location, status, locate } = useLocation();
  const [query, setQuery] = useState('');
  const [wantsHere, setWantsHere] = useState(false);
  const [notFound, setNotFound] = useState<string | null>(null);
  const { results, totals, searching, failed } = usePlaceSearch(query, near, 20);
  const typed = query.trim();
  const cities = searchCities(typed, 6);

  useEffect(() => {
    if (wantsHere && location && status === 'granted') onPick({ ...location, name: 'My location', here: true });
  }, [wantsHere, location, status, onPick]);

  const lookUp = async () => {
    const spot = await findSpot(typed);
    if (spot) onPick({ ...spot, name: typed });
    else setNotFound(typed);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingTop: insets.top + Space.sm }]}>
        <View style={styles.head}>
          <Txt variant="title" style={styles.flex}>
            {title}
          </Txt>
          <IconButton icon="close" label="Close" color={Colors.primaryText} onPress={onClose} />
        </View>
        <View style={styles.search}>
          <Field label="City or place" value={query} onChangeText={setQuery} placeholder="Chicago, or a place's name" autoCorrect={false} autoFocus returnKeyType="search" />
        </View>
        <FlatList
          data={typed ? (results ?? []) : []}
          keyExtractor={({ bathroom }) => bathroom.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ItemSeparatorComponent={Divider}
          renderItem={({ item: { bathroom, distanceM } }) => (
            <PlaceRow
              bathroom={bathroom}
              totals={totals[bathroom.id]}
              distanceM={distanceM}
              showCity
              onPress={() => onPick({ lat: bathroom.lat, lng: bathroom.lng, name: bathroom.venue })}
            />
          )}
          ListHeaderComponent={
            <View style={styles.links}>
              {typed ? null : (
                <LinkRow
                  icon="navigate-outline"
                  title="My location"
                  detail={wantsHere && status === 'locating' ? 'Finding you…' : 'Where you are now'}
                  onPress={() => {
                    setWantsHere(true);
                    locate();
                  }}
                />
              )}
              {wantsHere && !typed ? <LocationHelp /> : null}
              {cities.map((city) => (
                <LinkRow
                  key={`${city.name}-${city.region}`}
                  icon="business-outline"
                  title={city.name}
                  detail={city.region}
                  onPress={() => onPick({ lat: city.lat, lng: city.lng, name: city.name })}
                />
              ))}
              {typed && cities.length === 0 && Platform.OS !== 'web' ? (
                <LinkRow
                  icon="map-outline"
                  title={`Use "${typed}"`}
                  detail={notFound === typed ? "Couldn't find that on the map" : 'A town, address or landmark'}
                  onPress={lookUp}
                />
              ) : null}
            </View>
          }
          ListEmptyComponent={
            typed && cities.length === 0 ? (
              <Txt tone="soft" accessibilityLiveRegion="polite" style={styles.note}>
                {searching ? 'Searching…' : failed ? "Couldn't search every place. Check your connection." : "We don't know that one. Try the nearest city."}
              </Txt>
            ) : undefined
          }
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { flex: 1, backgroundColor: Colors.background },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: Space.lg, paddingRight: Space.sm },
  search: { paddingHorizontal: Space.lg, paddingVertical: Space.sm },
  links: { paddingHorizontal: Space.lg },
  note: { padding: Space.lg },
});
