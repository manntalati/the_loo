import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { Colors, Radius, Space } from '@/theme';

interface ChipProps {
  label: string;
  icon?: IoniconName;
  selected?: boolean;
  /** Omit for a read-only chip. */
  onPress?: () => void;
}

export function Chip({ label, icon, selected = false, onPress }: ChipProps) {
  const color = selected ? Colors.onAubergine : Colors.ink;
  const content = (
    <>
      {icon ? <Ionicons name={icon} size={16} color={color} /> : null}
      <Txt variant="meta" style={{ color }}>
        {label}
      </Txt>
    </>
  );
  if (!onPress) return <View style={[styles.chip, styles.readOnly]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && { opacity: 0.65 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: Space.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  selected: { backgroundColor: Colors.aubergine, borderColor: Colors.aubergine },
  readOnly: { backgroundColor: Colors.sunken, borderColor: Colors.sunken, minHeight: 32 },
});
