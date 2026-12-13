import { GRADES, gradeRank } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import type { PriceObservation, RatedToken } from './types.ts';

/** Outcomes are compared this long after each token's first committed grade. */
export const HORIZON_HOURS = 24;
/** The horizon price is the first observation at or after the horizon, at most this much later. */
const HORIZON_TOLERANCE_HOURS = 3;
/** A fall this deep below the rating price, at any point in the window, is a severe loss. */
export const SEVERE_LOSS_PERCENT = -50;
/** Band statistics need this many measured tokens; fewer would be noise presented as a finding. */
export const MIN_SAMPLE = 3;

const HOUR_MS = 3_600_000;

export type BandId = 'investment' | 'speculative' | 'high-risk';

interface Band {
  readonly id: BandId;
  readonly label: string;
  readonly grades: readonly Grade[];
}

const BANDS: readonly Band[] = [
  { id: 'investment', label: 'Investment grade', grades: ['AAA', 'AA', 'A', 'BBB'] },
  { id: 'speculative', label: 'Speculative', grades: ['BB', 'B'] },
  { id: 'high-risk', label: 'High risk', grades: ['CCC', 'CC', 'C', 'D'] },
];

export interface Outcome {
  /** Price change from the rating to the window's last observation, in percent. */
  readonly returnPercent: number;
  /** Deepest fall below the rating price within the window, in percent; 0 if it never fell. */
  readonly maxDrawdownPercent: number;
}

export interface TrackedToken {
  readonly address: string;
  readonly name: string;
  readonly symbol: string;
  readonly imageUrl: string | null;
  readonly initial: {
    readonly runId: number;
    readonly asOf: string;
    readonly grade: Grade;
    readonly score: number;
    readonly priceUsd: number | null;
  };
  /** The grade in the latest run, or null once the token has left the rated universe. */
  readonly currentGrade: Grade | null;
  readonly lastObservedAt: string | null;
  readonly hoursTracked: number;
  readonly sinceRating: Outcome | null;
  /** The first HORIZON_HOURS after the rating; null until that much history exists. */
  readonly horizon: Outcome | null;
}

export interface BandSummary extends Band {
  readonly tokens: number;
  /** Tokens with a horizon outcome. */
  readonly measured: number;
  /** The statistics below are null while fewer than MIN_SAMPLE tokens are measured. */
  readonly medianReturnPercent: number | null;
  readonly medianMaxDrawdownPercent: number | null;
  readonly severeLossShare: number | null;
}

export interface GradeTransition {
  readonly from: Grade;
  /** null: the token has left the rated universe. */
  readonly to: Grade | null;
  readonly count: number;
}

export interface TrackRecord {
  readonly horizonHours: number;
  readonly severeLossPercent: number;
  readonly minSample: number;
  /** The first run counted; earlier runs are excluded. */
  readonly fromRunId: number;
  /** When the first counted grade was committed. */
  readonly since: string | null;
  readonly bands: readonly BandSummary[];
  readonly transitions: readonly GradeTransition[];
  readonly tokens: readonly TrackedToken[];
}

export interface TrackRecordInput {
  readonly fromRunId: number;
  /** Every token's first rating from `fromRunId` on. */
  readonly initial: readonly RatedToken[];
  /** The latest run's ratings. */
  readonly current: readonly RatedToken[];
  /** Ordered by token, then oldest first. */
  readonly observations: readonly PriceObservation[];
}

function percentChange(from: number, to: number): number {
  return (to / from - 1) * 100;
}

/** The result of holding from `basePrice` through `window` (oldest first). */
function outcome(basePrice: number, window: readonly PriceObservation[]): Outcome | null {
  const last = window.at(-1);
  if (last === undefined) {
    return null;
  }
  const lowest = Math.min(...window.map((observation) => observation.priceUsd));
  return {
    returnPercent: percentChange(basePrice, last.priceUsd),
    maxDrawdownPercent: Math.min(0, percentChange(basePrice, lowest)),
  };
}

function median(values: readonly number[]): number | null {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) {
    return null;
  }
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function trackToken(
  rating: RatedToken,
  observations: readonly PriceObservation[],
  currentGrade: Grade | null,
): TrackedToken {
  const ratedAt = Date.parse(rating.asOf);
  const basePrice = observations.find(({ runId }) => runId === rating.runId)?.priceUsd ?? null;
  const later = observations.filter(({ observedAt }) => Date.parse(observedAt) > ratedAt);
  const horizonAt = ratedAt + HORIZON_HOURS * HOUR_MS;
  const horizonIndex = later.findIndex(({ observedAt }) => Date.parse(observedAt) >= horizonAt);
  const horizonObservedAt = horizonIndex === -1 ? undefined : later[horizonIndex]?.observedAt;
  const isHorizonInTime =
    horizonObservedAt !== undefined &&
    Date.parse(horizonObservedAt) <= horizonAt + HORIZON_TOLERANCE_HOURS * HOUR_MS;
  const lastObservedAt = later.at(-1)?.observedAt ?? null;

  return {
    address: rating.address,
    name: rating.name,
    symbol: rating.symbol,
    imageUrl: rating.metadata?.imageUrl ?? null,
    initial: {
      runId: rating.runId,
      asOf: rating.asOf,
      grade: rating.grade,
      score: rating.score,
      priceUsd: basePrice,
    },
    currentGrade,
    lastObservedAt,
    hoursTracked: lastObservedAt === null ? 0 : (Date.parse(lastObservedAt) - ratedAt) / HOUR_MS,
    sinceRating: basePrice === null ? null : outcome(basePrice, later),
    horizon:
      basePrice !== null && isHorizonInTime
        ? outcome(basePrice, later.slice(0, horizonIndex + 1))
        : null,
  };
}

function summarize(band: Band, tokens: readonly TrackedToken[]): BandSummary {
  const members = tokens.filter((token) => band.grades.includes(token.initial.grade));
  const outcomes = members.flatMap((token) => (token.horizon === null ? [] : [token.horizon]));
  const hasSample = outcomes.length >= MIN_SAMPLE;
  const severe = outcomes.filter((item) => item.maxDrawdownPercent <= SEVERE_LOSS_PERCENT);
  return {
    ...band,
    tokens: members.length,
    measured: outcomes.length,
    medianReturnPercent: hasSample ? median(outcomes.map((item) => item.returnPercent)) : null,
    medianMaxDrawdownPercent: hasSample
      ? median(outcomes.map((item) => item.maxDrawdownPercent))
      : null,
    severeLossShare: hasSample ? severe.length / outcomes.length : null,
  };
}

/** Rank on the scale, with "left the universe" after D. */
function destinationRank(grade: Grade | null): number {
  return grade === null ? GRADES.length : gradeRank(grade);
}

function transitions(tokens: readonly TrackedToken[]): GradeTransition[] {
  const counts: GradeTransition[] = [];
  for (const { initial, currentGrade } of tokens) {
    const index = counts.findIndex(({ from, to }) => from === initial.grade && to === currentGrade);
    const existing = counts[index];
    if (existing === undefined) {
      counts.push({ from: initial.grade, to: currentGrade, count: 1 });
    } else {
      counts[index] = { ...existing, count: existing.count + 1 };
    }
  }
  return counts.toSorted(
    (a, b) =>
      gradeRank(a.from) - gradeRank(b.from) || destinationRank(a.to) - destinationRank(b.to),
  );
}

/**
 * What happened after each token's first committed grade: price outcomes by band and grade
 * migrations since. Only committed grades and observed prices are used; nothing is backfilled.
 */
export function buildTrackRecord({
  fromRunId,
  initial,
  current,
  observations,
}: TrackRecordInput): TrackRecord {
  const byToken = Map.groupBy(observations, (observation) => observation.address);
  const currentGrades = new Map(current.map((rating) => [rating.address, rating.grade]));
  const tokens = initial
    .map((rating) =>
      trackToken(
        rating,
        byToken.get(rating.address) ?? [],
        currentGrades.get(rating.address) ?? null,
      ),
    )
    .toSorted(
      (a, b) =>
        gradeRank(a.initial.grade) - gradeRank(b.initial.grade) ||
        b.initial.score - a.initial.score,
    );

  return {
    horizonHours: HORIZON_HOURS,
    severeLossPercent: SEVERE_LOSS_PERCENT,
    minSample: MIN_SAMPLE,
    fromRunId,
    since: initial[0]?.asOf ?? null,
    bands: BANDS.map((band) => summarize(band, tokens)),
    transitions: transitions(tokens),
    tokens,
  };
}
