import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { TileCover } from '@/components/ui/TileCover';
import { Txt } from '@/components/ui/Txt';
import { ME } from '@/data/mock';
import { plural } from '@/lib/format';
import type { Guide } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

export function GuideCard({ guide }: { guide: Guide }) {
  const router = useRouter();
  const { user } = useAppStore();
  const owner = guide.ownerId === ME ? 'you' : user(guide.ownerId)?.name;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/guide/${guide.id}`)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.cover}>
        <TileCover seed={guide.id} columns={4} rows={4} size={22} />
      </View>
      <View style={styles.body}>
        <Txt variant="heading" numberOfLines={2}>
          {guide.title}
        </Txt>
        <Txt variant="meta" tone="soft">
          {guide.area} · {plural(guide.stops.length, 'stop')}
        </Txt>
        <Txt variant="meta" tone="faint">
          by {owner}
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, paddingHorizontal: Space.lg, paddingVertical: Space.md },
  cover: { borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.surface },
  body: { flex: 1, gap: 2 },
});
