import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { PlaceRow } from '@/components/place/PlaceRow';
import { Button } from '@/components/ui/Button';
import { Divider, EmptyState, Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { CITIES, CITY_NAMES } from '@/constants/places';
import { codeStatus } from '@/lib/codes';
import { plural, timeAgo } from '@/lib/format';
import { distanceMeters } from '@/lib/geo';
import { PLUS_PRICE } from '@/lib/billing';
import { useAppStore } from '@/store/AppStore';
import { useLocation } from '@/store/LocationContext';
import { Colors, Font, Radius, Space } from '@/theme';

/** Every bathroom with a known door code, closest first. */
export default function CodesScreen() {
  const router = useRouter();
  const { bathrooms, codeFor, canSeeCode, plusSince, me } = useAppStore();
  const { location } = useLocation();
  const origin = location ?? CITIES[me.city] ?? CITIES[CITY_NAMES[0]];

  const rows = bathrooms
    .flatMap((bathroom) => {
      const code = codeFor(bathroom.id);
      return code ? [{ bathroom, code, distanceM: distanceMeters(origin, bathroom) }] : [];
    })
    .sort((a, b) => a.distanceM - b.distanceM);

  return (
    <Screen>
      {plusSince ? null : (
        <View style={styles.pitch}>
          <Txt variant="title" tone="onAubergine">
            {plural(rows.length, 'code')} waiting
          </Txt>
          <Txt tone="onAubergineSoft">Plus shows them all, here and on every bathroom, for {PLUS_PRICE} a month.</Txt>
          <Button kind="light" label="See what's in Plus" onPress={() => router.push('/plus')} />
        </View>
      )}
      {rows.length === 0 ? (
        <EmptyState title="No codes yet" body="Add one from any bathroom that has a keypad." />
      ) : (
        <View style={styles.bleed}>
          {rows.map(({ bathroom, code, distanceM }, i) => {
            const status = codeStatus(code);
            const visible = canSeeCode(code);
            return (
              <View key={bathroom.id}>
                {i > 0 ? <Divider /> : null}
                <PlaceRow
                  bathroom={bathroom}
                  distanceM={distanceM}
                  note={status.reliable ? `Worked ${timeAgo(status.confirmedAt)}` : 'May have changed'}
                  trailing={
                    <View style={[styles.code, !status.reliable && styles.stale]}>
                      <Txt
                        accessibilityLabel={visible ? `Code ${[...code.code].join(' ')}` : 'Code hidden'}
                        style={styles.digits}
                      >
                        {visible ? code.code : '••••'}
                      </Txt>
                    </View>
                  }
                />
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -Space.lg },
  pitch: { padding: Space.lg, gap: Space.md, borderRadius: Radius.lg, backgroundColor: Colors.aubergine },
  code: { minWidth: 74, alignItems: 'center', paddingHorizontal: Space.md, paddingVertical: Space.sm, borderRadius: 9, backgroundColor: Colors.tile },
  stale: { backgroundColor: Colors.sunken },
  digits: { fontFamily: Font.bold, fontSize: 19, letterSpacing: 1.5, fontVariant: ['tabular-nums'] },
});
