import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { useAppStore } from '@/store/AppStore';
import { Space } from '@/theme';

export default function BlockedScreen() {
  const { blocked, unblock } = useAppStore();
  return (
    <Screen>
      {blocked.length === 0 ? (
        <EmptyState title="Nobody blocked" body="To block someone, tap the three dots on their profile or anything they post." />
      ) : (
        blocked.map((person) => (
          <View key={person.id} style={styles.row}>
            <Avatar user={person} size={44} />
            <View style={styles.flex}>
              <Txt variant="strong">{person.name}</Txt>
              <Txt variant="meta" tone="soft">
                @{person.handle}
              </Txt>
            </View>
            <Button small kind="outline" label="Unblock" onPress={() => unblock(person.id)} />
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
});
