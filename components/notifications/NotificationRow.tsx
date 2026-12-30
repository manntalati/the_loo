import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { FollowButton } from '@/components/people/PersonRow';
import { Avatar } from '@/components/ui/Avatar';
import { Txt } from '@/components/ui/Txt';
import { timeAgo } from '@/lib/format';
import { kindIcon, opens, sentence, type Notification } from '@/lib/notifications';
import { useAppStore } from '@/store/AppStore';
import { Colors, Space } from '@/theme';

export function NotificationRow({ line }: { line: Notification }) {
  const router = useRouter();
  const { user } = useAppStore();
  const people = line.actors.flatMap((id) => user(id) ?? []);
  if (!people.length) return null;
  const { who, did, what } = sentence(line, people.map((p) => p.name));
  const when = timeAgo(line.at);

  return (
    <View style={[styles.row, !line.seen && styles.fresh]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[line.seen ? '' : 'New. ', who, ' ', did, what ? ` ${what}` : '', line.text ? `: ${line.text}` : '', `, ${when}`].join('')}
        onPress={() => router.push(opens(line))}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.65 }]}
      >
        <View style={styles.avatar}>
          <Avatar user={people[0]} size={44} />
          <View style={styles.kind}>
            <Ionicons name={kindIcon(line.kind)} size={12} color={Colors.onPrimary} />
          </View>
        </View>
        <View style={styles.flex}>
          <Txt>
            <Txt variant="strong">{who}</Txt> {did}
            {what ? <Txt variant="strong"> {what}</Txt> : null}
          </Txt>
          {line.text ? (
            <Txt tone="soft" numberOfLines={2}>
              {line.text}
            </Txt>
          ) : null}
          <Txt variant="meta" tone={line.seen ? 'faint' : 'primary'}>
            {line.seen ? when : `New · ${when}`}
          </Txt>
        </View>
      </Pressable>
      {line.kind === 'follow' ? <FollowButton userId={people[0].id} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.lg },
  fresh: { backgroundColor: Colors.tintWash },
  main: { flex: 1, flexDirection: 'row', gap: Space.md, minHeight: 64, paddingVertical: Space.md },
  avatar: { alignSelf: 'flex-start' },
  kind: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
});
