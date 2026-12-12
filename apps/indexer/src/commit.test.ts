import { randomBytes } from 'node:crypto';

import {
  createKeyPairSignerFromPrivateKeyBytes,
  getAddressEncoder,
  getBase58Decoder,
} from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { signerFromSecret, websocketUrl } from './commit.ts';

describe('signerFromSecret', () => {
  it('reads a hex seed, a base58 secret key and a JSON array as the same wallet', async () => {
    const seed = randomBytes(32);
    const { address } = await createKeyPairSignerFromPrivateKeyBytes(seed);
    const secretKey = new Uint8Array([...seed, ...getAddressEncoder().encode(address)]);

    const signers = await Promise.all([
      signerFromSecret(`0x${seed.toString('hex')}`),
      signerFromSecret(getBase58Decoder().decode(secretKey)),
      signerFromSecret(JSON.stringify([...secretKey])),
    ]);

    expect(signers.map((signer) => signer.address)).toStrictEqual([address, address, address]);
  });

  it.each(['[1,2,3', 'not-base58-0OIl', '0xabc'])(
    'rejects %j without echoing it',
    async (secret) => {
      // Anchored: the whole message is the fixed text, so the secret cannot be in it.
      await expect(signerFromSecret(secret)).rejects.toThrow(
        /^WALLET_PK is not a valid Solana secret key \(JSON array, base58 or 0x hex seed\)\.$/,
      );
    },
  );
});

describe('websocketUrl', () => {
  it.each([
    ['https://api.devnet.solana.com', 'wss://api.devnet.solana.com'],
    ['http://127.0.0.1:8899', 'ws://127.0.0.1:8899'],
  ])('maps %s to %s', (rpcUrl, wsUrl) => {
    expect(websocketUrl(rpcUrl)).toBe(wsUrl);
  });
});
