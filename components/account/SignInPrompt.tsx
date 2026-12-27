import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { EmptyState, TabHeader } from '@/components/ui/Layout';
import { useAppStore } from '@/store/AppStore';
import { Colors } from '@/theme';

/** Stands in for any screen that needs an account. */
export function SignInPrompt({ title }: { title?: string }) {
  const router = useRouter();
  const { needsProfile } = useAppStore();
  return (
    <View style={styles.screen}>
      {title ? <TabHeader title={title} /> : null}
      {needsProfile ? (
        <EmptyState
          title="One more thing"
          body="Pick a name and username so friends can find you."
          action={{ label: 'Finish your profile', onPress: () => router.push('/finish-profile') }}
        />
      ) : (
        <EmptyState
          title="You need an account for this"
          body="Sign in to rank bathrooms, follow friends and make guides. Finding one never needs an account."
          action={{ label: 'Sign in or sign up', onPress: () => router.push('/welcome') }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: Colors.background } });
