import { isLocked } from '@/lib/privacy';
import * as server from '@/lib/server';
import type { User } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { useView } from '@/store/useView';

/** Whether all I get of someone is their name and photo. */
export function useLocked(user: User | undefined): boolean {
  const { meId, follows } = useAppStore();
  return isLocked(user, meId, follows[meId] ?? []);
}

/** People waiting for me to let them follow me, newest first. */
export function useRequests() {
  const { privacy, user } = useAppStore();
  const view = useView('requests', server.requestsPage);
  const ids = view.page?.ids ?? privacy.waiting;
  return { ...view, people: ids.flatMap((id) => user(id) ?? []) };
}
