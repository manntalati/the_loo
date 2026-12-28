import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GuideCard } from '@/components/guide/GuideCard';
import { FollowButton } from '@/components/people/PersonRow';
import { ProfileCover } from '@/components/people/ProfileCover';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Button, IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Confirm } from '@/components/ui/Confirm';
import { Divider, EmptyState } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Tabs } from '@/components/ui/Tabs';
import { Txt } from '@/components/ui/Txt';
import { flatten } from '@/lib/ranking';
import type { User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

type TabId = 'been' | 'want' | 'guides';

/** A person's page. Shared by the You tab and everyone else's profile. */
export function ProfileView({ user }: { user: User }) {
  const router = useRouter();
  const store = useAppStore();
  const mine = user.id === store.meId;
  const [tab, setTab] = useState<TabId>('been');
  const [city, setCity] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** The bathroom I'm being asked about taking off my list. */
  const [removing, setRemoving] = useState<string | null>(null);

  const ranked = flatten(store.rankingOf(user.id)).flatMap((id) => store.bathroom(id) ?? []);
  const cities = [...new Set(ranked.map((b) => b.city))];
  const activeCity = city && cities.includes(city) ? city : null;
  const guides = store.guides.filter((g) => g.ownerId === user.id);
  const want = store.wantToGo.flatMap((id) => store.bathroom(id) ?? []);
  // One that has left their list isn't much of a favorite.
  const favorites = (user.favoriteIds ?? []).flatMap((id) => ranked.find((b) => b.id === id) ?? []);
  const match = mine ? null : store.tasteMatchWith(user.id);

  const tabs: { id: TabId; label: string }[] = [
    { id: 'been', label: 'Been' },
    ...(mine ? [{ id: 'want' as const, label: 'Want to go' }] : []),
    { id: 'guides', label: 'Guides' },
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ProfileCover user={user} />
      <View style={styles.head}>
        <View>
          <Txt variant="title">{user.name}</Txt>
          <Txt variant="meta" tone="soft">
            @{user.handle} · {user.city}
          </Txt>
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
        {mine ? (
          <Button kind="outline" icon="color-palette-outline" label="Edit profile" onPress={() => router.push('/edit-profile')} />
        ) : (
          <>
            <FollowButton userId={user.id} full />
            <View style={styles.match}>
              {match == null ? (
                <Txt variant="meta" tone="soft">
                  Rank three of the same bathrooms to see how your tastes compare.
                </Txt>
              ) : (
                <>
                  <Txt variant="title" tone="primary">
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
        {favorites.length ? (
          <View style={styles.favorites}>
            <Txt variant="heading">Favorites</Txt>
            <View style={styles.cards}>
              {favorites.map((b) => (
                <Pressable
                  key={b.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${b.venue}, a favorite`}
                  onPress={() => router.push(`/bathroom/${b.id}`)}
                  style={({ pressed }) => [styles.card, pressed && { opacity: 0.65 }]}
                >
                  <ScoreTile score={store.scoreOf(user.id, b.id)} size={36} />
                  <Txt variant="metaStrong" numberOfLines={2}>
                    {b.venue}
                  </Txt>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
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
          {mine && ranked.length ? (
            <Button
              small
              kind="quiet"
              icon={editing ? 'checkmark' : 'create-outline'}
              label={editing ? 'Done' : 'Edit list'}
              style={styles.edit}
              onPress={() => {
                setEditing(!editing);
                setRemoving(null);
              }}
            />
          ) : null}
          {ranked
            .filter((b) => !activeCity || b.city === activeCity)
            .map((b, i) => (
              <View key={b.id}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <PlaceRow bathroom={b} rank={i + 1} score={store.scoreOf(user.id, b.id)} />
                  </View>
                  {editing && mine ? (
                    <IconButton icon="trash-outline" label={`Remove ${b.venue}`} color={Colors.danger} onPress={() => setRemoving(b.id)} />
                  ) : null}
                </View>
                {editing && removing === b.id ? (
                  <View style={styles.confirm}>
                    <Confirm
                      text={`Take ${b.venue} off your list? This also deletes your note, photo and any comments.`}
                      yes="Remove ranking"
                      no="Keep it"
                      onYes={() => {
                        const rating = store.ratingBy(user.id, b.id);
                        if (rating) store.removeRating(rating);
                        setRemoving(null);
                      }}
                      onNo={() => setRemoving(null)}
                    />
                  </View>
                ) : null}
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
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingBottom: Space.xxl },
  head: { padding: Space.lg, paddingTop: Space.sm, gap: Space.md },
  favorites: { gap: Space.sm },
  cards: { flexDirection: 'row', gap: Space.sm },
  card: {
    flex: 1,
    gap: Space.sm,
    padding: Space.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  edit: { alignSelf: 'flex-end', marginTop: Space.md, marginRight: Space.lg },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: Space.xs },
  confirm: { paddingHorizontal: Space.lg, paddingBottom: Space.lg },
  stats: { flexDirection: 'row', gap: Space.xl },
  stat: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.tintWash,
  },
  cities: { gap: Space.sm, paddingHorizontal: Space.lg, paddingTop: Space.md, paddingBottom: Space.xs },
});
