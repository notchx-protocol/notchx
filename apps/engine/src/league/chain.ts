import { decodeAccounts, decodeEntry, decodeReceipt, decodeSeason } from '@notchx/programs';
import type { Entry, Receipt, Season } from '@notchx/programs';
import type { ChainAccountKind, Store } from '@notchx/store';

import type { Address } from '@solana/kit';

/** What the league needs from Solana: its accounts and every receipt. */
export interface LeagueChain {
  /** Whether the arena's config exists. */
  hasConfig(): boolean;
  seasons(): Season[];
  entries(season: Address): Entry[];
  receipts(): Receipt[];
  /** Unix milliseconds: the start of the last complete snapshot, so nothing older is missing. */
  completeFrom(): number;
}

/** Older than this, the chain index is stale: apps/chain snapshots every 5 minutes. */
const CHAIN_MAX_AGE_MS = 15 * 60_000;

/**
 * The league's view of Solana, from the program accounts apps/chain indexes with Carbon. Every
 * read fails while the index is stale, so the league never acts on an incomplete view.
 */
export function storedLeagueChain(store: Store, now: () => number = Date.now): LeagueChain {
  function completeFrom(): number {
    const syncedAt = store.chainSyncedAt();
    if (syncedAt === undefined || now() - syncedAt > CHAIN_MAX_AGE_MS) {
      throw new Error('The chain index is stale: is apps/chain running?');
    }
    return syncedAt;
  }
  function accounts<T>(
    kind: ChainAccountKind,
    decode: (address: Address, data: Uint8Array) => T | undefined,
  ): T[] {
    completeFrom();
    return decodeAccounts(store.chainAccounts(kind), decode);
  }
  return {
    hasConfig: () => accounts('config', (address) => address).length > 0,
    seasons: () => accounts('season', decodeSeason),
    entries: (season) => accounts('entry', decodeEntry).filter((entry) => entry.season === season),
    receipts: () => accounts('receipt', decodeReceipt),
    completeFrom,
  };
}

/**
 * Every token called since the earliest open season started: the calls a season may still
 * score. Empty without an open season.
 */
export function openCallMints(chain: Pick<LeagueChain, 'receipts' | 'seasons'>): string[] {
  const starts = chain
    .seasons()
    .filter((season) => season.status === 'open')
    .map((season) => season.startsAt);
  if (starts.length === 0) {
    return [];
  }
  const from = Math.min(...starts);
  return [
    ...new Set(
      chain
        .receipts()
        .filter((receipt) => receipt.postedAt >= from)
        .map((receipt) => receipt.mint),
    ),
  ];
}
