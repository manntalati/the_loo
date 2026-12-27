import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { ProfileFieldsForm, profileProblem } from '@/components/people/ProfileFields';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { ME } from '@/data/mock';
import { PLUS_PRICE } from '@/lib/billing';
import { useAppStore, type ProfileFields } from '@/store/AppStore';

export default function SettingsScreen() {
  const router = useRouter();
  const { me, users, plusSince, saveProfile, resetDemo } = useAppStore();
  const [fields, setFields] = useState<ProfileFields>({ name: me.name, handle: me.handle, city: me.city, bio: me.bio ?? '' });
  const problem = profileProblem(fields, users, ME);
  const changed =
    fields.name !== me.name || fields.handle !== me.handle || fields.city !== me.city || fields.bio !== (me.bio ?? '');

  const reset = () => {
    const go = () => {
      resetDemo();
      router.back();
    };
    if (Platform.OS === 'web') return go();
    Alert.alert('Reset everything?', 'Your rankings, guides and changes on this phone will be erased.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Screen>
      <Section title="Your profile">
        <ProfileFieldsForm value={{ ...fields }} onChange={(f) => setFields({ ...fields, ...f })} />
        <Field label="Bio" value={fields.bio} onChangeText={(bio) => setFields({ ...fields, bio })} maxLength={120} multiline />
        <Button
          label={changed ? 'Save profile' : 'Saved'}
          disabled={!changed || problem != null}
          onPress={() =>
            saveProfile({
              name: fields.name.trim(),
              handle: fields.handle,
              city: fields.city.trim(),
              bio: fields.bio?.trim() || undefined,
            })
          }
        />
        {changed && problem ? (
          <Txt variant="meta" tone="danger">
            {problem}
          </Txt>
        ) : null}
      </Section>
      <View>
        <Divider />
        <LinkRow
          icon="key-outline"
          title="The Loo Plus"
          detail={plusSince ? 'Active' : `Door codes for ${PLUS_PRICE} a month`}
          onPress={() => router.push('/plus')}
        />
        <Divider />
        <LinkRow icon="storefront-outline" title="For businesses" detail="Promote your bathroom" onPress={() => router.push('/business')} />
        <Divider />
        <LinkRow icon="refresh" title="Reset demo data" detail="Everything here is stored only on this phone" danger onPress={reset} />
      </View>
    </Screen>
  );
}
