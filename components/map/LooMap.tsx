import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import type { LooMapProps } from '@/components/map/types';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Colors } from '@/theme';

/** Apple Maps on iOS, Google Maps on Android. LooMap.web.tsx is the web version. */
export default function LooMap({
  center,
  centerKey,
  pins = [],
  selectedId,
  onSelect,
  onCenterChange,
  showsUserLocation,
  span = 0.03,
}: LooMapProps) {
  const ref = useRef<MapView>(null);
  const region = { latitude: center.lat, longitude: center.lng, latitudeDelta: span, longitudeDelta: span };
  const target = useRef(region);
  target.current = region;

  useEffect(() => {
    ref.current?.animateToRegion(target.current, 400);
  }, [centerKey]);

  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      initialRegion={region}
      showsUserLocation={showsUserLocation}
      showsPointsOfInterest={false}
      onPress={(e) => {
        if (e.nativeEvent.action !== 'marker-press') onSelect?.(null);
      }}
      onRegionChangeComplete={(r) => onCenterChange?.({ lat: r.latitude, lng: r.longitude })}
    >
      {pins.map((pin) => {
        const selected = pin.id === selectedId;
        return (
          <Marker
            // Native markers cache their picture, so a new look needs a new key.
            key={`${pin.id}-${pin.score?.toFixed(1)}-${selected}-${!!pin.promoted}`}
            coordinate={{ latitude: pin.lat, longitude: pin.lng }}
            zIndex={selected ? 2 : pin.promoted ? 1 : 0}
            onPress={() => onSelect?.(pin.id)}
          >
            <View style={[styles.pin, pin.promoted && styles.promoted, selected && styles.selected]}>
              <ScoreTile score={pin.score} size={selected ? 42 : 32} />
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}

const styles = StyleSheet.create({
  pin: { padding: 2, borderRadius: 11, backgroundColor: Colors.surface },
  promoted: { backgroundColor: Colors.promo, padding: 3 },
  selected: { padding: 3 },
});
