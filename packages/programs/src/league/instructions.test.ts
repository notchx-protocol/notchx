import { address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { LEAGUE_ADMIN, LEAGUE_TREASURY } from './constants.ts';
import { leagueErrorMessage } from './errors.ts';
import {
  cancelInstruction,
  createSeasonInstruction,
  joinInstruction,
  placeBetInstruction,
  settleInstruction,
} from './instructions.ts';

const SEASON = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const PLAYER = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const HASH = 'ab'.repeat(32);
const SOL = 1_000_000_000n;
const STARTS = 1_800_000_000;
const ENDS = STARTS + 86_400;

describe('league instructions', () => {
  it('encodes instructions as the IDL does', () => {
    const create = createSeasonInstruction({
      config: SEASON,
      season: SEASON,
      id: 7,
      entryFee: 50_000_000n,
      startsAt: STARTS,
      endsAt: ENDS,
      feeBps: 1000,
    });
    expect(create.data).toHaveLength(8 + 4 + 8 + 8 + 8 + 2);
    expect(create.data?.subarray(0, 8)).toStrictEqual(
      Uint8Array.of(38, 108, 29, 127, 60, 126, 101, 3),
    );
    expect(create.accounts?.[0]?.address).toBe(LEAGUE_ADMIN);

    const join = joinInstruction({ player: PLAYER, season: SEASON, entry: SEASON });
    expect(join.data).toStrictEqual(Uint8Array.of(206, 55, 2, 106, 113, 220, 17, 163));

    const settle = settleInstruction({
      config: SEASON,
      season: SEASON,
      entry: SEASON,
      winner: PLAYER,
      resultSha256: HASH,
    });
    expect(settle.accounts?.[2]?.address).toBe(LEAGUE_TREASURY);
    expect(settle.data?.subarray(8)).toStrictEqual(new Uint8Array(32).fill(0xab));
    expect(() =>
      cancelInstruction({ config: SEASON, season: SEASON, resultSha256: 'AB'.repeat(32) }),
    ).toThrow();

    const place = placeBetInstruction({
      bettor: PLAYER,
      season: SEASON,
      entry: SEASON,
      bet: SEASON,
      stake: SOL / 10n,
    });
    expect(place.data?.subarray(8)).toStrictEqual(Uint8Array.of(0, 225, 245, 5, 0, 0, 0, 0));
  });

  it('explains the errors a player can hit', () => {
    expect(leagueErrorMessage({ InstructionError: [0, { Custom: 6002 }] })).toBe(
      'Entries closed at the season’s halfway point.',
    );
    expect(leagueErrorMessage({ InstructionError: [0, { Custom: 6007 }] })).toBe(
      'A stake must be between 0.01 and 1 SOL.',
    );
    expect(leagueErrorMessage(new Error('custom program error: 0x0'))).toBe(
      'This wallet already did that in this season.',
    );
    expect(leagueErrorMessage(new Error('boom'))).toBeUndefined();
  });
});
