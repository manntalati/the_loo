import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { usePlaceSearch } from '@/components/map/useMapPlaces';
import { PlaceRow, PromotedRow } from '@/components/place/PlaceRow';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { plural, shortDate } from '@/lib/format';
import type { Bathroom } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

/** Where a gas station, restaurant or shop turns its bathroom into foot traffic. */
export default function BusinessScreen() {
  const { claim } = useLocalSearchParams<{ claim?: string }>();
  const { bathroom, managedIds, pendingClaimIds, claimPlace, leavePlace, hasServer } = useAppStore();
  const claimed = claim ? bathroom(claim) : undefined;
  const [query, setQuery] = useState(claimed?.venue ?? '');

  const { results: hits, totals, pick, searching } = usePlaceSearch(query);
  const managed = managedIds.flatMap((id) => bathroom(id) ?? []);
  const pending = pendingClaimIds.flatMap((id) => bathroom(id) ?? []);
  const results = (hits ?? [])
    .map((hit) => hit.bathroom)
    .filter((b) => !managedIds.includes(b.id) && !pendingClaimIds.includes(b.id))
    .slice(0, 5);
  const example = bathroom('b-prairie');

  return (
    <Screen>
      {managed.length === 0 ? (
        <>
          <View style={{ gap: Space.sm }}>
            <Txt variant="display">A clean bathroom brings people in</Txt>
            <Txt tone="soft">
              People already pick their stop by its bathroom. Put yours at the top of the list with an offer that gets them to
              the counter.
            </Txt>
          </View>
          {example ? (
            <Section title="What nearby people see">
              <View style={styles.example}>
                <PromotedRow bathroom={example} />
              </View>
              <Txt variant="meta" tone="soft">
                Promotions are always labeled. They change where you appear, never your score.
              </Txt>
            </Section>
          ) : null}
        </>
      ) : (
        managed.map((b) => <ManagedPlace key={b.id} bathroom={b} />)
      )}

      {pending.length ? (
        <Section title="Waiting for approval">
          <View style={styles.bleed}>
            {pending.map((b) => (
              <PlaceRow
                key={b.id}
                bathroom={b}
                trailing={<Button small kind="outline" label="Withdraw" onPress={() => leavePlace(b.id)} />}
              />
            ))}
          </View>
        </Section>
      ) : null}

      <Section title={managed.length ? 'Add another place' : 'Find your place'}>
        <Field label="Business name" value={query} onChangeText={setQuery} placeholder="Prairie Pump & Go" autoCorrect={false} />
        <View style={styles.bleed}>
          {results.map((b, i) => (
            <View key={b.id}>
              {i > 0 ? <Divider /> : null}
              <PlaceRow
                bathroom={b}
                totals={totals[b.id]}
                onPress={() => {
                  pick(b);
                  void claimPlace(b.id);
                  setQuery('');
                }}
                trailing={
                  <Txt variant="metaStrong" tone="primary">
                    This is mine
                  </Txt>
                }
              />
            </View>
          ))}
        </View>
        {query.trim() && !searching && results.length === 0 ? <Txt tone="soft">Not on The Loo yet. Rank it first to add it.</Txt> : null}
        <Txt variant="meta" tone="faint">
          {hasServer
            ? 'We check that you run the place before you can promote it or change its door code.'
            : 'Demo: claims are approved right away. With accounts on, someone checks that you own the place.'}
        </Txt>
      </Section>
    </Screen>
  );
}

function ManagedPlace({ bathroom }: { bathroom: Bathroom }) {
  const router = useRouter();
  const { statsFor, promotionFor, endPromotion, setCodeOptOut, leavePlace } = useAppStore();
  const stats = statsFor(bathroom.id);
  const promotion = promotionFor(bathroom.id);
  const promote = () => router.push({ pathname: '/business/promote', params: { bathroomId: bathroom.id } });

  return (
    <View style={styles.managed}>
      <View style={styles.managedHead}>
        <View style={styles.flex}>
          <Txt variant="title">{bathroom.venue}</Txt>
          <Txt variant="meta" tone="soft">
            {bathroom.city} · {plural(stats.ratingCount, 'ranking')}
          </Txt>
        </View>
        <ScoreTile score={stats.avgScore} size={52} />
      </View>

      {promotion ? (
        <View style={styles.promo}>
          <Txt variant="metaStrong" tone="onPromo">
            Live until {shortDate(promotion.endsAt)}
          </Txt>
          <Txt variant="heading">{promotion.offer}</Txt>
          <Txt variant="meta" tone="soft">
            {promotion.headline}
          </Txt>
          <View style={styles.numbers}>
            <Metric value={promotion.views} label="Page views" />
            <Metric value={promotion.directions} label="Directions" />
            <Metric value={promotion.offersShown} label="Offers used" />
          </View>
          <View style={styles.row}>
            <Button small label="Change offer" onPress={promote} />
            <Button small kind="outline" label="End promotion" onPress={() => endPromotion(promotion.id)} />
          </View>
        </View>
      ) : (
        <Button icon="megaphone-outline" label="Promote this bathroom" onPress={promote} />
      )}

      <View style={styles.toggle}>
        <View style={styles.flex}>
          <Txt variant="strong">Share the door code</Txt>
          <Txt variant="meta" tone="soft">
            {bathroom.codeOptOut ? 'Hidden. Visitors are told to ask your staff.' : 'Plus members can see it if someone adds one.'}
          </Txt>
        </View>
        <Switch
          accessibilityLabel="Share the door code"
          value={!bathroom.codeOptOut}
          onValueChange={(on) => void setCodeOptOut(bathroom.id, !on)}
          trackColor={{ true: Colors.primary, false: Colors.line }}
          thumbColor={Colors.surface}
        />
      </View>
      <LinkRow icon="log-out-outline" title="Stop managing this place" danger onPress={() => leavePlace(bathroom.id)} />
    </View>
  );
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.flex}>
      <Txt variant="title">{value}</Txt>
      <Txt variant="meta" tone="soft">
        {label}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bleed: { marginHorizontal: -Space.lg },
  example: { margin: -Space.md },
  managed: { gap: Space.lg, paddingBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Colors.line },
  managedHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  promo: { padding: Space.lg, gap: Space.xs, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.promo, backgroundColor: Colors.promoWash },
  numbers: { flexDirection: 'row', marginVertical: Space.md },
  row: { flexDirection: 'row', gap: Space.sm },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
});
