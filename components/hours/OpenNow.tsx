import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { nextChange, type Clock, type OpenStatus } from '@/lib/hours';
import type { Bathroom } from '@/lib/types';
import { Colors, Space } from '@/theme';

/** What the "Open now" filter could and couldn't tell. */
export function openNowNote(open: number, unknown: number): string {
  if (!open) return "We don't know when any of these are open. Check before you count on one.";
  const known = `${plural(open, 'place')} known to be open.`;
  return unknown ? `${known} After ${open === 1 ? 'it' : 'them'} come places whose hours we don't know.` : known;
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

/** Why this is the one to run to, without claiming it's open unless we know. */
export function urgentLine({ bathroom, stats }: { bathroom: Bathroom; stats: { avgScore: number | null } }, status: OpenStatus | null, clock: Clock | null): string {
  const why = stats.avgScore == null ? 'is the closest one' : 'is close and decent';
  if (!status?.open) return `${bathroom.venue} ${why}. We don't know its hours`;
  const next = clock && nextChange(status, clock);
  return `${bathroom.venue} ${why}. ${next ? `Open now, ${next}` : 'Open 24 hours'}`;
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: Space.lg, paddingVertical: Space.sm, backgroundColor: Colors.sunken },
});
