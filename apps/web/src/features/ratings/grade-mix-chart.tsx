import { formatDateTime } from '@/lib/format';
import { gradeClasses } from '@/lib/grades';
import type { GradeMix } from '@notchx/store';

import { gradeMixBars } from './grade-mix.ts';

/** Share of tokens in each grade, one column per run. Hidden below two runs. */
export function GradeMixChart({ runs }: { readonly runs: readonly GradeMix[] }) {
  const first = runs[0];
  const last = runs.at(-1);
  if (first === undefined || last === undefined || runs.length < 2) {
    return null;
  }

  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${String(runs.length)} 100`}
        preserveAspectRatio="none"
        className="h-16 w-full overflow-hidden rounded-md"
        role="img"
        aria-label={`Share of tokens in each grade over the last ${String(runs.length)} runs, from ${formatDateTime(first.asOf)} to ${formatDateTime(last.asOf)}. Best grades on top.`}
      >
        {gradeMixBars(runs).map((bar) => (
          <rect
            key={`${String(bar.runId)}-${bar.grade}`}
            x={bar.x + 0.1}
            width={0.8}
            y={bar.y}
            height={bar.height}
            className={gradeClasses(bar.grade).fill}
          />
        ))}
      </svg>
      <figcaption className="flex justify-between gap-4 text-[11px] text-white/45">
        <span>
          Run {first.runId} · {formatDateTime(first.asOf)}
        </span>
        <span>
          Run {last.runId} · {formatDateTime(last.asOf)}
        </span>
      </figcaption>
    </figure>
  );
}
