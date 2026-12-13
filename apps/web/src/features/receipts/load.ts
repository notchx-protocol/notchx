import 'server-only';

import { createSolanaRpc } from '@solana/kit';

import { env } from '@/env';
import { getToken } from '@/lib/api';
import type { RatedToken } from '@notchx/store';

import {
  accountBytes,
  CALLER_OFFSET,
  decodeReceipt,
  MINT_OFFSET,
  RECEIPT_PROGRAM,
  RECEIPT_SIZE,
} from './program.ts';
import { changeSince } from './track-record.ts';

import type { Receipt } from './program.ts';
import type { Base58EncodedBytes } from '@solana/kit';

/**
 * Receipts straight from Solana, newest first: one token's, one wallet's, or all of them.
 * Undefined if the RPC fails, so a page can still render without them.
 */
export async function loadReceipts(
  filter?: { readonly mint: string } | { readonly caller: string },
): Promise<Receipt[] | undefined> {
  const match =
    filter === undefined
      ? []
      : [
          {
            memcmp: {
              offset: BigInt('mint' in filter ? MINT_OFFSET : CALLER_OFFSET),
              bytes: ('mint' in filter ? filter.mint : filter.caller) as Base58EncodedBytes,
              encoding: 'base58' as const,
            },
          },
        ];
  try {
    const accounts = await createSolanaRpc(env.SOLANA_RPC_URL)
      .getProgramAccounts(RECEIPT_PROGRAM, {
        encoding: 'base64',
        filters: [{ dataSize: BigInt(RECEIPT_SIZE) }, ...match],
      })
      .send();
    return accounts
      .flatMap(({ pubkey, account }) => decodeReceipt(pubkey, accountBytes(account.data[0])) ?? [])
      .toSorted((left, right) => right.postedAt - left.postedAt);
  } catch {
    return undefined;
  }
}

export interface PricedReceipt extends Receipt {
  readonly token: RatedToken | undefined;
  /** Percent points since the receipt; undefined until a run records a price after it. */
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
      change: data === undefined ? undefined : changeSince(receipt.postedAt, data.prices),
    };
  });
}
