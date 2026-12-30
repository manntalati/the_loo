import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { isShut, statusLine } from '@/lib/status';
import { usePlaceStatus } from '@/store/status';
import { Colors } from '@/theme';

/** A short warning for a row in a list. Nothing when all is well. */
export function StatusNote({ id }: { id: string }) {
  const list = usePlaceStatus(id);
  if (list.length === 0) return null;
  const shut = isShut(list);
  return (
    <View style={styles.note}>
      <Ionicons name={shut ? 'close-circle' : 'alert-circle'} size={14} color={shut ? Colors.danger : Colors.primaryText} />
      <Txt variant="metaStrong" tone={shut ? 'danger' : 'primary'} numberOfLines={1} style={styles.flex}>
        {statusLine(list)} right now
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  flex: { flex: 1 },
});
