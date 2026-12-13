import type { Grade } from '@notchx/grading';

type Tone = 'prime' | 'investment' | 'speculative' | 'distressed' | 'default';

const TONE_BY_GRADE: Readonly<Record<Grade, Tone>> = {
  AAA: 'prime',
  AA: 'prime',
  A: 'prime',
  BBB: 'investment',
  BB: 'speculative',
  B: 'speculative',
  CCC: 'distressed',
  CC: 'distressed',
  C: 'distressed',
  D: 'default',
};

/** Literal class names, so Tailwind generates them. */
const TONE_CLASSES: Readonly<Record<Tone, { badge: string; fill: string; text: string }>> = {
  prime: {
    badge: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30',
    fill: 'fill-emerald-400',
    text: 'text-emerald-300',
  },
  investment: {
    badge: 'bg-lime-400/10 text-lime-300 ring-lime-400/30',
    fill: 'fill-lime-400',
    text: 'text-lime-300',
  },
  speculative: {
    badge: 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
    fill: 'fill-amber-400',
    text: 'text-amber-300',
  },
  distressed: {
    badge: 'bg-orange-400/10 text-orange-300 ring-orange-400/30',
    fill: 'fill-orange-400',
    text: 'text-orange-300',
  },
  default: {
    badge: 'bg-red-400/10 text-red-300 ring-red-400/30',
    fill: 'fill-red-400',
    text: 'text-red-300',
  },
};

/** Hex colors for share images, which cannot use Tailwind classes. */
export const GRADE_HEX: Readonly<Record<Tone, string>> = {
  prime: '#34d399',
  investment: '#a3e635',
  speculative: '#fbbf24',
  distressed: '#fb923c',
  default: '#f87171',
};

export const GRADE_ORDER: readonly Grade[] = [
  'AAA',
  'AA',
  'A',
  'BBB',
  'BB',
  'B',
  'CCC',
  'CC',
  'C',
  'D',
];

export function gradeTone(grade: Grade): Tone {
  return TONE_BY_GRADE[grade];
}

export function gradeClasses(grade: Grade): { badge: string; fill: string; text: string } {
  return TONE_CLASSES[gradeTone(grade)];
}

export interface GradeSegment {
  readonly grade: Grade;
  readonly count: number;
  /** Start and width in percent of the whole bar. */
  readonly x: number;
  readonly width: number;
}

/** Grades present in `grades`, best first, laid end to end as one 0–100 bar. */
export function gradeSegments(grades: readonly Grade[]): GradeSegment[] {
  const segments: GradeSegment[] = [];
  let x = 0;
  for (const grade of GRADE_ORDER) {
    const count = grades.filter((item) => item === grade).length;
    if (count === 0) {
      continue;
    }
    const width = (count / grades.length) * 100;
    segments.push({ grade, count, x, width });
    x += width;
  }
  return segments;
}

/** BBB or better. */
/** A number that grows with safety, for sorting: AAA is highest, D is 1. */
export function gradeRank(grade: Grade): number {
  return GRADE_ORDER.length - GRADE_ORDER.indexOf(grade);
}

export function isInvestmentGrade(grade: Grade): boolean {
  return GRADE_ORDER.indexOf(grade) <= GRADE_ORDER.indexOf('BBB');
}

/** Positive when `to` is better than `from`. */
export function gradeChange(from: Grade, to: Grade): number {
  return GRADE_ORDER.indexOf(from) - GRADE_ORDER.indexOf(to);
}

export type RiskBand = 'investment' | 'speculative' | 'high-risk';

/** AAA–BBB, BB–B, or CCC–D, as on the track record. */
export function riskBand(grade: Grade): RiskBand {
  if (isInvestmentGrade(grade)) {
    return 'investment';
  }
  return gradeTone(grade) === 'speculative' ? 'speculative' : 'high-risk';
}
