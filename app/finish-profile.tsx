import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileFieldsForm, profileProblem } from '@/components/people/ProfileFields';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { goHome } from '@/lib/navigation';
import { useAppStore } from '@/store/AppStore';
import { useHandleTaken } from '@/store/views';
import { Space } from '@/theme';

/** The last step of signing up. Also catches anyone who quit halfway through. */
export default function FinishProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { createProfile, signOut } = useAppStore();
  const [fields, setFields] = useState({ name: '', handle: '', city: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = fields.name || fields.handle || fields.city;
  const problem = profileProblem(fields, useHandleTaken(fields.handle));
  const message = error ?? (started ? problem : null);

  const save = async () => {
    setBusy(true);
    const failure = await createProfile({ ...fields, name: fields.name.trim(), city: fields.city.trim() });
    setBusy(false);
    if (failure) setError(failure);
    else goHome(router);
  };

  return (
    <Screen
      footer={
        <>
          {message ? (
            <Txt variant="meta" tone={error ? 'danger' : 'soft'} accessibilityLiveRegion="polite">
              {message}
            </Txt>
          ) : null}
          <Button label="Start ranking" busy={busy} disabled={problem != null} onPress={save} />
          <Button
            kind="outline"
            label="Use a different account"
            onPress={async () => {
              if (await signOut()) goHome(router);
            }}
          />
        </>
      }
    >
      <View style={{ gap: Space.xs, paddingTop: insets.top }}>
        <Txt variant="display">Who are you?</Txt>
        <Txt tone="soft">Everyone on The Loo can see this, along with the bathrooms you rank.</Txt>
      </View>
      <ProfileFieldsForm
        value={fields}
        onChange={(next) => {
          setFields(next);
          setError(null);
        }}
      />
    </Screen>
  );
}
