import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { useNeeds } from '@/store/needs';
import { Colors, Space } from '@/theme';

/** Turns off everything that isn't known to match, and always says how much that leaves out. */
export function OnlyMatches({ matches, others }: { matches: number; others: number }) {
  const { needs, onlyMatches, setOnlyMatches } = useNeeds();
  if (needs.length === 0) return null;
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={onlyMatches}
      onPress={() => setOnlyMatches(!onlyMatches)}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.65 }]}
    >
      <Ionicons name={onlyMatches ? 'checkbox' : 'square-outline'} size={22} color={onlyMatches ? Colors.primaryText : Colors.inkFaint} />
      <View style={styles.flex}>
        <Txt variant="metaStrong">Only show confirmed matches</Txt>
        <Txt variant="meta" tone="soft">
          {onlyMatches ? (others ? `Hiding ${plural(others, 'other place')}` : 'Nothing here is hidden') : `${matches} confirmed here, ${others} not`}
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 44, paddingHorizontal: Space.lg, paddingBottom: Space.md },
});
