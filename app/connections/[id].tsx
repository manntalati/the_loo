import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { EmptyState } from '@/components/ui/Layout';
import { MoreBelow, Nothing } from '@/components/ui/Loading';
import { Tabs } from '@/components/ui/Tabs';
import { useAppStore } from '@/store/AppStore';
import { useConnections } from '@/store/views';
import { Colors } from '@/theme';

const TABS = [
  { id: 'followers', label: 'Followers' },
  { id: 'following', label: 'Following' },
] as const;

export default function ConnectionsScreen() {
  const params = useLocalSearchParams<{ id: string; tab?: string }>();
  const { user } = useAppStore();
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
        renderItem={({ item }) => <PersonRow user={item.user} />}
        onEndReached={list.more}
        onEndReachedThreshold={1}
        ListFooterComponent={<MoreBelow view={list} />}
        ListEmptyComponent={
          <Nothing
            view={list}
            empty={<EmptyState title="Nobody yet" body={tab === 'followers' ? 'Followers show up here.' : 'People they follow show up here.'} />}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
