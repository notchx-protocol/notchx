const SIZES = {
  sm: { box: 'size-6 text-[10px]', pixels: 24 },
  md: { box: 'size-8 text-xs', pixels: 32 },
  lg: { box: 'size-14 text-xl', pixels: 56 },
} as const;

/**
 * A token's logo, or its initial when it has none. Logos come only from Coingecko's image
 * hosts (filtered at ingestion and allowed by the CSP's img-src).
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
  const { box, pixels } = SIZES[size];
  if (src === null) {
    return (
      <span
        aria-hidden="true"
        className={`${box} inline-grid shrink-0 place-items-center rounded-full bg-white/10 font-semibold text-white/80`}
      >
        {symbol.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- next/image adds an inline style that the strict CSP blocks.
    <img
      src={src}
      alt=""
      width={pixels}
      height={pixels}
      loading={size === 'lg' ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      className={`${box} shrink-0 rounded-full bg-white/5 object-cover`}
    />
  );
}
