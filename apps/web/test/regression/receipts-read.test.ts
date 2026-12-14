import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadReceipts } from '@/features/receipts/load';

vi.mock('server-only', () => ({}));

const CALLER = '7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x';

describe('loadReceipts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks apps/api for one wallet's receipts", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(Response.json({ receipts: [{ address: 'r1' }] })),
    );
    vi.stubGlobal('fetch', fetch);
    await expect(loadReceipts({ caller: CALLER })).resolves.toStrictEqual([{ address: 'r1' }]);
    expect(fetch).toHaveBeenCalledWith(
      new URL(`http://localhost:8787/v1/receipts?caller=${CALLER}`),
      expect.anything(),
    );
  });

  it('lets a page render without receipts when the API fails', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 503 })));
    await expect(loadReceipts()).resolves.toBeUndefined();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('down')));
    await expect(loadReceipts()).resolves.toBeUndefined();
  });
});
