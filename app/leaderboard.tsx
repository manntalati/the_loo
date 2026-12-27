import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { PersonRow } from '@/components/people/PersonRow';
import { Tabs } from '@/components/ui/Tabs';
import { ME } from '@/data/mock';
import { plural } from '@/lib/format';
import { flatten } from '@/lib/ranking';
import { useAppStore } from '@/store/AppStore';
import { Colors } from '@/theme';

const TABS = [
  { id: 'friends', label: 'Friends' },
  { id: 'everyone', label: 'Everyone' },
] as const;

export default function LeaderboardScreen() {
  const { users, rankingOf, isFollowing, bathroom } = useAppStore();
  const [tab, setTab] = useState<'friends' | 'everyone'>('friends');

  const rows = users
    .filter((u) => tab === 'everyone' || u.id === ME || isFollowing(u.id))
    .map((user) => {
      const ids = flatten(rankingOf(user.id));
      return { user, count: ids.length, cities: new Set(ids.map((id) => bathroom(id)?.city)).size };
    })
    .sort((a, b) => b.count - a.count || b.cities - a.cities);

  return (
    <View style={styles.screen}>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.user.id}
        renderItem={({ item, index }) => (
          <PersonRow
            user={item.user}
            rank={index + 1}
            detail={`${plural(item.count, 'bathroom')} in ${plural(item.cities, 'city', 'cities')}`}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.porcelain } });
