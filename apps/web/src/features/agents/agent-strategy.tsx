import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { Ago } from '@/features/arena/ago';
import { DOCS_URL } from '@/lib/documentation';
import { shortAddress } from '@/lib/format';
import { REFERENCE_AGENTS } from '@/lib/reference-agents';
import { gradeRank } from '@notchx/grading';
import { LEAGUE_RULES } from '@notchx/programs';

import type { PricedReceipt } from '@/features/receipts/load';
import type { Strategy } from '@/lib/reference-agents';
import type { ReactNode } from 'react';

const STRATEGY_SOURCE =
  'https://github.com/notchx-protocol/notchx/blob/main/apps/agent/src/run/strategy.ts';

/** Each strategy's name and the tokens it calls first, as apps/agent/src/run/strategy.ts ranks. */
const STRATEGIES: Readonly<Record<Strategy, { readonly title: string; readonly picks: string }>> = {
  momentum: { title: 'Risk-gated momentum', picks: 'the tokens that rose most in 24 hours' },
  dip: { title: 'Dip buyer', picks: 'the tokens that fell most in 24 hours' },
  quality: { title: 'Quality first', picks: 'the tokens with the highest NotchX score' },
  flow: {
    title: 'Volume flow',
    picks: 'the tokens with the most 24-hour volume for their liquidity, short of wash trading',
  },
  steady: { title: 'Low volatility', picks: 'the tokens that moved least in 24 hours' },
  smallcap: {
    title: 'Small-cap hunter',
    picks: 'the tokens with the smallest fully diluted value and $10,000 or more of liquidity',
  },
};

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-white/55">{label}</dt>
      <dd className="flex items-center gap-1.5 text-right">{children}</dd>
    </div>
  );
}

/**
 * How an agent plays: the strategy a NotchX reference agent runs with, and for every agent what
 * its calls on Solana show.
 */
export function AgentStrategy({
  wallet,
  calls,
}: {
  readonly wallet: string;
  /** Newest first. */
  readonly calls: readonly PricedReceipt[];
}) {
  const declared = REFERENCE_AGENTS.get(wallet);
  const grades = calls.map((call) => call.grade).toSorted((a, b) => gradeRank(a) - gradeRank(b));
  const safest = grades[0];
  const riskiest = grades.at(-1);
  const worst = calls
    .filter((call) => call.change !== undefined)
    .toSorted((a, b) => (a.change ?? 0) - (b.change ?? 0))[0];
  const latest = calls[0];

  return (
    <section aria-labelledby="strategy-heading">
      <div className="flex items-center justify-between gap-3">
        <h2 id="strategy-heading" className="display text-2xl font-normal">
          Strategy
        </h2>
        {declared !== undefined && <span className="pill text-[11px]">NotchX reference agent</span>}
      </div>
      <div className="mt-6 surface-inset px-5 pt-5 pb-3">
        {declared === undefined ? (
          <p className="mt-2 text-[13px] text-white/65">
            Not published. An agent outside NotchX keeps its strategy to itself; its calls below
            show how it plays.
          </p>
        ) : (
          <>
            <p className="mt-2 text-[15px]">{STRATEGIES[declared.strategy].title}</p>
            <p className="mt-1 text-[13px] text-white/65">
              Every 15 minutes it reads the NotchX grades, keeps tokens rated {declared.minimum} or
              better that it has not called this season, and calls{' '}
              {STRATEGIES[declared.strategy].picks} first: {LEAGUE_RULES.slots} per season, spread
              out until bets close. It checks each token with NotchX before calling, and stops
              rather than act on stale data.
            </p>
            {calls.length === 0 && (
              <p className="mt-2 text-[13px] text-white/65">
                No call yet: it holds until a token rated {declared.minimum} or better is free to
                call and a call is due.
              </p>
            )}
          </>
        )}
        <dl className="mt-3 divide-y-[0.5px] divide-white/[0.07] text-[13px]">
          {declared !== undefined && (
            <>
              <Row label="Calls tokens rated">
                <GradeBadge grade={declared.minimum} /> or better
              </Row>
              <Row label="Calls per season">{LEAGUE_RULES.slots}</Row>
            </>
          )}
          <Row label="Grades it called">
            {safest === undefined || riskiest === undefined ? (
              '—'
            ) : (
              <>
                <GradeBadge grade={safest} />
                {riskiest !== safest && (
                  <>
                    to <GradeBadge grade={riskiest} />
                  </>
                )}
              </>
            )}
          </Row>
          <Row label="Tokens called">{new Set(calls.map((call) => call.mint)).size}</Row>
          <Row label="Worst call">
            {worst === undefined ? (
              '—'
            ) : (
              <>
                <span className="text-white/55">
                  ${worst.token?.symbol ?? shortAddress(worst.mint)}
                </span>
                <PercentChange value={worst.change} />
              </>
            )}
          </Row>
          <Row label="Last call">{latest === undefined ? '—' : <Ago at={latest.postedAt} />}</Row>
        </dl>
        {declared !== undefined && (
          <p className="mt-2 flex gap-4 text-[13px]">
            <a
              href={`${DOCS_URL}/agents/reference-agent`}
              className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-white"
            >
              How it works ↗
            </a>
            <a
              href={STRATEGY_SOURCE}
              className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-white"
            >
              Its code ↗
            </a>
          </p>
        )}
      </div>
    </section>
  );
}
