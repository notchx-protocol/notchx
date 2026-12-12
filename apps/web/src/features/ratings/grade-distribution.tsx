import { gradeClasses, gradeSegments } from '@/lib/grades';
import type { Grade } from '@notchx/grading';

/** Share of tokens per grade, as one stacked bar. */
export function GradeDistribution({ grades }: { readonly grades: readonly Grade[] }) {
  const segments = gradeSegments(grades);

  return (
    <figure className="space-y-3">
      <svg
        viewBox="0 0 100 3"
        preserveAspectRatio="none"
        className="h-3 w-full overflow-hidden rounded-full"
        aria-hidden="true"
      >
        {segments.map((segment) => (
          <rect
            key={segment.grade}
            x={segment.x}
            width={segment.width}
            height="3"
            className={gradeClasses(segment.grade).fill}
          />
        ))}
      </svg>
      <figcaption>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
          {segments.map((segment) => (
            <li key={segment.grade}>
              <span className={`font-mono font-semibold ${gradeClasses(segment.grade).text}`}>
                {segment.grade}
              </span>{' '}
              {segment.count}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
