/**
 * The calls a season scored, each at the change the season scored it at, with its prices cut at
 * the season's exit price for it: the agent's record as that season counted it, so its portfolio
 * ends on the season's average. Calls it did not score are left out; unpriced ones keep no prices.
 */
export function seasonCalls<
  C extends {
    readonly address: string;
    readonly change: number | undefined;
    readonly prices: readonly { readonly observedAt: string }[];
  },
>(
  calls: readonly C[],
  scored: readonly {
    readonly receipt: string;
    readonly change: number | null;
    readonly exit: { readonly at: number } | null;
  }[],
): C[] {
  const scores = new Map(scored.map((call) => [call.receipt, call]));
  return calls
    .filter((call) => scores.has(call.address))
    .map((call) => {
      const score = scores.get(call.address);
      const exitAt = score?.change === null ? undefined : score?.exit?.at;
      const prices =
        exitAt === undefined
          ? []
          : call.prices.filter((price) => Date.parse(price.observedAt) <= exitAt * 1000);
      return { ...call, change: score?.change ?? undefined, prices };
    });
}
