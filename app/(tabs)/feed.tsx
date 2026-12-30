import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { Bell } from '@/components/notifications/Bell';
import { ActivityCard } from '@/components/people/ActivityCard';
import { IconButton } from '@/components/ui/Button';
import { Divider, EmptyState, TabHeader } from '@/components/ui/Layout';
import { MoreBelow, Nothing } from '@/components/ui/Loading';
import { usePullToRefresh } from '@/components/ui/refresh';
import { Tabs } from '@/components/ui/Tabs';
import { useFeed } from '@/store/views';
import { Colors } from '@/theme';

const TABS = [
  { id: 'following', label: 'Following' },
  { id: 'everyone', label: 'Everyone' },
] as const;

export default function FeedScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('following');
  const feed = useFeed(tab);

  const refreshControl = usePullToRefresh();

  return (
    <View style={styles.screen}>
      <TabHeader title="Friends">
        <IconButton icon="trophy-outline" label="Leaderboard" color={Colors.primaryText} onPress={() => router.push('/leaderboard')} />
        <IconButton icon="person-add-outline" label="Find people" color={Colors.primaryText} onPress={() => router.push('/people')} />
        <Bell />
      </TabHeader>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <FlatList
        key={tab}
        data={feed.visits}
        refreshControl={refreshControl}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => <ActivityCard rating={item} />}
        ItemSeparatorComponent={Divider}
        onEndReached={feed.more}
        onEndReachedThreshold={1}
        ListFooterComponent={<MoreBelow view={feed} />}
        ListEmptyComponent={
          <Nothing
            view={feed}
            empty={
              <EmptyState
                title="Quiet in here"
                body="Follow a few people to see where they go."
                action={{ label: 'Find people', onPress: () => router.push('/people') }}
              />
            }
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
