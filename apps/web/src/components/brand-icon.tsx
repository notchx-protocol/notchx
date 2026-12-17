import { siDiscord, siFarcaster, siSolana, siTelegram, siX } from 'simple-icons';

import type { SimpleIcon } from 'simple-icons';

/**
 * Official icons for brands simple-icons does not carry. CoinGecko's is served from here: browsers
 * may refuse www.coingecko.com's certificate chain, which left a broken image.
 */
export const FAVICONS = {
  geckoterminal: 'https://www.geckoterminal.com/apple-touch-icon.png',
  coingecko: '/coingecko.png',
} as const;

const ICONS = {
  x: siX,
  telegram: siTelegram,
  discord: siDiscord,
  farcaster: siFarcaster,
  solana: siSolana,
} satisfies Record<string, SimpleIcon>;

export type Brand = keyof typeof ICONS | keyof typeof FAVICONS | 'website';

/** A 16px brand mark, decorative: the link text names the destination. */
export function BrandIcon({ brand }: { readonly brand: Brand }) {
  if (brand === 'website') {
    return (
      <svg
        viewBox="0 0 24 24"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
      </svg>
    );
  }
  if (brand === 'geckoterminal' || brand === 'coingecko') {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- next/image adds an inline style that the strict CSP blocks.
      <img
        src={FAVICONS[brand]}
        alt=""
        width={16}
        height={16}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="size-4 rounded-sm"
      />
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
      <path d={ICONS[brand].path} />
    </svg>
  );
}
