import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { nextChange, type Clock, type OpenStatus } from '@/lib/hours';
import { CLOSE_M, type Match } from '@/lib/needs';
import type { Bathroom } from '@/lib/types';
import { Colors, Space } from '@/theme';

/** What the "Open now" filter could and couldn't tell. `grouped`: the list is split by what someone needs. */
export function openNowNote(open: number, total: number, grouped = false): string {
  if (!open) return "We don't know when any of these are open. Check before you count on one.";
  const known = `${plural(open, 'place')} known to be open.`;
  if (open === total) return known;
  return grouped ? `${known} We don't know the hours of the rest.` : `${known} After ${open === 1 ? 'it' : 'them'} come places whose hours we don't know.`;
}

/** Between the places known to be open and the rest. */
export function UnknownHeading() {
  return (
    <View style={styles.heading}>
      <Txt variant="metaStrong" tone="soft" accessibilityRole="header">
        Hours not known
      </Txt>
    </View>
  );
}

interface Urgent {
  bathroom: Bathroom;
  stats: { avgScore: number | null };
  match: Match | null;
  distanceM: number;
}

/** Why this is the one to run to, without claiming it's open unless we know. */
export function urgentLine({ bathroom, stats, match, distanceM }: Urgent, status: OpenStatus | null, clock: Clock | null): string {
  // One that has what they need may be a poor one, or a long way off. See urgentOrder.
  const why = match === 'all' ? (distanceM <= CLOSE_M ? 'is close' : 'is the closest that fits') : stats.avgScore == null ? 'is the closest one' : 'is close and decent';
  if (!status?.open) return `${bathroom.venue} ${why}. We don't know its hours`;
  const next = clock && nextChange(status, clock);
  return `${bathroom.venue} ${why}. ${next ? `Open now, ${next}` : 'Open 24 hours'}`;
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: Space.lg, paddingVertical: Space.sm, backgroundColor: Colors.sunken },
});
