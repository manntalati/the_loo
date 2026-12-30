import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import type { LooMapProps, MapPin } from '@/components/map/types';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Colors } from '@/theme';

/** Long enough for a new pin to draw itself once. */
const DRAW_MS = 500;

interface PinProps {
  pin: MapPin;
  selected: boolean;
  onSelect?: (id: string | null) => void;
}

const Pin = memo(function Pin({ pin, selected, onSelect }: PinProps) {
  // Left on, this redraws every pin on every frame, which makes the whole app crawl.
  const [drawing, setDrawing] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setDrawing(false), DRAW_MS);
    return () => clearTimeout(timer);
  }, []);
  // Unranked places are dots, so ranked ones stand out.
  const dot = pin.score == null && !selected && !pin.promoted;
  return (
    <Marker
      coordinate={{ latitude: pin.lat, longitude: pin.lng }}
      zIndex={selected ? 3 : pin.promoted ? 2 : dot ? 0 : 1}
      onPress={() => onSelect?.(pin.id)}
      tracksViewChanges={drawing}
    >
      {dot ? (
        <View style={styles.dotTarget}>
          <View style={styles.dot} />
        </View>
      ) : (
        <View style={[styles.pin, pin.promoted && styles.promoted, selected && styles.selected]}>
          <ScoreTile score={pin.score} size={selected ? 42 : 32} />
        </View>
      )}
    </Marker>
  );
});

/** Apple Maps on iOS, Google Maps on Android. LooMap.web.tsx is the web version. */
export default function LooMap({
  center,
  centerKey,
  pins = [],
  selectedId,
  onSelect,
  onCenterChange,
  showsUserLocation,
  route,
  routeIsRough,
  span = 0.03,
}: LooMapProps) {
  const ref = useRef<MapView>(null);
  const region = { latitude: center.lat, longitude: center.lng, latitudeDelta: span, longitudeDelta: span };
  const target = useRef(region);
  target.current = region;

  // A map that's hidden has no size to zoom to, so it moves once it's showing.
  const showing = useRef(false);
  const owed = useRef(false);
  const goToCenter = () => {
    owed.current = !showing.current;
    if (showing.current) ref.current?.animateToRegion(target.current, 400);
  };
  useEffect(goToCenter, [centerKey]);

  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      initialRegion={region}
      onLayout={({ nativeEvent: { layout } }) => {
        showing.current = layout.width > 0 && layout.height > 0;
        if (owed.current) goToCenter();
      }}
      showsUserLocation={showsUserLocation}
      showsPointsOfInterests={false}
      onPress={(e) => {
        if (e.nativeEvent.action !== 'marker-press') onSelect?.(null);
      }}
      onRegionChangeComplete={(r) => onCenterChange?.({ lat: r.latitude, lng: r.longitude })}
    >
      {route && route.length > 1 ? (
        <>
          <Polyline
            coordinates={route.map((p) => ({ latitude: p.lat, longitude: p.lng }))}
            strokeColor={Colors.primary}
            strokeWidth={4}
            lineDashPattern={routeIsRough ? [10, 8] : undefined}
          />
          {[route[0], route[route.length - 1]].map((p, i) => (
            <Marker key={`end-${i}-${p.lat},${p.lng}`} coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={0} tappable={false}>
              <View style={styles.end} />
            </Marker>
          ))}
        </>
      ) : null}
      {pins.map((pin) => {
        const selected = pin.id === selectedId;
        // Native markers cache their picture, so a new look needs a new key.
        return <Pin key={`${pin.id}-${pin.score?.toFixed(1)}-${selected}-${!!pin.promoted}`} pin={pin} selected={selected} onSelect={onSelect} />;
      })}
    </MapView>
  );
}

const styles = StyleSheet.create({
  pin: { padding: 2, borderRadius: 11, backgroundColor: Colors.surface },
  promoted: { backgroundColor: Colors.promo, padding: 3 },
  selected: { padding: 3 },
  end: { width: 14, height: 14, borderRadius: 7, borderWidth: 4, borderColor: Colors.primary, backgroundColor: Colors.surface },
  dotTarget: { padding: 9 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: Colors.surface, backgroundColor: Colors.primary },
});
