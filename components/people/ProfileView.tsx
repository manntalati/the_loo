import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GuideCard } from '@/components/guide/GuideCard';
import { FollowButton } from '@/components/people/PersonRow';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Avatar } from '@/components/ui/Avatar';
import { Chip } from '@/components/ui/Chip';
import { Divider, EmptyState } from '@/components/ui/Layout';
import { Tabs } from '@/components/ui/Tabs';
import { Txt } from '@/components/ui/Txt';
import { ME } from '@/data/mock';
import { flatten } from '@/lib/ranking';
import type { User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

type TabId = 'been' | 'want' | 'guides';

/** A person's page. Shared by the You tab and everyone else's profile. */
export function ProfileView({ user }: { user: User }) {
  const router = useRouter();
  const store = useAppStore();
  const mine = user.id === ME;
  const [tab, setTab] = useState<TabId>('been');
  const [city, setCity] = useState<string | null>(null);

  const ranked = flatten(store.rankingOf(user.id)).flatMap((id) => store.bathroom(id) ?? []);
  const cities = [...new Set(ranked.map((b) => b.city))];
  const activeCity = city && cities.includes(city) ? city : null;
  const guides = store.guides.filter((g) => g.ownerId === user.id);
  const want = store.wantToGo.flatMap((id) => store.bathroom(id) ?? []);
  const match = mine ? null : store.tasteMatchWith(user.id);

  const tabs: { id: TabId; label: string }[] = [
    { id: 'been', label: 'Been' },
    ...(mine ? [{ id: 'want' as const, label: 'Want to go' }] : []),
    { id: 'guides', label: 'Guides' },
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <View style={styles.identity}>
          <Avatar user={user} size={68} />
          <View style={styles.flex}>
            <Txt variant="title">{user.name}</Txt>
            <Txt variant="meta" tone="soft">
              @{user.handle} · {user.city}
            </Txt>
          </View>
        </View>
        {user.bio ? <Txt>{user.bio}</Txt> : null}
        <View style={styles.stats}>
          <Stat value={ranked.length} label="ranked" />
          <Stat
            value={store.followersOf(user.id).length}
            label="followers"
            onPress={() => router.push({ pathname: '/connections/[id]', params: { id: user.id, tab: 'followers' } })}
          />
          <Stat
            value={store.followingOf(user.id).length}
            label="following"
            onPress={() => router.push({ pathname: '/connections/[id]', params: { id: user.id, tab: 'following' } })}
          />
        </View>
        {mine ? null : (
          <>
            <FollowButton userId={user.id} full />
            <View style={styles.match}>
              {match == null ? (
                <Txt variant="meta" tone="soft">
                  Rank three of the same bathrooms to see how your tastes compare.
                </Txt>
              ) : (
                <>
                  <Txt variant="title" tone="aubergine">
                    {match}%
                  </Txt>
                  <Txt variant="meta" tone="soft" style={styles.flex}>
                    taste match, from how you both order the same bathrooms
                  </Txt>
                </>
              )}
            </View>
          </>
        )}
      </View>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'been' ? (
        <>
          {cities.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cities}>
              <Chip label="Everywhere" selected={!activeCity} onPress={() => setCity(null)} />
              {cities.map((c) => (
                <Chip key={c} label={c} selected={c === activeCity} onPress={() => setCity(c)} />
              ))}
            </ScrollView>
          ) : null}
          {ranked
            .filter((b) => !activeCity || b.city === activeCity)
            .map((b, i) => (
              <View key={b.id}>
                {i > 0 ? <Divider /> : null}
                <PlaceRow bathroom={b} rank={i + 1} score={store.scoreOf(user.id, b.id)} />
              </View>
            ))}
          {ranked.length === 0 ? (
            <EmptyState
              title={mine ? 'Rank your first bathroom' : 'Nothing ranked yet'}
              body={mine ? 'Everyone has a favorite. Start with yours.' : 'Check back after their next road trip.'}
              action={mine ? { label: 'Rank a bathroom', onPress: () => router.push('/rank') } : undefined}
            />
          ) : null}
        </>
      ) : null}

      {tab === 'want' ? (
        want.length ? (
          want.map((b, i) => (
            <View key={b.id}>
              {i > 0 ? <Divider /> : null}
              <PlaceRow bathroom={b} />
            </View>
          ))
        ) : (
          <EmptyState title="Nowhere on the list" body="Tap the bookmark on any bathroom to save it for later." />
        )
      ) : null}

      {tab === 'guides' ? (
        guides.length ? (
          guides.map((g, i) => (
            <View key={g.id}>
              {i > 0 ? <Divider /> : null}
              <GuideCard guide={g} />
            </View>
          ))
        ) : (
          <EmptyState
            title="No guides yet"
            body={mine ? 'Collect your favorites in one place and share them.' : 'They have not made one.'}
            action={mine ? { label: 'New guide', onPress: () => router.push('/guide/edit') } : undefined}
          />
        )
      ) : null}
    </ScrollView>
  );
}

function Stat({ value, label, onPress }: { value: number; label: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${value} ${label}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.stat, pressed && { opacity: 0.65 }]}
    >
      <Txt variant="heading">{value}</Txt>
      <Txt variant="meta" tone="soft">
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: Colors.porcelain },
  content: { paddingBottom: Space.xxl },
  head: { padding: Space.lg, paddingTop: Space.sm, gap: Space.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  stats: { flexDirection: 'row', gap: Space.xl },
  stat: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.tileWash,
  },
  cities: { gap: Space.sm, paddingHorizontal: Space.lg, paddingTop: Space.md, paddingBottom: Space.xs },
});
