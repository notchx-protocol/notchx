import { describe, expect, it } from 'vitest';

import {
  gradeChange,
  gradeRank,
  gradeSegments,
  gradeTone,
  isInvestmentGrade,
  riskBand,
} from './grades.ts';

describe('grades', () => {
  it('maps grades to risk tones', () => {
    expect(['AAA', 'BBB', 'B', 'CCC', 'D'].map((grade) => gradeTone(grade as never))).toStrictEqual(
      ['prime', 'investment', 'speculative', 'distressed', 'default'],
    );
  });

  it('ranks safer grades higher', () => {
    expect(gradeRank('AAA')).toBeGreaterThan(gradeRank('BBB'));
    expect(gradeRank('D')).toBe(1);
  });

  it('lays grade counts end to end, best first', () => {
    expect(gradeSegments(['B', 'A', 'B', 'D'])).toStrictEqual([
      { grade: 'A', count: 1, x: 0, width: 25 },
      { grade: 'B', count: 2, x: 25, width: 50 },
      { grade: 'D', count: 1, x: 75, width: 25 },
    ]);
  });

  it('draws the investment-grade line at BBB', () => {
    expect([isInvestmentGrade('BBB'), isInvestmentGrade('BB')]).toStrictEqual([true, false]);
    expect(
      (['AAA', 'BBB', 'BB', 'B', 'CCC', 'D'] as const).map((grade) => riskBand(grade)),
    ).toStrictEqual([
      'investment',
      'investment',
      'speculative',
      'speculative',
      'high-risk',
      'high-risk',
    ]);
  });

  it('signs grade changes', () => {
    expect([gradeChange('B', 'A'), gradeChange('A', 'CCC'), gradeChange('C', 'C')]).toStrictEqual([
      3, -4, 0,
    ]);
  });
});
