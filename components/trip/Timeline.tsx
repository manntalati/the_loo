import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PlaceRow, PromotedRow } from '@/components/place/PlaceRow';
import { Button } from '@/components/ui/Button';
import { Divider } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { plural } from '@/lib/format';
import { timeAt, type Route } from '@/lib/route';
import { driveTime, miles, type Gap, type Stop, type Stretch } from '@/lib/trips';
import type { Totals } from '@/lib/types';
import { offRoute } from '@/store/trips';
import { Colors, Radius, Space } from '@/theme';

/** More than this many to choose from is a chore. */
const MAX_OPTIONS = 8;

/** One thing the drive gets to, in order. */
export interface Milestone {
  key: string;
  alongM: number;
  /** The start, the end, or somewhere they asked to go through. */
  place?: { name: string; icon: IoniconName };
  /** Or a stretch, with what was picked for it. null was skipped. */
  stretch?: { index: number; stretch: Stretch; chosen: Stop | null };
}

interface TimelineProps {
  route: Route;
  milestones: Milestone[];
  gaps: Gap[];
  totals: Record<string, Totals>;
  onChoose: (index: number, stop: Stop | null) => void;
  onOpen: (stop: Stop) => void;
}

/** The drive from top to bottom: each place, and how far to the next. */
export function Timeline({ route, milestones, gaps, totals, onChoose, onOpen }: TimelineProps) {
  // Skipped stretches stay on screen, but the miles are between places you'd really stop.
  let last: Milestone | null = null;
  return (
    <View>
      {milestones.map((m) => {
        const before = last;
        const skipped = m.stretch?.chosen === null;
        if (!skipped) last = m;
        return (
          <View key={m.key}>
            {before && !skipped ? <Drive route={route} fromM={before.alongM} toM={m.alongM} gaps={gaps} /> : null}
            {m.place ? (
              <View style={styles.place}>
                <Ionicons name={m.place.icon} size={20} color={Colors.primaryText} />
                <Txt variant="strong" style={styles.flex}>
                  {m.place.name}
                </Txt>
              </View>
            ) : null}
            {m.stretch ? (
              <StretchCard {...m.stretch} totals={totals} onChoose={(stop) => onChoose(m.stretch!.index, stop)} onOpen={onOpen} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Drive({ route, fromM, toM, gaps }: { route: Route; fromM: number; toM: number; gaps: Gap[] }) {
  // Half a meter of slack, since the server rounds.
  const empty = gaps.filter((g) => g.fromM >= fromM - 0.5 && g.fromM < toM - 0.5);
  return (
    <View style={styles.drive}>
      <Txt variant="meta" tone="soft">
        {miles(toM - fromM)}, about {driveTime(timeAt(route, toM) - timeAt(route, fromM))}
      </Txt>
      {empty.map((g) => (
        <View key={g.fromM} style={styles.gap}>
          <Ionicons name="alert-circle-outline" size={16} color={Colors.inkSoft} />
          <Txt variant="metaStrong" tone="soft" style={styles.flex}>
            Nothing we know of for {miles(g.toM - g.fromM)}
            {g.fromM > 1 ? `, from ${miles(g.fromM)} in` : ''}
          </Txt>
        </View>
      ))}
    </View>
  );
}

function StretchCard({ index, stretch, chosen, totals, onChoose, onOpen }: NonNullable<Milestone['stretch']> & {
  totals: Record<string, Totals>;
  onChoose: (stop: Stop | null) => void;
  onOpen: (stop: Stop) => void;
}) {
  const [open, setOpen] = useState(false);
  const { options, promoted, late } = stretch;
  if (!chosen) {
    return (
      <View style={styles.skipped}>
        <Txt variant="meta" tone="soft" style={styles.flex}>
          Stop {index + 1} skipped
        </Txt>
        <Button small kind="quiet" label="Add it back" onPress={() => onChoose(options[0])} />
      </View>
    );
  }
  // The paid slot is on top of the suggestion, never instead of it.
  const paid = promoted && promoted.key !== chosen.key ? promoted : undefined;
  const others = options.filter((s) => s.key !== chosen.key && s.key !== paid?.key).slice(0, MAX_OPTIONS);
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Txt variant="metaStrong" tone="soft" style={styles.flex}>
          Stop {index + 1}, {miles(chosen.alongM)} in{late ? '. Further than you asked' : ''}
        </Txt>
        {chosen.promoted ? (
          <Txt variant="metaStrong" tone="onPromo">
            Promoted
          </Txt>
        ) : null}
      </View>
      <PlaceRow showNeeds bathroom={chosen.bathroom} totals={totals[chosen.bathroom.id]} note={offRoute(chosen.offM)} onPress={() => onOpen(chosen)} />
      {paid ? (
        <View>
          <PromotedRow bathroom={paid.bathroom} showNeeds />
          <Button small kind="quiet" label={`Stop at ${paid.bathroom.venue} instead`} onPress={() => onChoose(paid)} style={styles.instead} />
        </View>
      ) : null}
      <View style={styles.actions}>
        {others.length ? (
          <Button
            small
            kind="outline"
            icon={open ? 'chevron-up' : 'swap-horizontal'}
            label={open ? 'Hide the others' : plural(others.length, 'other option')}
            onPress={() => setOpen((v) => !v)}
          />
        ) : null}
        <Button small kind="outline" label="Skip" onPress={() => onChoose(null)} />
      </View>
      {open
        ? others.map((s) => (
            <View key={s.key}>
              <Divider />
              <PlaceRow
                showNeeds
                bathroom={s.bathroom}
                totals={totals[s.bathroom.id]}
                note={`${miles(s.alongM)} in. ${offRoute(s.offM)}${s.promoted ? '. Promoted' : ''}`}
                onPress={() => {
                  onChoose(s);
                  setOpen(false);
                }}
                trailing={
                  <View style={styles.use}>
                    <ScoreTile score={s.score} size={38} />
                    <Txt variant="metaStrong" tone="primary">
                      Use
                    </Txt>
                  </View>
                }
              />
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  place: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 44 },
  drive: { marginLeft: 9, paddingLeft: Space.xl - 2, paddingVertical: Space.md, borderLeftWidth: 2, borderLeftColor: Colors.line, gap: Space.xs },
  gap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  card: { borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surface, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', gap: Space.md, paddingHorizontal: Space.lg, paddingTop: Space.md },
  instead: { alignSelf: 'flex-start', marginHorizontal: Space.md, marginTop: Space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md, padding: Space.md },
  skipped: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    minHeight: 52,
    marginLeft: 9,
    paddingLeft: Space.xl - 2,
    borderLeftWidth: 2,
    borderLeftColor: Colors.line,
  },
  use: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
});
