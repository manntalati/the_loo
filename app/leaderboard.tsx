import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { Nothing } from '@/components/ui/Loading';
import { Tabs } from '@/components/ui/Tabs';
import { plural } from '@/lib/format';
import { useLeaderboard } from '@/store/views';
import { Colors } from '@/theme';

const TABS = [
  { id: 'friends', label: 'Friends' },
  { id: 'everyone', label: 'Everyone' },
] as const;

export default function LeaderboardScreen() {
  const [tab, setTab] = useState<'friends' | 'everyone'>('friends');

  const board = useLeaderboard(tab);

  return (
    <View style={styles.screen}>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <FlatList
        data={board.people}
        keyExtractor={(r) => r.user.id}
        renderItem={({ item, index }) => (
          <PersonRow
            user={item.user}
            rank={index + 1}
            detail={`${plural(item.facts.ranked ?? 0, 'bathroom')} in ${plural(item.facts.cities ?? 0, 'city', 'cities')}`}
          />
        )}
        ListEmptyComponent={<Nothing view={board} empty={null} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
