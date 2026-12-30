import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ProfileView } from '@/components/people/ProfileView';
import { RequestsLink } from '@/components/privacy/RequestsLink';
import { IconButton } from '@/components/ui/Button';
import { TabHeader } from '@/components/ui/Layout';
import { useAppStore } from '@/store/AppStore';
import { useProfile } from '@/store/views';
import { Colors } from '@/theme';

export default function YouScreen() {
  const router = useRouter();
  const { me } = useAppStore();
  const [city, setCity] = useState<string | null>(null);
  const profile = useProfile(me.id, city);
  // Taking the last place in a city off my list leaves nothing to filter by.
  if (city && !profile.cities.includes(city)) setCity(null);
  return (
    <View style={styles.screen}>
      <TabHeader title="You">
        <IconButton icon="settings-outline" label="Settings" color={Colors.primaryText} onPress={() => router.push('/settings')} />
      </TabHeader>
      <RequestsLink />
      <ProfileView user={me} profile={profile} city={city} onCity={setCity} />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
