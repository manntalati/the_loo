import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { LinkRow } from '@/components/ui/Layout';
import { plural } from '@/lib/format';
import { useAppStore } from '@/store/AppStore';
import { Space } from '@/theme';

/** On my own page when someone is waiting to follow me. */
export function RequestsLink() {
  const router = useRouter();
  const { waiting } = useAppStore().privacy;
  if (!waiting.length) return null;
  return (
    <View style={{ paddingHorizontal: Space.lg }}>
      <LinkRow
        icon="person-add-outline"
        title={plural(waiting.length, 'follow request')}
        detail="Decide who sees where you go"
        onPress={() => router.push('/requests')}
      />
    </View>
  );
}
