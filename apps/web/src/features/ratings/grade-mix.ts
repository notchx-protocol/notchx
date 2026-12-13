import { GRADE_ORDER } from '@/lib/grades';
import type { Grade } from '@notchx/grading';
import type { GradeMix } from '@notchx/store';

export interface MixBar {
  readonly runId: number;
  readonly x: number;
  readonly grade: Grade;
  /** Top and height as shares of the run's tokens, 0–100, best grades on top. */
  readonly y: number;
  readonly height: number;
}

/** One column per run, stacked by grade share so runs of different sizes compare. */
export function gradeMixBars(runs: readonly GradeMix[]): MixBar[] {
  return runs.flatMap((run, index) => {
    const present = GRADE_ORDER.filter((grade) => (run.counts[grade] ?? 0) > 0);
    const total = present.reduce((sum, grade) => sum + (run.counts[grade] ?? 0), 0);
    let y = 0;
    return present.map((grade) => {
      const height = ((run.counts[grade] ?? 0) / total) * 100;
      const bar = { runId: run.runId, x: index, grade, y, height };
      y += height;
      return bar;
    });
  });
}
