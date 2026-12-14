import { NextResponse } from 'next/server';

import { env } from '@/env';

import type { NextRequest } from 'next/server';

const API_ORIGIN = new URL(env.NOTCHX_PUBLIC_API_URL).origin;
/** Token logos (Coingecko's image hosts) and the GeckoTerminal and CoinGecko link icons. */
const IMAGE_SOURCES = [
  'https://coin-images.coingecko.com',
  'https://assets.coingecko.com',
  'https://assets.geckoterminal.com',
  'https://www.geckoterminal.com',
  'https://www.coingecko.com',
].join(' ');
/**
 * Origins the browser may call: the API (run payloads), Solana RPC (commitments), and the wallet
 * app on the phone, which Mobile Wallet Adapter reaches over a local websocket on Android Chrome.
 */
const CONNECT_SOURCES = `${API_ORIGIN} ${new URL(env.SOLANA_RPC_URL).origin} ws://localhost:*`;

/**
 * Mobile Wallet Adapter's dialogs and spinner (@solana-mobile/wallet-standard-mobile 0.6.0, added
 * by the wallet adapter on Android Chrome) inject inline styles, allowed by hash, and load their
 * font from Google Fonts. The regression suite recomputes these from the installed package.
 */
export const MOBILE_WALLET_STYLE_HASHES = [
  // <style> of each dialog: wallet not found, connect, network access blocked, network access
  // prompt, and the remote QR code (unused here, kept so the list is the package's whole set).
  'sha256-tmRbhDKtp/NkzzwS7ghxJMe1VTkenFoPVs4i/8YUH9Y=',
  'sha256-sen7ZoAG9PuEEbYrzXrC+mgAQtKbEdz27Vl9VDk22b4=',
  'sha256-a3+3UU0WYPDxSAQsmQ2ZP+l7uHX0qqkn0B97M/lHa2Y=',
  'sha256-JL4jR/a9x8E6RvQBgmpjIKwquuV9zBrwhVjG11+WErU=',
  'sha256-CACOqzaoOcVwb7G9L7SR0SyuuGDH9QvC/UgBFwkG5/w=',
  // <style> of the loading spinner.
  'sha256-9y+0omBcAXmVSpYuadfUp/k8GxCIDiw2wrEyqM1cQnc=',
  // style attributes: the dialog backdrop, and the icons' SVG masks.
  'sha256-fpg83YZxyBh7zNCICwdKi5D7eUkxQ9wk3mpUiNPhP3g=',
  'sha256-QIjW/+aUzfg58HcITJNHkkCTGmLovNUIQbL+Zq2TsIE=',
];
const MOBILE_WALLET_HASH_SOURCES = MOBILE_WALLET_STYLE_HASHES.map((hash) => `'${hash}'`).join(' ');
const MOBILE_WALLET_STYLES = `'unsafe-hashes' ${MOBILE_WALLET_HASH_SOURCES} https://fonts.googleapis.com`;

function contentSecurityPolicy(nonce: string): string {
  const isDevelopment = env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}' ${MOBILE_WALLET_STYLES}`,
    // The API serves grade badges, previewed on token pages.
    `img-src 'self' data: blob: ${API_ORIGIN} ${IMAGE_SOURCES}`,
    "font-src 'self' https://fonts.gstatic.com",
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
