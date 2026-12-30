import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PointPicker } from '@/components/trip/PointPicker';
import { Button, IconButton } from '@/components/ui/Button';
import { Divider } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import type { TripPoint } from '@/store/trips';
import { Colors, Radius, Space } from '@/theme';

/** Stops of your own along the way, not counting bathrooms. */
const MAX_VIA = 5;

interface TripFormProps {
  from: TripPoint | null;
  via: TripPoint[];
  to: TripPoint | null;
  onFrom: (point: TripPoint) => void;
  onVia: (points: TripPoint[]) => void;
  onTo: (point: TripPoint) => void;
}

/** Where the trip starts, goes through and ends. */
export function TripForm({ from, via, to, onFrom, onVia, onTo }: TripFormProps) {
  /** Which one is being chosen. A number is a stop on the way, and one past the last is a new one. */
  const [choosing, setChoosing] = useState<'from' | 'to' | number | null>(null);
  const pick = (point: TripPoint) => {
    if (choosing === 'from') onFrom(point);
    else if (choosing === 'to') onTo(point);
    else if (choosing != null) onVia([...via.slice(0, choosing), point, ...via.slice(choosing + 1)]);
    setChoosing(null);
  };

  const row = (which: 'from' | 'to' | number, label: string, icon: IoniconName, point: TripPoint | null) => (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${point?.name ?? 'choose a place'}`}
        onPress={() => setChoosing(which)}
        style={({ pressed }) => [styles.pick, pressed && { opacity: 0.65 }]}
      >
        <Ionicons name={icon} size={20} color={Colors.primaryText} />
        <View style={styles.flex}>
          <Txt variant="meta" tone="soft">
            {label}
          </Txt>
          <Txt variant="strong" tone={point ? 'ink' : 'faint'} numberOfLines={1}>
            {point?.name ?? 'Choose a place'}
          </Txt>
        </View>
      </Pressable>
      {typeof which === 'number' ? (
        <IconButton icon="close" label={`Remove ${point?.name}`} color={Colors.inkSoft} onPress={() => onVia(via.filter((_, i) => i !== which))} />
      ) : null}
    </View>
  );

  return (
    <View style={styles.form}>
      <View style={styles.card}>
        {row('from', 'From', 'ellipse-outline', from)}
        <Divider />
        {via.map((point, i) => (
          <View key={`${i}-${point.name}`}>
            {row(i, 'By way of', 'ellipsis-vertical', point)}
            <Divider />
          </View>
        ))}
        {row('to', 'To', 'flag-outline', to)}
      </View>
      {via.length < MAX_VIA ? (
        <Button small kind="quiet" icon="add" label="Add a place on the way" onPress={() => setChoosing(via.length)} style={styles.add} />
      ) : null}
      {choosing == null ? null : (
        <PointPicker
          title={choosing === 'from' ? 'Where from?' : choosing === 'to' ? 'Where to?' : 'By way of where?'}
          near={from ?? undefined}
          onPick={pick}
          onClose={() => setChoosing(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  form: { gap: Space.md },
  card: { borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  pick: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 60, paddingHorizontal: Space.lg, paddingVertical: Space.sm },
  add: { alignSelf: 'flex-start' },
});
