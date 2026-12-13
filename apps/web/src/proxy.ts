import { NextResponse } from 'next/server';

import { env } from '@/env';

import type { NextRequest } from 'next/server';

const API_ORIGIN = new URL(env.NOTCHX_PUBLIC_API_URL).origin;
/** Origins the browser may call: the API (run payloads) and Solana RPC (commitments). */
/** Token logos (Coingecko's image hosts) and the GeckoTerminal and CoinGecko link icons. */
const IMAGE_SOURCES = [
  'https://coin-images.coingecko.com',
  'https://assets.coingecko.com',
  'https://assets.geckoterminal.com',
  'https://www.geckoterminal.com',
  'https://www.coingecko.com',
].join(' ');
const CONNECT_SOURCES = `${API_ORIGIN} ${new URL(env.SOLANA_RPC_URL).origin}`;

function contentSecurityPolicy(nonce: string): string {
  const isDevelopment = env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    // The API serves grade badges, previewed on token pages.
    `img-src 'self' data: blob: ${API_ORIGIN} ${IMAGE_SOURCES}`,
    "font-src 'self'",
    `connect-src 'self' ${CONNECT_SOURCES}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDevelopment ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/** A fresh nonce per request; Next.js applies it to its own scripts and styles. */
export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = contentSecurityPolicy(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
