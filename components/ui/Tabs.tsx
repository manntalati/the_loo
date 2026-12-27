import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { Colors, Space } from '@/theme';

interface TabsProps<T extends string> {
  tabs: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}

/** Underlined text tabs for switching views within one screen. */
export function Tabs<T extends string>({ tabs, value, onChange }: TabsProps<T>) {
  return (
    <View accessibilityRole="tablist" style={styles.row}>
      {tabs.map((tab) => {
        const selected = tab.id === value;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(tab.id)}
            style={[styles.tab, selected && styles.selected]}
          >
            <Txt variant="strong" tone={selected ? 'ink' : 'faint'}>
              {tab.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Space.xl,
    paddingHorizontal: Space.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2.5, borderBottomColor: 'transparent', marginBottom: -1 },
  selected: { borderBottomColor: Colors.aubergine },
});
