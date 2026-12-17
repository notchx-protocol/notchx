import { lockAt } from './payouts.ts';

/**
 * How seasons that started before `LEAGUE_RULES.from` are scored: from NotchX's hourly prices,
 * each call held to the end, by the mean change of the calls.
 */
export const HOURLY_RULES = {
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

/** Rules every season from `from` on is scored by, published with every result. */
export const LEAGUE_RULES = {
  version: 'league-v1',
  /** Seasons that start at this Unix time or later: 2026-12-18 00:00 UTC. */
  from: 1_797_552_000,
  /** Prices are the 5-minute candles NotchX records of each token's main pool. */
  candleSeconds: 300,
  /** A call enters at the open of the first candle that opens at least this long after it. */
  entryDelaySeconds: 300,
  /**
   * A call that reaches neither of its exits leaves at the mean close of its candles over this
   * long before the end, so a pump in the last hours moves it little.
   */
  exitWindowSeconds: 6 * 60 * 60,
  /** The most one call can score, in percent points, so one lucky ticket cannot carry a season. */
  maxChange: 500,
  /** Tokens with an entry price an entry needs to win. Each token counts once: its first call. */
  minPricedCalls: 3,
  /**
   * Every entry plays with this many equal stakes. Its first calls take them, the rest of its
   * calls do not count, and a stake it leaves unused stays in cash at 0%. Its return is the sum of
   * its calls' changes over this.
   */
  slots: 10,
} as const;

export type LeagueRules = typeof HOURLY_RULES | typeof LEAGUE_RULES;

export interface LeaguePrice {
  /** ISO timestamp of the NotchX run that recorded the price. */
  readonly observedAt: string;
  readonly priceUsd: number;
}

/** A 5-minute candle of a token's main pool, in USD. */
export interface LeagueCandle {
  /** Open time, Unix seconds. */
  readonly startAt: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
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
    /** Basis points above the entry price; null or absent for none. */
    readonly takeProfitBps?: number | null;
    /** Basis points below the entry price; null or absent for none. */
    readonly stopLossBps?: number | null;
  }[];
  /** NotchX's hourly prices by mint: what seasons before `LEAGUE_RULES.from` are scored by. */
  readonly prices: ReadonlyMap<string, readonly LeaguePrice[]>;
  /** NotchX's 5-minute candles by mint, oldest first: what later seasons are scored by. */
  readonly candles?: ReadonlyMap<string, readonly LeagueCandle[]>;
}

export interface PricePoint {
  /** Unix seconds. */
  readonly at: number;
  readonly priceUsd: number;
}

/** How a call scored under `LEAGUE_RULES` left: at one of its exits, or at the end. */
export type ExitBy = 'take_profit' | 'stop_loss' | 'end';

export interface ScoredCall {
  readonly receipt: string;
  readonly mint: string;
  readonly postedAt: number;
  /** Null until NotchX records a price at least `entryDelaySeconds` after the receipt. */
  readonly entry: PricePoint | null;
  /**
   * Where the call left: at an exit it reached, timed at the candle it was reached in, or else
   * the mean price over the last `exitWindowSeconds` before the end, from the entry on, timed at
   * the last of them. Without prices in that window, the last price before the end.
   */
  readonly exit: PricePoint | null;
  /** Percent points from entry to exit, at most `maxChange`. */
  readonly change: number | null;
  /** Under `LEAGUE_RULES` only: the exits the receipt fixed, in basis points, null for none. */
  readonly takeProfitBps?: number | null;
  readonly stopLossBps?: number | null;
  /** Under `LEAGUE_RULES` only: how the call left, null until it is priced. */
  readonly exitBy?: ExitBy | null;
}

export interface Standing {
  readonly rank: number;
  readonly player: string;
  readonly joinedAt: number;
  readonly calls: readonly ScoredCall[];
  readonly pricedCalls: number;
  /**
   * The entry's score in percent points, null before any call is priced: under `LEAGUE_RULES`
   * the return of its `slots` equal stakes, under `HOURLY_RULES` the mean change of its calls.
   */
  readonly average: number | null;
  /** Whether the entry made enough priced calls to win. */
  readonly eligible: boolean;
}

export interface SeasonResult {
  readonly rules: LeagueRules;
  readonly season: ScoreInput['season'];
  readonly standings: readonly Standing[];
  /** The best eligible entry, or null when no entry is eligible. */
  readonly winner: string | null;
}

type Receipt = ScoreInput['receipts'][number];
type Unranked = Omit<Standing, 'rank'>;

const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** Whether a season is scored by `LEAGUE_RULES` rather than `HOURLY_RULES`. */
export const isScoredByCandles = (season: { readonly startsAt: number }): boolean =>
  season.startsAt >= LEAGUE_RULES.from;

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

/** Percent points from `entry` to `exit`, at most `maxChange`. Entered at zero, all was lost. */
export const percentChange = (entry: number, exit: number): number =>
  Math.min(entry > 0 ? (exit / entry - 1) * 100 : -100, LEAGUE_RULES.maxChange);

/** The mean of `points` from `from` on, timed at the last; without any, the last point. */
function meanFrom(points: readonly PricePoint[], from: number, fallback: PricePoint): PricePoint {
  const last = points.filter((point) => point.at >= from);
  if (last.length === 0) {
    return points.at(-1) ?? fallback;
  }
  return {
    at: last.at(-1)?.at ?? fallback.at,
    priceUsd: last.reduce((sum, point) => sum + point.priceUsd, 0) / last.length,
  };
}

/**
 * The entry's receipts from when it joined (or the season started) until bets closed, oldest
 * first, one per token: calling a token again does not count it twice. Later calls do not count,
 * so an agent cannot lose on purpose once its backers are locked in.
 */
function entryReceipts(entry: ScoreInput['entries'][number], input: ScoreInput): Receipt[] {
  const from = Math.max(entry.joinedAt, input.season.startsAt);
  const until = lockAt(input.season);
  const seen = new Set<string>();
  return input.receipts
    .filter(
      (receipt) =>
        receipt.caller === entry.player && receipt.postedAt >= from && receipt.postedAt < until,
    )
    .toSorted(
      (left, right) => left.postedAt - right.postedAt || left.mint.localeCompare(right.mint),
    )
    .filter((receipt) => !seen.has(receipt.mint) && seen.add(receipt.mint));
}

function hourlyCall(receipt: Receipt, prices: readonly PricePoint[], endsAt: number): ScoredCall {
  const entryAt = receipt.postedAt + HOURLY_RULES.entryDelaySeconds;
  const window = prices.filter((point) => point.at <= endsAt);
  const entry = window.find((point) => point.at >= entryAt) ?? null;
  const exit =
    entry === null
      ? null
      : meanFrom(
          window,
          Math.max(entry.at, endsAt - HOURLY_RULES.exitWindowSeconds),
          window.at(-1) ?? entry,
        );
  return {
    receipt: receipt.address,
    mint: receipt.mint,
    postedAt: receipt.postedAt,
    entry,
    exit,
    change: entry === null || exit === null ? null : percentChange(entry.priceUsd, exit.priceUsd),
  };
}

/** Each entry's calls held to the end, and the mean change of the priced ones. */
function hourlyStandings(input: ScoreInput): Unranked[] {
  const prices = new Map(
    [...input.prices].map(([mint, observed]) => [mint, pricePoints(observed)] as const),
  );
  return input.entries.map((entry) => {
    const calls = entryReceipts(entry, input).map((receipt) =>
      hourlyCall(receipt, prices.get(receipt.mint) ?? [], input.season.endsAt),
    );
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
      eligible: changes.length >= HOURLY_RULES.minPricedCalls,
    };
  });
}

/**
 * Where a call held through `held` left. A candle that reaches the stop loss exits there, or at
 * its open when it opened below it; one that reaches the take profit exits at it. When one candle
 * reaches both, the stop counts, as the order inside a candle is unknown.
 */
function candleExit(
  entryPrice: number,
  held: readonly LeagueCandle[],
  exits: { readonly takeProfitBps: number | null; readonly stopLossBps: number | null },
  endsAt: number,
): { exit: PricePoint; exitBy: ExitBy } {
  const takeProfit =
    exits.takeProfitBps === null ? Infinity : entryPrice * (1 + exits.takeProfitBps / 10_000);
  const stopLoss =
    exits.stopLossBps === null ? -Infinity : entryPrice * (1 - exits.stopLossBps / 10_000);
  for (const candle of held) {
    if (candle.low <= stopLoss) {
      return {
        exit: { at: candle.startAt, priceUsd: Math.min(candle.open, stopLoss) },
        exitBy: 'stop_loss',
      };
    }
    if (candle.high >= takeProfit) {
      return { exit: { at: candle.startAt, priceUsd: takeProfit }, exitBy: 'take_profit' };
    }
  }
  const closes = held.map((candle) => ({ at: candle.startAt, priceUsd: candle.close }));
  const from = Math.max(held[0]?.startAt ?? endsAt, endsAt - LEAGUE_RULES.exitWindowSeconds);
  return {
    exit: meanFrom(closes, from, { at: held[0]?.startAt ?? endsAt, priceUsd: entryPrice }),
    exitBy: 'end',
  };
}

function candleCall(
  receipt: Receipt,
  candles: readonly LeagueCandle[],
  endsAt: number,
): ScoredCall {
  const exits = {
    takeProfitBps: receipt.takeProfitBps ?? null,
    stopLossBps: receipt.stopLossBps ?? null,
  };
  const base = { receipt: receipt.address, mint: receipt.mint, postedAt: receipt.postedAt };
  const entryAt = receipt.postedAt + LEAGUE_RULES.entryDelaySeconds;
  // Only candles that closed by the end: one still open then holds prices from after it.
  const held = candles.filter(
    (candle) => candle.startAt >= entryAt && candle.startAt + LEAGUE_RULES.candleSeconds <= endsAt,
  );
  const [first] = held;
  if (first === undefined) {
    return { ...base, entry: null, exit: null, change: null, ...exits, exitBy: null };
  }
  const entry = { at: first.startAt, priceUsd: first.open };
  const { exit, exitBy } = candleExit(entry.priceUsd, held, exits, endsAt);
  return {
    ...base,
    entry,
    exit,
    change: percentChange(entry.priceUsd, exit.priceUsd),
    ...exits,
    exitBy,
  };
}

/** Usable candles in time order: every price finite and not negative. */
function usableCandles(candles: readonly LeagueCandle[] | undefined): LeagueCandle[] {
  return (candles ?? [])
    .filter(({ startAt, open, high, low, close }) =>
      [startAt, open, high, low, close].every((value) => Number.isFinite(value) && value >= 0),
    )
    .toSorted((left, right) => left.startAt - right.startAt);
}

/** Each entry's first `slots` calls, and the return of `slots` equal stakes on them. */
function candleStandings(input: ScoreInput): Unranked[] {
  const candles = new Map(
    [...(input.candles ?? [])].map(([mint, recorded]) => [mint, usableCandles(recorded)] as const),
  );
  return input.entries.map((entry) => {
    const calls = entryReceipts(entry, input)
      .slice(0, LEAGUE_RULES.slots)
      .map((receipt) => candleCall(receipt, candles.get(receipt.mint) ?? [], input.season.endsAt));
    const changes = calls.flatMap((call) => call.change ?? []);
    return {
      player: entry.player,
      joinedAt: entry.joinedAt,
      calls,
      pricedCalls: changes.length,
      average:
        changes.length === 0
          ? null
          : changes.reduce((sum, change) => sum + change, 0) / LEAGUE_RULES.slots,
      eligible: changes.length >= LEAGUE_RULES.minPricedCalls,
    };
  });
}

/**
 * Scores a season. An entry's calls are its receipts posted from when it joined (and the
 * season started) until bets closed, so nobody joins on calls that already worked or steers a
 * locked pool, and each token counts once.
 *
 * From `LEAGUE_RULES.from`, each call enters at the first 5-minute candle after it and leaves at
 * the first exit its receipt fixed that a candle reaches, or else at the mean close of the
 * season's last hours, capped at `maxChange`. An entry's first `slots` calls are equal stakes and
 * its return is their sum over `slots`. Earlier seasons keep `HOURLY_RULES`: hourly prices, every
 * call held to the end, and the mean change.
 *
 * The entry with the best score over at least `minPricedCalls` priced calls wins; ties go to the
 * earlier entry.
 */
export function scoreSeason(input: ScoreInput): SeasonResult {
  const isCandleSeason = isScoredByCandles(input.season);
  const unranked = isCandleSeason ? candleStandings(input) : hourlyStandings(input);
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
    rules: isCandleSeason ? LEAGUE_RULES : HOURLY_RULES,
    season: input.season,
    standings,
    winner: first?.eligible === true ? first.player : null,
  };
}
