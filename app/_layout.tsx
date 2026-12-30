import {
  FamiljenGrotesk_400Regular,
  FamiljenGrotesk_500Medium,
  FamiljenGrotesk_600SemiBold,
  FamiljenGrotesk_700Bold,
} from '@expo-google-fonts/familjen-grotesk';
import { useFonts } from 'expo-font';
import { Stack, router } from 'expo-router';
import { DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { SignInPrompt } from '@/components/account/SignInPrompt';
import { IconButton } from '@/components/ui/Button';
import { EmptyState, Screen } from '@/components/ui/Layout';
import { Notice } from '@/components/ui/Notice';
import { setupPwa } from '@/lib/pwa';
import { AppStoreProvider, useAppStore } from '@/store/AppStore';
import { HoursProvider } from '@/store/hours';
import { LocationProvider } from '@/store/LocationContext';
import { NeedsProvider } from '@/store/needs';
import { Colors, Font } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.background,
    card: Colors.background,
    text: Colors.ink,
    border: Colors.line,
    primary: Colors.primary,
  },
};

/** Sheets swipe away on iOS, but always get a visible way out too. */
const sheet = (title: string) => ({
  title,
  presentation: 'modal' as const,
  headerLeft: () => (
    <IconButton
      icon="close"
      label="Close"
      color={Colors.primaryText}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  ),
});

/** What works signed out. Every other screen asks you to sign in. */
const OPEN_TO_GUESTS = new Set([
  '(tabs)', // Decides for each tab itself.
  'welcome',
  'sign-in',
  'finish-profile',
  'bathroom/[id]',
  'codes',
  'needs',
  'plus',
  'trip',
]);

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  useEffect(setupPwa, []);

  return (
    <AppStoreProvider>
      <LocationProvider>
        <ThemeProvider value={navTheme}>
          <NeedsProvider>
            <HoursProvider>
              <Navigator />
            </HoursProvider>
          </NeedsProvider>
          <Notice />
          <StatusBar style="dark" />
        </ThemeProvider>
      </LocationProvider>
    </AppStoreProvider>
  );
}

function Navigator() {
  const { ready, startFailed, retryStart, signedIn } = useAppStore();
  const [fontsLoaded, fontError] = useFonts({
    FamiljenGrotesk_400Regular,
    FamiljenGrotesk_500Medium,
    FamiljenGrotesk_600SemiBold,
    FamiljenGrotesk_700Bold,
  });
  const canRender = (ready || startFailed) && (fontsLoaded || fontError != null);

  useEffect(() => {
    if (canRender) SplashScreen.hideAsync().catch(() => {});
  }, [canRender]);

  if (!canRender) return null;
  if (!ready) {
    return (
      <Screen>
        <EmptyState
          title="Can't reach The Loo"
          body="Check your connection and try again."
          action={{ label: 'Try again', onPress: retryStart }}
        />
      </Screen>
    );
  }

  return (
    <Stack
      screenLayout={({ route, children }) =>
        signedIn || OPEN_TO_GUESTS.has(route.name) ? <>{children}</> : <SignInPrompt />
      }
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: Colors.background },
        headerTintColor: Colors.primaryText,
        headerTitleStyle: { fontFamily: Font.bold, fontSize: 17, color: Colors.ink },
        headerBackButtonDisplayMode: 'minimal',
        title: '',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'The Loo' }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="sign-in" options={{ title: '' }} />
      <Stack.Screen name="finish-profile" options={{ headerShown: false }} />
      <Stack.Screen name="rank" options={sheet('Rank a bathroom')} />
      <Stack.Screen name="plus" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="guide/edit" options={sheet('New guide')} />
      <Stack.Screen name="guide/add" options={sheet('Add to a guide')} />
      <Stack.Screen name="code/[bathroomId]" options={sheet('Door code')} />
      <Stack.Screen name="hours/[bathroomId]" options={sheet('Opening hours')} />
      <Stack.Screen name="business/promote" options={sheet('Promote')} />
      <Stack.Screen name="report" options={sheet('Report or block')} />
      <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
      <Stack.Screen name="requests" options={{ title: 'Follow requests' }} />
      <Stack.Screen name="blocked" options={{ title: 'Blocked people' }} />
      <Stack.Screen name="reports" options={{ title: 'Reports' }} />
      <Stack.Screen name="people" options={{ title: 'Find people' }} />
      <Stack.Screen name="leaderboard" options={{ title: 'Leaderboard' }} />
      <Stack.Screen name="trip" options={{ title: 'Road trip' }} />
      <Stack.Screen name="codes" options={{ title: 'Door codes' }} />
      <Stack.Screen name="needs" options={{ title: 'My needs' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="notifications/index" options={{ title: 'Notifications' }} />
      <Stack.Screen name="notifications/settings" options={{ title: 'Notifications' }} />
      <Stack.Screen name="edit-profile" options={sheet('Edit profile')} />
      <Stack.Screen name="recap/[year]" options={{ presentation: 'fullScreenModal', animation: 'fade', headerShown: false }} />
      <Stack.Screen name="business/index" options={{ title: 'For businesses' }} />
    </Stack>
  );
}
