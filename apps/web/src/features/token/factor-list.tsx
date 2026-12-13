import { ScoreBar } from '@/components/score-bar';
import { humanize } from '@/lib/format';
import type { FactorResult } from '@notchx/grading';

import { FACTOR_LABELS, formatMetric, metricLabel } from './metrics.ts';

function scoreFill(score: number): string {
  if (score >= 70) {
    return 'fill-emerald-400';
  }
  return score >= 40 ? 'fill-amber-400' : 'fill-red-400';
}

export function FactorList({ factors }: { readonly factors: readonly FactorResult[] }) {
  return (
    <ul className="divide-y divide-white/[0.06]">
      {factors.map((factor) => (
        <li key={factor.id} className="grid gap-3 py-4 sm:grid-cols-[12rem_1fr]">
          <div>
            <p className="text-[15px]">{FACTOR_LABELS[factor.id] ?? factor.id}</p>
            <p className="text-xs text-white/50">Weight {Math.round(factor.weight * 100)}%</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <ScoreBar score={factor.score} fillClass={scoreFill(factor.score)} />
              <span className="w-10 text-right text-[13px] tabular-nums">
                {factor.score.toFixed(0)}
              </span>
            </div>
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-white/60">
              {Object.entries(factor.metrics).map(([key, value]) => (
                <div key={key} className="flex gap-1.5">
                  <dt className="text-white/45">{metricLabel(key)}</dt>
                  <dd className="text-white/85 tabular-nums">{formatMetric(key, value)}</dd>
                </div>
              ))}
            </dl>
            {factor.flags.length > 0 && (
              <p className="text-xs text-amber-300/90">
                {factor.flags.map((flag) => humanize(flag)).join(' · ')}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
