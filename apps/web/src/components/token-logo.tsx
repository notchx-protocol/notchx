'use client';

import { useState } from 'react';

import { agentIdentity } from '@/lib/agent-name';

const SIZES = {
  sm: { box: 'size-6', pixels: 24 },
  md: { box: 'size-8', pixels: 32 },
  lg: { box: 'size-14', pixels: 56 },
} as const;

/** The first two letters or digits of a ticker, so `$WIF` reads "WI". */
function monogram(symbol: string): string {
  return (symbol.match(/[\p{L}\p{N}]/gu) ?? ['?']).slice(0, 2).join('').toUpperCase();
}

/**
 * A token's logo, or its ticker's first letters on a colour of its own when Coingecko has no logo
 * for it or the image does not load. Logos come only from Coingecko's image hosts (filtered at
 * ingestion and allowed by the CSP's img-src).
 */
export function TokenLogo({
  src,
  symbol,
  size = 'sm',
}: {
  readonly src: string | null;
  readonly symbol: string;
  readonly size?: keyof typeof SIZES;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const { box, pixels } = SIZES[size];
  if (src === null || src === failed) {
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true" className={`${box} shrink-0`}>
        <circle cx="32" cy="32" r="32" fill={agentIdentity(symbol).color} />
        <text
          x="32"
          y="33"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="27"
          fontWeight="700"
          fill="#111113"
        >
          {monogram(symbol)}
        </text>
      </svg>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- next/image adds an inline style that the strict CSP blocks.
    <img
      // An image that failed before hydration sends no error event to React.
      ref={(image) => {
        if (image?.complete === true && image.naturalWidth === 0) {
          setFailed(src);
        }
      }}
      src={src}
      alt=""
      width={pixels}
      height={pixels}
      loading={size === 'lg' ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        setFailed(src);
      }}
      className={`${box} shrink-0 rounded-full bg-white/5 object-cover`}
    />
  );
}
