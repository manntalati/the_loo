import { Stack, useLocalSearchParams } from 'expo-router';

import { ProfileView } from '@/components/people/ProfileView';
import { ReportButton } from '@/components/people/ReportButton';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { useAppStore } from '@/store/AppStore';

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useAppStore().user(id);
  if (!user) {
    return (
      <Screen>
        <EmptyState title="Profile not found" body="This account isn't available." />
      </Screen>
    );
  }
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <ReportButton type="profile" id={user.id} by={user.id} /> }} />
      <ProfileView user={user} />
    </>
  );
}
