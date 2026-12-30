import { Pressable, StyleSheet, View } from 'react-native';

import { TimePicker } from '@/components/hours/TimePicker';
import { Choice } from '@/components/ui/Choice';
import { Divider } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { closingTimes, DAY_NAMES, openAt, openingTimes, type HoursDraft, type Range, type SimpleDay } from '@/lib/hours';
import { Colors, Radius, Space } from '@/theme';

const KINDS: Record<HoursDraft['kind'], string> = {
  always: 'Open 24 hours, every day',
  same: 'Same hours every day',
  days: 'Different on some days',
};

export function HoursEditor({ draft, onChange }: { draft: HoursDraft; onChange: (draft: HoursDraft) => void }) {
  const setDay = (d: number, day: SimpleDay) => onChange({ ...draft, days: draft.days.map((old, i) => (i === d ? day : old)) });
  /** Starts the seven days from the one set of hours, so only the odd ones need changing. */
  const pick = (kind: HoursDraft['kind']) => onChange({ ...draft, kind, days: kind === 'days' && draft.kind === 'same' ? DAY_NAMES.map(() => draft.same) : draft.days });
  return (
    <View style={styles.editor}>
      <View accessibilityRole="radiogroup" style={styles.kinds}>
        {(Object.keys(KINDS) as HoursDraft['kind'][]).map((kind) => (
          <Choice key={kind} label={KINDS[kind]} selected={draft.kind === kind} onPress={() => pick(kind)} />
        ))}
      </View>
      {draft.kind === 'same' ? <Times day="Every day" range={draft.same} onChange={(same) => onChange({ ...draft, same })} /> : null}
      {draft.kind === 'days' ? (
        <View>
          {DAY_NAMES.map((name, d) => (
            <View key={name}>
              {d > 0 ? <Divider /> : null}
              <Day name={name} day={draft.days[d]} usual={draft.same} onChange={(day) => setDay(d, day)} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Times({ day, range, onChange }: { day: string; range: Range; onChange: (range: Range) => void }) {
  const [start, end] = range;
  return (
    <View style={styles.times}>
      <TimePicker label={`${day}, opens at`} value={start} options={openingTimes} onChange={(m) => onChange(openAt(range, m))} />
      <Txt tone="soft">to</Txt>
      <TimePicker label={`${day}, closes at`} value={end} options={closingTimes(start)} onChange={(m) => onChange([start, m])} />
    </View>
  );
}

function Day({ name, day, usual, onChange }: { name: string; day: SimpleDay; usual: Range; onChange: (day: SimpleDay) => void }) {
  return (
    <View style={styles.day}>
      <Txt variant="strong" style={styles.name}>
        {name.slice(0, 3)}
      </Txt>
      <View style={styles.flex}>{day ? <Times day={name} range={day} onChange={onChange} /> : null}</View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`Closed on ${name}`}
        accessibilityState={{ checked: !day }}
        onPress={() => onChange(day ? null : usual)}
        style={({ pressed }) => [styles.closed, !day && styles.closedOn, pressed && { opacity: 0.65 }]}
      >
        <Txt variant="meta" tone={day ? 'ink' : 'onPrimary'}>
          Closed
        </Txt>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  editor: { gap: Space.lg },
  kinds: { gap: Space.sm },
  times: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  day: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 60 },
  name: { width: 40 },
  closed: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Space.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  closedOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
});
