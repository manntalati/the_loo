import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { IS_PREVIEW_BILLING, PLUS_PRICE, purchasePlus, restorePlus } from '@/lib/billing';
import { plural, shortDate } from '@/lib/format';
import { startingPoint } from '@/lib/cities';
import { useAppStore } from '@/store/AppStore';
import { useLocation } from '@/store/LocationContext';
import { useCodesNear } from '@/store/views';
import { Colors, Radius, Space } from '@/theme';

const PERKS: { icon: IoniconName; title: string; body: string }[] = [
  { icon: 'keypad', title: 'Every door code', body: 'Shown right on the bathroom, with the last time it worked.' },
  { icon: 'location', title: 'Codes near you', body: 'All the locked doors around you, closest first.' },
  { icon: 'refresh', title: 'Kept fresh', body: 'Members mark codes that stop working, so stale ones drop out.' },
];

export default function PlusScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { plusSince, setPlus, me, signedIn } = useAppStore();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { total: codeCount } = useCodesNear(startingPoint(useLocation().location, me.city));

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch {
      setMessage("That didn't go through. You haven't been charged. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const buy = () => {
    // Plus belongs to an account, so it follows you to a new phone.
    if (!signedIn) return router.push('/welcome');
    return run(async () => {
      if ((await purchasePlus()) === 'purchased' && (await setPlus(true))) router.back();
    });
  };

  const restore = () =>
    run(async () => {
      if (await restorePlus()) {
        if (await setPlus(true)) router.back();
      } else {
        setMessage('No earlier purchase found on this account.');
      }
    });

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top, Space.lg) }]}>
        <View style={styles.close}>
          <IconButton icon="close" label="Close" color={Colors.onPrimary} onPress={() => router.back()} />
        </View>
        <View style={styles.keypad} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => {
            const lit = '2584'.includes(n);
            return (
              <View key={n} style={[styles.key, lit && styles.keyLit]}>
                <Txt variant="title" tone={lit ? 'ink' : 'onPrimarySoft'}>
                  {n}
                </Txt>
              </View>
            );
          })}
        </View>
        <View style={styles.head}>
          <Txt variant="display" tone="onPrimary">
            No more asking for the code
          </Txt>
          <Txt tone="onPrimarySoft">
            The Loo Plus opens {plural(codeCount, 'locked bathroom')} so far, and every one added after that.
          </Txt>
        </View>
        <View style={styles.perks}>
          {PERKS.map((perk) => (
            <View key={perk.title} style={styles.perk}>
              <Ionicons name={perk.icon} size={22} color={Colors.onPrimary} />
              <View style={styles.flex}>
                <Txt variant="strong" tone="onPrimary">
                  {perk.title}
                </Txt>
                <Txt variant="meta" tone="onPrimarySoft">
                  {perk.body}
                </Txt>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
        {plusSince ? (
          <>
            <Txt variant="strong" tone="onPrimary" style={styles.centered}>
              You're a member since {shortDate(plusSince)}
            </Txt>
            <Button kind="light" label="Browse door codes" onPress={() => router.replace('/codes')} />
            <Button label="Cancel Plus" onPress={() => setPlus(false)} style={styles.ghost} />
          </>
        ) : (
          <>
            <Button kind="light" label={`Get Plus for ${PLUS_PRICE} a month`} onPress={buy} disabled={busy} />
            <Button label="Restore purchase" onPress={restore} disabled={busy} style={styles.ghost} />
          </>
        )}
        <Txt variant="meta" tone="onPrimarySoft" style={styles.centered} accessibilityLiveRegion="polite">
          {message ??
            (IS_PREVIEW_BILLING
              ? 'Preview build: Plus unlocks for free and nothing is charged.'
              : 'Renews monthly until you cancel.')}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: { textAlign: 'center' },
  screen: { flex: 1, backgroundColor: Colors.primary },
  content: { padding: Space.xl, gap: Space.xl },
  close: { alignItems: 'flex-end', marginRight: -Space.sm, marginBottom: -Space.xl },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, width: 3 * 56 + 12 },
  key: {
    width: 56,
    height: 56,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Colors.primaryLine,
  },
  keyLit: { backgroundColor: Colors.tint, borderColor: Colors.tint },
  head: { gap: Space.sm },
  perks: { gap: Space.lg },
  perk: { flexDirection: 'row', gap: Space.lg },
  footer: { paddingHorizontal: Space.xl, paddingTop: Space.md, gap: Space.sm },
  ghost: { borderRadius: Radius.md, borderColor: Colors.primaryLine },
});
