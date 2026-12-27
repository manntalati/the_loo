import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ProfileView } from '@/components/people/ProfileView';
import { IconButton } from '@/components/ui/Button';
import { TabHeader } from '@/components/ui/Layout';
import { useAppStore } from '@/store/AppStore';
import { Colors } from '@/theme';

export default function YouScreen() {
  const router = useRouter();
  const { me } = useAppStore();
  return (
    <View style={styles.screen}>
      <TabHeader title="You">
        <IconButton icon="settings-outline" label="Settings" color={Colors.primaryText} onPress={() => router.push('/settings')} />
      </TabHeader>
      <ProfileView user={me} />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
