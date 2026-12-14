import { createHash } from 'node:crypto';

import { METHODOLOGY_VERSION } from '@notchx/grading';
import type { RatingEntry } from '@notchx/store';

export const PAYLOAD_VERSION = 'notchx-run-v1';

export interface RunPayload {
  /** Canonical JSON. Its SHA-256 is what goes on Solana. */
  readonly payload: string;
  readonly sha256: string;
}

/** Code-unit order, independent of the machine's locale. */
function byAddress(a: { readonly address: string }, b: { readonly address: string }): number {
  if (a.address === b.address) {
    return 0;
  }
  return a.address < b.address ? -1 : 1;
}

/** Ratings sorted by address, so the same ratings always give the same bytes. */
export function buildPayload(asOf: string, entries: readonly RatingEntry[]): RunPayload {
  const ratings = entries
    .map(({ token, rating }) => ({
      address: token.address,
      symbol: token.symbol,
      grade: rating.grade,
      score: rating.score,
      factors: Object.fromEntries(rating.factors.map((factor) => [factor.id, factor.score])),
      caps: rating.caps.map((cap) => cap.id),
    }))
    .toSorted(byAddress);
  const payload = JSON.stringify({
    version: PAYLOAD_VERSION,
    methodology: METHODOLOGY_VERSION,
    asOf,
    ratings,
  });
  return { payload, sha256: createHash('sha256').update(payload).digest('hex') };
}

/** The memo text committed on Solana for a run. */
export function memoText(runId: number, sha256: string): string {
  return `${PAYLOAD_VERSION} run=${runId} sha256=${sha256}`;
}
