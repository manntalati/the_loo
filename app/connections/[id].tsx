import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { EmptyState } from '@/components/ui/Layout';
import { Tabs } from '@/components/ui/Tabs';
import { useAppStore } from '@/store/AppStore';
import { Colors } from '@/theme';

const TABS = [
  { id: 'followers', label: 'Followers' },
  { id: 'following', label: 'Following' },
] as const;

export default function ConnectionsScreen() {
  const params = useLocalSearchParams<{ id: string; tab?: string }>();
  const { user, followersOf, followingOf } = useAppStore();
  const [tab, setTab] = useState<'followers' | 'following'>(params.tab === 'following' ? 'following' : 'followers');
  const ids = tab === 'followers' ? followersOf(params.id) : followingOf(params.id);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: user(params.id)?.name ?? '' }} />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <FlatList
        data={ids.flatMap((id) => user(id) ?? [])}
        keyExtractor={(u) => u.id}
        renderItem={({ item }) => <PersonRow user={item} />}
        ListEmptyComponent={
          <EmptyState title="Nobody yet" body={tab === 'followers' ? 'Followers show up here.' : 'People they follow show up here.'} />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
