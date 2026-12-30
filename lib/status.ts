// Live status: what a bathroom is like right now. The rule for when a warning shows, clears
// and fades is written out at the top of supabase/migrations/20261231000300_live_status.sql.
// The demo has no server, so the same rule is here too.

/** Worst first. */
export const STATUS_KINDS = ['closed', 'broken', 'paper', 'line'] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];

/** How long one lasts unless someone says it's still like this. The server has the same numbers. */
export const LIFE_MIN: Record<StatusKind, number> = { closed: 720, broken: 720, paper: 180, line: 45 };

export const STATUS_LABEL: Record<StatusKind, string> = {
  closed: 'Closed',
  broken: 'Out of order',
  paper: 'No toilet paper',
  line: 'Long line',
};

/** One warning showing at one place. Never says whose it is. */
export interface PlaceStatus {
  kind: StatusKind;
  /** When someone last said so. Milliseconds, by this phone's clock. */
  at: number;
  endsAt: number;
  /** How many people say so. */
  people: number;
  /** What I said: it's like this, it's fine, or nothing. */
  mine: boolean | null;
  /** Someone has said it's fine since. */
  doubted: boolean;
  /** It clears if I say it's fine. */
  settles: boolean;
}

/** One person's say about one problem. Only the demo sees these. */
export interface StatusVote {
  bathroomId: string;
  kind: StatusKind;
  userId: string;
  still: boolean;
  at: number;
}

const MIN = 60_000;
const lifeOf = (kind: StatusKind) => LIFE_MIN[kind] * MIN;
const byKind = (a: PlaceStatus, b: PlaceStatus) => STATUS_KINDS.indexOf(a.kind) - STATUS_KINDS.indexOf(b.kind);

/** What shows at one place, worst first. */
export function statusFrom(votes: StatusVote[], bathroomId: string, me: string, now: number): PlaceStatus[] {
  return STATUS_KINDS.flatMap((kind) => {
    const life = lifeOf(kind);
    const newest = votes.filter((v) => v.bathroomId === bathroomId && v.kind === kind && v.at > now - life).sort((a, b) => b.at - a.at);
    const people = newest.filter((v) => v.still);
    if (people.length === 0 || newest.slice(0, 3).filter((v) => !v.still).length >= 2) return [];
    const at = people[0].at;
    const doubts = newest.filter((v) => !v.still && v.at > at).map((v) => v.at);
    const endsAt = Math.min(at + life, ...doubts.map((d) => d + life / 4));
    if (endsAt <= now) return [];
    const others = newest.filter((v) => v.userId !== me);
    return [{
      kind,
      at,
      endsAt,
      people: people.length,
      mine: newest.find((v) => v.userId === me)?.still ?? null,
      doubted: doubts.length > 0,
      settles: !others.some((v) => v.still) || others.slice(0, 2).some((v) => !v.still),
    }];
  });
}

/** The votes after I have my say. Throws when others have cleared it and I can't put it back yet. */
export function castVote(votes: StatusVote[], vote: StatusVote): StatusVote[] {
  const { bathroomId, kind, userId, still, at } = vote;
  const same = (v: StatusVote) => v.bathroomId === bathroomId && v.kind === kind;
  const showing = (list: StatusVote[]) => statusFrom(list, bathroomId, userId, at).some((s) => s.kind === kind);
  if (!still) {
    // Nothing to clear, or I've already said so since anyone last disagreed.
    const said = votes.filter((v) => same(v) && v.still).map((v) => v.at);
    const mine = votes.find((v) => same(v) && v.userId === userId);
    if (!showing(votes) || (mine && !mine.still && mine.at > Math.max(...said))) return votes;
  }
  const kept = votes.filter((v) => v.at > at - lifeOf(v.kind));
  const fresh = !showing(kept) && !kept.some((v) => same(v) && v.userId === userId);
  const next = [...kept.filter((v) => !same(v) || (!fresh && v.userId !== userId)), vote];
  if (still && !showing(next)) throw new Error('Others said it is fine');
  return next;
}

/** What to show the moment I tap, until the server answers. */
export function afterMySay(list: PlaceStatus[], kind: StatusKind, still: boolean, now: number): PlaceStatus[] {
  const before = list.find((s) => s.kind === kind);
  const rest = list.filter((s) => s.kind !== kind);
  if (still) {
    const people = (before?.people ?? 0) + (before?.mine ? 0 : 1);
    const next = { kind, at: now, endsAt: now + lifeOf(kind), people, mine: true, doubted: false, settles: before?.settles ?? true };
    return [...rest, next].sort(byKind);
  }
  if (!before || before.settles) return rest;
  if (before.mine === false && before.doubted) return list;
  const people = before.people - (before.mine ? 1 : 0);
  return [...rest, { ...before, people, endsAt: Math.min(before.endsAt, now + lifeOf(kind) / 4), mine: false, doubted: true }].sort(byKind);
}

/** The server's answer, by place. */
export function readStatuses(rows: Record<string, unknown>[], now: number): Record<string, PlaceStatus[]> {
  const byPlace: Record<string, PlaceStatus[]> = {};
  for (const r of rows) {
    // A newer server may know kinds this app doesn't.
    if (!STATUS_KINDS.includes(r.kind as StatusKind)) continue;
    (byPlace[r.bathroom_id as string] ??= []).push({
      kind: r.kind as StatusKind,
      at: now - (r.minutes_ago as number) * MIN,
      endsAt: now + (r.minutes_left as number) * MIN,
      people: r.people as number,
      mine: r.mine as boolean | null,
      doubted: r.doubted as boolean,
      settles: r.settles as boolean,
    });
  }
  for (const list of Object.values(byPlace)) list.sort(byKind);
  return byPlace;
}

/** Nobody can use it right now. */
export const isShut = (list: PlaceStatus[]) => list.some((s) => s.kind === 'closed' || s.kind === 'broken');

/** "Closed, long line", for a row in a list. */
export const statusLine = (list: PlaceStatus[]) =>
  list.map((s, i) => (i === 0 ? STATUS_LABEL[s.kind] : STATUS_LABEL[s.kind].toLowerCase())).join(', ');

/** "45 minutes", "12 hours". */
export const lifeText = (kind: StatusKind) => (LIFE_MIN[kind] < 60 ? `${LIFE_MIN[kind]} minutes` : `${LIFE_MIN[kind] / 60} hours`);
