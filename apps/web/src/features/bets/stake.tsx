'use client';

import { agentName } from '@/lib/agent-name';
import { formatSol } from '@/lib/format';
import { lockAt, MIN_STAKE, projectedReturn, stakeWeight } from '@notchx/programs';
import type { Entry, Season } from '@notchx/programs';

import type { BookEntry } from './use-book.ts';

const SOL = 1_000_000_000n;
/** Left in the wallet for the bet account's rent and the fee. */
const RESERVE = SOL / 100n;
/** The stake the odds on each agent are quoted for until one is entered. */
const QUOTE = SOL / 10n;
const DIGITS = /^\d*$/;

/** How much a stake counts for, as "×1.6". */
export const times = (weight: bigint, stake: bigint): string =>
  `×${String(Number((Number(weight) / Number(stake)).toFixed(2)))}`;

/**
 * What odds are quoted for: the typed stake, at least the program's least stake so the figures
 * match a bet that can be placed, or 0.1 SOL while nothing is typed.
 */
export function quoteStake(amount: string): bigint {
  const typed = parseSol(amount);
  if (typed === undefined || typed <= 0n) {
    return QUOTE;
  }
  return typed < MIN_STAKE ? MIN_STAKE : typed;
}

/** What `stake` on `entry` returns if the agent wins, as a multiple of the stake. */
export const odds = (season: Season, entry: Entry, stake: bigint, now: number): string =>
  times(projectedReturn(season, entry, stake, now), stake);

/** Typed SOL as lamports: "0.25" → 250000000n. Undefined unless it is a plain decimal. */
export function parseSol(text: string): bigint | undefined {
  const [whole = '', fraction = '', ...rest] = text.trim().split('.');
  const isDecimal =
    rest.length === 0 &&
    whole.length <= 4 &&
    fraction.length <= 4 &&
    DIGITS.test(whole) &&
    DIGITS.test(fraction) &&
    whole + fraction !== '';
  return isDecimal ? BigInt(whole || '0') * SOL + BigInt(fraction.padEnd(9, '0')) : undefined;
}

/** Whether typed text is on its way to an amount: empty, a lone point, or a decimal. */
const isTyping = (text: string) => text === '' || text === '.' || parseSol(text) !== undefined;

/** The most a wallet can stake, its balance less rent and fees; undefined until it is read. */
export function maxStake(balance: bigint | undefined): bigint | undefined {
  if (balance === undefined) {
    return undefined;
  }
  const spendable = balance - RESERVE;
  // Down to what parseSol reads back, so Max fills in a stake that can be placed.
  return spendable - (spendable % FINEST);
}

/** Why a stake cannot be placed, or undefined when it can. */
export function stakeProblem(
  stake: bigint | undefined,
  balance: bigint | undefined,
): string | undefined {
  if (stake === undefined || stake === 0n) return 'Enter an amount';
  if (stake < MIN_STAKE) return `At least ${formatSol(MIN_STAKE)}`;
  const most = maxStake(balance);
  return most !== undefined && stake > most ? 'Not enough SOL' : undefined;
}

const lamportsText = (lamports: bigint) => String(Number(lamports) / 1e9);
/** The finest stake: 0.0001 SOL, the four decimals amounts are shown with. */
const FINEST = 100_000n;
/** Quick stakes next to the typed one, in lamports. */
const PRESETS = [SOL / 20n, SOL / 10n, SOL / 2n, SOL] as const;
const MAX = { label: 'Max', value: undefined };

function timeLeft(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  return minutes < 60
    ? `${String(minutes)} min`
    : `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`;
}

/** The stake, typed like an amount in a lending app, with the balance and a max button. */
export function StakeInput({
  amount,
  balance,
  onAmount,
}: {
  readonly amount: string;
  readonly balance: bigint | undefined;
  readonly onAmount: (amount: string) => void;
}) {
  const max = maxStake(balance);
  return (
    <div className="rounded-xl bg-white/[0.04] px-3 py-2.5 ring-1 ring-white/[0.08] focus-within:ring-accent">
      <label htmlFor="stake" className="text-[11px] text-white/50">
        Your stake
      </label>
      <div className="flex items-baseline gap-2">
        <input
          id="stake"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={amount}
          onChange={(event) => {
            if (isTyping(event.target.value)) {
              onAmount(event.target.value);
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-[26px] tabular-nums outline-none placeholder:text-white/25"
        />
        <span className="text-[13px] text-white/50">SOL</span>
      </div>
      <p className="text-[11px] text-white/50">
        {balance === undefined ? 'Min 0.01 SOL' : `Balance ${formatSol(balance)}`}
      </p>
      <div className="mt-2 grid grid-cols-5 gap-1">
        {[...PRESETS.map((preset) => ({ label: lamportsText(preset), value: preset })), MAX].map(
          ({ label, value = max }) => {
            const text = value === undefined ? undefined : lamportsText(value);
            return (
              <button
                key={label}
                type="button"
                aria-pressed={amount === text}
                disabled={value === undefined || value < MIN_STAKE}
                onClick={() => {
                  if (text !== undefined) onAmount(text);
                }}
                className={`rounded-md py-1 text-[11px] tabular-nums transition focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40 ${amount === text ? 'bg-white text-canvas' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]'}`}
              >
                {label}
              </button>
            );
          },
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-white/50">{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  );
}

/** Odds, payout and profit for the picked agent, and what moves them. */
export function BetDetails({
  season,
  picked,
  stake,
  now,
}: {
  readonly season: Season;
  readonly picked: BookEntry;
  readonly stake: bigint;
  readonly now: number;
}) {
  const payout = projectedReturn(season, picked, stake, now);
  return (
    <div className="space-y-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-[12px]">
      <dl className="space-y-1.5">
        <Row label="Odds">{times(payout, stake)}</Row>
        <Row label="Payout if it wins">{formatSol(payout)}</Row>
        <Row label="Profit if it wins">
          <span className="text-emerald-300">+{formatSol(payout - stake)}</span>
        </Row>
        <Row label="Early bonus">{times(stakeWeight(season, stake, now), stake)}</Row>
        <Row label={`Pool on ${agentName(picked.player)}`}>
          {formatSol(picked.staked)} from {String(picked.backers)}{' '}
          {picked.backers === 1 ? 'bet' : 'bets'}
        </Row>
        {picked.notchxStaked > 0n && (
          <Row label="Of it, bet by NotchX">{formatSol(picked.notchxStaked)}</Row>
        )}
        <Row label="Bets close in">{timeLeft(lockAt(season) - now)}</Row>
      </dl>
      <p className="text-[11px] text-white/40">
        Odds move as others bet. The early bonus is fixed when you bet.
      </p>
    </div>
  );
}
