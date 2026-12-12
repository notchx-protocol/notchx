import { gradeChange } from '@/lib/grades';
import type { Grade } from '@notchx/grading';

export function RatingChange({ from, to }: { readonly from: Grade | null; readonly to: Grade }) {
  if (from === null) {
    return <span className="text-zinc-500">New</span>;
  }
  const change = gradeChange(from, to);
  if (change === 0) {
    return <span className="text-zinc-500">Unchanged</span>;
  }
  return change > 0 ? (
    <span className="text-emerald-300">▲ Upgrade from {from}</span>
  ) : (
    <span className="text-red-300">▼ Downgrade from {from}</span>
  );
}
