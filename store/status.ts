import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import * as server from '@/lib/server';
import { isShut, type PlaceStatus, type StatusKind } from '@/lib/status';
import { createStatusBoard } from '@/lib/statusBoard';
import * as demo from '@/lib/statusDemo';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/store/AppStore';

// What bathrooms are like right now. Kept out of AppStore on purpose: it's asked for every
// minute, and an answer should only redraw the rows it's about.

const { statusFor, setStatus } = supabase ? server : demo;
const board = createStatusBoard(statusFor, () => AppState.currentState === 'active');

/** Keeps some places' status up to date while this screen is the one being looked at. */
function useWatch(ids: string) {
  const { meId, onRefresh } = useAppStore();
  useFocusEffect(
    useCallback(() => {
      board.setPerson(meId);
      if (!ids) return;
      const stopWatching = board.watch(ids.split(','));
      const stopRefreshing = onRefresh(board.refresh);
      return () => {
        stopWatching();
        stopRefreshing();
      };
    }, [ids, meId, onRefresh]),
  );
}

/** What's wrong at one place right now, worst first. Usually nothing. */
export function usePlaceStatus(id: string): PlaceStatus[] {
  useWatch(id);
  return useSyncExternalStore(board.subscribe, () => board.at(id), () => board.at(id));
}

/** The first of these that isn't closed or out of order. */
export function useFirstUsable<T extends { bathroom: { id: string } }>(places: T[]): T | undefined {
  useWatch(places.map((p) => p.bathroom.id).join());
  const first = () => places.findIndex((p) => !isShut(board.at(p.bathroom.id)));
  return places[useSyncExternalStore(board.subscribe, first, first)];
}

/** Whether the last look for warnings didn't work. */
export const useStatusFailed = () => useSyncExternalStore(board.subscribe, board.failed, board.failed);

const said = new Map<string, number>();
/** When I last said so on this phone since opening the app, or 0. */
export const saidAt = (bathroomId: string, kind: StatusKind) => said.get(`${bathroomId}/${kind}`) ?? 0;

/** Says a place is like this right now, or that it's fine again. Resolves to whether it was saved. */
export function useSayStatus() {
  const { saveStatus } = useAppStore();
  return useCallback(
    (bathroomId: string, kind: StatusKind, still: boolean) => {
      if (still) said.set(`${bathroomId}/${kind}`, Date.now());
      return board.say(
        bathroomId,
        kind,
        still,
        () =>
          // Answers as soon as we know. After a failure the store reloads everything first,
          // and a warning that wasn't saved shouldn't stay up for that.
          new Promise<PlaceStatus[] | null>((answer) => {
            const save = async () => {
              try {
                answer(await setStatus(bathroomId, kind, still));
              } catch (error) {
                answer(null);
                throw error;
              }
            };
            // The demo has no queue to wait in, so saveStatus never calls it.
            if (!supabase) return void save().catch(() => {});
            void saveStatus(bathroomId, save).then((saved) => saved || answer(null));
          }),
      );
    },
    [saveStatus],
  );
}

/** Redraws now and then, for text like "5m ago". */
export function useClock(on: boolean, ms = 30_000) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => tick((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [on, ms]);
}
