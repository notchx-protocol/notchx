import { describe, expect, it } from 'vitest';

import { agentName } from './agent-name.ts';

const ALICE = '7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x';

describe('agentName', () => {
  it('names a wallet the same way every time', () => {
    expect(agentName(ALICE)).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/u);
    expect(agentName(ALICE)).toBe(agentName(ALICE));
  });

  it('spreads wallets across names', () => {
    const wallets = Array.from({ length: 200 }, (_, index) => `${ALICE.slice(0, 40)}${index}`);
    const names = wallets.map((wallet) => agentName(wallet));
    expect(names.every((name) => /^[A-Z][a-z]+ [A-Z][a-z]+$/u.test(name))).toBe(true);
    expect(new Set(names).size).toBeGreaterThan(190);
  });
});
