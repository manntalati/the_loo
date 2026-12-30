import L from 'leaflet';
import { useEffect, useRef } from 'react';

import type { LooMapProps, MapPin } from '@/components/map/types';
import { formatScore } from '@/lib/format';
import { useLocation } from '@/store/LocationContext';
import { Colors, scoreTone } from '@/theme';

import 'leaflet/dist/leaflet.css';

// CARTO serves placeholder tiles without a key. Keys are free at carto.com/basemaps/apikey.
const KEY = process.env.EXPO_PUBLIC_CARTO_KEY?.trim();
const TILES = `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png${KEY ? `?key=${encodeURIComponent(KEY)}` : ''}`;
const CREDIT = '&copy; OpenStreetMap contributors &copy; CARTO';

/** The same tile the phone map draws, as HTML. Only ever holds a formatted number. */
function pinIcon(pin: MapPin, selected: boolean): L.DivIcon {
  if (pin.score == null && !selected && !pin.promoted) {
    // The icon is bigger than the dot so it's easy to tap.
    return L.divIcon({
      className: '',
      iconSize: [30, 30],
      html: `<div style="width:12px;height:12px;margin:9px;box-sizing:border-box;border-radius:6px;background:${Colors.primary};border:2px solid ${Colors.surface};box-shadow:0 0 0 1px ${Colors.line}"></div>`,
    });
  }
  const size = selected ? 42 : 32;
  const tone = pin.score == null ? { fill: Colors.surface, text: Colors.inkFaint } : scoreTone(pin.score);
  const edge = pin.promoted ? Colors.promo : Colors.surface;
  const label = pin.score == null ? '–' : formatScore(pin.score);
  return L.divIcon({
    className: '',
    iconSize: [size + 6, size + 6],
    html: `<div style="box-sizing:border-box;width:${size + 6}px;height:${size + 6}px;padding:3px;border-radius:11px;background:${edge};box-shadow:0 0 0 1px ${Colors.line}"><div style="height:100%;border-radius:8px;display:flex;align-items:center;justify-content:center;background:${tone.fill};color:${tone.text};font:700 ${Math.round(size * 0.38)}px FamiljenGrotesk_700Bold,sans-serif">${label}</div></div>`,
  });
}

/** react-native-maps has no web version, so the web app draws the same map with Leaflet. */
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
  const { location } = useLocation();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  /** Asked to move while hidden. Leaflet can't work out a zoom for a map with no size. */
  const owed = useRef(false);
  // Read inside map events, which are only wired up once.
  const latest = useRef({ center, span, onSelect, onCenterChange });
  latest.current = { center, span, onSelect, onCenterChange };

  /** Catches up with the box's size. False while the map is hidden. */
  const measure = () => {
    if (!map.current || !box.current?.clientWidth || !box.current.clientHeight) return false;
    map.current.invalidateSize({ animate: false });
    return true;
  };
  const goToCenter = () => {
    owed.current = !measure();
    if (owed.current) return;
    const { center: c, span: s } = latest.current;
    map.current?.fitBounds(
      [
        [c.lat - s / 2, c.lng - s / 2],
        [c.lat + s / 2, c.lng + s / 2],
      ],
      { animate: false },
    );
  };

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: false, preferCanvas: true, minZoom: 3 });
    m.attributionControl.setPrefix(false);
    L.tileLayer(TILES, { maxZoom: 19, attribution: CREDIT }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    m.on('click', () => latest.current.onSelect?.(null));
    m.on('dragend zoomend', () => {
      const { lat, lng } = m.getCenter();
      latest.current.onCenterChange?.({ lat, lng });
    });
    const resize = new ResizeObserver(() => (owed.current ? goToCenter() : measure()));
    resize.observe(box.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(goToCenter, [centerKey]);

  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    for (const pin of pins) {
      const selected = pin.id === selectedId;
      L.marker([pin.lat, pin.lng], {
        icon: pinIcon(pin, selected),
        alt: pin.score == null ? 'Bathroom, not ranked' : `Bathroom, ${formatScore(pin.score)}`,
        zIndexOffset: selected ? 2000 : pin.promoted ? 1000 : pin.score == null ? 0 : 500,
      })
        .on('click', () => latest.current.onSelect?.(pin.id))
        .addTo(group);
    }
    if (showsUserLocation && location) {
      L.circleMarker([location.lat, location.lng], { radius: 7, color: Colors.surface, weight: 3, fillColor: Colors.primary, fillOpacity: 1, interactive: false }).addTo(group);
    }
  }, [pins, selectedId, showsUserLocation, location]);

  useEffect(() => {
    if (!map.current || !route || route.length < 2) return;
    const line = route.map((p): [number, number] => [p.lat, p.lng]);
    const drawn = L.layerGroup([
      L.polyline(line, { color: Colors.primary, weight: 4, dashArray: routeIsRough ? '10 8' : undefined, interactive: false }),
      ...[line[0], line[line.length - 1]].map((end) =>
        L.circleMarker(end, { radius: 6, color: Colors.primary, weight: 4, fillColor: Colors.surface, fillOpacity: 1, interactive: false }),
      ),
    ]).addTo(map.current);
    return () => void drawn.remove();
  }, [route, routeIsRough]);

  // isolation keeps Leaflet's own stacking from covering the app's buttons.
  return <div ref={box} style={{ position: 'absolute', inset: 0, isolation: 'isolate', background: Colors.sunken }} />;
}
