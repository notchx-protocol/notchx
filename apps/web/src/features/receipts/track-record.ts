import { gradeRank } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

interface Price {
  readonly observedAt: string;
  readonly priceUsd: number;
}

/** A receipt's entry price is recorded at least this long after it, past any feed lag. */
export const ENTRY_DELAY_SECONDS = 300;

/**
 * Percent change from the first price recorded at least `ENTRY_DELAY_SECONDS` after
 * `postedAt` (Unix seconds) to the latest, so a receipt posted during a pump cannot claim a
 * price from before it, even from a feed a little behind the market. Undefined until a later
 * run moves it off that price, and when `prices` does not reach back to before the receipt.
 */
export function changeSince(postedAt: number, prices: readonly Price[]): number | undefined {
  const entryAt = (postedAt + ENTRY_DELAY_SECONDS) * 1000;
  const entry = prices.find((price) => Date.parse(price.observedAt) >= entryAt);
  const latest = prices.at(-1);
  // A series that starts after the entry time may be a window cut short (the token API sends a
  // token's last 500 runs), so its first price may not be the entry price. Unknown beats wrong.
  if (entry === undefined || latest === undefined || entry === prices[0]) {
    return undefined;
  }
  // A token already worth nothing at the entry price is a total loss, not a division by zero.
  if (entry.priceUsd <= 0) {
    return -100;
  }
  // With the entry as the only price, nothing has moved yet: that is no result, not a 0% call.
  return entry === latest ? undefined : (latest.priceUsd / entry.priceUsd - 1) * 100;
}

export interface ScoredReceipt {
  readonly caller: string;
  readonly grade: Grade;
  readonly postedAt: number;
  readonly change: number | undefined;
}

export interface CallerRecord {
  readonly caller: string;
  readonly calls: number;
  /** Mean change of the receipts that have one, in percent points. */
  readonly average: number | undefined;
  /** Share of those receipts that went up. */
  readonly hitRate: number | undefined;
  /** The middle grade at the time of the calls: how much risk the caller hands out. */
  readonly typicalGrade: Grade;
  readonly latestAt: number;
}

export function callerRecord(caller: string, receipts: readonly ScoredReceipt[]): CallerRecord {
  const changes = receipts.flatMap((receipt) => receipt.change ?? []);
  const grades = receipts
    .map((receipt) => receipt.grade)
    .toSorted((left, right) => gradeRank(left) - gradeRank(right));
  return {
    caller,
    calls: receipts.length,
    average:
      changes.length === 0
        ? undefined
        : changes.reduce((sum, change) => sum + change, 0) / changes.length,
    hitRate:
      changes.length === 0
        ? undefined
        : changes.filter((change) => change > 0).length / changes.length,
    typicalGrade: grades[Math.floor(grades.length / 2)] ?? 'D',
    latestAt: Math.max(...receipts.map((receipt) => receipt.postedAt)),
  };
}

/** One record per caller, best average first; callers with no priced receipt yet last. */
export function leaderboard(receipts: readonly ScoredReceipt[]): CallerRecord[] {
  return Array.from(
    Map.groupBy(receipts, (receipt) => receipt.caller),
    ([caller, own]) => callerRecord(caller, own),
  ).toSorted(
    (left, right) =>
      (right.average ?? -Infinity) - (left.average ?? -Infinity) || right.calls - left.calls,
  );
}
