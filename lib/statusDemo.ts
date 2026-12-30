import AsyncStorage from '@react-native-async-storage/async-storage';

import { ME, seedStatus } from '@/data/mock';
import { castVote, statusFrom, type PlaceStatus, type StatusKind, type StatusVote } from '@/lib/status';

// The demo's stand-in for status_for and set_status, kept on the phone.

const KEY = 'the-loo/demo/status';

let votes: Promise<StatusVote[]> | undefined;
const load = () =>
  (votes ??= AsyncStorage.getItem(KEY).then(
    (raw) => (raw ? (JSON.parse(raw) as StatusVote[]) : seedStatus()),
    () => seedStatus(),
  ));

export async function statusFor(ids: string[]): Promise<Record<string, PlaceStatus[]>> {
  const all = await load();
  return Object.fromEntries(ids.map((id) => [id, statusFrom(all, id, ME, Date.now())]));
}

export async function setStatus(bathroomId: string, kind: StatusKind, still: boolean): Promise<PlaceStatus[]> {
  const next = castVote(await load(), { bathroomId, kind, userId: ME, still, at: Date.now() });
  votes = Promise.resolve(next);
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  return statusFrom(next, bathroomId, ME, Date.now());
}

export function resetDemoStatus() {
  votes = Promise.resolve(seedStatus());
  AsyncStorage.removeItem(KEY).catch(() => {});
}
