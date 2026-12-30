import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { amenityById } from '@/constants/tags';
import { NEEDS, type Need } from '@/lib/needs';
import { useAppStore } from '@/store/AppStore';
import { useNeeds } from '@/store/needs';
import { Colors, Radius, Space } from '@/theme';

/** Say once what a bathroom has to have, and it applies everywhere. */
export default function NeedsScreen() {
  const { hasServer, signedIn } = useAppStore();
  const { needs, needsStatus, needsUnclaimed, toggleNeed, clearNeeds, keepNeeds, retryNeeds } = useNeeds();

  if (needsStatus === 'loading') {
    return (
      <Screen>
        <ActivityIndicator color={Colors.primary} accessibilityLabel="Loading" />
      </Screen>
    );
  }
  if (needsStatus === 'failed') {
    return (
      <Screen>
        <EmptyState title="Couldn't load your needs" body="Check your connection." action={{ label: 'Try again', onPress: retryNeeds }} />
      </Screen>
    );
  }

  const inAccount = hasServer && signedIn;
  return (
    <Screen>
      <View style={styles.gap}>
        <Txt variant="title">What do you need in a bathroom?</Txt>
        <Txt tone="soft">Places known to have it come first, and we tell you when nobody has confirmed it.</Txt>
      </View>

      {needsUnclaimed ? (
        <View style={styles.box}>
          <Txt variant="strong">Picked before you signed in</Txt>
          <Txt>These are only on this phone. Save them to your account if they're yours.</Txt>
          <View style={styles.buttons}>
            <Button small label="Save them" onPress={keepNeeds} />
            <Button small kind="outline" label="Not mine" onPress={clearNeeds} />
          </View>
        </View>
      ) : null}

      <View style={styles.list}>
        {NEEDS.map((id) => (
          <NeedRow key={id} id={id} on={needs.includes(id)} onPress={() => toggleNeed(id)} />
        ))}
      </View>

      <View style={styles.box}>
        <View style={styles.private}>
          <Ionicons name="lock-closed-outline" size={20} color={Colors.primaryText} />
          <Txt variant="strong">This is private</Txt>
        </View>
        <Txt>Nobody else on The Loo can see what you pick. It's never on your profile or in anything you share.</Txt>
        <Txt accessibilityLiveRegion="polite">
          {!inAccount || needsUnclaimed
            ? 'Your picks stay on this phone.'
            : needsStatus === 'phone'
              ? "Your picks are on this phone for now. We'll save them to your account when you're back online."
              : 'Your picks are saved to your account, for your other phones. Signing out takes them off this one.'}
        </Txt>
      </View>
      {needs.length > 0 && !needsUnclaimed ? <Button kind="outline" label="Clear my needs" onPress={clearNeeds} /> : null}
    </Screen>
  );
}

function NeedRow({ id, on, onPress }: { id: Need; on: boolean; onPress: () => void }) {
  const tag = amenityById.get(id)!;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={tag.label}
      aria-checked={on}
      onPress={onPress}
      style={({ pressed }) => [styles.need, on && styles.on, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={tag.icon} size={22} color={Colors.primaryText} />
      <Txt style={styles.flex}>{tag.label}</Txt>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? Colors.primaryText : Colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: Space.sm },
  list: { gap: Space.sm },
  need: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    minHeight: 56,
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.surface,
  },
  on: { borderColor: Colors.primary, backgroundColor: Colors.tintWash },
  box: { gap: Space.sm, padding: Space.lg, borderRadius: Radius.lg, backgroundColor: Colors.sunken },
  private: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  buttons: { flexDirection: 'row', gap: Space.md },
});
