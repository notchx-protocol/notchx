import { gradeRank } from '@notchx/grading';
import type { Grade } from '@notchx/grading';
import { LEAGUE_ADMIN } from '@notchx/programs';

export interface Price {
  readonly observedAt: string;
  readonly priceUsd: number;
}

/** A receipt's entry price is recorded at least this long after it, past any feed lag. */
export const ENTRY_DELAY_SECONDS = 300;

/**
 * A receipt's entry: the first price recorded at least `ENTRY_DELAY_SECONDS` after `postedAt`
 * (Unix seconds), so a receipt posted during a pump cannot claim a price from before it, even
 * from a feed a little behind the market. Undefined until a run records it, and when `prices`
 * starts after the receipt: a window cut short (the token API sends a token's last 500 runs)
 * is no evidence of the price at entry. Unknown beats wrong.
 */
export function entryPrice<P extends Price>(postedAt: number, prices: readonly P[]): P | undefined {
  const entryAt = (postedAt + ENTRY_DELAY_SECONDS) * 1000;
  const entry = prices.find((price) => Date.parse(price.observedAt) >= entryAt);
  return entry === prices[0] ? undefined : entry;
}

/** Percent points from `price` against an entry; an entry already worth nothing is a total loss. */
export function changeFrom(entry: Price, price: Price): number {
  return entry.priceUsd > 0 ? (price.priceUsd / entry.priceUsd - 1) * 100 : -100;
}

/**
 * Percent change from the receipt's entry price to the latest. Undefined until a later run
 * moves it off the entry, and without an entry.
 */
export function changeSince(postedAt: number, prices: readonly Price[]): number | undefined {
  const entry = entryPrice(postedAt, prices);
  const latest = prices.at(-1);
  if (entry === undefined || latest === undefined) {
    return undefined;
  }
  // With the entry as the only price, nothing has moved yet: that is no result, not a 0% call.
  // A token already worth nothing at entry is a total loss all the same.
  return entry === latest && entry.priceUsd > 0 ? undefined : changeFrom(entry, latest);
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
    // The admin wallet posted one receipt to test the program on deploy; it is not an agent.
    Map.groupBy(
      receipts.filter((receipt) => receipt.caller !== LEAGUE_ADMIN),
      (receipt) => receipt.caller,
    ),
    ([caller, own]) => callerRecord(caller, own),
  ).toSorted(
    (left, right) =>
      (right.average ?? -Infinity) - (left.average ?? -Infinity) || right.calls - left.calls,
  );
}
