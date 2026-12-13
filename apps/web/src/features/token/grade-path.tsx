import { GradeBadge } from '@/components/grade-badge';
import { gradePath } from '@notchx/grading';
import type { FixId, Rating } from '@notchx/grading';

import { formatMetric } from './metrics.ts';

import type { ReactNode } from 'react';

const FIXES: Readonly<Record<FixId, { label: string; note: string }>> = {
  enable_sells: {
    label: 'Let holders sell',
    note: 'The token is flagged as a honeypot. Nothing else counts until sells work.',
  },
  revoke_freeze_authority: {
    label: 'Revoke the freeze authority',
    note: 'Nobody can then freeze holders’ tokens.',
  },
  revoke_mint_authority: {
    label: 'Revoke the mint authority',
    note: 'The supply can then never grow.',
  },
  reduce_developer_holding: {
    label: 'Bring developer holdings to 10% or less',
    note: 'Above 10% of supply, the token controls factor loses 25 points.',
  },
};

function Step({
  label,
  note,
  effect,
}: {
  readonly label: ReactNode;
  readonly note: ReactNode;
  readonly effect: ReactNode;
}) {
  return (
    <li className="flex items-start justify-between gap-6 py-4">
      <div className="min-w-0">
        <p className="text-[15px]">{label}</p>
        <p className="mt-0.5 text-xs text-white/50">{note}</p>
      </div>
      <p className="shrink-0 text-right text-[13px] text-white/80 tabular-nums">{effect}</p>
    </li>
  );
}

function metricOf(rating: Rating, factorId: string, key: string) {
  return rating.factors.find((factor) => factor.id === factorId)?.metrics[key] ?? null;
}

/** What would raise the grade, from the methodology: fixes first, then the next notch. */
export function GradePath({ rating }: { readonly rating: Rating }) {
  const path = gradePath(rating);
  const capGrade = new Map(rating.caps.map((cap) => [cap.id, cap.maxGrade]));
  const { next } = path;
  const levers: ReactNode[] = [];
  if (next !== null && next.reserveUsd !== null) {
    levers.push(
      <Step
        key="liquidity"
        label={`Total pooled liquidity to ${formatMetric('reserveUsd', next.reserveUsd)}`}
        note={`Now ${formatMetric('reserveUsd', metricOf(rating, 'liquidity', 'reserveUsd'))}, across all pools.`}
        effect={<GradeBadge grade={next.grade} />}
      />,
    );
  }
  if (next !== null && next.top10HolderPercent !== null) {
    levers.push(
      <Step
        key="holders"
        label={`Top-10 holders’ share down to ${formatMetric('top10HolderPercent', next.top10HolderPercent)}`}
        note={`Now ${formatMetric('top10HolderPercent', metricOf(rating, 'holders', 'top10HolderPercent'))}.`}
        effect={<GradeBadge grade={next.grade} />}
      />,
    );
  }

  return (
    <div className="mt-6 space-y-3">
      {path.fixes.length > 0 && (
        <div className="surface-inset px-5">
          <h3 className="pt-5 text-[13px] text-white/65">Fixes in the team’s control</h3>
          <ul className="divide-y divide-white/[0.06]">
            {path.fixes.map((fix) => (
              <Step
                key={fix.id}
                label={FIXES[fix.id].label}
                note={FIXES[fix.id].note}
                effect={
                  <>
                    +{fix.points.toFixed(1)} points
                    {fix.lifts !== null && (
                      <span className="block text-xs text-white/50">
                        lifts the {capGrade.get(fix.lifts)} cap
                      </span>
                    )}
                  </>
                }
              />
            ))}
            <Step
              label="After these fixes"
              note={`Score ${path.fixed.score.toFixed(1)} of 100.`}
              effect={<GradeBadge grade={path.fixed.grade} />}
            />
          </ul>
        </div>
      )}

      <div className="surface-inset px-5">
        {next === null ? (
          <p className="py-5 text-[13px] text-white/80">AAA is the top of the scale.</p>
        ) : (
          <>
            <h3 className="flex items-center gap-2 pt-5 text-[13px] text-white/65">
              {path.fixes.length > 0 ? 'Then, to reach' : 'To reach'}
              <GradeBadge grade={next.grade} />
              {levers.length > 1 ? 'any one of' : ''}
            </h3>
            {levers.length > 0 ? (
              <ul className="divide-y divide-white/[0.06]">{levers}</ul>
            ) : (
              <p className="py-4 text-[13px] text-white/80">
                {path.waitDays > 0
                  ? `Time: the short price history cap lifts after ${String(path.waitDays)} more days of daily prices.`
                  : 'No single lever gets there; several factors have to improve together.'}
              </p>
            )}
          </>
        )}
      </div>

      <p className="text-[11px] text-white/45">
        Worked out from methodology {rating.methodology} with this run’s data. Price stability,
        trading activity and market age are left out: a team cannot set them. The next hourly run
        picks up any change and commits the new grade on Solana.
      </p>
    </div>
  );
}
