import { FACTOR_WEIGHTS, HIGH_CHURN_TURNOVER, MIN_PRICE_HISTORY_DAYS } from './factors.ts';
import { CAPS, CRASH_PERCENT, METHODOLOGY_VERSION, THIN_LIQUIDITY_USD } from './rate.ts';
import { GRADE_THRESHOLDS } from './scale.ts';

import type { FactorId } from './factors.ts';
import type { CapId } from './rate.ts';

const FACTOR_DESCRIPTIONS: Readonly<Record<FactorId, string>> = {
  liquidity:
    'USD liquidity pooled across the token’s pools against SOL, USDC or USDT. $10k scores 0, $10M scores 100 (log scale).',
  activity: `Buyers and sellers in the last 24h across pools. 50 scores 0, 50,000 scores 100 (log scale); halved when 24h volume exceeds ${HIGH_CHURN_TURNOVER}× liquidity.`,
  stability: `Daily volatility and maximum drawdown of the main pool’s last 30 daily closes, averaged. 25% volatility and a 90% drawdown score 0; 2% and 10% score 100. Fewer than ${MIN_PRICE_HISTORY_DAYS} closes score 0.`,
  holders:
    'Share held by the top 10 holders (70%: 90% scores 0, 10% scores 100) and holder count (30%: 100 scores 0, 100,000 scores 100).',
  controls:
    'Revoked mint and freeze authorities score 50 each; active or unknown score 0. A developer holding over 10%, or an unreported one, costs 25 points.',
  age: 'Age of the oldest pool. 1 day scores 0, 365 days scores 100 (log scale).',
};

const CAP_DESCRIPTIONS: Readonly<Record<CapId, string>> = {
  honeypot:
    'GeckoTerminal flags the token as a honeypot: holders may be unable to sell. It reports most Solana tokens as unknown; an SPL token blocks sells through its freeze authority, which is checked directly.',
  no_market: 'No pool trades the token against SOL, USDC or USDT.',
  freeze_authority_active:
    'An active freeze authority can freeze any holder’s tokens. An unreported one counts as active.',
  thin_liquidity: `Less than $${THIN_LIQUIDITY_USD.toLocaleString('en-US')} of pooled liquidity.`,
  price_crash: `The price fell ${String(CRASH_PERCENT)}% or more in 24 hours in the main pool: a collapse or a rug may be under way.`,
  mint_authority_active:
    'An active mint authority can create new supply at any time. An unreported one counts as active.',
  short_price_history: `Fewer than ${MIN_PRICE_HISTORY_DAYS} days of prices: stability cannot be measured.`,
};

/** The published methodology, generated from the code that applies it. */
export const methodology = {
  version: METHODOLOGY_VERSION,
  scale: [
    ...GRADE_THRESHOLDS.map(([grade, minScore]) => ({ grade, minScore })),
    { grade: 'D', minScore: 0 },
  ],
  investmentGradeFloor: 'BBB',
  factors: Object.entries(FACTOR_WEIGHTS).map(([id, weight]) => ({
    id,
    weight,
    description: FACTOR_DESCRIPTIONS[id as FactorId],
  })),
  caps: CAPS.map((cap) => ({ ...cap, description: CAP_DESCRIPTIONS[cap.id] })),
  scoring:
    'The score is the weighted sum of factor scores (0–100). The grade is the scale grade for the score, lowered to the strictest cap that applies.',
  pools:
    'Only pools that trade the token against SOL, USDC or USDT count, for every factor, cap, price and candle. A pool against any other token reports a reserve its issuer may control.',
  missingData: 'Missing data scores as worst case and is reported as a flag.',
} as const;
