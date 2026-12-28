import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { PlaceRow } from '@/components/place/PlaceRow';
import { Button, IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { flatten } from '@/lib/ranking';
import type { Bathroom, GuideStop } from '@/lib/types';
import { useBathroomsNear, usePlaceSearch } from '@/components/map/useMapPlaces';
import { findCity } from '@/lib/cities';
import { useAppStore } from '@/store/AppStore';
import { useBathrooms } from '@/store/views';
import { Colors, Font, Radius, Space } from '@/theme';

/** Create or edit a guide. Your own top picks for the area are one tap away. */
export default function EditGuideScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; bathroomId?: string }>();
  const { meId, guides, bathrooms, bathroom, statsFor, scoreOf, rankingOf, saveGuide, deleteGuide } = useAppStore();
  const existing = guides.find((g) => g.id === params.id && g.ownerId === meId);
  const first = params.bathroomId ? bathroom(params.bathroomId) : undefined;

  const [title, setTitle] = useState(existing?.title ?? '');
  const [area, setArea] = useState(existing?.area ?? first?.city ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [stops, setStops] = useState<GuideStop[]>(existing?.stops ?? (first ? [{ bathroomId: first.id }] : []));
  const [query, setQuery] = useState('');

  const { results, totals, pick } = usePlaceSearch(query, findCity(area));
  // The best places in the area to choose from, and the ones already in the guide.
  useBathroomsNear(findCity(area) ?? null);
  useBathrooms(stops.map((s) => s.bathroomId));
  const cities = useMemo(() => [...new Set(bathrooms.map((b) => b.city))], [bathrooms]);
  const picked = new Set(stops.map((s) => s.bathroomId));

  // Match the area to a known city when we can. A free-text area shows everything.
  const city = cities.find((c) => c.toLowerCase() === area.trim().toLowerCase());
  const byScore = (list: Bathroom[]) =>
    [...list].sort(
      (a, b) =>
        (scoreOf(meId, b.id) ?? -1) - (scoreOf(meId, a.id) ?? -1) ||
        (statsFor(b.id).avgScore ?? -1) - (statsFor(a.id).avgScore ?? -1),
    );
  const candidates = (query.trim() && results ? results.map((r) => r.bathroom) : byScore(bathrooms.filter((b) => !city || b.city === city)))
    .filter((b) => !picked.has(b.id))
    .slice(0, 12);

  const myPicks = flatten(rankingOf(meId))
    .filter((id) => city && bathroom(id)?.city === city && (scoreOf(meId, id) ?? 0) >= 5 && !picked.has(id))
    .slice(0, 5);

  const move = (index: number, by: number) =>
    setStops((list) => {
      const next = [...list];
      const [stop] = next.splice(index, 1);
      next.splice(index + by, 0, stop);
      return next;
    });

  const save = () => {
    const id = saveGuide(
      {
        title: title.trim(),
        area: area.trim(),
        description: description.trim() || undefined,
        stops: stops.map((s) => ({ bathroomId: s.bathroomId, note: s.note?.trim() || undefined })),
      },
      existing?.id,
    );
    if (existing) router.back();
    else router.replace(`/guide/${id}`);
  };

  const missing = !title.trim() ? 'Give it a title to save' : !area.trim() ? 'Choose an area to save' : stops.length === 0 ? 'Add at least one bathroom to save' : null;

  return (
    <>
      <Stack.Screen options={{ title: existing ? 'Edit guide' : 'New guide' }} />
      <Screen
        footer={
          <>
            <Button label="Save guide" onPress={save} disabled={missing != null} />
            {missing ? (
              <Txt variant="meta" tone="faint" style={styles.centered}>
                {missing}
              </Txt>
            ) : null}
          </>
        }
      >
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="Date night, no regrets" maxLength={60} />
        <View style={styles.group}>
          <Field label="Area" value={area} onChangeText={setArea} placeholder="A city, neighborhood or road trip" autoCapitalize="words" />
          <View style={styles.chips}>
            {cities.map((c) => (
              <Chip key={c} label={c} selected={c === city} onPress={() => setArea(c)} />
            ))}
          </View>
        </View>
        <Field label="Description" value={description} onChangeText={setDescription} placeholder="Who is this for?" multiline maxLength={280} />

        <Section title="Stops" hint={stops.length ? 'In the order people should try them.' : undefined}>
          {stops.length === 0 ? <Txt tone="soft">Pick from the list below.</Txt> : null}
          {stops.map((stop, i) => {
            const place = bathroom(stop.bathroomId);
            return place ? (
              <View key={stop.bathroomId} style={styles.stop}>
                <View style={styles.stopHead}>
                  <Txt variant="strong" tone="faint">
                    {i + 1}
                  </Txt>
                  <Txt variant="strong" style={styles.flex} numberOfLines={1}>
                    {place.venue}
                  </Txt>
                  {i > 0 ? <IconButton icon="arrow-up" label={`Move ${place.venue} up`} color={Colors.primaryText} onPress={() => move(i, -1)} /> : null}
                  {i < stops.length - 1 ? <IconButton icon="arrow-down" label={`Move ${place.venue} down`} color={Colors.primaryText} onPress={() => move(i, 1)} /> : null}
                  <IconButton
                    icon="close"
                    label={`Remove ${place.venue}`}
                    color={Colors.inkSoft}
                    onPress={() => setStops((list) => list.filter((s) => s.bathroomId !== stop.bathroomId))}
                  />
                </View>
                <TextInput
                  value={stop.note ?? ''}
                  onChangeText={(note) => setStops((list) => list.map((s, j) => (j === i ? { ...s, note } : s)))}
                  placeholder="Add a tip"
                  placeholderTextColor={Colors.inkFaint}
                  accessibilityLabel={`Tip for ${place.venue}`}
                  style={styles.note}
                />
              </View>
            ) : null;
          })}
          {myPicks.length > 1 ? (
            <Button
              kind="quiet"
              icon="sparkles-outline"
              label={`Add my top ${myPicks.length} in ${city}`}
              onPress={() => setStops((list) => [...list, ...myPicks.map((bathroomId) => ({ bathroomId }))])}
            />
          ) : null}
        </Section>

        <Section title="Add bathrooms">
          <Field label="Search" value={query} onChangeText={setQuery} placeholder="Any place, any city" autoCorrect={false} />
          <View style={styles.bleed}>
            {candidates.map((b) => (
              <View key={b.id}>
                <PlaceRow
                  bathroom={b}
                  onPress={() => {
                    pick(b);
                    setStops((list) => [...list, { bathroomId: b.id }]);
                    if (!area.trim()) setArea(b.city);
                  }}
                  trailing={
                    <View style={styles.add}>
                      <ScoreTile score={scoreOf(meId, b.id) ?? statsFor(b.id, totals[b.id] && { bathroom: b, totals: totals[b.id] }).avgScore} size={38} />
                      <Txt variant="metaStrong" tone="primary">
                        Add
                      </Txt>
                    </View>
                  }
                />
                <Divider />
              </View>
            ))}
            {candidates.length === 0 ? (
              <Txt tone="soft" style={styles.none}>
                Nothing left to add here. Try a search.
              </Txt>
            ) : null}
          </View>
        </Section>

        {existing ? (
          <LinkRow
            icon="trash-outline"
            title="Delete this guide"
            danger
            onPress={() => {
              // Close the editor and the guide page beneath it, which no longer exists.
              router.dismissTo('/guides');
              deleteGuide(existing.id);
            }}
          />
        ) : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: { textAlign: 'center' },
  group: { gap: Space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  bleed: { marginHorizontal: -Space.lg },
  none: { paddingHorizontal: Space.lg },
  add: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  stop: { borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface, paddingLeft: Space.md },
  stopHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48 },
  note: { minHeight: 44, paddingRight: Space.md, borderTopWidth: 1, borderTopColor: Colors.line, fontFamily: Font.regular, fontSize: 16, color: Colors.ink },
});
