import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ConfirmRow } from '@/components/ui/Confirm';
import { Divider, LinkRow, Screen, Section } from '@/components/ui/Layout';
import { PLUS_PRICE } from '@/lib/billing';
import { goHome } from '@/lib/navigation';
import { useAppStore } from '@/store/AppStore';
import { useNeeds } from '@/store/needs';
import { resetDemoNotifications } from '@/store/notifications';
import { useHours } from '@/store/hours';

export default function SettingsScreen() {
  const router = useRouter();
  const { me, plusSince, hasServer, blocked, isModerator } = useAppStore();
  const { needs } = useNeeds();

  return (
    <Screen>
      <View>
        <LinkRow icon="person-circle-outline" title="Edit profile" detail={`@${me.handle}`} onPress={() => router.push('/edit-profile')} />
        <Divider />
        <LinkRow
          icon="checkbox-outline"
          title="My needs"
          detail={needs.length ? `${needs.length} picked, private to you` : 'What a bathroom has to have. Private to you.'}
          onPress={() => router.push('/needs')}
        />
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
        <LinkRow icon="lock-closed-outline" title="Privacy" detail={me.private ? 'Private profile' : 'Public profile'} onPress={() => router.push('/privacy')} />
        <Divider />
        <LinkRow icon="ban-outline" title="Blocked people" detail={blocked.length ? String(blocked.length) : 'Nobody'} onPress={() => router.push('/blocked')} />
        <Divider />
        <LinkRow icon="notifications-outline" title="Notifications" detail="Choose what you hear about" onPress={() => router.push('/notifications/settings')} />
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
  const [busy, setBusy] = useState(false);

  const leave = async (how: () => Promise<boolean>) => {
    setBusy(true);
    const left = await how();
    setBusy(false);
    if (left) goHome(router);
  };

  return (
    <Section title="Account">
      <Button kind="outline" label="Sign out" busy={busy} onPress={() => leave(signOut)} />
      <ConfirmRow
        title="Delete account"
        text="This erases your rankings, comments, guides and photos for good. Bathrooms you added stay on the map."
        yes="Delete my account"
        no="Keep my account"
        busy={busy}
        onYes={() => leave(deleteAccount)}
      />
    </Section>
  );
}

function ResetDemo() {
  const router = useRouter();
  const { resetDemo } = useAppStore();
  const { forgetNeeds } = useNeeds();
  const { resetHours } = useHours();

  return (
    <ConfirmRow
      icon="refresh"
      title="Reset demo data"
      detail="Everything here is stored only on this phone"
      text="Your rankings, guides and changes on this phone will be erased."
      yes="Reset demo data"
      no="Keep everything"
      onYes={() => {
        resetDemo();
        forgetNeeds();
        resetDemoNotifications();
        resetHours();
        router.back();
      }}
    />
  );
}
