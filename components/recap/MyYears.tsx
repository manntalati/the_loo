import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Txt } from '@/components/ui/Txt';
import { plural } from '@/lib/format';
import { localDay } from '@/lib/days';
import { recapIsOpen, recapSeason } from '@/lib/recap';
import { useStreak } from '@/store/recap';
import { Colors, Radius, Space } from '@/theme';

/** On my own page only: weeks in a row, and years to look back on. */
export function MyYears() {
  const router = useRouter();
  // Extra to the page, so while it's loading or can't load there's just nothing here.
  const { data } = useStreak();
  if (!data) return null;

  const today = localDay();
  const open = data.years.filter((y) => recapIsOpen(y.year, today));
  const featured = open.find((y) => y.year === recapSeason(today));
  const older = open.filter((y) => y !== featured);
  const show = (year: number) => router.push({ pathname: '/recap/[year]', params: { year: String(year) } });
  const { current, longest } = data;
  if (!featured && !older.length && longest < 2) return null;

  return (
    <View style={styles.all}>
      {featured ? (
        <Pressable accessibilityRole="button" onPress={() => show(featured.year)} style={({ pressed }) => [styles.banner, pressed && { opacity: 0.8 }]}>
          <View style={styles.flex}>
            <Txt variant="title" tone="onPrimary" accessibilityRole="none">
              Your {featured.year} in bathrooms
            </Txt>
            <Txt variant="meta" tone="onPrimarySoft">
              {plural(featured.visits, 'visit')} to look back on
            </Txt>
          </View>
          <View style={styles.play}>
            <Ionicons name="play" size={20} color={Colors.ink} />
          </View>
        </Pressable>
      ) : null}
      {longest > 1 ? (
        <View style={styles.streak}>
          <Ionicons name="calendar-outline" size={18} color={Colors.primaryText} />
          <Txt variant="meta" tone="soft" style={styles.flex}>
            {current > 1 ? (
              <>
                <Txt variant="metaStrong">{current} weeks in a row</Txt>
                {longest > current ? `, ${longest} at your best` : ', your best yet'}
              </>
            ) : (
              `${longest} weeks in a row at your best`
            )}
          </Txt>
        </View>
      ) : null}
      {older.length ? (
        <View style={styles.older}>
          {older.map(({ year }) => (
            <Chip key={year} icon="time-outline" label={`Look back at ${year}`} onPress={() => show(year)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  all: { gap: Space.md },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.lg,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
  },
  play: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', paddingLeft: 2, backgroundColor: Colors.tint },
  streak: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  older: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
