'use client';

import { createSolanaRpc } from '@solana/kit';
import { useEffect, useState } from 'react';

import { accountBytes, betAddress, decodeBet } from '@notchx/programs';
import type { Bet, Entry } from '@notchx/programs';

import type { Address } from '@solana/kit';

/** An agent in the book, with the lamports NotchX's own wallets bet on it. */
export type BookEntry = Entry & { readonly notchxStaked: bigint };

/** Who is in a season with their backing, and the wallet's own bet. */
export interface Book {
  /** Most backed first. */
  readonly entries: readonly BookEntry[];
  /** Undefined without a wallet or a bet. */
  readonly bet: Bet | undefined;
  /** The wallet's lamports; undefined without a wallet. */
  readonly balance: bigint | undefined;
}

async function readBet(rpcUrl: string, season: Address, bettor: Address) {
  const account = await betAddress(season, bettor);
  const { value } = await createSolanaRpc(rpcUrl)
    .getAccountInfo(account, { encoding: 'base64' })
    .send();
  return value === null ? undefined : decodeBet(account, accountBytes(value.data[0]));
}

async function readBalance(rpcUrl: string, owner: Address): Promise<bigint> {
  const { value } = await createSolanaRpc(rpcUrl).getBalance(owner).send();
  return value;
}

interface BookResponse {
  readonly entries: readonly (Omit<Entry, 'staked' | 'weight'> & {
    readonly staked: string;
    readonly weight: string;
    /** Absent from an API older than this page. */
    readonly notchxStaked?: string;
  })[];
}

/** The entries from apps/api, which apps/chain keeps current; the bet straight from Solana. */
async function readBook(
  bookUrl: string,
  rpcUrl: string,
  season: Address,
  bettor: Address | undefined,
): Promise<Book | undefined> {
  try {
    const [response, bet, balance] = await Promise.all([
      fetch(bookUrl),
      bettor === undefined ? undefined : readBet(rpcUrl, season, bettor),
      bettor === undefined ? undefined : readBalance(rpcUrl, bettor),
    ]);
    if (!response.ok) {
      return undefined;
    }
    const body = (await response.json()) as BookResponse;
    const entries = body.entries.map((entry) => ({
      ...entry,
      staked: BigInt(entry.staked),
      weight: BigInt(entry.weight),
      notchxStaked: BigInt(entry.notchxStaked ?? '0'),
    }));
    return { entries, bet, balance };
  } catch {
    return undefined;
  }
}

/**
 * The season's book, read again on every `tick` so the odds follow other people's stakes;
 * `refresh` reads at once. Undefined until the first read, or if it failed; `isLoading` tells
 * which.
 */
export function useBook(
  bookUrl: string,
  rpcUrl: string,
  season: Address,
  bettor: Address | undefined,
  tick: number | null,
) {
  // Kept with the wallet it was read for, so another wallet's balance and bet never show.
  const [read, setRead] = useState<{ bettor: Address | undefined; book: Book | undefined }>();
  const [reads, setReads] = useState(0);
  useEffect(() => {
    let isCurrent = true;
    void readBook(bookUrl, rpcUrl, season, bettor).then((next) => {
      if (isCurrent) {
        // A failed read keeps the last book, and ends the loading of the first.
        setRead((last) =>
          next === undefined && last !== undefined && last.bettor === bettor
            ? last
            : { bettor, book: next },
        );
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [bookUrl, rpcUrl, season, bettor, reads, tick]);
  // Without a wallet the bettor is undefined too: an unread book must not match it.
  const isRead = read !== undefined && read.bettor === bettor;
  return {
    book: isRead ? read.book : undefined,
    isLoading: !isRead,
    refresh: () => {
      setReads((count) => count + 1);
    },
  };
}
