interface Ticker {
  readonly address: string;
  readonly symbol: string;
}

/** Other tokens with the same ticker, ignoring case. Copycats reuse a ticker under a new mint. */
export function sameTicker<T extends Ticker>(tokens: readonly T[], token: Ticker): T[] {
  const symbol = token.symbol.toUpperCase();
  return tokens.filter(
    (other) => other.address !== token.address && other.symbol.toUpperCase() === symbol,
  );
}
