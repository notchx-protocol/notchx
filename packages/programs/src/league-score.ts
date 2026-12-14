/** Rules every season is scored by. A change to them is a new version. */
export const LEAGUE_RULES = {
  version: 'league-v1',
  /** A call's entry price is the first hourly price at least this long after its receipt. */
  entryDelaySeconds: 300,
  /** Calls with an entry price an entry needs to win. */
  minPricedCalls: 3,
} as const;

export interface LeaguePrice {
  /** ISO timestamp of the NotchX run that recorded the price. */
  readonly observedAt: string;
  readonly priceUsd: number;
}

export interface ScoreInput {
  readonly season: {
    readonly id: number;
    readonly address: string;
    /** Unix seconds. */
    readonly startsAt: number;
    readonly endsAt: number;
  };
  readonly entries: readonly { readonly player: string; readonly joinedAt: number }[];
  readonly receipts: readonly {
    readonly address: string;
    readonly mint: string;
    readonly caller: string;
    readonly postedAt: number;
  }[];
  /** NotchX's hourly prices by mint. */
  readonly prices: ReadonlyMap<string, readonly LeaguePrice[]>;
}

export interface PricePoint {
  /** Unix seconds. */
  readonly at: number;
  readonly priceUsd: number;
}

export interface ScoredCall {
  readonly receipt: string;
  readonly mint: string;
  readonly postedAt: number;
  /** Null until NotchX records a price at least `entryDelaySeconds` after the receipt. */
  readonly entry: PricePoint | null;
  /** The last price recorded before the season ended; the entry itself if none came after. */
  readonly exit: PricePoint | null;
  /** Percent points from entry to exit. */
  readonly change: number | null;
}

export interface Standing {
  readonly rank: number;
  readonly player: string;
  readonly joinedAt: number;
  readonly calls: readonly ScoredCall[];
  readonly pricedCalls: number;
  /** Mean change of the priced calls, in percent points. */
  readonly average: number | null;
  /** Whether the entry made enough priced calls to win. */
  readonly eligible: boolean;
}

export interface SeasonResult {
  readonly rules: typeof LEAGUE_RULES;
  readonly season: ScoreInput['season'];
  readonly standings: readonly Standing[];
  /** The best eligible entry, or null when no entry is eligible. */
  readonly winner: string | null;
}

const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** Usable prices in time order: finite and not negative. Zero is a total loss. */
function pricePoints(prices: readonly LeaguePrice[] | undefined): PricePoint[] {
  return (prices ?? [])
    .map((price) => ({ at: seconds(price.observedAt), priceUsd: price.priceUsd }))
    .filter(
      (point) =>
        Number.isFinite(point.at) && Number.isFinite(point.priceUsd) && point.priceUsd >= 0,
    )
    .toSorted((left, right) => left.at - right.at);
}

/** A call entered at a price of zero already lost everything. */
const percentChange = (entry: number, exit: number) =>
  entry > 0 ? (exit / entry - 1) * 100 : -100;

function scoreCall(
  receipt: ScoreInput['receipts'][number],
  prices: readonly PricePoint[],
  endsAt: number,
): ScoredCall {
  const entryAt = receipt.postedAt + LEAGUE_RULES.entryDelaySeconds;
  const window = prices.filter((point) => point.at <= endsAt);
  const entry = window.find((point) => point.at >= entryAt) ?? null;
  const exit = entry === null ? null : (window.at(-1) ?? entry);
  return {
    receipt: receipt.address,
    mint: receipt.mint,
    postedAt: receipt.postedAt,
    entry,
    exit,
    change: entry === null || exit === null ? null : percentChange(entry.priceUsd, exit.priceUsd),
  };
}

/** The entry's receipts from when it joined (or the season started) until the season ended. */
function entryCalls(
  entry: ScoreInput['entries'][number],
  input: ScoreInput,
  prices: ReadonlyMap<string, readonly PricePoint[]>,
): ScoredCall[] {
  const { startsAt, endsAt } = input.season;
  const from = Math.max(entry.joinedAt, startsAt);
  const own = input.receipts.filter(
    (receipt) =>
      receipt.caller === entry.player && receipt.postedAt >= from && receipt.postedAt < endsAt,
  );
  return own
    .toSorted(
      (left, right) => left.postedAt - right.postedAt || left.mint.localeCompare(right.mint),
    )
    .map((receipt) => scoreCall(receipt, prices.get(receipt.mint) ?? [], endsAt));
}

/**
 * Scores a season. An entry's calls are its receipts posted from when it joined (and the
 * season started) until the season ended, so nobody joins on calls that already worked. Each
 * call moves from its entry price to the last price before the end. The entry with the best
 * average over at least `minPricedCalls` priced calls wins; ties go to the earlier entry.
 */
export function scoreSeason(input: ScoreInput): SeasonResult {
  const prices = new Map(
    [...input.prices].map(([mint, observed]) => [mint, pricePoints(observed)] as const),
  );
  const unranked = input.entries.map((entry) => {
    const calls = entryCalls(entry, input, prices);
    const changes = calls.flatMap((call) => call.change ?? []);
    return {
      player: entry.player,
      joinedAt: entry.joinedAt,
      calls,
      pricedCalls: changes.length,
      average:
        changes.length === 0
          ? null
          : changes.reduce((sum, change) => sum + change, 0) / changes.length,
      eligible: changes.length >= LEAGUE_RULES.minPricedCalls,
    };
  });
  const standings = unranked
    .toSorted(
      (left, right) =>
        Number(right.eligible) - Number(left.eligible) ||
        (right.average ?? -Infinity) - (left.average ?? -Infinity) ||
        left.joinedAt - right.joinedAt ||
        left.player.localeCompare(right.player),
    )
    .map((standing, index) => ({ rank: index + 1, ...standing }));
  const [first] = standings;
  return {
    rules: LEAGUE_RULES,
    season: input.season,
    standings,
    winner: first?.eligible === true ? first.player : null,
  };
}
