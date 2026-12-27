import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
// The publishable key. It is meant to be public: supabase/migrations decides
// what anyone holding it can do.
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/** null when no server is configured, which puts the app in demo mode. */
export const supabase =
  url && key
    ? createClient(url, key, {
        auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      })
    : null;

// Phones pause timers in the background, so only refresh sessions while open.
if (supabase) {
  const { auth } = supabase;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') auth.startAutoRefresh();
    else auth.stopAutoRefresh();
  });
}
