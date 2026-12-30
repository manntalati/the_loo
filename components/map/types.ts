import type { LatLng } from '@/lib/geo';

export interface MapPin extends LatLng {
  id: string;
  score: number | null;
  promoted?: boolean;
}

export interface LooMapProps {
  center: LatLng;
  /** Map moves here whenever this key changes, and only then. */
  centerKey: string;
  pins?: MapPin[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Reports the middle of the map after a pan. Used to place a new bathroom. */
  onCenterChange?: (center: LatLng) => void;
  showsUserLocation?: boolean;
  /** A line to draw under the pins, with a mark at each end. */
  route?: LatLng[];
  /** Draws it dashed, for one that doesn't follow roads. */
  routeIsRough?: boolean;
  /** Degrees of latitude in view. */
  span?: number;
}
