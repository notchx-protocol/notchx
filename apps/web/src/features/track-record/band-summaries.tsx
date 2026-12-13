import { formatShare } from '@/lib/format';
import type { BandSummary, TrackedToken } from '@notchx/store';

import { PercentChange } from './percent-change.tsx';

interface BandSummariesProperties {
  readonly bands: readonly BandSummary[];
  readonly tokens: readonly TrackedToken[];
  readonly horizonHours: number;
  readonly minSample: number;
  readonly severeLossPercent: number;
}

export function BandSummaries({
  bands,
  tokens,
  horizonHours,
  minSample,
  severeLossPercent,
}: BandSummariesProperties) {
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {bands.map((band) => {
        const left = tokens.filter(
          (token) => token.currentGrade === null && band.grades.includes(token.initial.grade),
        ).length;
        return (
          <li key={band.id} className="flex flex-col gap-4 rounded-2xl border border-white/10 p-5">
            <h3 className="font-semibold">
              {band.label}{' '}
              <span className="font-mono text-sm font-normal text-zinc-500">
                {band.grades[0]}–{band.grades.at(-1)}
              </span>
            </h3>
            {band.medianReturnPercent === null ? (
              <p className="text-sm text-zinc-400">
                Not enough history yet: {band.measured} of {band.tokens} tokens have {horizonHours}{' '}
                hours of prices. Figures appear at {minSample}.
              </p>
            ) : (
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-zinc-500">Median return</dt>
                  <dd className="mt-1 text-lg">
                    <PercentChange value={band.medianReturnPercent} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Median worst fall</dt>
                  <dd className="mt-1 text-lg">
                    <PercentChange value={band.medianMaxDrawdownPercent} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">
                    Fell {Math.abs(severeLossPercent)}% or more
                  </dt>
                  <dd className="mt-1 font-mono text-lg">{formatShare(band.severeLossShare)}</dd>
                </div>
              </dl>
            )}
            <p className="mt-auto text-xs text-zinc-500">
              {band.measured} measured · {band.tokens} graded · {left} left the universe
            </p>
          </li>
        );
      })}
    </ul>
  );
}
