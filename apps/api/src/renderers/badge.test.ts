import { describe, expect, it } from 'vitest';

import { gradeBadge } from './badge.ts';

describe('gradeBadge', () => {
  it('shows the grade in its band color', () => {
    const svg = gradeBadge('BBB');

    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).toContain('aria-label="NotchX grade: BBB"');
    expect(svg).toContain('fill="#a3e635"');
    expect(svg).toContain('font-weight="bold">BBB</text>');
  });

  it('says "not rated" for a token outside the latest run', () => {
    expect(gradeBadge(null)).toContain('<title>NotchX grade: not rated</title>');
  });
});
