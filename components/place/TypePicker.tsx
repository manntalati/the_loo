import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Txt } from '@/components/ui/Txt';
import { PLACE_GROUPS, PLACE_TYPES } from '@/constants/places';
import type { PlaceType } from '@/lib/types';
import { Space } from '@/theme';

/** Every kind of place, in groups. */
export function TypePicker({ selected, onPress }: { selected: ReadonlySet<PlaceType>; onPress: (type: PlaceType) => void }) {
  return (
    <View style={styles.groups}>
      {PLACE_GROUPS.map((group) => (
        <View key={group.title} style={styles.group}>
          <Txt variant="meta" tone="soft">
            {group.title}
          </Txt>
          <View style={styles.chips}>
            {group.types.map((id) => (
              <Chip key={id} label={PLACE_TYPES[id].label} icon={PLACE_TYPES[id].icon} selected={selected.has(id)} onPress={() => onPress(id)} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: Space.lg },
  group: { gap: Space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
