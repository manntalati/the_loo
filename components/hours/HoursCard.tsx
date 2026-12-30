import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { timeAgo } from '@/lib/format';
import { describeStatus, weekRows, type Week } from '@/lib/hours';
import type { Bathroom } from '@/lib/types';
import { usePlaceHours } from '@/store/hours';
import { Colors, Space } from '@/theme';

/** One line on a bathroom's page: whether it's open. Tapping it shows the week. */
export function HoursCard({ bathroom }: { bathroom: Bathroom }) {
  const router = useRouter();
  const { known, status, clock, away, checking, failed, retry } = usePlaceHours(bathroom);
  const [expanded, setExpanded] = useState(false);
  const edit = () => router.push(`/hours/${bathroom.id}`);
  const week = known?.week;

  if (!week) {
    return (
      <View style={styles.line}>
        <Ionicons name="time-outline" size={20} color={Colors.primaryText} />
        <Txt accessibilityLiveRegion="polite" style={styles.flex}>
          {checking ? 'Checking the hours' : failed ? "Hours didn't load" : 'Hours not known'}
        </Txt>
        {failed && !checking ? <TextButton label="Try again" onPress={retry} /> : null}
        {checking ? null : <TextButton label="Add hours" onPress={edit} />}
      </View>
    );
  }

  const there = away ? ' local time' : '';
  // With no answer for this moment, the week itself is the answer.
  const open = expanded || !status;
  const line = status && clock ? describeStatus(status, clock) + (status.changesIn == null ? '' : there) : status ? 'Open 24 hours' : 'Opening hours';
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint="Shows the whole week"
        disabled={!status}
        onPress={() => setExpanded((v) => !v)}
        style={({ pressed }) => [styles.line, pressed && { opacity: 0.65 }]}
      >
        <Ionicons name="time-outline" size={20} color={Colors.primaryText} />
        <Txt variant="strong" style={styles.flex}>
          {line}
        </Txt>
        {status ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.inkFaint} /> : null}
      </Pressable>
      {open ? (
        <View style={styles.details}>
          <WeekTable week={week} />
          <Txt variant="meta" tone="faint">
            {known.source === 'map'
              ? 'From OpenStreetMap contributors.'
              : `${known.mine ? 'You set these' : 'Set by someone on The Loo'} ${timeAgo(known.setAt ?? '')}.`}{' '}
            {status ? '' : "We can't tell what time it is there. "}
            {week.holidays ? 'Different on public holidays.' : 'Holidays may differ.'}
          </Txt>
          <TextButton label="Change the hours" onPress={edit} />
        </View>
      ) : null}
    </View>
  );
}

export function WeekTable({ week }: { week: Week }) {
  return (
    <View style={styles.week}>
      {weekRows(week).map(({ days, hours }) => (
        <View key={days} accessible style={styles.row}>
          <Txt tone="soft" style={styles.days}>
            {days}
          </Txt>
          <Txt style={styles.flex}>{hours}</Txt>
        </View>
      ))}
    </View>
  );
}

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, pressed && { opacity: 0.65 }]}>
      <Txt variant="metaStrong" tone="primary">
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 44, marginVertical: -Space.sm },
  details: { paddingLeft: 32, paddingTop: Space.sm, gap: Space.sm },
  week: { gap: Space.xs },
  row: { flexDirection: 'row', gap: Space.md },
  days: { width: 92 },
  button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
