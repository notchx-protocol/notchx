import 'server-only';

import { createSolanaRpc } from '@solana/kit';

import { env } from '@/env';
import { getToken } from '@/lib/api';
import { accountBytes, decodeReceipt, RECEIPT_PROGRAM, RECEIPT_SIZE } from '@notchx/programs';
import type { Receipt } from '@notchx/programs';
import type { RatedToken } from '@notchx/store';

import { changeSince } from './track-record.ts';

/** How long one read of every receipt serves all pages: bursts of views share one RPC call. */
const FRESH_MS = 5000;
/** The latest read. `at` is when it finished, and Infinity while it runs, so reads never overlap. */
const cache: { latest?: { at: number; receipts: Promise<Receipt[] | undefined> } } = {};

async function readAll(): Promise<Receipt[] | undefined> {
  try {
    const accounts = await createSolanaRpc(env.SOLANA_RPC_URL)
      .getProgramAccounts(RECEIPT_PROGRAM, {
        encoding: 'base64',
        filters: [{ dataSize: BigInt(RECEIPT_SIZE) }],
      })
      .send();
    return accounts
      .flatMap(({ pubkey, account }) => decodeReceipt(pubkey, accountBytes(account.data[0])) ?? [])
      .toSorted((left, right) => right.postedAt - left.postedAt);
  } catch {
    return undefined;
  }
}

/**
 * Receipts straight from Solana, newest first: one token's, one wallet's, or all of them.
 * Undefined if the RPC fails, so a page can still render without them. However many pages
 * are viewed, the server reads Solana at most once every few seconds.
 */
// ponytail: every receipt in one read, filtered in memory; use memcmp filters per mint or
// caller once receipts number in the tens of thousands.
export async function loadReceipts(
  filter?: { readonly mint: string } | { readonly caller: string },
): Promise<Receipt[] | undefined> {
  if (cache.latest === undefined || Date.now() - cache.latest.at >= FRESH_MS) {
    const read = { at: Infinity, receipts: readAll() };
    cache.latest = read;
    void read.receipts.then(() => {
      read.at = Date.now();
    });
  }
  const receipts = await cache.latest.receipts;
  return receipts === undefined || filter === undefined
    ? receipts
    : receipts.filter((receipt) =>
        'mint' in filter ? receipt.mint === filter.mint : receipt.caller === filter.caller,
      );
}

export interface PricedReceipt extends Receipt {
  readonly token: RatedToken | undefined;
  /** The token is in the latest run, so `token.grade` is its current grade. */
  readonly isRatedNow: boolean;
  /** Percent points since the receipt (see `changeSince`); undefined until its entry price. */
  readonly change: number | undefined;
}

/** Each receipt with its token's current rating and the price change since it was posted. */
export async function priceReceipts(receipts: readonly Receipt[]): Promise<PricedReceipt[]> {
  const mints = [...new Set(receipts.map((receipt) => receipt.mint))];
  const tokens = new Map(
    await Promise.all(mints.map(async (mint) => [mint, await getToken(mint)] as const)),
  );
  return receipts.map((receipt) => {
    const data = tokens.get(receipt.mint);
    return {
      ...receipt,
      token: data?.rating,
      isRatedNow: data?.current ?? false,
      change: data === undefined ? undefined : changeSince(receipt.postedAt, data.prices),
    };
  });
}
