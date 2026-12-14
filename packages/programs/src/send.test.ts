import { randomBytes } from 'node:crypto';

import {
  createKeyPairSignerFromPrivateKeyBytes,
  getAddressEncoder,
  getBase58Decoder,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
  SolanaError,
} from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { retryRateLimited, signerFromSecret, websocketUrl } from './send.ts';

describe('signerFromSecret', () => {
  it('reads a hex seed, a base58 secret key and a JSON array as the same wallet', async () => {
    const seed = randomBytes(32);
    const { address } = await createKeyPairSignerFromPrivateKeyBytes(seed);
    const secretKey = new Uint8Array([...seed, ...getAddressEncoder().encode(address)]);

    const signers = await Promise.all([
      signerFromSecret(`0x${seed.toString('hex')}`, 'WALLET_PK'),
      signerFromSecret(getBase58Decoder().decode(secretKey)),
      signerFromSecret(JSON.stringify([...secretKey])),
    ]);

    expect(signers.map((signer) => signer.address)).toStrictEqual([address, address, address]);
  });

  it.each(['[1,2,3', 'not-base58-0OIl', '0xabc'])(
    'rejects %j without echoing it',
    async (secret) => {
      // Anchored: the whole message is the fixed text, so the secret cannot be in it.
      await expect(signerFromSecret(secret, 'WALLET_PK')).rejects.toThrow(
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

function rateLimited() {
  return new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, {
    headers: new Headers(),
    message: 'Too Many Requests',
    statusCode: 429,
  });
}

describe('retryRateLimited', () => {
  it('waits out rate limits and passes the attempt number', async () => {
    const attempts: number[] = [];
    const result = await retryRateLimited(
      (attempt) => {
        attempts.push(attempt);
        return attempt < 2 ? Promise.reject(rateLimited()) : Promise.resolve('done');
      },
      [0, 0, 0],
    );

    expect(result).toBe('done');
    expect(attempts).toStrictEqual([0, 1, 2]);
  });

  it('gives up after the last wait and never retries other errors', async () => {
    await expect(retryRateLimited(() => Promise.reject(rateLimited()), [0])).rejects.toThrow(
      SolanaError,
    );

    let calls = 0;
    await expect(
      retryRateLimited(() => {
        calls += 1;
        return Promise.reject(new Error('blockhash not found'));
      }, [0, 0]),
    ).rejects.toThrow('blockhash not found');
    expect(calls).toBe(1);
  });
});
