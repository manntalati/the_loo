import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Divider, LinkRow, Screen } from '@/components/ui/Layout';
import { TileCover } from '@/components/ui/TileCover';
import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { useAppStore } from '@/store/AppStore';
import { useBathrooms } from '@/store/views';
import { Colors, Space } from '@/theme';

/** Tick which of your guides a bathroom belongs in. */
export default function AddToGuideScreen() {
  const router = useRouter();
  const { bathroomId } = useLocalSearchParams<{ bathroomId: string }>();
  const { meId, guides, bathroom, toggleGuideStop } = useAppStore();
  useBathrooms([bathroomId]);
  const mine = guides.filter((g) => g.ownerId === meId);

  return (
    <Screen footer={<Button label="Done" onPress={() => router.back()} />}>
      <Txt variant="title">{bathroom(bathroomId)?.venue}</Txt>
      <View>
        <LinkRow
          icon="add-circle-outline"
          title="Start a new guide with it"
          onPress={() => router.replace({ pathname: '/guide/edit', params: { bathroomId } })}
        />
        {mine.map((g) => {
          const included = g.stops.some((s) => s.bathroomId === bathroomId);
          return (
            <View key={g.id}>
              <Divider />
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: included }}
                onPress={() => toggleGuideStop(g.id, bathroomId)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.65 }]}
              >
                <TileCover seed={g.id} columns={4} rows={4} size={10} />
                <View style={styles.flex}>
                  <Txt variant="strong">{g.title}</Txt>
                  <Txt variant="meta" tone="soft">
                    {g.area} · {plural(g.stops.length, 'stop')}
                  </Txt>
                </View>
                <Ionicons
                  name={included ? 'checkmark-circle' : 'ellipse-outline'}
                  size={26}
                  color={included ? Colors.primaryText : Colors.inkFaint}
                />
              </Pressable>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.md },
});
