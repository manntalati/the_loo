import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Pressable, StyleSheet, View } from 'react-native';

import { OnlyMeSwitch } from '@/components/privacy/OnlyMeSwitch';
import { NewPlaceForm, type PlaceDraft } from '@/components/rank/NewPlaceForm';
import { TapRow } from '@/components/rank/TapRow';
import { PlaceRow } from '@/components/place/PlaceRow';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { Nothing } from '@/components/ui/Loading';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { useBathroomsNear, usePlaceSearch } from '@/components/map/useMapPlaces';
import { AMENITY_TAGS, CONDITION_TAGS } from '@/constants/tags';
import { TAPS } from '@/constants/taps';
import { nearestCity, startingPoint } from '@/lib/cities';
import { localDay } from '@/lib/days';
import { formatScore, ordinal, plural } from '@/lib/format';
import { distanceMeters } from '@/lib/geo';
import { choosePhoto, UNREADABLE_PHOTO } from '@/lib/photo';
import { likelySame } from '@/lib/places';
import { canName } from '@/lib/privacy';
import { TAP_KEYS, answerSearch, flatten, nextOpponent, startSearch, tiesWith, type Answer, type Search } from '@/lib/ranking';
import type { Bathroom, Taps } from '@/lib/types';
import { cityAt } from '@/lib/area';
import { useAppStore, type VisitDraft } from '@/store/AppStore';
import { useBathroomPage, useBathrooms } from '@/store/views';
import { useLocation } from '@/store/LocationContext';
import { Colors, Radius, Space } from '@/theme';

type Step = 'pick' | 'new' | 'visit' | 'compare' | 'done';

/** What someone says about a visit. */
interface VisitForm {
  taps: Partial<Taps>;
  amenities: string[];
  conditions: string[];
  caption: string;
  photoUri?: string;
  withIds: string[];
  onlyMe: boolean;
}

/** Pick a place, say how it was in four taps, get a score. */
export default function RankScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    bathroomId?: string;
    /** Opens straight on the form for a new place, with this as its name (or '1' for blank). */
    add?: string;
  }>();
  const store = useAppStore();
  const { bathrooms, me, addBathroom, rankingOf, scoreOf } = store;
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

  // A second visit on the same day changes the first, so start from what it said.
  const beenToday = place != null && step === 'visit' && store.myPlace(place.id)?.lastDay === localDay();
  const { mine: here, ...earlier } = useBathroomPage(beenToday ? place.id : '');
  const today = beenToday ? here.find((v) => v.day === localDay()) : undefined;
  const [changes, setChanges] = useState<Partial<VisitForm>>({});
  const form: VisitForm = {
    taps: today?.taps ?? {},
    // What a place has rarely changes, so it's as I last left it.
    amenities: today?.amenities ?? (place && store.myPlace(place.id)?.amenities) ?? [],
    conditions: today?.conditions ?? [],
    caption: today?.caption ?? '',
    photoUri: today?.photoUri,
    withIds: today?.withUserIds ?? [],
    onlyMe: today ? !!today.onlyMe : store.privacy.onlyMe,
    ...changes,
  };
  const { taps, amenities, conditions, photoUri, withIds } = form;
  const change = (some: Partial<VisitForm>) => setChanges((before) => ({ ...before, ...some }));
  const [photoError, setPhotoError] = useState(false);

  const ranking = rankingOf(store.meId);
  const [filing, setFiling] = useState<VisitDraft | null>(null);
  /** Places with the same score, which only I can put in order. */
  const [rivals, setRivals] = useState<string[]>([]);
  // Past answers are kept so "Undo" can step back through them.
  const [searches, setSearches] = useState<Search[]>([]);

  const choices = useMemo(() => {
    if (query.trim() && results) return results;
    return bathrooms
      .map((bathroom) => ({ bathroom, distanceM: distanceMeters(origin, bathroom) }))
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, 6);
  }, [bathrooms, origin, query, results]);

  const choose = (bathroom: Bathroom) => {
    pick(bathroom);
    setPlace(bathroom);
    setChanges({});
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

  const answered = TAP_KEYS.every((key) => taps[key] != null);

  const finish = (visit: VisitDraft, tie: number | null) => {
    setFiling(visit);
    // The answers are still here if it doesn't save.
    void store.logVisit(visit, tie).then((saved) => saved || setStep('visit'));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setStep('done');
  };

  const file = () => {
    if (!place || !answered) return;
    const visit = store.draftVisit({
      bathroomId: place.id,
      taps: taps as Taps,
      amenities,
      conditions,
      caption: form.caption.trim() || undefined,
      photoUri,
      withUserIds: withIds.length ? withIds : undefined,
      onlyMe: form.onlyMe || undefined,
    });
    const before = store.myPlace(place.id);
    const settled = before?.score === visit.place.score && before.onlyMe === visit.place.onlyMe;
    const ties = settled ? [] : tiesWith(ranking, visit.place).map((r) => r.id);
    if (ties.length === 0) return finish(visit, null);
    setFiling(visit);
    setRivals(ties);
    setSearches([startSearch(ties.length)]);
    setStep('compare');
  };

  const search = searches[searches.length - 1];
  const opponentIndex = search ? nextOpponent(search) : null;
  const opponent = opponentIndex == null ? undefined : store.bathroom(rivals[opponentIndex]);

  const answer = (choice: Answer) => {
    const next = answerSearch(search, choice);
    Haptics.selectionAsync().catch(() => {});
    if (nextOpponent(next) == null) finish(filing!, next.low);
    else setSearches([...searches, next]);
  };

  const pickPhoto = async () => {
    try {
      const uri = await choosePhoto(1600);
      if (uri) change({ photoUri: uri });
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
    // Today's visit was logged somewhere else, so it has to be fetched before it can be changed.
    if (beenToday && !today && (earlier.loading || earlier.failed)) {
      return (
        <Screen>
          <Nothing view={earlier} empty={null} />
        </Screen>
      );
    }
    const friends = (store.follows[store.meId] ?? []).flatMap((id) => store.user(id) ?? []).filter((f) => canName(f, store.factsFor(f.id).followsMe));
    return (
      <Screen
        footer={
          <>
            <Button label={today ? 'Save changes' : 'Log visit'} onPress={file} disabled={!answered} />
            {answered ? null : (
              <Txt variant="meta" tone="faint" style={styles.centered}>
                Tap one for each of the four to continue
              </Txt>
            )}
          </>
        }
      >
        <Stack.Screen options={{ title: 'Rank a bathroom' }} />
        <View style={styles.tight}>
          <Txt variant="title">How was {place.venue}?</Txt>
          <Txt tone="soft">{today ? "You've logged this one today. Change anything you like." : place.name}</Txt>
        </View>
        <View style={styles.rows}>
          {TAPS.map((tap) => (
            <TapRow key={tap.key} tap={tap} value={taps[tap.key]} onChange={(value) => change({ taps: { ...taps, [tap.key]: value } })} />
          ))}
        </View>
        <Section title="This visit" hint="Optional. Tap what applied today.">
          <View style={styles.chips}>
            {CONDITION_TAGS.map((tag) => (
              <Chip key={tag.id} label={tag.label} icon={tag.icon} selected={conditions.includes(tag.id)} onPress={() => change({ conditions: flip(conditions, tag.id) })} />
            ))}
          </View>
        </Section>
        <Section title="What it has" hint="Helps people who filter for these.">
          <View style={styles.chips}>
            {AMENITY_TAGS.map((tag) => (
              <Chip key={tag.id} label={tag.label} icon={tag.icon} selected={amenities.includes(tag.id)} onPress={() => change({ amenities: flip(amenities, tag.id) })} />
            ))}
          </View>
        </Section>
        <Field label="Notes" value={form.caption} onChangeText={(caption) => change({ caption })} placeholder="What should people know?" multiline />
        {photoUri ? (
          <View style={styles.tight}>
            <Image source={{ uri: photoUri }} style={styles.photo} accessibilityLabel="Your photo" />
            <Button small kind="outline" label="Remove photo" onPress={() => change({ photoUri: undefined })} style={styles.start} />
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
                <Chip key={f.id} label={f.name} selected={withIds.includes(f.id)} onPress={() => change({ withIds: flip(withIds, f.id) })} />
              ))}
            </View>
          </Section>
        ) : null}
        <OnlyMeSwitch value={form.onlyMe} onChange={(onlyMe) => change({ onlyMe })} />
      </Screen>
    );
  }

  if (step === 'compare' && opponent && filing) {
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
          <View style={styles.tight}>
            <Txt variant="title">Which was better?</Txt>
            <Txt tone="soft">You've scored both {formatScore(filing.place.score)}. This only decides which goes first.</Txt>
          </View>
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

  if (!filing) return null;
  const order = flatten(ranking);
  const { visit, place: average } = filing;
  return (
    <>
      <Stack.Screen options={{ title: 'Logged' }} />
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
            <View style={styles.tiles}>
              <Result label="This visit" score={visit.score} size={average.visits > 1 ? 116 : 132} />
              {average.visits > 1 ? <Result label="Your average" score={average.score} size={116} /> : null}
            </View>
          </Reveal>
          <Txt variant="title" style={styles.centered}>
            {place.venue}
          </Txt>
          <Txt tone="soft" style={styles.centered}>
            {average.visits > 1 ? `Your ${ordinal(visit.nth)} visit.` : 'Your first visit.'} Number {order.indexOf(place.id) + 1} of your{' '}
            {plural(order.length, 'bathroom')}.
          </Txt>
          {visit.onlyMe && !average.onlyMe ? (
            <Txt variant="meta" tone="soft" style={styles.centered}>
              Only you can see this visit, so your average leaves it out.
            </Txt>
          ) : null}
        </View>
        <Neighbors order={order} id={place.id} />
      </Screen>
    </>
  );
}

function Result({ label, score, size }: { label: string; score: number; size: number }) {
  return (
    <View style={styles.tile}>
      <ScoreTile score={score} size={size} />
      <Txt variant="metaStrong" tone="soft">
        {label}
      </Txt>
    </View>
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
  rows: { gap: Space.lg },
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
  tiles: { flexDirection: 'row', gap: Space.xl },
  tile: { alignItems: 'center', gap: Space.sm },
  neighbors: { borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface, overflow: 'hidden' },
});
