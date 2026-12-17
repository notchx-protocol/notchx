import 'server-only';

import { env } from '@/env';
import { getToken } from '@/lib/api';
import type { Receipt } from '@notchx/programs';
import type { RatedToken } from '@notchx/store';

import { changeSince } from './track-record.ts';

import type { PricePoint } from '@/lib/api';

/** The most receipts apps/api sends at once. */
const PAGE = 200;

/**
 * Receipts newest first: one token's, one wallet's, or all of them, read page by page. They come
 * from apps/api, which serves the accounts apps/chain indexes from Solana. Undefined if the API
 * fails, so a page can still render without them.
 */
export async function loadReceipts(
  filter?: { readonly mint: string } | { readonly caller: string },
): Promise<Receipt[] | undefined> {
  const url = new URL('/v1/receipts', env.NOTCHX_API_URL);
  const query = Object.entries(filter ?? {});
  for (const [key, value] of query) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set('limit', String(PAGE));
  const receipts: Receipt[] = [];
  try {
    /* eslint-disable no-await-in-loop -- each page needs the cursor from the one before. */
    for (;;) {
      // One wallet's or token's list isn't kept: a data-cache entry per address anyone asks
      // for would pile up on disk. The API reuses one decode per index write for all of them.
      const response = await fetch(
        new URL(url),
        query.length === 0 ? { next: { revalidate: 5 } } : { cache: 'no-store' },
      );
      if (!response.ok) {
        return undefined;
      }
      const body = (await response.json()) as { receipts: Receipt[]; next?: string | null };
      receipts.push(...body.receipts);
      // An API from before paging sends no `next`, and a cursor that stays put would loop.
      if (typeof body.next !== 'string' || body.next === url.searchParams.get('before')) {
        return receipts;
      }
      url.searchParams.set('before', body.next);
    }
    /* eslint-enable no-await-in-loop */
  } catch {
    return undefined;
  }
}

export interface PricedReceipt extends Receipt {
  readonly token: RatedToken | undefined;
  /** The token is in the latest run, so `token.grade` is its current grade. */
  readonly isRatedNow: boolean;
  /** Percent points since the receipt (see `changeSince`); undefined until its entry price. */
  readonly change: number | undefined;
  /** The token's hourly prices, oldest first; empty if the API has none. */
  readonly prices: readonly PricePoint[];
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
      prices: data?.prices ?? [],
    };
  });
}
