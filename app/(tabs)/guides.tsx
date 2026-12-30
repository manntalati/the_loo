import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';

import { GuideCard } from '@/components/guide/GuideCard';
import { IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Divider, EmptyState, LinkRow, TabHeader } from '@/components/ui/Layout';
import { MoreBelow, Nothing } from '@/components/ui/Loading';
import { usePullToRefresh } from '@/components/ui/refresh';
import { Tabs } from '@/components/ui/Tabs';
import { useGuides } from '@/store/views';
import { Colors, Space } from '@/theme';

const TABS = [
  { id: 'browse', label: 'Browse' },
  { id: 'mine', label: 'Yours' },
  { id: 'saved', label: 'Saved' },
] as const;

const EMPTY = {
  browse: { title: 'No guides here yet', body: 'Make the first one for this area.' },
  mine: { title: 'Make your first guide', body: 'Pick an area, choose your favorites, and share the list.' },
  saved: { title: 'Nothing saved', body: 'Save a guide before a trip and it will be here when you land.' },
};

export default function GuidesScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('browse');
  const [area, setArea] = useState<string | null>(null);

  const changeTab = (next: typeof tab) => {
    setTab(next);
    setArea(null);
  };
  const refreshControl = usePullToRefresh();

  const { areas, guides, ...view } = useGuides(tab, area);

  return (
    <View style={styles.screen}>
      <TabHeader title="Guides">
        <IconButton icon="add" label="New guide" color={Colors.primaryText} onPress={() => router.push('/guide/edit')} />
      </TabHeader>
      <View style={styles.trip}>
        <LinkRow icon="car-outline" title="Plan a road trip" detail="Good bathrooms along the way" onPress={() => router.push('/trip')} />
      </View>
      <Tabs tabs={TABS} value={tab} onChange={changeTab} />
      <FlatList
        key={tab}
        data={guides}
        refreshControl={refreshControl}
        keyExtractor={(g) => g.id}
        ListHeaderComponent={
          areas.length > 1 || area ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.areas}>
              <Chip label="All areas" selected={!area} onPress={() => setArea(null)} />
              {areas.map((a) => (
                <Chip key={a} label={a} selected={area === a} onPress={() => setArea(a)} />
              ))}
            </ScrollView>
          ) : undefined
        }
        renderItem={({ item }) => <GuideCard guide={item} />}
        ItemSeparatorComponent={Divider}
        onEndReached={view.more}
        onEndReachedThreshold={1}
        ListFooterComponent={<MoreBelow view={view} />}
        ListEmptyComponent={
          <Nothing
            view={view}
            empty={
              <EmptyState
                {...EMPTY[tab]}
                action={
                  tab === 'saved'
                    ? { label: 'Browse guides', onPress: () => changeTab('browse') }
                    : { label: 'New guide', onPress: () => router.push('/guide/edit') }
                }
              />
            }
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  trip: { paddingHorizontal: Space.lg },
  areas: { gap: Space.sm, paddingHorizontal: Space.lg, paddingVertical: Space.md },
});
