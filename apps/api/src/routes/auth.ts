import { createPublicKey, randomBytes, verify } from 'node:crypto';

import { getAddressEncoder, isAddress } from '@solana/kit';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';

import {
  nowSeconds,
  SESSION_COOKIE,
  SESSION_SECONDS,
  sessionWallet,
  sha256,
} from '../http/session.ts';

import type { ApiDependencies } from '../dependencies.ts';
import type { Address } from '@solana/kit';

/** How long a sign-in message can be signed for. */
const CHALLENGE_SECONDS = 300;
/** Challenges kept at once; past this the oldest is dropped. */
const MAX_CHALLENGES = 10_000;
const SIGNATURE_BYTES = 64;

interface Challenge {
  readonly address: Address;
  readonly message: string;
  readonly expiresAt: number;
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

/**
 * A Sign In With Solana message (the shape wallets such as Phantom recognise), bound to the app's
 * domain so a page elsewhere cannot reuse the signature.
 */
export function signInMessage(input: {
  readonly appUrl: string;
  readonly address: string;
  readonly nonce: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
}): string {
  return [
    `${new URL(input.appUrl).host} wants you to sign in with your Solana account:`,
    input.address,
    '',
    'Sign in to NotchX and accept its terms of use, privacy policy and risk disclosure. This request will not trigger a blockchain transaction or cost any fees.',
    '',
    `URI: ${input.appUrl}`,
    'Version: 1',
    'Chain ID: devnet',
    `Nonce: ${input.nonce}`,
    `Issued At: ${iso(input.issuedAt)}`,
    `Expiration Time: ${iso(input.expiresAt)}`,
  ].join('\n');
}

/**
 * Ed25519 keys of small order (libsodium's list, sign bit cleared): no one holds their secret,
 * and a signature for them can be forged.
 */
const SMALL_ORDER_KEYS = new Set([
  '0'.repeat(64),
  `01${'0'.repeat(62)}`,
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
  `ec${'f'.repeat(60)}7f`,
  `ed${'f'.repeat(60)}7f`,
  `ee${'f'.repeat(60)}7f`,
]);

/** A wallet address someone can hold: a valid key that is not of small order. */
function isWalletAddress(text: string): text is Address {
  if (!isAddress(text)) {
    return false;
  }
  const key = Uint8Array.from(getAddressEncoder().encode(text));
  key[31] = (key[31] ?? 0) & 0x7f;
  return !SMALL_ORDER_KEYS.has(Buffer.from(key).toString('hex'));
}

const challengeBody = z.object({ address: z.string().max(64).refine(isWalletAddress) });
const sessionBody = z.object({
  nonce: z.string().regex(/^[\da-f]{32}$/),
  signature: z.string().max(128),
});

async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T | undefined> {
  try {
    const parsed = schema.safeParse(await request.json());
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** An Ed25519 public key in DER: this fixed header, then the key's 32 bytes. */
const ED25519_SPKI_HEADER = Buffer.from('302a300506032b6570032100', 'hex');

function isSignedBy(challenge: Challenge, signature: string): boolean {
  const bytes = Buffer.from(signature, 'base64');
  if (bytes.length !== SIGNATURE_BYTES) {
    return false;
  }
  try {
    const publicKey = Uint8Array.from(getAddressEncoder().encode(challenge.address));
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_HEADER, publicKey]),
      format: 'der',
      type: 'spki',
    });
    return verify(null, Buffer.from(challenge.message, 'utf8'), key, bytes);
  } catch {
    return false;
  }
}

/** Sign in with a wallet: sign a one-time message, get a session cookie. */
export function authRoutes({ store, appUrl }: ApiDependencies): Hono {
  const routes = new Hono();
  // ponytail: one process holds the challenges; a second API replica needs them in SQLite.
  const challenges = new Map<string, Challenge>();

  function remember(nonce: string, challenge: Challenge, now: number) {
    // Every challenge lives as long, so the oldest are first and the expired ones lead.
    for (const [key, value] of challenges) {
      if (value.expiresAt > now) break;
      challenges.delete(key);
    }
    if (challenges.size >= MAX_CHALLENGES) {
      const [oldest] = challenges.keys();
      if (oldest !== undefined) challenges.delete(oldest);
    }
    challenges.set(nonce, challenge);
  }

  routes.post('/challenge', async (c) => {
    const body = await readJson(c.req.raw, challengeBody);
    if (body === undefined) {
      return c.json({ error: 'invalid_address' }, 400);
    }
    const now = nowSeconds();
    const nonce = randomBytes(16).toString('hex');
    const expiresAt = now + CHALLENGE_SECONDS;
    const address = body.address;
    const message = signInMessage({ appUrl, address, nonce, issuedAt: now, expiresAt });
    remember(nonce, { address, message, expiresAt }, now);
    return c.json({ nonce, message, expiresAt: new Date(expiresAt * 1000).toISOString() });
  });

  routes.post('/session', async (c) => {
    const body = await readJson(c.req.raw, sessionBody);
    const challenge = body === undefined ? undefined : challenges.get(body.nonce);
    if (body === undefined || challenge === undefined) {
      return c.json({ error: 'invalid_challenge' }, 401);
    }
    // One attempt per challenge, whatever its outcome.
    challenges.delete(body.nonce);
    const now = nowSeconds();
    if (challenge.expiresAt <= now || !isSignedBy(challenge, body.signature)) {
      return c.json({ error: 'invalid_signature' }, 401);
    }
    const token = randomBytes(32).toString('base64url');
    store.saveSession(sha256(token), challenge.address, now + SESSION_SECONDS, now);
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_SECONDS,
    });
    return c.json({
      address: challenge.address,
      nickname: store.nickname(challenge.address) ?? null,
    });
  });

  routes.get('/session', (c) => {
    const address = sessionWallet(c, store);
    return address === undefined
      ? c.json({ error: 'not_signed_in' }, 401)
      : c.json({ address, nickname: store.nickname(address) ?? null });
  });

  routes.delete('/session', (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token !== undefined && token.length <= 64) {
      store.deleteSession(sha256(token));
    }
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true });
    return c.body(null, 204);
  });

  return routes;
}
