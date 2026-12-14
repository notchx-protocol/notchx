'use client';

import { createSolanaRpc } from '@solana/kit';
import { useEffect, useState } from 'react';

import {
  accountBytes,
  betAddress,
  decodeBet,
  decodeEntry,
  ENTRY_SEASON_OFFSET,
  ENTRY_SIZE,
  LEAGUE_PROGRAM,
} from '@notchx/programs';
import type { Bet, Entry } from '@notchx/programs';

import type { Address, Base58EncodedBytes } from '@solana/kit';

/** Who is in a season with their backing, and the wallet's own bet. */
export interface Book {
  /** Most backed first. */
  readonly entries: readonly Entry[];
  /** Undefined without a wallet or a bet. */
  readonly bet: Bet | undefined;
}

async function readBet(rpcUrl: string, season: Address, bettor: Address) {
  const account = await betAddress(season, bettor);
  const { value } = await createSolanaRpc(rpcUrl)
    .getAccountInfo(account, { encoding: 'base64' })
    .send();
  return value === null ? undefined : decodeBet(account, accountBytes(value.data[0]));
}

async function readBook(
  rpcUrl: string,
  season: Address,
  bettor: Address | undefined,
): Promise<Book | undefined> {
  const rpc = createSolanaRpc(rpcUrl);
  try {
    const [accounts, bet] = await Promise.all([
      rpc
        .getProgramAccounts(LEAGUE_PROGRAM, {
          encoding: 'base64',
          filters: [
            { dataSize: BigInt(ENTRY_SIZE) },
            {
              memcmp: {
                offset: BigInt(ENTRY_SEASON_OFFSET),
                bytes: season as string as Base58EncodedBytes,
                encoding: 'base58',
              },
            },
          ],
        })
        .send(),
      bettor === undefined ? undefined : readBet(rpcUrl, season, bettor),
    ]);
    const entries = accounts
      .flatMap(({ pubkey, account }) => decodeEntry(pubkey, accountBytes(account.data[0])) ?? [])
      .toSorted(
        (left, right) => Number(right.staked - left.staked) || left.joinedAt - right.joinedAt,
      );
    return { entries, bet };
  } catch {
    return undefined;
  }
}

/**
 * The season's book live from Solana, read again on every `tick` so the odds follow other
 * people's stakes; `refresh` reads at once. Undefined until the first read.
 */
export function useBook(
  rpcUrl: string,
  season: Address,
  bettor: Address | undefined,
  tick: number | null,
) {
  const [book, setBook] = useState<Book>();
  const [reads, setReads] = useState(0);
  useEffect(() => {
    let isCurrent = true;
    void readBook(rpcUrl, season, bettor).then((next) => {
      if (isCurrent && next !== undefined) {
        setBook(next);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [rpcUrl, season, bettor, reads, tick]);
  return {
    book,
    refresh: () => {
      setReads((count) => count + 1);
    },
  };
}
