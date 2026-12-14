import { describe, expect, it, vi } from 'vitest';

import { loadReceipts } from '@/features/receipts/load';

import type * as Kit from '@solana/kit';

vi.mock('server-only', () => ({}));

const send = vi.hoisted(() => vi.fn<() => Promise<[]>>());
vi.mock('@solana/kit', async (importOriginal) => ({
  ...(await importOriginal<typeof Kit>()),
  createSolanaRpc: () => ({ getProgramAccounts: () => ({ send }) }),
}));

describe('loadReceipts', () => {
  it('never starts a second Solana read while one is still running', async () => {
    vi.useFakeTimers();
    const slow = Promise.withResolvers<[]>();
    send.mockReturnValue(slow.promise);

    const first = loadReceipts();
    // A slow RPC: views keep arriving long after the receipts would have gone stale.
    vi.advanceTimersByTime(60_000);
    const second = loadReceipts();
    expect(send).toHaveBeenCalledTimes(1);

    slow.resolve([]);
    await expect(Promise.all([first, second])).resolves.toStrictEqual([[], []]);
    vi.advanceTimersByTime(60_000);
    void loadReceipts();
    expect(send).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
