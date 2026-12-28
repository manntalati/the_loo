import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import type { User } from '@/lib/types';
import { Colors, Space } from '@/theme';
import { PROFILE_COLORS, profileColor } from '@/theme/profile';

const SIZE = 88;
const RING = 4;

/** The band of color at the top of a profile, with their picture over its edge. */
export function ProfileCover({ user }: { user: User }) {
  return (
    <View style={styles.box}>
      <View style={[styles.band, { backgroundColor: PROFILE_COLORS[profileColor(user)].cover }]} />
      <View style={styles.ring}>
        <Avatar user={user} size={SIZE} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingBottom: SIZE / 2 },
  band: { height: 96 },
  ring: {
    position: 'absolute',
    left: Space.lg - RING,
    bottom: 0,
    padding: RING,
    borderRadius: SIZE / 2 + RING,
    backgroundColor: Colors.background,
  },
});
