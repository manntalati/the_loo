import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Pressable, StyleSheet, View } from 'react-native';

import { OnlyMeSwitch } from '@/components/privacy/OnlyMeSwitch';
import { NewPlaceForm, type PlaceDraft } from '@/components/rank/NewPlaceForm';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { useBathroomsNear, usePlaceSearch } from '@/components/map/useMapPlaces';
import { BUCKET_LABEL } from '@/constants/places';
import { AMENITY_TAGS, CONDITION_TAGS } from '@/constants/tags';
import { nearestCity, startingPoint } from '@/lib/cities';
import { plural } from '@/lib/format';
import { distanceMeters } from '@/lib/geo';
import { choosePhoto, UNREADABLE_PHOTO } from '@/lib/photo';
import { likelySame } from '@/lib/places';
import { canName } from '@/lib/privacy';
import { BUCKETS, answerSearch, flatten, nextOpponent, startSearch, type Answer, type Search } from '@/lib/ranking';
import type { Bathroom, Bucket } from '@/lib/types';
import { cityAt } from '@/lib/area';
import { useAppStore } from '@/store/AppStore';
import { useBathrooms } from '@/store/views';
import { useLocation } from '@/store/LocationContext';
import { Colors, Radius, Space, scoreTone } from '@/theme';

type Step = 'pick' | 'new' | 'visit' | 'compare' | 'done';

const BUCKET_COLOR: Record<Bucket, string> = {
  liked: scoreTone(9).fill,
  fine: scoreTone(5).fill,
  disliked: scoreTone(1).fill,
};

/** Pick a place, say how it was, answer a few head-to-heads, get a score. */
export default function RankScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    bathroomId?: string;
    /** Opens straight on the form for a new place, with this as its name (or '1' for blank). */
    add?: string;
  }>();
  const store = useAppStore();
  const { bathrooms, me, rank, addBathroom, rankingOf, scoreOf } = store;
  const { location } = useLocation();
  const origin = startingPoint(location, me.city);

  const [step, setStep] = useState<Step>(params.bathroomId ? 'visit' : params.add ? 'new' : 'pick');
  const [query, setQuery] = useState('');
  const asked = useBathrooms(params.bathroomId ? [params.bathroomId] : []);
  const [picked, setPlace] = useState<Bathroom | undefined>();
  const place = picked ?? (params.bathroomId ? store.bathroom(params.bathroomId) : undefined);
  const [draft, setDraft] = useState<PlaceDraft>({
    venue: params.add && params.add !== '1' ? params.add : '',
    name: '',
    city: nearestCity(origin)?.name ?? '',
    placeType: 'cafe',
    access: 'public',
    accessNote: '',
    spot: origin,
  });

  const { results, totals, pick, searching } = usePlaceSearch(query, origin, 20);
  // Also shows what's already there when adding a place somewhere else.
  useBathroomsNear(step === 'new' ? draft.spot : step === 'pick' ? origin : null);
  useEffect(() => {
    if (!params.add || !location) return;
    cityAt(location).then((city) => city && setDraft((d) => ({ ...d, city: d.city || city })));
    // Only on the way in. After that the pin may be anywhere.
  }, []);

  const previous = params.bathroomId ? store.ratingBy(store.meId, params.bathroomId) : undefined;
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [amenities, setAmenities] = useState<string[]>(previous?.amenities ?? []);
  const [conditions, setConditions] = useState<string[]>([]);
  const [caption, setCaption] = useState(previous?.caption ?? '');
  const [photoUri, setPhotoUri] = useState<string | undefined>(previous?.photoUri);
  const [photoError, setPhotoError] = useState(false);
  const [withIds, setWithIds] = useState<string[]>([]);
  const [onlyMe, setOnlyMe] = useState(previous?.onlyMe ?? store.privacy.onlyMe);

  // Past answers are kept so "Undo" can step back through them.
  const [searches, setSearches] = useState<Search[]>([]);

  const ranking = rankingOf(store.meId);
  const rivals = bucket && place ? ranking[bucket].filter((id) => id !== place.id) : [];

  const choices = useMemo(() => {
    if (query.trim() && results) return results;
    return bathrooms
      .map((bathroom) => ({ bathroom, distanceM: distanceMeters(origin, bathroom) }))
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, 6);
  }, [bathrooms, origin, query, results]);

  const choose = (bathroom: Bathroom) => {
    pick(bathroom);
    const mine = store.ratingBy(store.meId, bathroom.id);
    setPlace(bathroom);
    setAmenities(mine?.amenities ?? []);
    setCaption(mine?.caption ?? '');
    setPhotoUri(mine?.photoUri);
    setOnlyMe(mine?.onlyMe ?? store.privacy.onlyMe);
    setStep('visit');
  };

  const startNew = async () => {
    setDraft((d) => ({ ...d, venue: query.trim(), spot: origin, city: d.city || (location ? '' : me.city) }));
    setStep('new');
    const city = location ? await cityAt(origin) : null;
    if (city) setDraft((d) => ({ ...d, city: d.city || city }));
  };

  const createPlace = () =>
    addBathroom({
      venue: draft.venue.trim(),
      name: draft.name.trim() || 'Main bathroom',
      city: draft.city.trim(),
      placeType: draft.placeType,
      access: draft.access,
      accessNote: draft.accessNote.trim() || undefined,
      lat: draft.spot.lat,
      lng: draft.spot.lng,
    });

  const finish = (index: number) => {
    if (!place || !bucket) return;
    rank(
      {
        bathroomId: place.id,
        amenities,
        conditions,
        caption: caption.trim() || undefined,
        photoUri,
        withUserIds: withIds.length ? withIds : undefined,
        onlyMe,
      },
      bucket,
      index,
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setStep('done');
  };

  const startCompare = () => {
    if (rivals.length === 0) return finish(0);
    setSearches([startSearch(rivals.length)]);
    setStep('compare');
  };

  const search = searches[searches.length - 1];
  const opponentIndex = search ? nextOpponent(search) : null;
  const opponent = opponentIndex == null ? undefined : store.bathroom(rivals[opponentIndex]);

  const answer = (choice: Answer) => {
    const next = answerSearch(search, choice);
    Haptics.selectionAsync().catch(() => {});
    if (nextOpponent(next) == null) finish(next.low);
    else setSearches([...searches, next]);
  };

  const pickPhoto = async () => {
    try {
      const uri = await choosePhoto(1600);
      if (uri) setPhotoUri(uri);
      setPhotoError(false);
    } catch {
      setPhotoError(true);
    }
  };

  const flip = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  if (step === 'pick') {
    return (
      <Screen>
        <Field label="Where did you go?" value={query} onChangeText={setQuery} placeholder="Search a place or city" autoCorrect={false} />
        <View style={styles.bleed}>
          {choices.map(({ bathroom, distanceM }) => (
            <View key={bathroom.id}>
              <PlaceRow
                bathroom={bathroom}
                totals={totals[bathroom.id]}
                distanceM={distanceM}
                score={scoreOf(store.meId, bathroom.id)}
                onPress={() => choose(bathroom)}
              />
              <Divider />
            </View>
          ))}
        </View>
        {/* Waits for the search, so nobody adds a place that was about to show up. */}
        {searching ? null : (
          <LinkRow
            icon="add-circle-outline"
            title={query.trim() ? `Add "${query.trim()}"` : 'Add a new bathroom'}
            detail="Works anywhere in the world"
            onPress={startNew}
          />
        )}
      </Screen>
    );
  }

  if (step === 'new') {
    const ready = draft.venue.trim() && draft.city.trim();
    const repeats = likelySame(draft.venue, draft.spot, bathrooms);
    return (
      <>
        <Stack.Screen options={{ title: 'Add a bathroom' }} />
        <Screen
          footer={
            <>
              <View style={styles.compareFooter}>
                <Button
                  kind="outline"
                  label="Just add it"
                  onPress={() => router.replace(`/bathroom/${createPlace().id}`)}
                  disabled={!ready}
                  style={styles.flex}
                />
                <Button label="Add and rank it" onPress={() => choose(createPlace())} disabled={!ready} style={styles.flex} />
              </View>
              {ready ? null : (
                <Txt variant="meta" tone="faint" style={styles.centered}>
                  Fill in the place and city to continue
                </Txt>
              )}
            </>
          }
        >
          {repeats.length ? (
            <Section title="Is it one of these?" hint="They're already on the map right here.">
              <View style={styles.bleed}>
                {repeats.map((b) => (
                  <PlaceRow key={b.id} bathroom={b} distanceM={distanceMeters(draft.spot, b)} onPress={() => choose(b)} />
                ))}
              </View>
            </Section>
          ) : null}
          <NewPlaceForm draft={draft} onChange={setDraft} />
        </Screen>
      </>
    );
  }

  if (!place) {
    if (asked.loading) return <Screen>{null}</Screen>;
    return (
      <Screen>
        <Txt>That bathroom is no longer here.</Txt>
        <Button label="Pick another" onPress={() => setStep('pick')} />
      </Screen>
    );
  }

  if (step === 'visit') {
    const friends = (store.follows[store.meId] ?? []).flatMap((id) => store.user(id) ?? []).filter((f) => canName(f, store.factsFor(f.id).followsMe));
    return (
      <Screen footer={<Button label="Continue" onPress={startCompare} disabled={!bucket} />}>
        <View style={styles.tight}>
          <Txt variant="title">How was {place.venue}?</Txt>
          <Txt tone="soft">{place.name}</Txt>
        </View>
        <View style={styles.buckets}>
          {BUCKETS.map((id) => {
            const selected = bucket === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  setBucket(id);
                  Haptics.selectionAsync().catch(() => {});
                }}
                style={({ pressed }) => [styles.bucket, selected && styles.bucketSelected, pressed && { opacity: 0.65 }]}
              >
                <View style={[styles.swatch, { backgroundColor: BUCKET_COLOR[id] }]}>
                  {selected ? <Ionicons name="checkmark" size={22} color={scoreTone(id === 'liked' ? 9 : id === 'fine' ? 5 : 1).text} /> : null}
                </View>
                <Txt variant="metaStrong" style={styles.centered}>
                  {BUCKET_LABEL[id]}
                </Txt>
              </Pressable>
            );
          })}
        </View>
        <Section title="This visit" hint="Optional. Tap what applied today.">
          <View style={styles.chips}>
            {CONDITION_TAGS.map((tag) => (
              <Chip key={tag.id} label={tag.label} icon={tag.icon} selected={conditions.includes(tag.id)} onPress={() => setConditions((l) => flip(l, tag.id))} />
            ))}
          </View>
        </Section>
        <Section title="What it has" hint="Helps people who filter for these.">
          <View style={styles.chips}>
            {AMENITY_TAGS.map((tag) => (
              <Chip key={tag.id} label={tag.label} icon={tag.icon} selected={amenities.includes(tag.id)} onPress={() => setAmenities((l) => flip(l, tag.id))} />
            ))}
          </View>
        </Section>
        <Field label="Notes" value={caption} onChangeText={setCaption} placeholder="What should people know?" multiline />
        {photoUri ? (
          <View style={styles.tight}>
            <Image source={{ uri: photoUri }} style={styles.photo} accessibilityLabel="Your photo" />
            <Button small kind="outline" label="Remove photo" onPress={() => setPhotoUri(undefined)} style={styles.start} />
          </View>
        ) : (
          <View style={styles.tight}>
            <Button kind="outline" icon="image-outline" label="Add a photo" onPress={pickPhoto} />
            <Txt variant="meta" tone={photoError ? 'danger' : 'faint'} accessibilityLiveRegion="polite">
              {photoError ? UNREADABLE_PHOTO : "Only when it's empty. No people in the shot."}
            </Txt>
          </View>
        )}
        {friends.length ? (
          <Section title="Who was with you?" hint="People who follow you back. Private profiles aren't listed.">
            <View style={styles.chips}>
              {friends.map((f) => (
                <Chip key={f.id} label={f.name} selected={withIds.includes(f.id)} onPress={() => setWithIds((l) => flip(l, f.id))} />
              ))}
            </View>
          </Section>
        ) : null}
        <OnlyMeSwitch value={onlyMe} onChange={setOnlyMe} />
      </Screen>
    );
  }

  if (step === 'compare' && opponent) {
    return (
      <>
        <Stack.Screen options={{ title: 'Compare' }} />
        <Screen
          footer={
            <View style={styles.compareFooter}>
              <Button
                kind="outline"
                label="Undo"
                icon="arrow-undo"
                style={styles.flex}
                onPress={() => (searches.length > 1 ? setSearches(searches.slice(0, -1)) : setStep('visit'))}
              />
              <Button kind="outline" label="Too close to call" style={styles.flex} onPress={() => answer('tie')} />
            </View>
          }
        >
          <Txt variant="title">Which was better?</Txt>
          <View style={styles.versus}>
            <Contender bathroom={place} label="Just now" onPress={() => answer('new')} />
            <Txt variant="strong" tone="faint" style={styles.centered}>
              or
            </Txt>
            <Contender bathroom={opponent} label={`Your #${flatten(ranking).filter((id) => id !== place.id).indexOf(opponent.id) + 1}`} onPress={() => answer('existing')} />
          </View>
        </Screen>
      </>
    );
  }

  const order = flatten(ranking);
  return (
    <>
      <Stack.Screen options={{ title: 'Ranked' }} />
      <Screen
        footer={
          <>
            <Button label="Done" onPress={() => router.back()} />
            <Button
              kind="outline"
              label="Add to a guide"
              onPress={() => router.replace({ pathname: '/guide/add', params: { bathroomId: place.id } })}
            />
          </>
        }
      >
        <View style={styles.result}>
          <Reveal>
            <ScoreTile score={scoreOf(store.meId, place.id)} size={132} />
          </Reveal>
          <Txt variant="title" style={styles.centered}>
            {place.venue}
          </Txt>
          <Txt tone="soft" style={styles.centered}>
            Number {order.indexOf(place.id) + 1} of your {plural(order.length, 'bathroom')}
          </Txt>
        </View>
        <Neighbors order={order} id={place.id} />
      </Screen>
    </>
  );
}

function Contender({ bathroom, label, onPress }: { bathroom: Bathroom; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.contender, pressed && styles.contenderPressed]}
    >
      <Txt variant="metaStrong" tone="primary">
        {label}
      </Txt>
      <Txt variant="title">{bathroom.venue}</Txt>
      <Txt tone="soft">
        {bathroom.name}, {bathroom.city}
      </Txt>
    </Pressable>
  );
}

/** What sits just above and below, so the score has some context. */
function Neighbors({ order, id }: { order: string[]; id: string }) {
  const { meId, bathroom, scoreOf } = useAppStore();
  const at = order.indexOf(id);
  const start = Math.max(0, at - 1);
  const slice = order.slice(start, at + 2);
  if (slice.length < 2) return null;
  return (
    <View style={styles.neighbors}>
      {slice.map((x, i) => {
        const b = bathroom(x);
        return b ? (
          <View key={x} style={x === id && { backgroundColor: Colors.tintWash }}>
            <PlaceRow bathroom={b} rank={start + i + 1} score={scoreOf(meId, x)} onPress={() => {}} />
          </View>
        ) : null;
      })}
    </View>
  );
}

function Reveal({ children }: { children: React.ReactNode }) {
  const scale = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!live) return;
        if (reduce) scale.setValue(1);
        else Animated.spring(scale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();
      });
    return () => {
      live = false;
    };
  }, [scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bleed: { marginHorizontal: -Space.lg },
  tight: { gap: Space.sm },
  centered: { textAlign: 'center' },
  start: { alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  buckets: { flexDirection: 'row', gap: Space.sm },
  bucket: {
    flex: 1,
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.lg,
    paddingHorizontal: Space.xs,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  bucketSelected: { borderColor: Colors.primary, backgroundColor: Colors.tintWash },
  swatch: { width: 44, height: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: Radius.md },
  versus: { gap: Space.md },
  contender: {
    minHeight: 150,
    justifyContent: 'center',
    gap: Space.xs,
    padding: Space.xl,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  contenderPressed: { borderColor: Colors.primary, backgroundColor: Colors.tintWash },
  compareFooter: { flexDirection: 'row', gap: Space.sm },
  result: { alignItems: 'center', gap: Space.md, paddingTop: Space.xl },
  neighbors: { borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface, overflow: 'hidden' },
});
