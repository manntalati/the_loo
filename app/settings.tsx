import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ProfileFieldsForm, profileProblem } from '@/components/people/ProfileFields';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { PLUS_PRICE } from '@/lib/billing';
import { goHome } from '@/lib/navigation';
import { useAppStore, type ProfileFields } from '@/store/AppStore';
import { Space } from '@/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const { meId, me, users, plusSince, saveProfile, hasServer, blocked, isModerator } = useAppStore();
  const [fields, setFields] = useState<ProfileFields>({ name: me.name, handle: me.handle, city: me.city, bio: me.bio ?? '' });
  const problem = profileProblem(fields, users, meId);
  const changed =
    fields.name !== me.name || fields.handle !== me.handle || fields.city !== me.city || fields.bio !== (me.bio ?? '');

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
        <LinkRow icon="ban-outline" title="Blocked people" detail={blocked.length ? String(blocked.length) : 'Nobody'} onPress={() => router.push('/blocked')} />
        {isModerator ? (
          <>
            <Divider />
            <LinkRow icon="flag-outline" title="Reports" detail="Review what people have flagged" onPress={() => router.push('/reports')} />
          </>
        ) : null}
      </View>
      {hasServer ? <Account /> : <ResetDemo />}
    </Screen>
  );
}

function Account() {
  const router = useRouter();
  const { signOut, deleteAccount } = useAppStore();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const leave = async (how: () => Promise<boolean>) => {
    setBusy(true);
    const left = await how();
    setBusy(false);
    if (left) goHome(router);
  };

  return (
    <Section title="Account">
      <Button kind="outline" label="Sign out" busy={busy && !confirming} onPress={() => leave(signOut)} />
      {confirming ? (
        <Confirm
          text="This erases your rankings, comments, guides and photos for good. Bathrooms you added stay on the map."
          yes="Delete my account"
          no="Keep my account"
          busy={busy}
          onYes={() => leave(deleteAccount)}
          onNo={() => setConfirming(false)}
        />
      ) : (
        <LinkRow icon="trash-outline" title="Delete account" danger onPress={() => setConfirming(true)} />
      )}
    </Section>
  );
}

function ResetDemo() {
  const router = useRouter();
  const { resetDemo } = useAppStore();
  const [confirming, setConfirming] = useState(false);

  return confirming ? (
    <Confirm
      text="Your rankings, guides and changes on this phone will be erased."
      yes="Reset demo data"
      no="Keep everything"
      onYes={() => {
        resetDemo();
        router.back();
      }}
      onNo={() => setConfirming(false)}
    />
  ) : (
    <LinkRow
      icon="refresh"
      title="Reset demo data"
      detail="Everything here is stored only on this phone"
      danger
      onPress={() => setConfirming(true)}
    />
  );
}

function Confirm({ text, yes, no, busy, onYes, onNo }: {
  text: string;
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <View style={{ gap: Space.md }}>
      <Txt accessibilityLiveRegion="polite">{text}</Txt>
      <Button kind="danger" label={yes} busy={busy} onPress={onYes} />
      <Button kind="outline" label={no} disabled={busy} onPress={onNo} />
    </View>
  );
}
