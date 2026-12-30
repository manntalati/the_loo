import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { NeedsLine } from '@/components/needs/NeedsLine';
import { StatusNote } from '@/components/status/StatusNote';
import { OpenTag } from '@/components/hours/OpenTag';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { PLACE_TYPES } from '@/constants/places';
import { plural } from '@/lib/format';
import { formatDistance } from '@/lib/geo';
import { isUnconfirmed } from '@/lib/places';
import type { Bathroom, Totals } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Radius, Space } from '@/theme';

interface PlaceRowProps {
  bathroom: Bathroom;
  distanceM?: number;
  /** Overrides the everyone score, e.g. with one person's own. */
  score?: number | null;
  /** What everyone made of it, for a search result that isn't in the store. */
  totals?: Totals;
  /** Says which city, for lists that cover more than one. */
  showCity?: boolean;
  /** Position in a ranked list. */
  rank?: number;
  note?: string;
  /** Says how it does on my needs, for lists people pick a bathroom from. */
  showNeeds?: boolean;
  /** Replaces the usual tap-through to the bathroom. */
  onPress?: () => void;
  trailing?: ReactNode;
}

/** One bathroom in any list. Paid placements always carry their label and offer. */
export function PlaceRow({ bathroom, totals, distanceM, showCity, score, rank, note, showNeeds, onPress, trailing }: PlaceRowProps) {
  const router = useRouter();
  const { statsFor } = useAppStore();
  const stats = statsFor(bathroom.id, totals && { bathroom, totals });
  const type = PLACE_TYPES[bathroom.placeType];
  const facts = [
    type.label,
    distanceM == null ? bathroom.city : formatDistance(distanceM),
    ...(isUnconfirmed(bathroom, stats.ratingCount) ? ['not confirmed'] : []),
    ...(stats.friends.length > 0 ? [`ranked by ${plural(stats.friends.length, 'friend')}`] : []),
  ];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress ?? (() => router.push(`/bathroom/${bathroom.id}`))}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: Colors.sunken }]}
    >
      {rank == null ? null : (
        <Txt variant="strong" tone="faint" style={styles.rank}>
          {rank}
        </Txt>
      )}
      <View style={styles.body}>
        <Txt variant="strong" numberOfLines={1}>
          {bathroom.venue}
        </Txt>
        <Txt variant="meta" tone="soft" numberOfLines={1}>
          {bathroom.name}
          {showCity ? `, ${bathroom.city}` : ''}
        </Txt>
        <View style={styles.facts}>
          <Ionicons name={type.icon} size={14} color={Colors.inkFaint} />
          <OpenTag bathroom={bathroom} />
          <Txt variant="meta" tone="faint" numberOfLines={1} style={styles.flex}>
            {facts.join(' · ')}
          </Txt>
        </View>
        {showNeeds ? <NeedsLine stats={stats} /> : null}
        <StatusNote id={bathroom.id} />
        {note ? (
          <Txt variant="meta" style={styles.note}>
            {note}
          </Txt>
        ) : null}
      </View>
      {trailing ?? <ScoreTile score={score === undefined ? stats.avgScore : score} />}
    </Pressable>
  );
}

/** The paid slot at the top of Nearby. Placement is for sale, the score is not. */
export function PromotedRow({ bathroom, distanceM, showNeeds }: { bathroom: Bathroom; distanceM?: number; showNeeds?: boolean }) {
  const router = useRouter();
  const { statsFor, promotionFor } = useAppStore();
  const promotion = promotionFor(bathroom.id);
  if (!promotion) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/bathroom/${bathroom.id}`)}
      style={({ pressed }) => [styles.promoted, pressed && { opacity: 0.75 }]}
    >
      <View style={styles.body}>
        <Txt variant="metaStrong" tone="onPromo">
          Promoted{distanceM == null ? '' : ` · ${formatDistance(distanceM)}`}
        </Txt>
        <Txt variant="strong" numberOfLines={1}>
          {bathroom.venue}
        </Txt>
        <Txt variant="meta" tone="soft">
          {promotion.headline}
        </Txt>
        <View style={styles.facts}>
          <Ionicons name="pricetag" size={14} color={Colors.onPromo} />
          <Txt variant="metaStrong" tone="onPromo" style={styles.flex}>
            {promotion.offer}
          </Txt>
        </View>
        {showNeeds ? <NeedsLine stats={statsFor(bathroom.id)} /> : null}
        <StatusNote id={bathroom.id} />
      </View>
      <ScoreTile score={statsFor(bathroom.id).avgScore} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  rank: { width: 24, fontVariant: ['tabular-nums'] },
  body: { flex: 1, gap: 1 },
  facts: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  note: { marginTop: 4 },
  promoted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    margin: Space.md,
    marginBottom: Space.xs,
    padding: Space.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.promoWash,
    borderWidth: 1,
    borderColor: Colors.promo,
  },
});
