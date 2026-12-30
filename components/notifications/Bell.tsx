import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/ui/Button';
import { badgeText } from '@/lib/notifications';
import { useUnread, useUnreadOnFocus } from '@/store/notifications';
import { Colors, Font } from '@/theme';

/** Opens notifications, with how many are new. */
export function Bell() {
  const router = useRouter();
  const unread = useUnread();
  useUnreadOnFocus();
  return (
    <View>
      <IconButton
        icon={unread ? 'notifications' : 'notifications-outline'}
        label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        color={Colors.primaryText}
        onPress={() => router.push('/notifications')}
      />
      {unread ? (
        <View pointerEvents="none" style={styles.badge}>
          <Text allowFontScaling={false} style={styles.count}>
            {badgeText(unread)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** A dot on a tab's icon when there's something new. The tab's label says so aloud. */
export function UnreadDot({ children }: { children: ReactNode }) {
  const unread = useUnread();
  return (
    <View>
      {children}
      {unread ? <View style={styles.dot} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: 3,
    left: 23,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  count: { fontFamily: Font.bold, fontSize: 11, lineHeight: 14, color: Colors.onPrimary },
  dot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: Colors.background,
    backgroundColor: Colors.primary,
  },
});
