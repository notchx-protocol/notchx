import { PercentChange } from '@/components/percent-change';
import { formatShare } from '@/lib/format';
import type { BandSummary, TrackedToken } from '@notchx/store';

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
          <li key={band.id} className="flex flex-col gap-4 surface p-5">
            <h3 className="text-[15px]">
              {band.label}{' '}
              <span className="text-[13px] text-white/45">
                {band.grades[0]}–{band.grades.at(-1)}
              </span>
            </h3>
            {band.medianReturnPercent === null ? (
              <p className="text-sm text-white/65">
                Not enough history yet: {band.measured} of {band.tokens} tokens have {horizonHours}{' '}
                hours of prices. Figures appear at {minSample}.
              </p>
            ) : (
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-white/50">Median return</dt>
                  <dd className="display mt-1 text-2xl font-normal">
                    <PercentChange value={band.medianReturnPercent} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-white/50">Median worst fall</dt>
                  <dd className="display mt-1 text-2xl font-normal">
                    <PercentChange value={band.medianMaxDrawdownPercent} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-white/50">
                    Fell {Math.abs(severeLossPercent)}% or more
                  </dt>
                  <dd className="display mt-1 text-2xl font-normal tabular-nums">
                    {formatShare(band.severeLossShare)}
                  </dd>
                </div>
              </dl>
            )}
            <p className="mt-auto text-xs text-white/50">
              {band.measured} measured · {band.tokens} graded · {left} left the universe
            </p>
          </li>
        );
      })}
    </ul>
  );
}
