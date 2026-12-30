import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { Colors, Space } from '@/theme';

/** A setting that's on or off. Tapping anywhere on it works. */
export function SwitchRow({ icon, title, detail, value, onChange }: {
  icon: IoniconName;
  title: string;
  detail: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityLabel={title}
      accessibilityHint={detail}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.65 }]}
    >
      <Ionicons name={icon} size={22} color={Colors.primaryText} />
      <View style={styles.flex}>
        <Txt variant="strong">{title}</Txt>
        <Txt variant="meta" tone="soft">
          {detail}
        </Txt>
      </View>
      {/* The row is the control. This only shows which way it is. */}
      <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch
          value={value}
          trackColor={{ true: Colors.primary, false: Colors.line }}
          thumbColor={Colors.surface}
          // The web has its own name for the color when it's on.
          {...{ activeThumbColor: Colors.surface }}
          focusable={false}
          tabIndex={-1}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 56, paddingVertical: Space.sm },
});
