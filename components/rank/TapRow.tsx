import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { TAPS } from '@/constants/taps';
import type { Taps } from '@/lib/types';
import { Colors, Radius, Space, scoreTone } from '@/theme';

/** The same colors a score gets, from worst to best. */
const toneOf = (tap: number) => scoreTone((tap - 1) * 2.5);

/** One question about a visit, answered 1 to 5. */
export function TapRow({ tap, value, onChange }: { tap: (typeof TAPS)[number]; value?: number; onChange: (value: number) => void }) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={tap.label}>
      <View style={styles.head}>
        <Ionicons name={tap.icon} size={18} color={Colors.primaryText} />
        <Txt variant="strong" style={styles.flex}>
          {tap.label}
        </Txt>
      </View>
      <View style={styles.taps}>
        {[1, 2, 3, 4, 5].map((n) => {
          const selected = value === n;
          const tone = toneOf(n);
          const meaning = n === 1 ? `, ${tap.low}` : n === 5 ? `, ${tap.high}` : '';
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityLabel={`${tap.label} ${n} of 5${meaning}`}
              accessibilityState={{ checked: selected }}
              onPress={() => {
                onChange(n);
                Haptics.selectionAsync().catch(() => {});
              }}
              style={({ pressed }) => [
                styles.tap,
                selected && { backgroundColor: tone.fill, borderColor: Colors.primary },
                pressed && { opacity: 0.65 },
              ]}
            >
              <Txt variant="heading" style={{ color: selected ? tone.text : Colors.inkSoft }}>
                {n}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.ends}>
        <Txt variant="meta" tone="faint">
          {tap.low}
        </Txt>
        <Txt variant="meta" tone="faint">
          {tap.high}
        </Txt>
      </View>
    </View>
  );
}

/** What someone gave each of the four, on one line. */
export function TapSummary({ taps }: { taps: Taps }) {
  return (
    <Txt variant="meta" tone="soft" accessibilityLabel={TAPS.map((t) => `${t.label} ${taps[t.key]} of 5`).join(', ')}>
      {TAPS.map((t, i) => (
        <Txt key={t.key} variant="meta" tone="soft">
          {i > 0 ? ' · ' : ''}
          {t.short} <Txt variant="metaStrong">{taps[t.key]}</Txt>
        </Txt>
      ))}
    </Txt>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { gap: Space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: 2 },
  taps: { flexDirection: 'row', gap: Space.sm },
  tap: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
});
