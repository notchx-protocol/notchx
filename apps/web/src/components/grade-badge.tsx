import { gradeClasses } from '@/lib/grades';
import type { Grade } from '@notchx/grading';

const SIZES = {
  sm: 'min-w-10 rounded-md px-1.5 py-0.5 text-[11px]',
  lg: 'min-w-20 rounded-xl px-3 py-1 text-[2.375rem] leading-[2.75rem]',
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
      className={`inline-flex justify-center font-semibold tracking-wide ring-1 ring-inset ${SIZES[size]} ${gradeClasses(grade).badge}`}
    >
      {grade}
    </span>
  );
}
