import { GradeBadge } from '@/components/grade-badge';
import { GRADE_ORDER } from '@/lib/grades';
import type { Grade } from '@notchx/grading';
import type { GradeTransition } from '@notchx/store';

/** Rows: first grade. Columns: grade now, then tokens that left the universe. */
export function TransitionMatrix({
  transitions,
}: {
  readonly transitions: readonly GradeTransition[];
}) {
  const rows = GRADE_ORDER.filter((grade) => transitions.some(({ from }) => from === grade));
  const columns: (Grade | null)[] = GRADE_ORDER.filter((grade) =>
    transitions.some(({ to }) => to === grade),
  );
  if (transitions.some(({ to }) => to === null)) {
    columns.push(null);
  }
  const countOf = (from: Grade, to: Grade | null) =>
    transitions.find((item) => item.from === from && item.to === to)?.count ?? 0;

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full min-w-[36rem] text-center text-sm">
        <caption className="sr-only">
          Number of tokens by their first grade (rows) and their grade now (columns)
        </caption>
        <thead className="border-b border-white/10 text-xs text-zinc-400">
          <tr>
            <th scope="col" className="px-3 py-3 text-left font-medium">
              First grade ↓ · now →
            </th>
            {columns.map((grade) => (
              <th key={grade ?? 'left'} scope="col" className="px-3 py-3 font-medium">
                {grade === null ? 'Left the universe' : <GradeBadge grade={grade} />}
              </th>
            ))}
            <th scope="col" className="px-3 py-3 font-medium">
              Total
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((from) => (
            <tr key={from}>
              <th scope="row" className="px-3 py-2 text-left font-normal">
                <GradeBadge grade={from} />
              </th>
              {columns.map((to) => {
                const count = countOf(from, to);
                let tone = 'text-zinc-300';
                if (count === 0) {
                  tone = 'text-zinc-700';
                } else if (to === from) {
                  tone = 'bg-white/[0.04] text-white';
                }
                return (
                  <td key={to ?? 'left'} className={`px-3 py-2 font-mono ${tone}`}>
                    {count}
                  </td>
                );
              })}
              <td className="px-3 py-2 font-mono text-zinc-400">
                {columns.reduce((total, to) => total + countOf(from, to), 0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
