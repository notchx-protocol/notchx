import { lockAt } from './payouts.ts';
/** Rules every season is scored by, published with every result. */
export const LEAGUE_RULES = {
  version: 'league-v1',
  /** A call's entry price is the first hourly price at least this long after its receipt. */
  entryDelaySeconds: 300,
  /**
   * A call's exit price is the mean of its prices over this long before the end, so a pump in
   * the last hours moves it little.
   */
  exitWindowSeconds: 6 * 60 * 60,
  /** The most one call can score, in percent points, so one lucky ticket cannot carry a season. */
  maxChange: 500,
  /** Tokens with an entry price an entry needs to win. Each token counts once: its first call. */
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
  /**
   * The mean price over the last `exitWindowSeconds` before the end, from the entry on, timed at
   * the last of them; without prices in that window, the last price before the end.
   */
  readonly exit: PricePoint | null;
  /** Percent points from entry to exit, at most `maxChange`. */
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
  Math.min(entry > 0 ? (exit / entry - 1) * 100 : -100, LEAGUE_RULES.maxChange);

/** The exit of a call entered at `entry`, from the season's prices up to the end. */
function exitPoint(entry: PricePoint, window: readonly PricePoint[], endsAt: number): PricePoint {
  const from = Math.max(entry.at, endsAt - LEAGUE_RULES.exitWindowSeconds);
  const last = window.filter((point) => point.at >= from);
  if (last.length === 0) {
    return window.at(-1) ?? entry;
  }
  return {
    at: last.at(-1)?.at ?? entry.at,
    priceUsd: last.reduce((sum, point) => sum + point.priceUsd, 0) / last.length,
  };
}

function scoreCall(
  receipt: ScoreInput['receipts'][number],
  prices: readonly PricePoint[],
  endsAt: number,
): ScoredCall {
  const entryAt = receipt.postedAt + LEAGUE_RULES.entryDelaySeconds;
  const window = prices.filter((point) => point.at <= endsAt);
  const entry = window.find((point) => point.at >= entryAt) ?? null;
  const exit = entry === null ? null : exitPoint(entry, window, endsAt);
  return {
    receipt: receipt.address,
    mint: receipt.mint,
    postedAt: receipt.postedAt,
    entry,
    exit,
    change: entry === null || exit === null ? null : percentChange(entry.priceUsd, exit.priceUsd),
  };
}

/**
 * The entry's receipts from when it joined (or the season started) until bets closed, one per
 * token: calling a token again does not count it twice. Later calls do not count, so an agent
 * cannot lose on purpose once its backers are locked in.
 */
function entryCalls(
  entry: ScoreInput['entries'][number],
  input: ScoreInput,
  prices: ReadonlyMap<string, readonly PricePoint[]>,
): ScoredCall[] {
  const { startsAt, endsAt } = input.season;
  const from = Math.max(entry.joinedAt, startsAt);
  const until = lockAt(input.season);
  const own = input.receipts.filter(
    (receipt) =>
      receipt.caller === entry.player && receipt.postedAt >= from && receipt.postedAt < until,
  );
  const seen = new Set<string>();
  return own
    .toSorted(
      (left, right) => left.postedAt - right.postedAt || left.mint.localeCompare(right.mint),
    )
    .filter((receipt) => !seen.has(receipt.mint) && seen.add(receipt.mint))
    .map((receipt) => scoreCall(receipt, prices.get(receipt.mint) ?? [], endsAt));
}

/**
 * Scores a season. An entry's calls are its receipts posted from when it joined (and the
 * season started) until bets closed, so nobody joins on calls that already worked or steers a
 * locked pool, and each
 * token counts once. Each call moves from its entry price to the mean price of the season's last
 * hours, capped at `maxChange`. The entry with the best average over at least `minPricedCalls`
 * priced calls wins; ties go to the earlier entry.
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
