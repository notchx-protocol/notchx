/** Rating scale, best to worst. BBB and above is "investment grade", as in credit ratings. */
export const GRADES = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'] as const;

export type Grade = (typeof GRADES)[number];

/** Lowest composite score (0–100) for each grade above D. */
export const GRADE_THRESHOLDS: readonly (readonly [Grade, number])[] = [
  ['AAA', 90],
  ['AA', 80],
  ['A', 70],
  ['BBB', 60],
  ['BB', 50],
  ['B', 40],
  ['CCC', 30],
  ['CC', 20],
  ['C', 10],
];

export function gradeForScore(score: number): Grade {
  return GRADE_THRESHOLDS.find(([, minimum]) => score >= minimum)?.[0] ?? 'D';
}

/** Position on the scale: 0 for AAA, 9 for D. */
export function gradeRank(grade: Grade): number {
  return GRADES.indexOf(grade);
}

/** The worse of two grades. */
export function worseGrade(a: Grade, b: Grade): Grade {
  return gradeRank(a) >= gradeRank(b) ? a : b;
}

export function isInvestmentGrade(grade: Grade): boolean {
  return gradeRank(grade) <= gradeRank('BBB');
}
