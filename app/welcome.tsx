import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileFieldsForm, profileProblem } from '@/components/people/ProfileFields';
import { Button } from '@/components/ui/Button';
import { Wordmark } from '@/components/ui/Eyes';
import { Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { goHome } from '@/lib/navigation';
import { useAppStore } from '@/store/AppStore';
import { useHandleTaken } from '@/store/views';
import { Colors, Space } from '@/theme';

/** First launch. Skippable: nobody should have to sign up while they are holding it. */
export default function WelcomeScreen() {
  const router = useRouter();
  const { hasServer, skipOnboarding } = useAppStore();
  const skip = (
    <Button
      kind="outline"
      label="Skip, I need a bathroom"
      onPress={() => {
        skipOnboarding();
        goHome(router);
      }}
    />
  );
  if (!hasServer) return <DemoWelcome skip={skip} />;

  return (
    <Screen
      footer={
        <>
          <Button label="Create account" onPress={() => router.push('/sign-in?mode=up')} />
          <Button kind="quiet" label="I have an account" onPress={() => router.push('/sign-in')} />
          {skip}
        </>
      }
    >
      <Hero />
      <View style={styles.points}>
        <Point icon="swap-vertical" text="Rank every bathroom you use, best to worst" />
        <Point icon="people-outline" text="See where your friends go, and what they think" />
        <Point icon="map-outline" text="Find a good one near you, fast" />
      </View>
    </Screen>
  );
}

/** Without a server there is nothing to sign in to, so this only asks who you are. */
function DemoWelcome({ skip }: { skip: ReactNode }) {
  const router = useRouter();
  const { saveProfile } = useAppStore();
  const [fields, setFields] = useState({ name: '', handle: '', city: '' });
  const problem = profileProblem(fields, useHandleTaken(fields.handle));
  const started = fields.name || fields.handle || fields.city;

  return (
    <Screen
      footer={
        <>
          <Button
            label="Get started"
            disabled={problem != null}
            onPress={() => {
              void saveProfile({ name: fields.name.trim(), handle: fields.handle, city: fields.city.trim() });
              goHome(router);
            }}
          />
          {started && problem ? (
            <Txt variant="meta" tone="soft" style={styles.centered} accessibilityLiveRegion="polite">
              {problem}
            </Txt>
          ) : null}
          {skip}
        </>
      }
    >
      <Hero />
      <ProfileFieldsForm value={fields} onChange={setFields} />
    </Screen>
  );
}

function Hero() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.hero, { paddingTop: insets.top + Space.xxl }]}>
      <Wordmark size={64} color={Colors.onPrimary} />
      <Txt variant="heading" tone="onPrimarySoft">
        Find a good one. Rank the rest.
      </Txt>
    </View>
  );
}

function Point({ icon, text }: { icon: IoniconName; text: string }) {
  return (
    <View style={styles.point}>
      <Ionicons name={icon} size={24} color={Colors.primaryText} />
      <Txt style={styles.flex}>{text}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: Space.md,
    marginTop: -Space.lg,
    marginHorizontal: -Space.lg,
    paddingHorizontal: Space.lg,
    paddingBottom: Space.xl,
    backgroundColor: Colors.primary,
  },
  flex: { flex: 1 },
  points: { gap: Space.xl, paddingTop: Space.md },
  point: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  centered: { textAlign: 'center' },
});
