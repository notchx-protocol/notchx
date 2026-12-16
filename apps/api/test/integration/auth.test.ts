import { generateKeyPairSync, sign } from 'node:crypto';

import { getAddressDecoder } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '@notchx/store';
import type { Store } from '@notchx/store';

import { createApp } from '../../src/app.ts';

import type { KeyObject } from 'node:crypto';

const ORIGIN = 'https://app.notchx.site';
const LANDING = 'https://notchx.site';

interface Wallet {
  readonly address: string;
  readonly privateKey: KeyObject;
}

interface Call {
  readonly path: string;
  readonly method?: string;
  readonly body?: unknown;
  readonly cookie?: string | undefined;
  readonly origin?: string;
}

function newWallet(): Wallet {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  // The last 32 bytes of the DER public key are the raw key.
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return { address: getAddressDecoder().decode(raw), privateKey };
}

/** The cookie a sign-in set, as the browser sends it back. */
const cookieOf = (response: Response) => response.headers.get('set-cookie')?.split(';', 1)[0] ?? '';

const signMessage = (message: string, wallet: Wallet) =>
  sign(null, Buffer.from(message), wallet.privateKey).toString('base64');

describe('wallet sign-in and nicknames', () => {
  let store: Store;
  let app: ReturnType<typeof createApp>;

  async function send({ path, method = 'GET', body, cookie, origin = ORIGIN }: Call) {
    const headers: Record<string, string> = { origin, 'content-type': 'application/json' };
    if (cookie !== undefined) headers.cookie = cookie;
    return app.request(path, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  }

  async function challengeFor(wallet: Wallet) {
    const response = await send({
      path: '/v1/auth/challenge',
      method: 'POST',
      body: { address: wallet.address },
    });
    const body = (await response.json()) as { nonce: string; message: string };
    return { response, ...body };
  }

  async function signIn(wallet: Wallet, signer: Wallet = wallet): Promise<Response> {
    const { nonce, message } = await challengeFor(wallet);
    const signature = signMessage(message, signer);
    return send({ path: '/v1/auth/session', method: 'POST', body: { nonce, signature } });
  }

  const status = async (call: Call) => {
    const response = await send(call);
    return response.status;
  };

  const setNickname = (nickname: string, cookie?: string) =>
    send({ path: '/v1/profiles/me', method: 'PUT', body: { nickname }, cookie });

  beforeEach(() => {
    store = openStore(':memory:');
    app = createApp({ store, corsOrigins: [LANDING, ORIGIN], appUrl: ORIGIN });
  });

  afterEach(() => {
    store.close();
  });

  it('signs a wallet in with a message bound to the app, once per challenge', async () => {
    const wallet = newWallet();
    const { response: challenge, nonce, message } = await challengeFor(wallet);

    expect(challenge.headers.get('cache-control')).toBe('no-store');
    expect(message).toContain(
      `app.notchx.site wants you to sign in with your Solana account:\n${wallet.address}`,
    );
    expect(message).toContain(`Nonce: ${nonce}`);
    // Signing it is how a wallet accepts the terms, from the app's sign-in dialog.
    expect(message).toContain('accept its terms of use, privacy policy and risk disclosure');

    const signature = signMessage(message, wallet);
    const session = await send({
      path: '/v1/auth/session',
      method: 'POST',
      body: { nonce, signature },
    });

    expect(session.status).toBe(200);
    expect(await session.json()).toStrictEqual({ address: wallet.address, nickname: null });
    const cookie = session.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-session=[\w-]{43};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');

    const replay = { path: '/v1/auth/session', method: 'POST', body: { nonce, signature } };
    expect(await status(replay)).toBe(401);

    const me = await send({ path: '/v1/auth/session', cookie: cookieOf(session) });
    expect(await me.json()).toStrictEqual({ address: wallet.address, nickname: null });
  });

  it('refuses a signature from another wallet, bad input and foreign origins', async () => {
    const wallet = newWallet();
    const forged = await signIn(wallet, newWallet());

    expect(forged.status).toBe(401);
    expect(
      await status({ path: '/v1/auth/challenge', method: 'POST', body: { address: 'nope' } }),
    ).toBe(400);
    expect(
      await status({
        path: '/v1/auth/session',
        method: 'POST',
        body: { nonce: 'x', signature: 'y' },
      }),
    ).toBe(401);
    expect(
      await status({
        path: '/v1/auth/challenge',
        method: 'POST',
        body: { address: wallet.address },
        origin: 'https://evil.example',
      }),
    ).toBe(403);
    expect(
      await status({
        path: '/v1/auth/challenge',
        method: 'POST',
        body: { address: wallet.address },
        origin: LANDING,
      }),
    ).toBe(403);
    // The all-zero key has small order: a signature for it can be forged, so it cannot sign in.
    expect(
      await status({
        path: '/v1/auth/challenge',
        method: 'POST',
        body: { address: '11111111111111111111111111111111' },
      }),
    ).toBe(400);
    expect(await status({ path: '/v1/auth/session' })).toBe(401);
  });

  it('lets a signed-in wallet set a unique nickname that anyone can read', async () => {
    const alice = newWallet();
    const bob = newWallet();
    const aliceCookie = cookieOf(await signIn(alice));
    const bobCookie = cookieOf(await signIn(bob));

    const anonymous = await setNickname('alice');
    expect(anonymous.status).toBe(401);
    const set = await setNickname(' alice_1 ', aliceCookie);
    expect(await set.json()).toStrictEqual({ address: alice.address, nickname: 'alice_1' });

    const taken = await Promise.all(
      ['ALICE_1', 'aIice1', 'alice_l'].map((nickname) => setNickname(nickname, bobCookie)),
    );
    expect(taken.map((response) => response.status)).toStrictEqual([409, 409, 409]);
    const invalid = await Promise.all(
      ['ab', 'Daring Gem', 'NotchX_team', 'N0tch_X', 'a'.repeat(21), 'x<y'].map((nickname) =>
        setNickname(nickname, bobCookie),
      ),
    );
    expect(invalid.map((response) => response.status)).toStrictEqual([
      400, 400, 400, 400, 400, 400,
    ]);
    const reserved = await Promise.all(
      ['DaringGem', 'daring_gem', 'Jo11yCog', 'NotchX_team'].map(async (nickname) => {
        const response = await setNickname(nickname, bobCookie);
        return response.json();
      }),
    );
    expect(reserved).toStrictEqual(
      Array.from({ length: 4 }, () => ({ error: 'reserved_nickname' })),
    );
    const free = await setNickname('daring_gems', bobCookie);
    expect(free.status).toBe(200);

    const profile = await app.request(`/v1/profiles/${alice.address}`);
    expect(await profile.json()).toStrictEqual({ address: alice.address, nickname: 'alice_1' });
    expect(profile.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await status({ path: '/v1/profiles/nope' })).toBe(400);
  });

  it('signs out by forgetting the session', async () => {
    const cookie = cookieOf(await signIn(newWallet()));

    expect(await status({ path: '/v1/auth/session', method: 'DELETE', cookie })).toBe(204);
    expect(await status({ path: '/v1/auth/session', cookie })).toBe(401);
  });

  it('answers the app origin with credentials and keeps public data cacheable', async () => {
    const preflight = await app.request('/v1/auth/session', {
      method: 'OPTIONS',
      headers: { origin: ORIGIN, 'access-control-request-method': 'POST' },
    });
    const methodology = await app.request('/v1/methodology');

    expect(preflight.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(preflight.headers.get('access-control-allow-credentials')).toBe('true');
    expect(methodology.headers.get('cache-control')).toBe('public, max-age=60');
  });

  it('lets the landing page read public data, but never with the session', async () => {
    const methodology = await app.request('/v1/methodology', { headers: { origin: LANDING } });
    const preflight = await app.request('/v1/auth/session', {
      method: 'OPTIONS',
      headers: { origin: LANDING, 'access-control-request-method': 'POST' },
    });

    expect(methodology.headers.get('access-control-allow-origin')).toBe(LANDING);
    expect(methodology.headers.get('access-control-allow-credentials')).toBeNull();
    // Shared caches keep one answer per origin.
    expect(methodology.headers.get('vary')).toContain('Origin');
    expect(preflight.headers.get('access-control-allow-credentials')).toBeNull();
    expect(preflight.headers.get('access-control-allow-methods')).toBe('GET');
  });
});
