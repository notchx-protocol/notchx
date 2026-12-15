import 'server-only';

import { address, createSolanaRpc } from '@solana/kit';

import { env } from '@/env';
import { getBook } from '@/lib/api';
import { accountBytes, decodeSeason } from '@notchx/programs';
import type { Season } from '@notchx/programs';

import { seasonSplit } from './split.ts';

import type { Split } from './split.ts';
import type { BookEntry, LeagueSeason } from '@/lib/api';

/** A season with its book and, read from Solana, its bets and how it pays out. */
export interface SeasonRecord {
  readonly season: LeagueSeason;
  /** The winner, or the leader while the season is still being scored. */
  readonly leader: string | undefined;
  readonly entries: readonly BookEntry[];
  /** Every stake bet on the season and how many bets; undefined when Solana could not be read. */
  readonly staked: bigint | undefined;
  readonly bets: number | undefined;
  /** The payout, final once settled and projected on the leader until then. */
  readonly split: Split | undefined;
}

async function readSeasons(addresses: readonly string[]): Promise<(Season | undefined)[]> {
  try {
    const accounts = addresses.map((account) => address(account));
    const { value } = await createSolanaRpc(env.SOLANA_RPC_URL)
      .getMultipleAccounts(accounts, { encoding: 'base64' })
      .send();
    return value.map((account, index) => {
      const at = accounts[index];
      return account === null || at === undefined
        ? undefined
        : decodeSeason(at, accountBytes(account.data[0]));
    });
  } catch {
    // The figures from the API still show; the bet figures wait for the next read.
    return [];
  }
}

export async function loadSeasonRecords(seasons: readonly LeagueSeason[]): Promise<SeasonRecord[]> {
  const [accounts, books] = await Promise.all([
    readSeasons(seasons.map((season) => season.address)),
    Promise.all(seasons.map((season) => getBook(season.id))),
  ]);
  return seasons.map((season, index) => {
    const chain = accounts[index];
    const entries = books[index]?.entries ?? [];
    const leader = season.winner ?? season.standings.find((row) => row.rank === 1)?.player;
    const winnerStaked = BigInt(entries.find((entry) => entry.player === leader)?.staked ?? '0');
    return {
      season,
      leader,
      entries,
      staked: chain?.staked,
      bets: chain?.bets,
      split:
        chain === undefined || leader === undefined
          ? undefined
          : seasonSplit({
              pot: BigInt(season.entryFeeLamports) * BigInt(season.entrants),
              feeBps: season.feeBps,
              rakeBps: chain.rakeBps,
              backerShareBps: chain.backerShareBps,
              staked: chain.staked,
              winnerStaked,
            }),
    };
  });
}
