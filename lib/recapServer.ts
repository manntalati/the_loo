import { recapFrom, type MyRecap, type Streak } from '@/lib/recap';
import { supabase } from '@/lib/supabase';

async function ask<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('No server configured');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** The server only ever answers with the year of whoever is asking. */
export const recap = async (year: number): Promise<MyRecap> => recapFrom(await ask('recap', { p_year: year }));

/** `today` is the date here, which the server can't know. */
export const myStreak = (today: string) => ask<Streak>('my_streak', { p_today: today });
