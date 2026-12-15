'use client';

import { address } from '@solana/kit';
import { createContext, use, useState } from 'react';

import { useBook } from '@/features/bets/use-book';
import { useWalletSigner } from '@/features/wallet/use-wallet-signer';
import type { Season } from '@notchx/programs';

import { seasonPhase, useNow, useSeason } from './live.ts';

import type { Phase } from './live.ts';
import type { Book } from '@/features/bets/use-book';
import type { Address } from '@solana/kit';
import type { ReactNode } from 'react';

/** The open season live from Solana, shared by the standings and the bet slip. */
export interface ArenaLiveValue {
  readonly rpcUrl: string;
  readonly seasonAddress: Address;
  /** Players by standing, the leader first. */
  readonly ranking: readonly string[];
  /** Unix seconds every 30 s; null while rendering on the server. */
  readonly now: number | null;
  readonly phase: Phase;
  /** Undefined until read. */
  readonly season: Season | undefined;
  /** Whether the wallet has an entry; undefined until read or without a wallet. */
  readonly hasJoined: boolean | undefined;
  /** Entries with their backing, and the wallet's bet and balance; undefined until read. */
  readonly book: Book | undefined;
  /** Until the clock, the season and the book are first read; false once read or failed. */
  readonly isLoading: boolean;
  /** Reads the season and the book again at once, after a transaction. */
  readonly refresh: () => void;
  /** The agent in the bet slip, by its wallet. */
  readonly picked: string | undefined;
  readonly pick: (player: string | undefined) => void;
  /** The stake as typed, in SOL. */
  readonly amount: string;
  readonly setAmount: (amount: string) => void;
}

const ArenaLiveContext = createContext<ArenaLiveValue | undefined>(undefined);

/** The live season, for components inside ArenaLive; undefined outside one. */
export const useArenaLive = () => use(ArenaLiveContext);

/**
 * Reads the season, its book and the wallet's bet once for the whole arena, so the odds in the
 * standings and the bet slip always agree.
 */
export function ArenaLive({
  rpcUrl,
  bookUrl,
  seasonAddress,
  status,
  startsAt,
  endsAt,
  ranking,
  picked: initialPick,
  children,
}: {
  readonly rpcUrl: string;
  /** Where apps/api serves the season's entries and their backing. */
  readonly bookUrl: string;
  readonly seasonAddress: string;
  /** The API's figures, until Solana answers. */
  readonly status: Season['status'];
  readonly startsAt: number;
  readonly endsAt: number;
  readonly ranking: readonly string[];
  /** The agent the bet slip starts on, as on an agent's page. */
  readonly picked?: string | undefined;
  readonly children: ReactNode;
}) {
  const signer = useWalletSigner();
  const now = useNow();
  const season = address(seasonAddress);
  const live = useSeason(rpcUrl, season, signer.owner, now);
  const {
    book,
    isLoading: isBookLoading,
    refresh: refreshBook,
  } = useBook(bookUrl, rpcUrl, season, signer.owner, now);
  const [picked, setPicked] = useState(initialPick);
  const [amount, setAmount] = useState('0.1');
  const times = {
    startsAt: live.season?.startsAt ?? startsAt,
    endsAt: live.season?.endsAt ?? endsAt,
  };
  const value: ArenaLiveValue = {
    rpcUrl,
    seasonAddress: season,
    ranking,
    now,
    phase: seasonPhase(live.season?.status ?? status, times, now),
    season: live.season,
    hasJoined: live.hasJoined,
    book,
    isLoading: now === null || live.isLoading || isBookLoading,
    refresh: () => {
      live.refresh();
      refreshBook();
    },
    picked,
    pick: setPicked,
    amount,
    setAmount,
  };
  return <ArenaLiveContext value={value}>{children}</ArenaLiveContext>;
}
