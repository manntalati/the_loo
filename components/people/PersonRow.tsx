import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import type { User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { ME } from '@/data/mock';
import { Colors, Space } from '@/theme';

export function FollowButton({ userId, full }: { userId: string; full?: boolean }) {
  const { isFollowing, followingOf, toggleFollow } = useAppStore();
  if (userId === ME) return null;
  const following = isFollowing(userId);
  const followsMe = followingOf(userId).includes(ME);
  return (
    <Button
      small={!full}
      kind={following ? 'outline' : 'primary'}
      label={following ? (followsMe ? 'Friends' : 'Following') : followsMe ? 'Follow back' : 'Follow'}
      onPress={() => toggleFollow(userId)}
    />
  );
}

export function PersonRow({ user, detail, rank }: { user: User; detail?: string; rank?: number }) {
  const router = useRouter();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/user/${user.id}`)}
        style={({ pressed }) => [styles.person, pressed && { opacity: 0.65 }]}
      >
        {rank == null ? null : (
          <Txt variant="strong" tone="faint" style={styles.rank}>
            {rank}
          </Txt>
        )}
        <Avatar user={user} size={44} />
        <View style={styles.body}>
          <Txt variant="strong" numberOfLines={1}>
            {user.name}
          </Txt>
          <Txt variant="meta" tone="soft" numberOfLines={1}>
            {detail ?? `@${user.handle} · ${user.city}`}
          </Txt>
        </View>
      </Pressable>
      <FollowButton userId={user.id} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.sm,
    backgroundColor: Colors.porcelain,
  },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 48 },
  rank: { width: 24, fontVariant: ['tabular-nums'] },
  body: { flex: 1 },
});
