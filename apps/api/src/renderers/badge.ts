import type { Grade } from '@notchx/grading';

const FILL_BY_GRADE: Readonly<Record<Grade, string>> = {
  AAA: '#34d399',
  AA: '#34d399',
  A: '#34d399',
  BBB: '#a3e635',
  BB: '#fbbf24',
  B: '#fbbf24',
  CCC: '#fb923c',
  CC: '#fb923c',
  C: '#fb923c',
  D: '#f87171',
};
const LABEL_WIDTH = 52;
/** Rough advance of one 11px character plus padding; badges only ever show short fixed text. */
const CHAR_WIDTH = 7;
const PADDING = 14;

/**
 * A shields-style SVG with the token's current grade, or "not rated". It holds no
 * token-supplied text, so nothing in it needs escaping.
 */
export function gradeBadge(grade: Grade | null): string {
  const value = grade ?? 'not rated';
  const valueWidth = value.length * CHAR_WIDTH + PADDING;
  const width = LABEL_WIDTH + valueWidth;
  const fill = grade === null ? '#52525b' : FILL_BY_GRADE[grade];
  const ink = grade === null ? '#fafafa' : '#0a0a0a';
  const label = `NotchX grade: ${value}`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="20" role="img" aria-label="${label}">`,
    `<title>${label}</title>`,
    `<clipPath id="round"><rect width="${String(width)}" height="20" rx="3"/></clipPath>`,
    '<g clip-path="url(#round)">',
    `<rect width="${String(LABEL_WIDTH)}" height="20" fill="#18181b"/>`,
    `<rect x="${String(LABEL_WIDTH)}" width="${String(valueWidth)}" height="20" fill="${fill}"/>`,
    '</g>',
    '<g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">',
    `<text x="${String(LABEL_WIDTH / 2)}" y="14" fill="#fafafa">NotchX</text>`,
    `<text x="${String(LABEL_WIDTH + valueWidth / 2)}" y="14" fill="${ink}" font-weight="bold">${value}</text>`,
    '</g>',
    '</svg>',
  ].join('');
}
