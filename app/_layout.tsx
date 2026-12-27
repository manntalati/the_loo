import {
  FamiljenGrotesk_400Regular,
  FamiljenGrotesk_500Medium,
  FamiljenGrotesk_600SemiBold,
  FamiljenGrotesk_700Bold,
} from '@expo-google-fonts/familjen-grotesk';
import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { IconButton } from '@/components/ui/Button';
import { AppStoreProvider, useAppStore } from '@/store/AppStore';
import { LocationProvider } from '@/store/LocationContext';
import { Colors, Font } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.porcelain,
    card: Colors.porcelain,
    text: Colors.ink,
    border: Colors.line,
    primary: Colors.aubergine,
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
      color={Colors.aubergine}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  ),
});

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  return (
    <AppStoreProvider>
      <LocationProvider>
        <ThemeProvider value={navTheme}>
          <Navigator />
          <StatusBar style="dark" />
        </ThemeProvider>
      </LocationProvider>
    </AppStoreProvider>
  );
}

function Navigator() {
  const { ready } = useAppStore();
  const [fontsLoaded, fontError] = useFonts({
    FamiljenGrotesk_400Regular,
    FamiljenGrotesk_500Medium,
    FamiljenGrotesk_600SemiBold,
    FamiljenGrotesk_700Bold,
  });
  const canRender = ready && (fontsLoaded || fontError != null);

  useEffect(() => {
    if (canRender) SplashScreen.hideAsync().catch(() => {});
  }, [canRender]);

  if (!canRender) return null;

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: Colors.porcelain },
        headerTintColor: Colors.aubergine,
        headerTitleStyle: { fontFamily: Font.bold, fontSize: 17, color: Colors.ink },
        headerBackButtonDisplayMode: 'minimal',
        title: '',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'The Loo' }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="rank" options={sheet('Rank a bathroom')} />
      <Stack.Screen name="plus" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="guide/edit" options={sheet('New guide')} />
      <Stack.Screen name="guide/add" options={sheet('Add to a guide')} />
      <Stack.Screen name="code/[bathroomId]" options={sheet('Door code')} />
      <Stack.Screen name="business/promote" options={sheet('Promote')} />
      <Stack.Screen name="people" options={{ title: 'Find people' }} />
      <Stack.Screen name="leaderboard" options={{ title: 'Leaderboard' }} />
      <Stack.Screen name="codes" options={{ title: 'Door codes' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="business/index" options={{ title: 'For businesses' }} />
    </Stack>
  );
}
