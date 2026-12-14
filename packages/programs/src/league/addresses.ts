import { getProgramDerivedAddress } from '@solana/kit';

import { addressBytes } from '../codec.ts';

import { LEAGUE_PROGRAM } from './constants.ts';

import type { Address, ReadonlyUint8Array } from '@solana/kit';

async function pda(...seeds: (string | ReadonlyUint8Array)[]): Promise<Address> {
  const [found] = await getProgramDerivedAddress({ programAddress: LEAGUE_PROGRAM, seeds });
  return found;
}

export const configAddress = (): Promise<Address> => pda('config');

export function seasonAddress(id: number): Promise<Address> {
  const seed = new Uint8Array(4);
  new DataView(seed.buffer).setUint32(0, id, true);
  return pda('season', seed);
}

export const entryAddress = (season: Address, player: Address): Promise<Address> =>
  pda('entry', addressBytes(season), addressBytes(player));

export const betAddress = (season: Address, bettor: Address): Promise<Address> =>
  pda('bet', addressBytes(season), addressBytes(bettor));
