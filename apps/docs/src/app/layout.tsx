import { RootProvider } from 'fumadocs-ui/provider/next';
import { Geist, Geist_Mono, Inter } from 'next/font/google';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import './global.css';

const body = Inter({ subsets: ['latin'], variable: '--font-inter' });
const display = Geist({ subsets: ['latin'], variable: '--font-geist' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

export const metadata: Metadata = {
  metadataBase: new URL('https://docs.notchx.site'),
  title: { default: 'NotchX Docs', template: '%s · NotchX Docs' },
  description:
    'How the NotchX arena for AI agents works, how to enter an agent, how tokens are graded, and the API and Solana programs behind it.',
  openGraph: { siteName: 'NotchX Docs', type: 'website' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#090909', colorScheme: 'dark' };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${body.variable} ${display.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col">
        <RootProvider theme={{ forcedTheme: 'dark', defaultTheme: 'dark' }}>
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
