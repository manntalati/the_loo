import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, View } from 'react-native';

import { FollowButton } from '@/components/people/PersonRow';
import { ProfileCover } from '@/components/people/ProfileCover';
import { usePullToRefresh } from '@/components/ui/refresh';
import { Txt } from '@/components/ui/Txt';
import type { User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

/** What everyone but their followers gets of a private profile. */
export function LockedProfile({ user }: { user: User }) {
  const { privacy } = useAppStore();
  const refreshControl = usePullToRefresh();
  const asked = privacy.requested.includes(user.id);
  return (
    <ScrollView style={styles.screen} refreshControl={refreshControl}>
      <ProfileCover user={user} />
      <View style={styles.head}>
        <View>
          <Txt variant="title">{user.name}</Txt>
          <Txt variant="meta" tone="soft">
            @{user.handle}
          </Txt>
        </View>
        <FollowButton userId={user.id} full />
        <View style={styles.note}>
          <Ionicons name="lock-closed" size={20} color={Colors.primaryText} />
          <View style={styles.flex}>
            <Txt variant="strong">This profile is private</Txt>
            <Txt variant="meta" tone="soft">
              {asked
                ? "You've asked to follow them. If they approve, you'll see their visits here."
                : 'Ask to follow them to see their visits, list and guides.'}
            </Txt>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: Colors.background },
  head: { padding: Space.lg, paddingTop: Space.sm, gap: Space.md },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.tintWash,
  },
});
