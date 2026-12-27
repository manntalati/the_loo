import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { shortDate } from '@/lib/format';
import type { Promotion } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

/** A promoted place's offer. Tapping turns it into something to show the cashier. */
export function OfferCard({ promotion }: { promotion: Promotion }) {
  const { countPromotion } = useAppStore();
  const [open, setOpen] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => {
        if (!open) countPromotion(promotion.id, 'offersShown');
        setOpen(!open);
      }}
      style={({ pressed }) => [styles.card, open && styles.open, pressed && { opacity: 0.8 }]}
    >
      <Txt variant="metaStrong" tone="onPampas">
        Promoted · {promotion.headline}
      </Txt>
      <View style={styles.row}>
        <Ionicons name="pricetag" size={20} color={Colors.onPampas} />
        <Txt variant={open ? 'title' : 'heading'} tone="onPampas" style={styles.flex}>
          {promotion.offer}
        </Txt>
      </View>
      <Txt variant="meta" tone="onPampas">
        {open ? `Show this screen at the counter. Good until ${shortDate(promotion.endsAt)}.` : 'Tap to use it'}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    padding: Space.lg,
    gap: Space.sm,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.pampas,
    backgroundColor: Colors.pampasWash,
  },
  open: { backgroundColor: Colors.pampas },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
});
