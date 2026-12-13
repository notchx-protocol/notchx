import { Geist, Geist_Mono, Inter } from 'next/font/google';
import { connection } from 'next/server';

import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { env } from '@/env';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

const body = Inter({ subsets: ['latin'], variable: '--font-inter' });
const display = Geist({ subsets: ['latin'], variable: '--font-geist' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(env.SITE_URL),
  title: { default: 'NotchX: risk grades for Solana’s long tail', template: '%s · NotchX' },
  description:
    'AAA to D risk grades for actively traded Solana long-tail tokens, from Coingecko onchain data. Every run is committed on Solana.',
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
        <SiteHeader />
        <main id="main" className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 sm:pt-12">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
