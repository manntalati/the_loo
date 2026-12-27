import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SignInPrompt } from '@/components/account/SignInPrompt';
import { useAppStore } from '@/store/AppStore';
import { Colors, Font } from '@/theme';

export default function TabLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { onboarded, signedIn, needsProfile } = useAppStore();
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
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'map' : 'map-outline'} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="feed"
        options={{
          title: 'Friends',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'people' : 'people-outline'} size={24} color={color} />
          ),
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
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'grid' : 'grid-outline'} size={21} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="you"
        options={{
          title: 'You',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} />
          ),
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
