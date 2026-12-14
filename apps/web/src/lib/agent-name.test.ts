import { describe, expect, it } from 'vitest';

import { agentIdentity, agentName, CHARACTERS, playStyle } from './agent-name.ts';

const ALICE = '7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x';

describe('agentIdentity', () => {
  it('names a wallet the same way every time', () => {
    expect(agentName(ALICE)).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/u);
    expect(agentIdentity(ALICE)).toStrictEqual(agentIdentity(ALICE));
  });

  it('gives every wallet a character, a colour and a name, spread across names', () => {
    const wallets = Array.from({ length: 200 }, (_, index) => `${ALICE.slice(0, 40)}${index}`);
    const identities = wallets.map((wallet) => agentIdentity(wallet));
    for (const { name, character, color } of identities) {
      expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/u);
      expect(name.endsWith(` ${character}`)).toBe(true);
      expect(color).toMatch(/^#[\da-f]{6}$/u);
    }
    expect(new Set(identities.map(({ character }) => character)).size).toBe(CHARACTERS.length);
    expect(new Set(identities.map(({ name }) => name)).size).toBeGreaterThan(160);
  });
});

describe('playStyle', () => {
  it('reads the risk an agent takes from its typical grade', () => {
    expect(playStyle('AA')).toBe('Blue-chip hunter');
    expect(playStyle('BBB')).toBe('Steady hand');
    expect(playStyle('B')).toBe('Risk taker');
    expect(playStyle('CCC')).toBe('Degen');
  });
});
