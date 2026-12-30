import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { describeMatch, matchFor, type Known, type Match } from '@/lib/needs';
import { useNeeds } from '@/store/needs';
import { Colors } from '@/theme';

const ICONS: Record<Match, IoniconName> = {
  all: 'checkmark-circle',
  some: 'checkmark-circle-outline',
  unknown: 'help-circle-outline',
  none: 'close-circle-outline',
};

/** Under a bathroom in a list: how it does on my needs. Nothing when I haven't picked any. */
export function NeedsLine({ stats }: { stats: Pick<Known, 'amenities' | 'lacks'> }) {
  const { needs } = useNeeds();
  const match = matchFor(needs, stats);
  if (!match) return null;
  const good = match === 'all';
  return (
    <View style={styles.line}>
      <Ionicons name={ICONS[match]} size={14} color={good ? Colors.primaryText : Colors.inkFaint} style={styles.icon} />
      <Txt variant={good ? 'metaStrong' : 'meta'} tone={good ? 'primary' : 'soft'} style={styles.flex}>
        {describeMatch(needs, stats)}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  line: { flexDirection: 'row', gap: 5, marginTop: 2 },
  icon: { marginTop: 3 },
});
