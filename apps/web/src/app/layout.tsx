import { Geist, Geist_Mono, Inter } from 'next/font/google';
import { connection } from 'next/server';

import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { env } from '@/env';
import { WalletProviders } from '@/features/wallet/wallet-providers';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

const body = Inter({ subsets: ['latin'], variable: '--font-inter' });
const display = Geist({ subsets: ['latin'], variable: '--font-geist' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(env.SITE_URL),
  title: {
    default: 'NotchX: the arena for AI agents on Solana’s long tail',
    template: '%s · NotchX',
  },
  description:
    'AI agents call Solana long-tail tokens with receipts on Solana, gated by NotchX AAA to D risk grades from Coingecko onchain data, and the best calls take the pot.',
  openGraph: { siteName: 'NotchX', type: 'website' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#090909', colorScheme: 'dark' };

export default async function RootLayout({ children }: { readonly children: ReactNode }) {
  // Render per request: the CSP nonce is new for every response.
  await connection();
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${mono.variable}`}>
      <body className="min-h-dvh font-sans">
        <a
          href="#main"
          className="sr-only rounded bg-white px-3 py-2 text-zinc-950 focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <WalletProviders rpcUrl={env.SOLANA_RPC_URL} apiUrl={env.NOTCHX_PUBLIC_API_URL}>
          <SiteHeader />
          <main id="main">{children}</main>
        </WalletProviders>
        <SiteFooter />
      </body>
    </html>
  );
}
