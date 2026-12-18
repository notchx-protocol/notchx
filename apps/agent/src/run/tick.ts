import type { Grade } from '@notchx/grading';
import { lockAt, receiptDay, receiptErrorMessage } from '@notchx/programs';
import type { Season } from '@notchx/programs';

import { parseAddress } from '../clients/chain.ts';

import { exitPlan, PLAYS, rankCandidates } from './strategy.ts';

import type { NotchxApi, RatedToken } from '../clients/api.ts';
import type { AgentChain } from '../clients/chain.ts';
import type { Strategy } from './strategy.ts';
import type { Source, Trace } from './trace.ts';
import type { Address } from '@solana/kit';

/** A call in a season's last two hours may get no hourly price before the season ends. */
const MIN_SECONDS_LEFT = 2 * 3600;
/** Ratings older than this mean the hourly engine has stopped; the agent waits. */
const MAX_RATING_AGE_SECONDS = 2 * 3600;
/** Room for transaction fees and receipt rent on top of the entry fee. */
const FEE_BUFFER_LAMPORTS = 20_000_000n;
/** At most this many checks per open call slot, to stay polite to the API. */
const CHECKS_PER_SLOT = 3;
/** Every call still due is made once bets close within this, so none is missed. */
const CATCH_UP_SECONDS = 2 * 3600;

/**
 * How many of a season's calls are due by `now`: spread evenly from joining until bets close, so
 * the arena moves through the betting window, and all of them in its last two hours. Calls after
 * bets close do not count, so none are due then.
 */
export function callsDue(calls: number, since: number, lock: number, now: number): number {
  if (now >= lock) {
    return 0;
  }
  if (lock - now <= CATCH_UP_SECONDS) {
    return calls;
  }
  const share = (now - since) / Math.max(lock - since, 1);
  return Math.min(calls, Math.max(1, Math.ceil(calls * share)));
}

export type Action = 'join' | 'call' | 'skip' | 'hold' | 'stop';

export interface Decision {
  readonly action: Action;
  readonly reason: string;
  readonly mint?: string;
  readonly symbol?: string;
  /** The figures behind the decision, each from a cited source. */
  readonly figures?: Readonly<Record<string, string | number | null>>;
  /** Ids of the sources in the run record that hold those figures. */
  readonly cites: readonly string[];
  /** Set when the decision sent a transaction. */
  readonly signature?: string;
}

export interface RunRecord {
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly mode: 'live' | 'dry-run';
  readonly player: string | null;
  readonly strategy: Strategy;
  readonly minimum: Grade;
  readonly season: {
    readonly id: number;
    readonly address: string;
    readonly endsAt: string;
  } | null;
  readonly decisions: readonly Decision[];
  readonly sources: readonly Source[];
}

export interface TickOptions {
  readonly api: NotchxApi;
  readonly chain: AgentChain;
  /** Shared with the api and chain, which cite into it. */
  readonly trace: Trace;
  readonly strategy: Strategy;
  readonly minimum: Grade;
  /** Calls to make each season. */
  readonly calls: number;
  /** Decide everything, send nothing. */
  readonly isDryRun: boolean;
  readonly onDecision?: (decision: Decision) => void;
  readonly now?: () => Date;
}

const sol = (lamports: bigint) => Number(lamports) / 1e9;
const isoOf = (unix: number) => new Date(unix * 1000).toISOString();

function tokenFigures(token: RatedToken) {
  return {
    grade: token.grade,
    score: token.score,
    change24hPercent: token.market.priceChangePercent24h,
    liquidityUsd: token.market.reserveUsd,
    volume24hUsd: token.market.volumeUsd24h,
    fdvUsd: token.market.fdvUsd,
    dailyVolatility: token.risk.dailyVolatility,
    poolAgeDays: token.risk.poolAgeDays,
    top10HolderPercent: token.risk.top10HolderPercent,
    turnover: token.risk.turnover,
  };
}

/** One look at the league: join the open season if needed, then fill its call slots. */
export async function tick(options: TickOptions): Promise<RunRecord> {
  const { api, chain, trace, strategy, minimum, isDryRun } = options;
  const now = options.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const firstSource = trace.sources.length;
  const decisions: Decision[] = [];
  let seasonSummary: RunRecord['season'] = null;
  const decide = (decision: Decision) => {
    decisions.push(decision);
    options.onDecision?.(decision);
  };
  const nowSeconds = () => Math.floor(now().getTime() / 1000);

  async function openSeason(): Promise<
    { address: Address; season: Season; cite: string } | undefined
  > {
    const seasons = await api.seasons();
    const latest = seasons.data[0];
    const address = latest === undefined ? undefined : parseAddress(latest.address);
    if (address === undefined) {
      decide({ action: 'stop', reason: 'No league season exists yet.', cites: [seasons.cite] });
      return undefined;
    }
    // The API names the season; Solana says whether it is open.
    const { data: season, cite } = await chain.season(address);
    const left = season === undefined ? 0 : season.endsAt - nowSeconds();
    if (season?.status !== 'open' || left < MIN_SECONDS_LEFT) {
      decide({
        action: 'stop',
        reason:
          season?.status === 'open'
            ? 'The season ends within two hours: a new call might get no price before it ends.'
            : 'The latest season is not open.',
        figures: { status: season?.status ?? null, endsAt: season ? isoOf(season.endsAt) : null },
        cites: [seasons.cite, cite],
      });
      return undefined;
    }
    seasonSummary = { id: season.id, address, endsAt: isoOf(season.endsAt) };
    return { address, season, cite };
  }

  /** The time the wallet joined, joining now if it has not; undefined to stop. */
  async function joinedAt(address: Address, season: Season, seasonCite: string) {
    const entry = await chain.entry(address);
    if (entry.data !== undefined) {
      return entry.data.joinedAt;
    }
    const figures = {
      entryFeeSol: sol(season.entryFee),
      entrants: season.entrants,
      potSol: sol(season.pot),
      endsAt: isoOf(season.endsAt),
    };
    const cites = [seasonCite, entry.cite];
    if (nowSeconds() >= lockAt(season)) {
      decide({
        action: 'stop',
        reason: 'Entries closed at the season’s halfway point; the agent waits for the next one.',
        figures,
        cites,
      });
      return;
    }
    if (chain.player !== undefined) {
      const balance = await chain.balance();
      cites.push(balance.cite);
      if (balance.data < season.entryFee + FEE_BUFFER_LAMPORTS) {
        decide({
          action: 'stop',
          reason:
            'The wallet cannot cover the entry fee and fees. Fund it at https://faucet.solana.com.',
          figures: { ...figures, balanceSol: sol(balance.data) },
          cites,
        });
        return;
      }
    }
    const signature = isDryRun ? undefined : await chain.join(address);
    decide({
      action: 'join',
      reason: `Join season ${String(season.id)} with test SOL.`,
      figures,
      cites,
      ...(signature !== undefined && { signature }),
    });
    return nowSeconds();
  }

  async function hasCalled(token: RatedToken, ratingsCite: string): Promise<boolean> {
    const mint = parseAddress(token.address);
    if (mint === undefined) {
      return false;
    }
    const base = { mint, symbol: token.symbol, figures: tokenFigures(token) };
    const check = await api.check(mint, minimum);
    const cites = [ratingsCite, check.cite];
    if (check.data.verdict !== 'pass' || check.data.attestation === null) {
      const reasons = check.data.reasons.length > 0 ? check.data.reasons : ['no_live_attestation'];
      decide({ action: 'skip', reason: `Check failed: ${reasons.join(', ')}.`, ...base, cites });
      return false;
    }
    const exits = exitPlan(token, strategy);
    const takeProfitPercent = exits.takeProfitBps / 100;
    const stopLossPercent = exits.stopLossBps / 100;
    try {
      const signature = isDryRun ? undefined : await chain.call(mint, exits);
      decide({
        action: 'call',
        reason: `Passes the ${minimum} check, with ${PLAYS[strategy].reason}. Takes profit at +${String(takeProfitPercent)}% and stops at -${String(stopLossPercent)}%.`,
        ...base,
        figures: { ...base.figures, takeProfitPercent, stopLossPercent },
        cites,
        ...(signature !== undefined && { signature }),
      });
      return true;
    } catch (error) {
      const reason = receiptErrorMessage(error);
      if (reason === undefined) {
        // Not the program's refusal, so the call may have landed: calling another token now could
        // spend two. Stop here; the next run reads this wallet's receipts from Solana.
        throw error;
      }
      decide({ action: 'skip', reason: `The call failed: ${reason}`, ...base, cites });
      return false;
    }
  }

  async function play(): Promise<void> {
    const open = await openSeason();
    if (open === undefined) {
      return;
    }
    const ratings = await api.ratings();
    const asOf = ratings.data.run?.asOf;
    if (asOf === undefined || nowSeconds() - Date.parse(asOf) / 1000 > MAX_RATING_AGE_SECONDS) {
      decide({
        action: 'stop',
        reason:
          'NotchX ratings are missing or more than two hours old; the agent does not act on stale data.',
        figures: { ratingsAsOf: asOf ?? null },
        cites: [ratings.cite],
      });
      return;
    }
    const since = await joinedAt(open.address, open.season, open.cite);
    if (since === undefined) {
      return;
    }
    // Every call this season counts, also on tokens that have since left the ratings.
    const receipts = await chain.receipts();
    const madeThisSeason = receipts.data.filter(
      (receipt) => receipt.postedAt >= since && receipt.postedAt < open.season.endsAt,
    ).length;
    const lock = lockAt(open.season);
    const due = callsDue(options.calls, since, lock, nowSeconds());
    let slots = due - madeThisSeason;
    // A token counts once a season, and the program takes one receipt per token a UTC day.
    const today = receiptDay(nowSeconds());
    const called = receipts.data.filter(
      (receipt) =>
        receipt.postedAt >= open.season.startsAt || receiptDay(receipt.postedAt) === today,
    );
    const ranked = rankCandidates(ratings.data.ratings, {
      strategy,
      minimum,
      called: new Set(called.map((receipt) => receipt.mint)),
    });
    if (slots <= 0 || ranked.length === 0) {
      let reason = `No token at or above ${minimum} that passes the rug screens and this wallet has not called this season.`;
      if (madeThisSeason >= options.calls) {
        reason = 'This season already has all its calls.';
      } else if (nowSeconds() >= lock) {
        reason = 'Bets are closed: a call now would not count this season.';
      } else if (slots <= 0) {
        reason = 'The next call is due later: calls are spread until bets close.';
      }
      decide({
        action: 'hold',
        reason,
        figures: {
          callsThisSeason: madeThisSeason,
          callsDue: due,
          betsCloseAt: isoOf(lock),
          candidates: ranked.length,
        },
        cites: [ratings.cite, receipts.cite],
      });
      return;
    }
    const shortlist = ranked.slice(0, slots * CHECKS_PER_SLOT);
    for (const token of shortlist) {
      if (slots === 0) {
        break;
      }
      // eslint-disable-next-line no-await-in-loop -- one check and call at a time: each depends on the slots left.
      if (await hasCalled(token, ratings.cite)) {
        slots -= 1;
      }
    }
  }

  try {
    await play();
  } catch (error) {
    // Fail closed: an error stops this run; the next one starts from Solana again.
    decide({
      action: 'stop',
      reason: `Stopped: ${error instanceof Error ? error.message : 'unknown error'}`,
      cites: [],
    });
  }
  return {
    startedAt,
    finishedAt: now().toISOString(),
    mode: isDryRun ? 'dry-run' : 'live',
    player: chain.player ?? null,
    strategy,
    minimum,
    season: seasonSummary,
    decisions,
    sources: trace.sources.slice(firstSource),
  };
}
