import { tickerKey } from '@notchx/grading';

interface Ticker {
  readonly address: string;
  readonly symbol: string;
}

/**
 * Other tokens with a ticker that looks the same (see `tickerKey`). Copycats reuse a ticker
 * under a new mint, sometimes with look-alike or invisible characters.
 */
export function sameTicker<T extends Ticker>(tokens: readonly T[], token: Ticker): T[] {
  const key = tickerKey(token.symbol);
  return tokens.filter(
    (other) => other.address !== token.address && tickerKey(other.symbol) === key,
  );
}
