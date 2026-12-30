import { placeIn, rankedFrom } from '@/lib/ranking';
import * as server from '@/lib/server';
import type { ServerState } from '@/lib/server';

type State = ServerState & { meId: string };
type Commit = (
  change: (s: State) => Partial<ServerState>,
  save: () => Promise<unknown>,
  options?: { reload?: boolean },
) => Promise<boolean>;

const without = (list: string[], id: string) => list.filter((x) => x !== id);

/** What someone can do about who sees them. Part of the store: see AppStore. */
export function privacyActions(commit: Commit, latest: { current: State }) {
  const me = () => latest.current.meId;
  const answer = (them: string, change: (s: State) => Partial<ServerState>, save: () => Promise<unknown>) =>
    commit((s) => ({ ...change(s), privacy: { ...s.privacy, waiting: without(s.privacy.waiting, them) } }), save);

  return {
    /** Existing followers stay. Turning it off drops anyone still waiting. */
    setPrivate: (on: boolean) => {
      const id = me();
      return commit(
        (s) => ({
          users: s.users.map((u) => (u.id === id ? { ...u, private: on || undefined } : u)),
          // The demo has nobody to ask, so someone does right away.
          privacy: { ...s.privacy, waiting: on && !server.hasServer ? s.users.filter((u) => u.id === 'u-mei').map((u) => u.id) : [] },
        }),
        () => server.setPrivate(on),
      );
    },
    setNewVisitsOnlyMe: (onlyMe: boolean) =>
      commit((s) => ({ privacy: { ...s.privacy, onlyMe } }), () => server.setNewVisitsOnlyMe(me(), onlyMe)),
    setVisitOnlyMe: (id: string, onlyMe: boolean) =>
      commit(
        (s) => {
          const ratings = s.ratings.map((r) => (r.id === id ? { ...r, onlyMe: onlyMe || undefined } : r));
          const visit = ratings.find((r) => r.id === id);
          const here = ratings.filter((r) => r.userId === visit?.userId && r.bathroomId === visit.bathroomId);
          const list = s.rankings[me()] ?? [];
          // With some of them not on this phone, the answer has to come from the server.
          if (list.find((r) => r.id === visit?.bathroomId)?.visits !== here.length) return { ratings };
          return { ratings, rankings: { ...s.rankings, [me()]: placeIn(list, rankedFrom(here)!) } };
        },
        () => server.setVisitOnlyMe(id, onlyMe),
        // The place's score, and so where it is on my list, may leave this visit out now.
        { reload: true },
      ),

    /** Asks to follow a private profile, or takes that back. */
    toggleRequest: (them: string) => {
      const on = !latest.current.privacy.requested.includes(them);
      const { requested } = latest.current.privacy;
      return commit(
        (s) => ({ privacy: { ...s.privacy, requested: on ? [them, ...requested] : without(requested, them) } }),
        () => (on ? server.requestFollow(them) : server.dropRequest(me(), them)),
        // They may have stopped being private, and then I follow them already.
        { reload: on },
      );
    },
    approveFollower: (them: string) =>
      answer(
        them,
        (s) => ({
          follows: server.hasServer ? s.follows : { ...s.follows, [them]: [...(s.follows[them] ?? []), me()] },
          facts: {
            ...s.facts,
            [them]: { ...s.facts[them], followsMe: true },
            [me()]: { ...s.facts[me()], followers: (s.facts[me()]?.followers ?? 0) + 1 },
          },
        }),
        () => server.approveFollower(them),
      ),
    declineFollower: (them: string) => answer(them, () => ({}), () => server.dropRequest(them, me())),
    /** They aren't told. With a private profile they'd have to ask again. */
    removeFollower: (them: string) =>
      commit(
        (s) => ({
          follows: s.follows[them] ? { ...s.follows, [them]: without(s.follows[them], me()) } : s.follows,
          facts: {
            ...s.facts,
            [them]: { ...s.facts[them], followsMe: false },
            [me()]: { ...s.facts[me()], followers: Math.max(0, (s.facts[me()]?.followers ?? 1) - 1) },
          },
        }),
        () => server.setFollow(them, me(), false),
      ),
  };
}
