import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { OnlyMeMark } from '@/components/privacy/OnlyMeMark';
import { TapSummary } from '@/components/rank/TapRow';
import { Button, IconButton } from '@/components/ui/Button';
import { Confirm } from '@/components/ui/Confirm';
import { Divider, Section } from '@/components/ui/Layout';
import { ScoreTile } from '@/components/ui/ScoreTile';
import { Txt } from '@/components/ui/Txt';
import { dayLabel } from '@/lib/days';
import { plural } from '@/lib/format';
import type { Rating } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors, Space } from '@/theme';

/** Shown before "Show all". */
const FEW = 3;

/** Every time I've been to a bathroom, newest first, with what I gave it each time. */
export function MyVisits({ visits, count }: { visits: Rating[]; count: number }) {
  const router = useRouter();
  const { deleteVisit } = useAppStore();
  const [all, setAll] = useState(false);
  /** The one I'm being asked about deleting. */
  const [deleting, setDeleting] = useState<string | null>(null);
  if (visits.length === 0) return null;
  return (
    <Section title="Your visits" hint={count > 1 ? 'Your score is their average. Newer ones count for more.' : undefined}>
      <View>
        {(all ? visits : visits.slice(0, FEW)).map((v, i) => (
          <View key={v.id}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Your visit, ${dayLabel(v.day)}, score ${v.score}`}
                onPress={() => router.push(`/activity/${v.id}`)}
                style={({ pressed }) => [styles.visit, pressed && { opacity: 0.65 }]}
              >
                <ScoreTile score={v.score} size={42} />
                <View style={styles.what}>
                  <Txt variant="strong">
                    {dayLabel(v.day)}
                    {v.onlyMe ? <OnlyMeMark /> : null}
                  </Txt>
                  {v.taps ? <TapSummary taps={v.taps} /> : null}
                  {v.caption ? <Txt variant="meta">{v.caption}</Txt> : null}
                </View>
              </Pressable>
              <IconButton icon="trash-outline" label={`Delete visit, ${dayLabel(v.day)}`} color={Colors.inkSoft} onPress={() => setDeleting(v.id)} />
            </View>
            {deleting === v.id ? (
              <View style={styles.confirm}>
                <Confirm
                  text={
                    count > 1
                      ? 'Delete this visit, with its note, photo and comments? Your score comes from the visits that are left.'
                      : 'Delete this visit, with its note, photo and comments? It takes the place off your list.'
                  }
                  yes="Delete visit"
                  no="Keep it"
                  onYes={() => {
                    setDeleting(null);
                    void deleteVisit(v);
                  }}
                  onNo={() => setDeleting(null)}
                />
              </View>
            ) : null}
          </View>
        ))}
        {visits.length > FEW && !all ? (
          <Button small kind="quiet" label={`Show all ${plural(visits.length, 'visit')}`} onPress={() => setAll(true)} style={styles.more} />
        ) : null}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', marginRight: -Space.md },
  visit: { flex: 1, flexDirection: 'row', gap: Space.md, paddingVertical: Space.md, minHeight: 44 },
  what: { flex: 1, gap: Space.xs },
  confirm: { paddingBottom: Space.lg },
  more: { alignSelf: 'flex-start', marginTop: Space.xs },
});
