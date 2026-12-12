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
    <ul className="divide-y divide-white/5">
      {factors.map((factor) => (
        <li key={factor.id} className="grid gap-3 py-4 sm:grid-cols-[12rem_1fr]">
          <div>
            <p className="font-medium">{FACTOR_LABELS[factor.id] ?? factor.id}</p>
            <p className="text-xs text-zinc-500">Weight {Math.round(factor.weight * 100)}%</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <ScoreBar score={factor.score} fillClass={scoreFill(factor.score)} />
              <span className="w-12 text-right font-mono text-sm">{factor.score.toFixed(0)}</span>
            </div>
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-400">
              {Object.entries(factor.metrics).map(([key, value]) => (
                <div key={key} className="flex gap-1.5">
                  <dt className="text-zinc-500">{metricLabel(key)}</dt>
                  <dd className="font-mono text-zinc-300">{formatMetric(key, value)}</dd>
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
