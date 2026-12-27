import { useLocalSearchParams } from 'expo-router';

import { ProfileView } from '@/components/people/ProfileView';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { useAppStore } from '@/store/AppStore';

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useAppStore().user(id);
  if (!user) {
    return (
      <Screen>
        <EmptyState title="Profile not found" body="This account may have been deleted." />
      </Screen>
    );
  }
  return <ProfileView user={user} />;
}
