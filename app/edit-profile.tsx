import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ProfileCover } from '@/components/people/ProfileCover';
import { ProfileFieldsForm, profileProblem } from '@/components/people/ProfileFields';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Divider, Screen, Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { choosePhoto, UNREADABLE_PHOTO } from '@/lib/photo';
import { flatten } from '@/lib/ranking';
import type { ProfileChanges } from '@/lib/server';
import { MAX_FAVORITES, type User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useHandleTaken } from '@/store/views';
import { Colors, Space } from '@/theme';
import { PROFILE_COLOR_IDS, PROFILE_COLORS, profileColor } from '@/theme/profile';

/** Rankings offered as favorites before "Show all". */
const SHOWN = 6;

/** Everything about how you look to other people. Nothing changes until it's saved. */
export default function EditProfileScreen() {
  const router = useRouter();
  const { me, meId, bathroom, rankingOf, scoreOf, saveProfile } = useAppStore();
  const [draft, setDraft] = useState<User>(me);
  const [photoError, setPhotoError] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const ranked = flatten(rankingOf(meId)).flatMap((id) => bathroom(id) ?? []);
  // Drops any that have since come off my list.
  const favorites = (draft.favoriteIds ?? []).filter((id) => ranked.some((b) => b.id === id));
  const next: User = {
    ...draft,
    name: draft.name.trim(),
    city: draft.city.trim(),
    bio: draft.bio?.trim() || undefined,
    favoriteIds: favorites,
  };
  const changes: ProfileChanges = {};
  for (const key of ['name', 'handle', 'city', 'bio', 'avatarUri', 'color'] as const) {
    if (next[key] !== me[key]) Object.assign(changes, { [key]: next[key] });
  }
  if (favorites.join() !== (me.favoriteIds ?? []).join()) changes.favoriteIds = favorites;
  const changed = Object.keys(changes).length > 0;
  const problem = profileProblem(next, useHandleTaken(next.handle));

  const pickPhoto = async () => {
    try {
      const avatarUri = await choosePhoto(512, true);
      if (avatarUri) setDraft((d) => ({ ...d, avatarUri }));
      setPhotoError(false);
    } catch {
      setPhotoError(true);
    }
  };
  const flipFavorite = (id: string) =>
    setDraft({ ...draft, favoriteIds: favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id] });

  return (
    <Screen
      footer={
        <>
          {changed && problem ? (
            <Txt variant="meta" tone="danger" accessibilityLiveRegion="polite">
              {problem}
            </Txt>
          ) : null}
          <Button
            label="Save profile"
            disabled={!changed || problem != null}
            onPress={() => {
              void saveProfile(changes);
              if (router.canGoBack()) router.back();
              else router.replace('/you');
            }}
          />
        </>
      }
    >
      <View style={styles.top}>
        <View style={styles.bleed}>
          <ProfileCover user={draft} />
        </View>
        <View style={styles.row}>
          <Button small kind="outline" icon="image-outline" label={draft.avatarUri ? 'Change photo' : 'Add a photo'} onPress={pickPhoto} />
          {draft.avatarUri ? (
            <Button small kind="outline" label="Remove photo" onPress={() => setDraft({ ...draft, avatarUri: undefined })} />
          ) : null}
        </View>
        {photoError ? (
          <Txt variant="meta" tone="danger" accessibilityLiveRegion="polite">
            {UNREADABLE_PHOTO}
          </Txt>
        ) : null}
      </View>

      <Section title="Color">
        <View accessibilityRole="radiogroup" accessibilityLabel="Profile color" style={styles.swatches}>
          {PROFILE_COLOR_IDS.map((id) => {
            const { label, cover, deep } = PROFILE_COLORS[id];
            const checked = profileColor(draft) === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked }}
                onPress={() => setDraft({ ...draft, color: id })}
                style={({ pressed }) => [styles.swatch, { backgroundColor: cover, borderColor: checked ? deep : cover }, pressed && { opacity: 0.65 }]}
              >
                {checked ? <Ionicons name="checkmark" size={22} color={deep} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section title="About you">
        <ProfileFieldsForm value={draft} onChange={(fields) => setDraft({ ...draft, ...fields })} />
        <Field label="Bio" value={draft.bio ?? ''} onChangeText={(bio) => setDraft({ ...draft, bio })} maxLength={120} multiline />
      </Section>

      <Section
        title="Favorites"
        hint={
          ranked.length
            ? `Pick up to ${MAX_FAVORITES} to show at the top of your profile. ${favorites.length} picked.`
            : 'Rank a bathroom and you can show it off here.'
        }
      >
        <View style={styles.bleed}>
          {(showAll ? ranked : ranked.slice(0, SHOWN)).map((b, i) => {
            const picked = favorites.includes(b.id);
            const full = !picked && favorites.length >= MAX_FAVORITES;
            return (
              <View key={b.id}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.favorite}>
                  <View style={styles.flex}>
                    <PlaceRow bathroom={b} score={scoreOf(meId, b.id)} />
                  </View>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={`Favorite ${b.venue}`}
                    accessibilityState={{ checked: picked, disabled: full }}
                    disabled={full}
                    onPress={() => flipFavorite(b.id)}
                    style={({ pressed }) => [styles.star, full && { opacity: 0.35 }, pressed && { opacity: 0.65 }]}
                  >
                    <Ionicons name={picked ? 'star' : 'star-outline'} size={24} color={Colors.primaryText} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
        {!showAll && ranked.length > SHOWN ? (
          <Button small kind="quiet" label={`Show all ${ranked.length}`} onPress={() => setShowAll(true)} style={styles.start} />
        ) : null}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  top: { gap: Space.md, marginTop: -Space.lg },
  bleed: { marginHorizontal: -Space.lg },
  row: { flexDirection: 'row', gap: Space.sm },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  swatch: { width: 48, height: 48, borderRadius: 24, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  favorite: { flexDirection: 'row', alignItems: 'center' },
  star: { width: 48, height: 48, marginRight: Space.sm, alignItems: 'center', justifyContent: 'center' },
});
