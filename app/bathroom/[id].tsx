import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Linking, Platform, Share, StyleSheet, View } from 'react-native';

import { ActivityCard } from '@/components/people/ActivityCard';
import { NeedsCard } from '@/components/needs/NeedsCard';
import { CodeCard } from '@/components/place/CodeCard';
import { MyVisits } from '@/components/place/MyVisits';
import { OfferCard } from '@/components/place/OfferCard';
import { GuideCard } from '@/components/guide/GuideCard';
import { ReportStatus } from '@/components/status/ReportStatus';
import { StatusBanner } from '@/components/status/StatusBanner';
import { HoursCard } from '@/components/hours/HoursCard';
import { Button, IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmRow } from '@/components/ui/Confirm';
import { Divider, EmptyState, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { MoreBelow, Nothing } from '@/components/ui/Loading';
import { Txt } from '@/components/ui/Txt';
import { ACCESS, PLACE_TYPES } from '@/constants/places';
import { amenityById, type IoniconName } from '@/constants/tags';
import { localDay } from '@/lib/days';
import { formatScore, plural } from '@/lib/format';
import { goHome } from '@/lib/navigation';
import { isUnconfirmed } from '@/lib/places';
import { isMapPlace } from '@/lib/restrooms';
import type { Rating } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useBathroomPage } from '@/store/views';
import { Colors, Radius, Space } from '@/theme';

/** Everything about one bathroom. Can I get in, is it any good, how do I get there. */
export default function BathroomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const store = useAppStore();
  const { wantToGo, managedIds, countPromotion } = store;
  const { bathroom, mine, friends, others, guides: inGuides, ...view } = useBathroomPage(id);
  const promotion = store.promotionFor(id);
  const promotionId = promotion?.id;

  useEffect(() => {
    if (promotionId) countPromotion(promotionId, 'views');
  }, [promotionId, countPromotion]);

  if (!bathroom) {
    return (
      <Screen>
        <Nothing view={view} empty={<EmptyState title="Bathroom not found" body="It may have been removed. Go back and pick another one." />} />
      </Screen>
    );
  }

  const stats = store.statsFor(id);
  const myPlace = store.myPlace(id);
  const unconfirmed = isUnconfirmed(bathroom, stats.ratingCount);
  const saved = wantToGo.includes(id);
  const managed = managedIds.includes(id);
  const deletable = store.canDelete(bathroom);

  const openDirections = () => {
    if (promotion) countPromotion(promotion.id, 'directions');
    const place = `${bathroom.lat},${bathroom.lng}`;
    Linking.openURL(
      Platform.OS === 'ios'
        ? `https://maps.apple.com/?daddr=${place}`
        : `https://www.google.com/maps/dir/?api=1&destination=${place}`,
    ).catch(() => {});
  };

  const share = () => {
    const score = stats.avgScore == null ? '' : ` It scores ${formatScore(stats.avgScore)} on The Loo.`;
    Share.share({ message: `${bathroom.venue}, ${bathroom.name}, ${bathroom.city}.${score}` }).catch(() => {});
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: PLACE_TYPES[bathroom.placeType].label,
          headerRight: () => (
            <View style={styles.headerRight}>
              <IconButton icon="share-outline" label="Share" color={Colors.primaryText} onPress={share} />
              <IconButton
                icon={saved ? 'bookmark' : 'bookmark-outline'}
                label={saved ? 'Remove from want to go' : 'Save to want to go'}
                selected={saved}
                color={Colors.primaryText}
                onPress={() => (store.signedIn ? store.toggleWantToGo(id) : router.push('/welcome'))}
              />
            </View>
          ),
        }}
      />
      <Screen>
        <View style={styles.title}>
          <Txt variant="display">{bathroom.venue}</Txt>
          <Txt tone="soft">
            {bathroom.name}, {bathroom.city}
          </Txt>
        </View>

        <StatusBanner id={id} />

        <View style={styles.scores}>
          <ScoreColumn label="Everyone" detail={plural(stats.ratingCount, 'ranking')} score={stats.avgScore} />
          <ScoreColumn
            label="Friends"
            detail={stats.friends.length ? stats.friends.map((f) => f.user.name.split(' ')[0]).join(', ') : 'None yet'}
            score={stats.friendScore}
          />
          <ScoreColumn label="You" detail={myPlace ? plural(myPlace.visits, 'visit') : 'No visits yet'} score={stats.myScore} />
        </View>

        <View style={styles.actions}>
          <Button label="Directions" icon="navigate" onPress={openDirections} style={styles.flex} />
          <Button
            kind="outline"
            label={!myPlace ? 'Rank it' : myPlace.lastDay === localDay() ? "Edit today's visit" : 'Log another visit'}
            onPress={() => router.push({ pathname: '/rank', params: { bathroomId: id } })}
            style={styles.flex}
          />
        </View>

        <ReportStatus id={id} />

        {promotion ? <OfferCard promotion={promotion} /> : null}

        {unconfirmed ? (
          <View style={styles.unconfirmed}>
            <Txt variant="strong">Nobody has confirmed this one</Txt>
            <Txt>
              Places like this usually have a bathroom, but check before you count on it.
            </Txt>
            <Button
              small
              kind="outline"
              label="There's no bathroom"
              onPress={() => router.push({ pathname: '/report', params: { type: 'bathroom', id } })}
              style={styles.start}
            />
          </View>
        ) : null}

        <NeedsCard bathroom={bathroom} stats={stats} />

        <Section title="Getting in">
          <View style={styles.facts}>
            <Fact icon={ACCESS[bathroom.access].icon} text={unconfirmed ? `Probably ${ACCESS[bathroom.access].label.toLowerCase()}` : ACCESS[bathroom.access].label} />
            <HoursCard bathroom={bathroom} />
            {bathroom.accessNote ? <Fact icon="information-circle-outline" text={bathroom.accessNote} /> : null}
            {bathroom.directionsNote ? <Fact icon="footsteps-outline" text={bathroom.directionsNote} /> : null}
          </View>
          {isMapPlace(id) ? (
            <Txt variant="meta" tone="faint">
              Place details © OpenStreetMap contributors
            </Txt>
          ) : null}
          {bathroom.access === 'code' ? <CodeCard bathroom={bathroom} /> : null}
        </Section>

        {stats.amenities.length ? (
          <Section title="What it has">
            <View style={styles.chips}>
              {stats.amenities.flatMap((amenityId) => {
                const tag = amenityById.get(amenityId);
                return tag ? [<Chip key={tag.id} label={tag.label} icon={tag.icon} />] : [];
              })}
            </View>
          </Section>
        ) : null}

        {stats.ratingCount === 0 && !unconfirmed ? (
          <EmptyState title="Nobody has ranked this one" body="Go first and set the bar." />
        ) : null}
        {store.signedIn ? (
          <>
            <MyVisits visits={mine} count={myPlace?.visits ?? 0} />
            <Ratings title="From friends" ratings={friends} />
            <Ratings title={friends.length ? 'From everyone else' : 'From everyone'} ratings={others} />
            {stats.ratingCount > 0 && !mine.length && !friends.length && !others.length ? <Nothing view={view} empty={null} /> : null}
            <MoreBelow view={view} button />
          </>
        ) : stats.ratingCount > 0 ? (
          <LinkRow
            icon="people-outline"
            title="See what people said"
            detail="Sign in for reviews, photos and friends' scores"
            onPress={() => router.push('/welcome')}
          />
        ) : null}

        <Section title="Guides" action={{ label: 'Add to a guide', onPress: () => router.push({ pathname: '/guide/add', params: { bathroomId: id } }) }}>
          {inGuides.length ? (
            <View style={styles.bleed}>
              {inGuides.map((g) => (
                <GuideCard key={g.id} guide={g} />
              ))}
            </View>
          ) : (
            <Txt tone="soft">Not in any guides yet.</Txt>
          )}
        </Section>

        <View>
          <Divider />
          <LinkRow
            icon="storefront-outline"
            title={managed ? 'Manage this place' : 'Is this your business?'}
            detail={managed ? undefined : 'Promote your bathroom and control its door code'}
            onPress={() =>
              managed ? router.push('/business') : router.push({ pathname: '/business', params: { claim: id } })
            }
          />
          <Divider />
          <LinkRow
            icon="flag-outline"
            title="Report a problem"
            detail="Wrong details, closed, or something worse"
            onPress={() => router.push({ pathname: '/report', params: { type: 'bathroom', id } })}
          />
          {myPlace ? (
            <>
              <Divider />
              <ConfirmRow
                icon="remove-circle-outline"
                title="Take it off my list"
                detail={`Deletes ${myPlace.visits === 1 ? 'your visit' : `all ${myPlace.visits} of your visits`}`}
                text="This also deletes your notes, photos and any comments on them. The place stays on the map."
                yes="Take it off"
                no="Keep it"
                onYes={() => void store.removePlace(id)}
              />
            </>
          ) : null}
          {deletable === 'yes' ? (
            <>
              <Divider />
              <ConfirmRow
                title="Delete this place"
                detail={bathroom.createdBy === store.meId ? 'You added it' : 'You can as a moderator'}
                text={
                  stats.ratingCount > 0
                    ? `This takes ${bathroom.venue} off the map for everyone, along with ${plural(stats.ratingCount, 'ranking')}. It can't be undone.`
                    : `This takes ${bathroom.venue} off the map for everyone. It can't be undone.`
                }
                yes="Delete place"
                no="Keep it"
                onYes={() => {
                  goHome(router);
                  void store.deleteBathroom(id);
                }}
              />
            </>
          ) : null}
          {deletable === 'used' ? (
            <Txt variant="meta" tone="soft">
              You added this place. Other people have ranked it since, so it can't be deleted.
            </Txt>
          ) : null}
        </View>
      </Screen>
    </>
  );
}

function Ratings({ title, ratings }: { title: string; ratings: Rating[] }) {
  if (ratings.length === 0) return null;
  return (
    <Section title={title}>
      <View style={styles.bleed}>
        {ratings.map((r, i) => (
          <View key={r.id}>
            {i > 0 ? <Divider /> : null}
            <ActivityCard rating={r} onBathroomPage />
          </View>
        ))}
      </View>
    </Section>
  );
}

function ScoreColumn({ label, detail, score }: { label: string; detail: string; score: number | null }) {
  return (
    <View style={styles.score}>
      <ScoreTile score={score} size={58} />
      <Txt variant="metaStrong">{label}</Txt>
      <Txt variant="meta" tone="faint" numberOfLines={1}>
        {detail}
      </Txt>
    </View>
  );
}

function Fact({ icon, text }: { icon: IoniconName; text: string }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={20} color={Colors.primaryText} />
      <Txt style={styles.flex}>{text}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  unconfirmed: { gap: Space.sm, padding: Space.lg, borderRadius: Radius.lg, backgroundColor: Colors.sunken },
  start: { alignSelf: 'flex-start' },
  flex: { flex: 1 },
  headerRight: { flexDirection: 'row' },
  title: { gap: Space.xs },
  scores: {
    flexDirection: 'row',
    paddingVertical: Space.lg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  score: { flex: 1, alignItems: 'center', paddingHorizontal: Space.xs, gap: 2 },
  actions: { flexDirection: 'row', gap: Space.md },
  facts: { gap: Space.sm },
  fact: { flexDirection: 'row', gap: Space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  bleed: { marginHorizontal: -Space.lg, marginTop: -Space.sm },
});
