import { gradeClasses } from '@/lib/grades';
import type { Grade } from '@notchx/grading';

const SIZES = {
  sm: 'min-w-11 px-2 py-0.5 text-xs',
  lg: 'min-w-24 px-4 py-2 text-4xl',
} as const;

export function GradeBadge({
  grade,
  size = 'sm',
}: {
  readonly grade: Grade;
  readonly size?: keyof typeof SIZES;
}) {
  return (
    <span
      className={`inline-flex justify-center rounded-md font-mono font-semibold ring-1 ring-inset ${SIZES[size]} ${gradeClasses(grade).badge}`}
    >
      {grade}
    </span>
  );
}
