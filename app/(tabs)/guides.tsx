import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';

import { GuideCard } from '@/components/guide/GuideCard';
import { IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Divider, EmptyState, TabHeader } from '@/components/ui/Layout';
import { usePullToRefresh } from '@/components/ui/refresh';
import { Tabs } from '@/components/ui/Tabs';
import { useAppStore } from '@/store/AppStore';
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
  const { meId, guides, savedGuideIds } = useAppStore();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('browse');
  const [area, setArea] = useState<string | null>(null);

  const refreshControl = usePullToRefresh();

  const inTab = useMemo(
    () =>
      guides.filter((g) =>
        tab === 'mine' ? g.ownerId === meId : tab === 'saved' ? savedGuideIds.includes(g.id) : true,
      ),
    [guides, savedGuideIds, tab],
  );
  const areas = [...new Set(inTab.map((g) => g.area))].sort();
  const activeArea = area && areas.includes(area) ? area : null;
  const shown = inTab.filter((g) => !activeArea || g.area === activeArea);

  return (
    <View style={styles.screen}>
      <TabHeader title="Guides">
        <IconButton icon="add" label="New guide" color={Colors.primaryText} onPress={() => router.push('/guide/edit')} />
      </TabHeader>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <FlatList
        data={shown}
        refreshControl={refreshControl}
        keyExtractor={(g) => g.id}
        ListHeaderComponent={
          areas.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.areas}>
              <Chip label="All areas" selected={!activeArea} onPress={() => setArea(null)} />
              {areas.map((a) => (
                <Chip key={a} label={a} selected={activeArea === a} onPress={() => setArea(a)} />
              ))}
            </ScrollView>
          ) : undefined
        }
        renderItem={({ item }) => <GuideCard guide={item} />}
        ItemSeparatorComponent={Divider}
        ListEmptyComponent={
          <EmptyState
            {...EMPTY[tab]}
            action={tab === 'saved' ? { label: 'Browse guides', onPress: () => setTab('browse') } : { label: 'New guide', onPress: () => router.push('/guide/edit') }}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  areas: { gap: Space.sm, paddingHorizontal: Space.lg, paddingVertical: Space.md },
});
