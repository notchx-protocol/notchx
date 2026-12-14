import { describe, expect, it } from 'vitest';

import { describeWalletError } from './use-wallet-signer.ts';

/** Explains only program errors, as the panels' explainers do. */
const explain = (error: unknown) => (error instanceof RangeError ? 'Program error.' : undefined);

class WalletAccountError extends Error {
  override name = 'WalletAccountError';
}

describe('describeWalletError', () => {
  it('explains a connection that shared no Solana account', () => {
    expect(describeWalletError(new WalletAccountError(), explain)).toMatch(/no Solana account/);
  });

  it('reads a rejection as a cancel', () => {
    expect(describeWalletError(new Error('User rejected the request.'), explain)).toBe(
      'Cancelled in the wallet.',
    );
  });
});
