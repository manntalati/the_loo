import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { FollowerRow } from '@/components/privacy/FollowerRow';
import { EmptyState } from '@/components/ui/Layout';
import { MoreBelow, Nothing } from '@/components/ui/Loading';
import { Tabs } from '@/components/ui/Tabs';
import { useAppStore } from '@/store/AppStore';
import { useLocked } from '@/store/privacy';
import { useConnections } from '@/store/views';
import { Colors } from '@/theme';

const TABS = [
  { id: 'followers', label: 'Followers' },
  { id: 'following', label: 'Following' },
] as const;

export default function ConnectionsScreen() {
  const params = useLocalSearchParams<{ id: string; tab?: string }>();
  const { meId, user } = useAppStore();
  const locked = useLocked(user(params.id));
  const [tab, setTab] = useState<'followers' | 'following'>(params.tab === 'following' ? 'following' : 'followers');
  const list = useConnections(params.id, tab);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: user(params.id)?.name ?? '' }} />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <FlatList
        key={tab}
        data={list.people}
        keyExtractor={(p) => p.user.id}
        renderItem={({ item }) => (params.id === meId && tab === 'followers' ? <FollowerRow user={item.user} /> : <PersonRow user={item.user} />)}
        onEndReached={list.more}
        onEndReachedThreshold={1}
        ListFooterComponent={<MoreBelow view={list} />}
        ListEmptyComponent={
          <Nothing
            view={list}
            empty={locked ? <EmptyState title="This profile is private" body="Only their followers see this." /> : <EmptyState title="Nobody yet" body={tab === 'followers' ? 'Followers show up here.' : 'People they follow show up here.'} />}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
