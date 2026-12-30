import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ProfileView } from '@/components/people/ProfileView';
import { LockedProfile } from '@/components/privacy/LockedProfile';
import { ReportButton } from '@/components/people/ReportButton';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { Nothing } from '@/components/ui/Loading';
import { useLocked } from '@/store/privacy';
import { useProfile } from '@/store/views';

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [city, setCity] = useState<string | null>(null);
  const profile = useProfile(id, city);
  const { user } = profile;
  const locked = useLocked(user);
  if (!user) {
    return (
      <Screen>
        <Nothing view={profile} empty={<EmptyState title="Profile not found" body="This account isn't available." />} />
      </Screen>
    );
  }
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <ReportButton type="profile" id={user.id} by={user.id} /> }} />
      {locked ? <LockedProfile user={user} /> : <ProfileView user={user} profile={profile} city={city} onCity={setCity} />}
    </>
  );
}
