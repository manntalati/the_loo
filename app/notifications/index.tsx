import { Stack, useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';

import { NotificationRow } from '@/components/notifications/NotificationRow';
import { IconButton } from '@/components/ui/Button';
import { Divider, EmptyState } from '@/components/ui/Layout';
import { MoreBelow, Nothing } from '@/components/ui/Loading';
import { usePullToRefresh } from '@/components/ui/refresh';
import { useNotifications } from '@/store/notifications';
import { Colors } from '@/theme';

export default function NotificationsScreen() {
  const router = useRouter();
  const list = useNotifications();
  const refreshControl = usePullToRefresh();

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton icon="settings-outline" label="Notification settings" color={Colors.primaryText} onPress={() => router.push('/notifications/settings')} />
          ),
        }}
      />
      <FlatList
        data={list.lines}
        refreshControl={refreshControl}
        keyExtractor={(line) => line.id}
        renderItem={({ item }) => <NotificationRow line={item} />}
        ItemSeparatorComponent={Divider}
        onEndReached={list.more}
        onEndReachedThreshold={1}
        ListFooterComponent={<MoreBelow view={list} />}
        ListEmptyComponent={
          <Nothing
            view={list}
            empty={<EmptyState title="Nothing yet" body="You'll hear about new followers, likes and comments here." />}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
