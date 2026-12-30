import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SignInPrompt } from '@/components/account/SignInPrompt';
import { UnreadDot } from '@/components/notifications/Bell';
import { useAppStore } from '@/store/AppStore';
import { useKeepUnread, useUnread } from '@/store/notifications';
import { Colors, Font } from '@/theme';

const icon = (name: 'map' | 'people' | 'grid' | 'person', size: number) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Ionicons name={focused ? name : `${name}-outline`} size={size} color={focused ? Colors.primaryText : Colors.inkFaint} />;
  };

export default function TabLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { onboarded, signedIn, needsProfile } = useAppStore();
  useKeepUnread();
  const unread = useUnread();
  if (!onboarded) return <Redirect href="/welcome" />;
  if (needsProfile) return <Redirect href="/finish-profile" />;
  return (
    <Tabs
      screenLayout={({ route, options, children }) =>
        signedIn || route.name === 'index' ? <>{children}</> : <SignInPrompt title={options.title} />
      }
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primaryText,
        tabBarInactiveTintColor: Colors.inkFaint,
        tabBarStyle: {
          height: 58 + insets.bottom,
          paddingTop: 4,
          backgroundColor: Colors.background,
          borderTopColor: Colors.line,
        },
        tabBarLabelStyle: { fontFamily: Font.semibold, fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Nearby',
          tabBarIcon: icon('map', 23),
        }}
      />
      <Tabs.Screen
        name="feed"
        options={{
          title: 'Friends',
          tabBarIcon: (tab) => <UnreadDot>{icon('people', 24)(tab)}</UnreadDot>,
          tabBarAccessibilityLabel: unread ? 'Friends, new notifications' : 'Friends',
        }}
      />
      <Tabs.Screen
        name="rank-tab"
        options={{
          title: 'Rank',
          tabBarIcon: () => (
            <View style={styles.add}>
              <Ionicons name="add" size={24} color={Colors.onPrimary} />
            </View>
          ),
        }}
        listeners={{
          // A launcher, not a screen: it opens the rank modal.
          tabPress: (e) => {
            e.preventDefault();
            router.push('/rank');
          },
        }}
      />
      <Tabs.Screen
        name="guides"
        options={{
          title: 'Guides',
          tabBarIcon: icon('grid', 21),
        }}
      />
      <Tabs.Screen
        name="you"
        options={{
          title: 'You',
          tabBarIcon: icon('person', 22),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  add: {
    width: 40,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
});
