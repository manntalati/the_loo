import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileFieldsForm, profileProblem } from '@/components/people/ProfileFields';
import { Button } from '@/components/ui/Button';
import { Wordmark } from '@/components/ui/Eyes';
import { Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { ME } from '@/data/mock';
import { useAppStore } from '@/store/AppStore';
import { Colors, Space } from '@/theme';

/** First launch. Skippable: nobody should have to sign up while they are holding it. */
export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { users, saveProfile, skipOnboarding } = useAppStore();
  const [fields, setFields] = useState({ name: '', handle: '', city: '' });
  const problem = profileProblem(fields, users, ME);
  const started = fields.name || fields.handle || fields.city;

  return (
    <Screen
      footer={
        <>
          <Button
            label="Get started"
            disabled={problem != null}
            onPress={() => {
              saveProfile({ name: fields.name.trim(), handle: fields.handle, city: fields.city.trim() });
              router.replace('/');
            }}
          />
          {started && problem ? (
            <Txt variant="meta" tone="soft" style={styles.centered} accessibilityLiveRegion="polite">
              {problem}
            </Txt>
          ) : null}
          <Button
            kind="outline"
            label="Skip, I need a bathroom"
            onPress={() => {
              skipOnboarding();
              router.replace('/');
            }}
          />
        </>
      }
    >
      <View style={[styles.hero, { paddingTop: insets.top + Space.xxl }]}>
        <Wordmark size={64} color={Colors.onAubergine} />
        <Txt variant="heading" tone="onAubergineSoft">
          Find a good one. Rank the rest.
        </Txt>
      </View>
      <ProfileFieldsForm value={fields} onChange={setFields} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: Space.md,
    marginTop: -Space.lg,
    marginHorizontal: -Space.lg,
    paddingHorizontal: Space.lg,
    paddingBottom: Space.xl,
    backgroundColor: Colors.aubergine,
  },
  centered: { textAlign: 'center' },
});
