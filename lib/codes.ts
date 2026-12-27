import type { DoorCode } from './types';

export interface CodeStatus {
  /** False when recent votes say it stopped working. */
  reliable: boolean;
  /** Last time someone got in with it (or when it was added). */
  confirmedAt: string;
  worked: number;
  failed: number;
}

const RECENT_VOTES = 3;

/** Door codes rot, so only the newest few votes decide whether to trust one. */
export function codeStatus(code: DoorCode): CodeStatus {
  const newestFirst = [...code.votes].sort((a, b) => b.at.localeCompare(a.at));
  const recent = newestFirst.slice(0, RECENT_VOTES);
  const failedRecently = recent.filter((v) => !v.worked).length;
  return {
    reliable: failedRecently * 2 <= recent.length,
    confirmedAt: newestFirst.find((v) => v.worked)?.at ?? code.createdAt,
    worked: code.votes.filter((v) => v.worked).length,
    failed: code.votes.filter((v) => !v.worked).length,
  };
}

/** Best code for a bathroom: a trustworthy one first, then the most recent. */
export function bestCode(codes: DoorCode[], bathroomId: string): DoorCode | null {
  const candidates = codes
    .filter((c) => c.bathroomId === bathroomId)
    .sort((a, b) => {
      const sa = codeStatus(a);
      const sb = codeStatus(b);
      if (sa.reliable !== sb.reliable) return sa.reliable ? -1 : 1;
      return sb.confirmedAt.localeCompare(sa.confirmedAt);
    });
  return candidates[0] ?? null;
}
