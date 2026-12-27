import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { ActivityCard } from '@/components/people/ActivityCard';
import { IconButton } from '@/components/ui/Button';
import { Divider, EmptyState, TabHeader } from '@/components/ui/Layout';
import { usePullToRefresh, useReloadOnFocus } from '@/components/ui/refresh';
import { Tabs } from '@/components/ui/Tabs';
import { useAppStore } from '@/store/AppStore';
import { Colors } from '@/theme';

const TABS = [
  { id: 'following', label: 'Following' },
  { id: 'everyone', label: 'Everyone' },
] as const;

export default function FeedScreen() {
  const router = useRouter();
  const { meId, ratings, isFollowing } = useAppStore();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('following');

  const refreshControl = usePullToRefresh();
  useReloadOnFocus();

  const shown = useMemo(
    () =>
      ratings
        .filter((r) => tab === 'everyone' || r.userId === meId || isFollowing(r.userId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [ratings, isFollowing, tab],
  );

  return (
    <View style={styles.screen}>
      <TabHeader title="Friends">
        <IconButton icon="trophy-outline" label="Leaderboard" color={Colors.primaryText} onPress={() => router.push('/leaderboard')} />
        <IconButton icon="person-add-outline" label="Find people" color={Colors.primaryText} onPress={() => router.push('/people')} />
      </TabHeader>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <FlatList
        data={shown}
        refreshControl={refreshControl}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => <ActivityCard rating={item} />}
        ItemSeparatorComponent={Divider}
        ListEmptyComponent={
          <EmptyState
            title="Quiet in here"
            body="Follow a few people to see where they go."
            action={{ label: 'Find people', onPress: () => router.push('/people') }}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
