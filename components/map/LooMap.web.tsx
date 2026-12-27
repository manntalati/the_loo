import { Pressable, StyleSheet, View } from 'react-native';

import type { LooMapProps } from '@/components/map/types';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { Colors, Space } from '@/theme';

/**
 * react-native-maps has no web version. The web build is only for previewing the
 * app in a browser, so this plots pins to scale on a plain tiled floor instead.
 */
export default function LooMap({ center, pins = [], selectedId, onSelect, span = 0.03 }: LooMapProps) {
  return (
    <Pressable style={[StyleSheet.absoluteFill, styles.floor]} onPress={() => onSelect?.(null)}>
      {pins.map((pin) => {
        const x = 50 + ((pin.lng - center.lng) / span) * 78;
        const y = 50 - ((pin.lat - center.lat) / span) * 100;
        if (x < 2 || x > 98 || y < 2 || y > 98) return null;
        const selected = pin.id === selectedId;
        return (
          <Pressable
            key={pin.id}
            accessibilityRole="button"
            accessibilityLabel={`Pin ${pin.id}`}
            onPress={() => onSelect?.(pin.id)}
            style={[
              styles.pin,
              { left: `${x}%`, top: `${y}%`, zIndex: selected ? 2 : 1 },
              pin.promoted && { backgroundColor: Colors.pampas },
            ]}
          >
            <ScoreTile score={pin.score} size={selected ? 42 : 32} />
          </Pressable>
        );
      })}
      <Txt variant="meta" tone="faint" style={styles.note}>
        Map preview. Phones show the real map.
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  floor: {
    backgroundColor: Colors.sunken,
    overflow: 'hidden',
    // @ts-expect-error web-only style, ignored by the native types
    backgroundImage: `linear-gradient(${Colors.line} 1px, transparent 1px), linear-gradient(90deg, ${Colors.line} 1px, transparent 1px)`,
    backgroundSize: '32px 32px',
  },
  pin: { position: 'absolute', padding: 3, borderRadius: 11, backgroundColor: Colors.surface, marginLeft: -18, marginTop: -18 },
  note: { position: 'absolute', left: Space.md, bottom: Space.sm },
});
