import { StyleSheet, View } from 'react-native';

import { Colors } from '@/theme';

const PALETTES = [
  [Colors.tile, Colors.tileWash, Colors.aubergine],
  [Colors.aubergine, '#93406F', Colors.tile],
  [Colors.tileWash, Colors.tile, '#93406F'],
  ['#E6DCE3', Colors.surface, Colors.aubergine],
] as const;

// Repeating units, drawn like real bathroom floors. Digits index the palette.
const PATTERNS = [
  ['0101', '1010', '0121', '1010'], // checker with a dropped tile
  ['0001', '0010', '0100', '1000'], // diagonal
  ['0110', '1221', '1221', '0110'], // ring
  ['2000', '0000', '0020', '0000'], // sparse dots
];

/** A tiled floor generated from the guide's id, so each guide has its own cover. */
export function TileCover({ seed, columns, rows, size }: {
  seed: string;
  columns: number;
  rows: number;
  size: number;
}) {
  const hash = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const palette = PALETTES[hash % PALETTES.length];
  const pattern = PATTERNS[(hash >>> 3) % PATTERNS.length];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.floor}
    >
      {Array.from({ length: rows }, (_, y) => (
        <View key={y} style={styles.row}>
          {Array.from({ length: columns }, (_, x) => (
            <View
              key={x}
              style={{
                width: size,
                height: size,
                borderRadius: size * 0.12,
                backgroundColor: palette[Number(pattern[y % 4][x % 4])],
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  floor: { gap: 2, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 2 },
});
