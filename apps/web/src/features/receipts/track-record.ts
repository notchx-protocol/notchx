import { gradeRank } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

interface Price {
  readonly observedAt: string;
  readonly priceUsd: number;
}

/**
 * Percent change from the first price recorded after `postedAt` (Unix seconds) to the
 * latest, so a receipt posted after a pump cannot claim the price before it. Undefined
 * until a run records a price after the receipt.
 */
export function changeSince(postedAt: number, prices: readonly Price[]): number | undefined {
  const entry = prices.find((price) => Date.parse(price.observedAt) > postedAt * 1000);
  const latest = prices.at(-1);
  return entry === undefined || latest === undefined
    ? undefined
    : (latest.priceUsd / entry.priceUsd - 1) * 100;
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
