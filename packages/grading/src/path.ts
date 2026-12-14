import { FACTOR_WEIGHTS, MIN_PRICE_HISTORY_DAYS } from './factors.ts';
import { THIN_LIQUIDITY_USD } from './rate.ts';
import { GRADE_THRESHOLDS, GRADES, gradeForScore, gradeRank, worseGrade } from './scale.ts';

import type { FactorId } from './factors.ts';
import type { Cap, CapId, Rating } from './rate.ts';
import type { Grade } from './scale.ts';

/** One-off changes a token team can make, in the order the path applies them. */
export type FixId =
  'enable_sells' | 'revoke_freeze_authority' | 'revoke_mint_authority' | 'reduce_developer_holding';

export interface Fix {
  readonly id: FixId;
  /** Score points the fix adds. */
  readonly points: number;
  /** The cap it lifts, if any. */
  readonly lifts: CapId | null;
}

export interface GradePath {
  readonly fixes: readonly Fix[];
  /** Score and grade once every fix is made. */
  readonly fixed: { readonly score: number; readonly grade: Grade };
  /**
   * The notch above `fixed.grade`, and what alone would reach it: total pooled
   * liquidity, or the top-10 holders' share. Null where that lever cannot. Null at AAA.
   */
  readonly next: {
    readonly grade: Grade;
    readonly reserveUsd: number | null;
    readonly top10HolderPercent: number | null;
  } | null;
  /** Daily closes still missing before the short price history cap lifts. */
  readonly waitDays: number;
}

/** Half a rounding step of the score, so a lever that rounds to the threshold still clears it. */
const MARGIN = 0.05;

function metric(rating: Rating, id: FactorId, key: string) {
  return rating.factors.find((factor) => factor.id === id)?.metrics[key] ?? null;
}

function factorScore(rating: Rating, id: FactorId): number {
  return rating.factors.find((factor) => factor.id === id)?.score ?? 0;
}

interface Controls {
  readonly isMintRevoked: boolean;
  readonly isFreezeRevoked: boolean;
  readonly hasDeveloperPenalty: boolean;
}

function controlsScore(controls: Controls): number {
  const authorityPoints = (controls.isMintRevoked ? 50 : 0) + (controls.isFreezeRevoked ? 50 : 0);
  return Math.max(0, authorityPoints - (controls.hasDeveloperPenalty ? 25 : 0));
}

/** The worse of `start` and every cap's ceiling. */
function capped(start: Grade, caps: readonly Cap[]): Grade {
  let grade = start;
  for (const cap of caps) {
    grade = worseGrade(grade, cap.maxGrade);
  }
  return grade;
}

/** Rounds up to two significant figures: 1,234,567 → 1,300,000. */
function ceilTwoFigures(value: number): number {
  const step = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.ceil(value / step) * step;
}

function fixesFor(rating: Rating): Fix[] {
  const mint = metric(rating, 'controls', 'mintAuthority');
  const freeze = metric(rating, 'controls', 'freezeAuthority');
  const developer = metric(rating, 'controls', 'developerHoldingPercent');
  const canReduceHolding = typeof developer === 'number' && developer > 10;
  let state: Controls = {
    isMintRevoked: mint === 'revoked',
    isFreezeRevoked: freeze === 'revoked',
    // An unreported holding is penalized too, but no fix the team makes can lift it.
    hasDeveloperPenalty: canReduceHolding || developer === null,
  };
  const fixes: Fix[] = [];
  const add = (id: FixId, lifts: CapId | null, next: Controls) => {
    const gained = controlsScore(next) - controlsScore(state);
    fixes.push({ id, points: Math.round(gained * FACTOR_WEIGHTS.controls * 10) / 10, lifts });
    state = next;
  };

  if (metric(rating, 'controls', 'honeypot') === 'yes') {
    add('enable_sells', 'honeypot', state);
  }
  if (freeze === 'active') {
    add('revoke_freeze_authority', 'freeze_authority_active', { ...state, isFreezeRevoked: true });
  }
  if (mint === 'active') {
    add('revoke_mint_authority', 'mint_authority_active', { ...state, isMintRevoked: true });
  }
  if (canReduceHolding) {
    add('reduce_developer_holding', null, { ...state, hasDeveloperPenalty: false });
  }
  return fixes;
}

/**
 * What would raise a token's grade, worked out from the methodology itself:
 * the fixes in the team's control first, then how much liquidity, or how much
 * less concentration, would reach the next notch. Pure: no market data needed.
 */
export function gradePath(rating: Rating): GradePath {
  const fixes = fixesFor(rating);
  const lifted = new Set(fixes.map((fix) => fix.lifts));
  const remaining = rating.caps.filter((cap) => !lifted.has(cap.id));
  const score =
    Math.round((rating.score + fixes.reduce((total, fix) => total + fix.points, 0)) * 10) / 10;
  const grade = capped(gradeForScore(score), remaining);
  const days = Number(metric(rating, 'stability', 'days') ?? 0);
  const waitDays = remaining.some((cap) => cap.id === 'short_price_history')
    ? Math.max(0, MIN_PRICE_HISTORY_DAYS - days)
    : 0;

  const rank = gradeRank(grade);
  if (rank === 0) {
    return { fixes, fixed: { score, grade }, next: null, waitDays };
  }
  const target = GRADES[rank - 1] ?? 'AAA';
  // Liquidity can lift the thin liquidity cap; no lever lifts the others.
  const ceiling = capped(
    'AAA',
    remaining.filter((cap) => cap.id !== 'thin_liquidity'),
  );
  if (gradeRank(target) < gradeRank(ceiling)) {
    return {
      fixes,
      fixed: { score, grade },
      next: { grade: target, reserveUsd: null, top10HolderPercent: null },
      waitDays,
    };
  }

  const isThin = remaining.some((cap) => cap.id === 'thin_liquidity');
  const threshold = GRADE_THRESHOLDS.find(([candidate]) => candidate === target)?.[1] ?? 100;
  const need = Math.max(0, threshold - score) + MARGIN;

  // Liquidity: log scale, $10k scores 0 and $10M scores 100.
  const liquidityNeeded = factorScore(rating, 'liquidity') + need / FACTOR_WEIGHTS.liquidity;
  const minimumReserve = isThin ? THIN_LIQUIDITY_USD : 0;
  const reserveUsd =
    liquidityNeeded > 100
      ? null
      : Math.max(minimumReserve, ceilTwoFigures(10 ** (4 + (3 * liquidityNeeded) / 100)));

  // Holders: 70% from the top-10 share (90% scores 0, 10% scores 100), 30% from the count.
  const top10 = metric(rating, 'holders', 'top10HolderPercent');
  let top10HolderPercent: number | null = null;
  if (!isThin && typeof top10 === 'number') {
    const concentrationNow = Math.min(100, Math.max(0, ((90 - top10) / 80) * 100));
    const countPart = factorScore(rating, 'holders') - 0.7 * concentrationNow;
    const concentrationNeeded =
      (factorScore(rating, 'holders') + need / FACTOR_WEIGHTS.holders - countPart) / 0.7;
    if (concentrationNeeded <= 100) {
      top10HolderPercent = Math.floor(90 - (concentrationNeeded * 80) / 100);
    }
  }

  return {
    fixes,
    fixed: { score, grade },
    next: { grade: target, reserveUsd, top10HolderPercent },
    waitDays,
  };
}
