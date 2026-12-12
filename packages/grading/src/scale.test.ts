import { describe, expect, it } from 'vitest';

import { gradeForScore, isInvestmentGrade, worseGrade } from './scale.ts';

describe('gradeForScore', () => {
  it.each([
    [100, 'AAA'],
    [90, 'AAA'],
    [89.9, 'AA'],
    [60, 'BBB'],
    [59.9, 'BB'],
    [10, 'C'],
    [9.9, 'D'],
    [0, 'D'],
  ])('maps %d to %s', (score, grade) => {
    expect(gradeForScore(score)).toBe(grade);
  });
});

describe('worseGrade', () => {
  it('returns the lower grade in either order', () => {
    expect(worseGrade('A', 'CCC')).toBe('CCC');
    expect(worseGrade('CCC', 'A')).toBe('CCC');
  });
});

describe('isInvestmentGrade', () => {
  it('draws the line at BBB', () => {
    expect(isInvestmentGrade('BBB')).toBe(true);
    expect(isInvestmentGrade('BB')).toBe(false);
  });
});
