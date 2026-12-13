'use client';

import { address, createSolanaRpc, isAddress } from '@solana/kit';
import { createContext, use, useEffect, useState } from 'react';

import { Row } from '@/components/detail-layout';
import { GradeBadge } from '@/components/grade-badge';
import { shortAddress } from '@/lib/format';
import { GRADES, gradeRank } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import {
  accountBytes,
  attestationAddress,
  CALL_PROGRAM,
  CALL_SIZE,
  callAddress,
  callErrorMessage,
  collectInstruction,
  decodeCall,
  decodePosition,
  formatSol,
  MAX_DURATION_DAYS,
  openInstruction,
  parseSol,
  payout,
  positionAddress,
  settleInstruction,
  stakeInstruction,
} from './program.ts';
import { connect, signAndSend, useSigningWallets } from './wallet.ts';

import type { GradeCall, Outcome, Stakes } from './program.ts';
import type { TeamWallet } from './team-wallets.ts';
import type { Connection, SigningWallet } from './wallet.ts';
import type { Address, Base58EncodedBytes, Instruction } from '@solana/kit';
import type { ReactNode, SubmitEvent } from 'react';

const DAY_SECONDS = 86_400;
const DEADLINE_DAYS = [7, 30, MAX_DURATION_DAYS] as const;
const FAUCET_URL = 'https://faucet.solana.com';
const NEW_CALL = 'new';
const STAKE_INPUT = 'call-stake';
const DATE = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const PRIMARY =
  'inline-flex h-11 items-center justify-center rounded-lg bg-accent px-5 text-[15px] text-white transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60';
const SELECT =
  'max-w-full rounded-md bg-white/[0.06] py-1 pr-1 pl-2 text-[13px] text-white ring-1 ring-white/10 ring-inset focus:ring-accent focus:outline-none';

interface Listing {
  readonly calls: readonly GradeCall[];
  /** The connected wallet's stakes in each call, by call address. */
  readonly positions: ReadonlyMap<Address, Stakes>;
  /** Lamports in the connected wallet. */
  readonly balance: bigint | undefined;
  /** Unix seconds when the accounts were read. */
  readonly readAt: number;
}

/** Where a message shows: next to the action that caused it. */
type Place = 'panel' | 'list';

interface Notice {
  readonly place: Place;
  readonly isError: boolean;
  readonly text: string;
  readonly signature?: string;
}

type Build = (owner: Address) => Promise<Instruction[]>;

interface CallsState {
  readonly mint: Address;
  readonly grade: Grade;
  readonly rpcUrl: string;
  readonly wallets: readonly SigningWallet[];
  readonly connection: Connection | undefined;
  readonly listing: Listing | 'failed' | undefined;
  readonly notice: Notice | undefined;
  readonly busy: string | undefined;
  /** The call the panel stakes on: a call address, NEW_CALL, or undefined for the default. */
  readonly selected: string | undefined;
  readonly select: (call: string) => void;
  readonly connectTo: (wallet: SigningWallet) => void;
  readonly disconnect: () => void;
  readonly fail: (place: Place, text: string) => void;
  readonly run: (place: Place, key: string, success: string, build: Build) => void;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

async function loadListing(
  rpcUrl: string,
  mint: Address,
  owner: Address | undefined,
): Promise<Listing> {
  const rpc = createSolanaRpc(rpcUrl);
  const [accounts, balance] = await Promise.all([
    rpc
      .getProgramAccounts(CALL_PROGRAM, {
        encoding: 'base64',
        filters: [
          { dataSize: BigInt(CALL_SIZE) },
          {
            memcmp: { offset: 8n, bytes: mint as string as Base58EncodedBytes, encoding: 'base58' },
          },
        ],
      })
      .send(),
    owner === undefined ? undefined : rpc.getBalance(owner).send(),
  ]);
  const readAt = nowSeconds();
  const calls = accounts
    .flatMap(({ pubkey, account }) => decodeCall(pubkey, accountBytes(account.data[0])) ?? [])
    // Open calls first, then by deadline.
    .toSorted(
      (left, right) =>
        Number(left.outcome !== 'open') - Number(right.outcome !== 'open') ||
        left.deadline - right.deadline,
    );
  if (owner === undefined || calls.length === 0) {
    return { calls, positions: new Map(), balance: balance?.value, readAt };
  }
  const addresses = await Promise.all(calls.map((call) => positionAddress(call.address, owner)));
  const { value } = await rpc.getMultipleAccounts(addresses, { encoding: 'base64' }).send();
  const positions = new Map(
    calls.flatMap((call, index) => {
      const account = value[index];
      const position = account ? decodePosition(accountBytes(account.data[0])) : undefined;
      return position === undefined ? [] : [[call.address, position] as const];
    }),
  );
  return { calls, positions, balance: balance?.value, readAt };
}

/** A call still taking stakes: open, before its deadline, and the grade below its target. */
function isLive(call: GradeCall, grade: Grade, now: number): boolean {
  return (
    call.outcome === 'open' && now < call.deadline && gradeRank(grade) > gradeRank(call.target)
  );
}

function describeError(error: unknown): string {
  const text = error instanceof Error ? error.message : 'Something went wrong.';
  const fallback = /reject|cancel|denied/i.test(text) ? 'Cancelled in the wallet.' : text;
  return callErrorMessage(error) ?? fallback;
}

/** Midnight UTC about `days` from now: holders who pick the same terms meet in one call. */
function deadlineIn(days: number): number {
  return Math.floor((nowSeconds() + days * DAY_SECONDS) / DAY_SECONDS) * DAY_SECONDS;
}

const explorerAddress = (account: string) =>
  `https://explorer.solana.com/address/${account}?cluster=devnet`;

const formatDeadline = (call: Pick<GradeCall, 'deadline'>) => DATE.format(call.deadline * 1000);

async function stakeOn(input: {
  call: Address;
  mint: Address;
  owner: Address;
  lamports: bigint;
  isBack: boolean;
}): Promise<Instruction> {
  return stakeInstruction({
    ...input,
    attestation: await attestationAddress(input.mint),
    position: await positionAddress(input.call, input.owner),
  });
}

const CallsContext = createContext<CallsState | undefined>(undefined);

function useCalls(): CallsState {
  const state = use(CallsContext);
  if (state === undefined) {
    throw new Error('Grade-call parts render inside GradeCallsProvider.');
  }
  return state;
}

/**
 * Wallet, accounts and messages shared by the side panel, where holders take a side, and
 * the list of calls in the page's overview.
 */
export function GradeCallsProvider({
  mint,
  grade,
  rpcUrl,
  children,
}: {
  readonly mint: string;
  /** The grade in the token's current attestation. */
  readonly grade: Grade;
  readonly rpcUrl: string;
  readonly children: ReactNode;
}) {
  const wallets = useSigningWallets();
  const [connection, setConnection] = useState<Connection>();
  const [listing, setListing] = useState<Listing | 'failed'>();
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const [reloads, setReloads] = useState(0);
  const owner = connection === undefined ? undefined : address(connection.account.address);

  useEffect(() => {
    let isCurrent = true;
    async function load() {
      try {
        const next = await loadListing(rpcUrl, address(mint), owner);
        if (isCurrent) {
          setListing(next);
        }
      } catch {
        if (isCurrent) {
          setListing('failed');
        }
      }
    }
    void load();
    return () => {
      isCurrent = false;
    };
  }, [rpcUrl, mint, owner, reloads]);

  async function execute(place: Place, key: string, success: string, build: Build) {
    if (connection === undefined) {
      return;
    }
    setBusy(key);
    setNotice(undefined);
    try {
      const instructions = await build(address(connection.account.address));
      const signature = await signAndSend(connection, rpcUrl, instructions);
      setNotice({ place, isError: false, text: success, signature });
      setReloads((count) => count + 1);
    } catch (error) {
      setNotice({ place, isError: true, text: describeError(error) });
    } finally {
      setBusy(undefined);
    }
  }

  async function connectTo(wallet: SigningWallet) {
    try {
      setConnection(await connect(wallet));
    } catch (error) {
      setNotice({ place: 'panel', isError: true, text: describeError(error) });
    }
  }

  const state: CallsState = {
    mint: address(mint),
    grade,
    rpcUrl,
    wallets,
    connection,
    listing,
    notice,
    busy,
    selected,
    select: setSelected,
    connectTo: (wallet) => {
      void connectTo(wallet);
    },
    disconnect: () => {
      setConnection(undefined);
    },
    fail: (place, text) => {
      setNotice({ place, isError: true, text });
    },
    run: (place, key, success, build) => {
      void execute(place, key, success, build);
    },
  };
  return <CallsContext value={state}>{children}</CallsContext>;
}

/** The latest result of an action, announced to screen readers where it happened. */
function NoticeLine({ place, className }: { readonly place: Place; readonly className: string }) {
  const { notice } = useCalls();
  return (
    <div aria-live="polite">
      {notice?.place === place && (
        <p
          className={`${className} text-[13px] ${notice.isError ? 'text-red-300' : 'text-emerald-300'}`}
        >
          {notice.text}{' '}
          {notice.signature !== undefined && (
            <a
              href={`https://explorer.solana.com/tx/${notice.signature}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent"
            >
              View transaction ↗
            </a>
          )}
        </p>
      )}
    </div>
  );
}

/** The panel's submit button, or a way to connect a wallet first, and the wallet's status. */
function PanelAction({
  label,
  isAttested,
}: {
  readonly label: string;
  readonly isAttested: boolean;
}) {
  const { wallets, connection, busy, connectTo, disconnect } = useCalls();
  let action: ReactNode;
  if (connection !== undefined) {
    action = (
      <button
        type="submit"
        disabled={busy !== undefined || !isAttested}
        className={`${PRIMARY} w-full`}
      >
        {busy === 'stake' ? 'Waiting for Solana…' : label}
      </button>
    );
  } else if (wallets.length === 0) {
    action = (
      <p className="text-[13px] text-white/65">
        Install Phantom, Solflare or Backpack to take part.
      </p>
    );
  } else {
    action = (
      <div className="grid gap-2">
        {wallets.map((wallet) => (
          <button
            key={wallet.name}
            type="button"
            onClick={() => {
              connectTo(wallet);
            }}
            className="button-soft w-full"
          >
            Connect {wallet.name}
          </button>
        ))}
      </div>
    );
  }

  return (
    <>
      {action}
      <div className="text-xs text-white/65">
        <NoticeLine place="panel" className="mb-2" />
        {!isAttested && (
          <p className="mb-2">
            No live NotchX grade on Solana for this token right now, so calls take no stakes.
          </p>
        )}
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <span>
            {connection === undefined
              ? 'Devnet only'
              : `${connection.wallet.name} · ${shortAddress(connection.account.address)}`}
          </span>
          <span className="flex gap-3">
            <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="text-accent">
              Get devnet SOL ↗
            </a>
            {connection !== undefined && (
              <button type="button" onClick={disconnect} className="hover:text-white">
                Disconnect
              </button>
            )}
          </span>
        </p>
      </div>
    </>
  );
}

const SIDES = [
  { isBack: true, label: 'Back' },
  { isBack: false, label: 'Doubt' },
] as const;

/** The side panel: take a side on a call, or open one, as on Morpho's deposit panel. */
export function GradeCallPanel({
  suggestedTarget,
  teamWallets,
  isAttested,
}: {
  readonly suggestedTarget: Grade | null;
  readonly teamWallets: readonly TeamWallet[];
  readonly isAttested: boolean;
}) {
  const { mint, grade, rpcUrl, listing, selected, select, fail, run } = useCalls();
  const targets = GRADES.filter((candidate) => gradeRank(candidate) < gradeRank(grade));
  const defaultTarget =
    suggestedTarget !== null && targets.includes(suggestedTarget)
      ? suggestedTarget
      : targets.at(-1);
  const [isBack, setIsBack] = useState(true);
  const [amount, setAmount] = useState('0.1');
  const [target, setTarget] = useState(defaultTarget);
  const [days, setDays] = useState(30);
  const [payee, setPayee] = useState(teamWallets[0]?.address ?? '');

  if (target === undefined) {
    return (
      <p className="surface-inset p-5 text-[13px] text-white/80">
        AAA is the top of the scale: there is no higher grade to call.
      </p>
    );
  }

  const isListed = typeof listing === 'object';
  const live = isListed ? listing.calls.filter((call) => isLive(call, grade, listing.readAt)) : [];
  const call =
    live.find((candidate) => candidate.address === selected) ??
    (selected === NEW_CALL ? undefined : live[0]);
  const lamports = parseSol(amount);
  const stake = lamports ?? 0n;
  const mine: Stakes = isBack ? { backed: stake, doubted: 0n } : { backed: 0n, doubted: stake };
  const pools: Stakes = {
    backed: (call?.backed ?? 0n) + mine.backed,
    doubted: (call?.doubted ?? 0n) + mine.doubted,
  };
  const winning: Outcome = isBack ? 'backed' : 'doubted';
  const calledGrade = call?.target ?? target;
  const verb = isBack ? 'Back' : 'Doubt';

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lamports === undefined || lamports === 0n) {
      fail('panel', 'Stake some devnet SOL, such as 0.1.');
      return;
    }
    const side = isBack ? 'Backed' : 'Doubted';
    if (call !== undefined) {
      run('panel', 'stake', `${side} with ${formatSol(lamports)}.`, async (owner) => [
        await stakeOn({ call: call.address, mint, owner, lamports, isBack }),
      ]);
      return;
    }
    if (target === undefined || !isAddress(payee)) {
      fail('panel', 'The team wallet must be a Solana address.');
      return;
    }
    const terms = { mint, payee, target, deadline: deadlineIn(days) };
    run('panel', 'stake', `Call opened. ${side} with ${formatSol(lamports)}.`, async (owner) => {
      const address = await callAddress(terms);
      const deposit = await stakeOn({ call: address, mint, owner, lamports, isBack });
      // Same terms as a call opened today: stake on it instead.
      const { value: existing } = await createSolanaRpc(rpcUrl)
        .getAccountInfo(address, { encoding: 'base64' })
        .send();
      if (existing !== null) {
        return [deposit];
      }
      const attestation = await attestationAddress(mint);
      return [openInstruction({ ...terms, creator: owner, attestation, call: address }), deposit];
    });
  }

  return (
    <section aria-labelledby="call-heading" className="space-y-3">
      <h2 id="call-heading" className="sr-only">
        Take a side on this token’s grade
      </h2>
      <div className="flex gap-1">
        {SIDES.map((side) => (
          <button
            key={side.label}
            type="button"
            aria-pressed={isBack === side.isBack}
            onClick={() => {
              setIsBack(side.isBack);
            }}
            className={`rounded-lg px-3 py-1.5 text-[13px] transition ${isBack === side.isBack ? 'bg-white/[0.08] text-white' : 'text-white/65 hover:text-white'}`}
          >
            {side.label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-3">
        <div className="surface-inset p-5 focus-within:border-accent">
          <p className="flex justify-between gap-4 text-[13px] text-white/65">
            <label htmlFor={STAKE_INPUT}>
              {isBack ? `It reaches ${calledGrade}` : `It stays below ${calledGrade}`}
            </label>
            {isListed && listing.balance !== undefined && (
              <span className="text-xs text-white/50">
                {formatSol(listing.balance, true)} in wallet
              </span>
            )}
          </p>
          <p className="mt-2 flex items-baseline gap-2">
            <input
              id={STAKE_INPUT}
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
              }}
              placeholder="0.00"
              className="display w-full min-w-0 bg-transparent text-[2rem] leading-[2.5rem] text-white tabular-nums outline-none placeholder:text-white/30"
            />
            <span className="shrink-0 text-[13px] text-white/50">devnet SOL</span>
          </p>
        </div>

        <div className="surface-inset px-5 py-2">
          <dl className="divide-y divide-white/[0.06]">
            <Row label="Call">
              <select
                aria-label="Call"
                value={call?.address ?? NEW_CALL}
                onChange={(event) => {
                  select(event.target.value);
                }}
                className={SELECT}
              >
                {live.map((candidate) => (
                  <option key={candidate.address} value={candidate.address}>
                    {candidate.target} by {formatDeadline(candidate)}
                  </option>
                ))}
                <option value={NEW_CALL}>New call</option>
              </select>
            </Row>
            {call === undefined ? (
              <>
                <Row label="Target grade">
                  <select
                    aria-label="Target grade"
                    value={target}
                    onChange={(event) => {
                      setTarget(targets.find((candidate) => candidate === event.target.value));
                    }}
                    className={SELECT}
                  >
                    {targets.map((candidate) => (
                      <option key={candidate} value={candidate}>
                        {candidate}
                      </option>
                    ))}
                  </select>
                </Row>
                <Row label="Deadline">
                  <select
                    aria-label="Deadline"
                    value={days}
                    onChange={(event) => {
                      setDays(Number(event.target.value));
                    }}
                    className={SELECT}
                  >
                    {DEADLINE_DAYS.map((option) => (
                      <option key={option} value={option}>
                        In {option} days
                      </option>
                    ))}
                  </select>
                </Row>
              </>
            ) : (
              <>
                <Row label="Backed">{formatSol(call.backed)}</Row>
                <Row label="Doubted">{formatSol(call.doubted)}</Row>
                <Row label="Team’s cut">10% if backers win</Row>
              </>
            )}
            <Row label="If you are right">
              {stake > 0n ? formatSol(payout(pools, mine, winning)) : '—'}
            </Row>
          </dl>
          {call === undefined && (
            <label className="block border-t border-white/[0.06] py-2.5 text-xs text-white/65">
              Team wallet, paid 10% if backers win
              <input
                value={payee}
                onChange={(event) => {
                  setPayee(event.target.value.trim());
                }}
                list="team-wallets"
                spellCheck={false}
                autoComplete="off"
                placeholder="A Solana address"
                className="mt-1.5 h-9 w-full rounded-lg bg-white/[0.06] px-2.5 font-mono text-xs text-white ring-1 ring-white/10 ring-inset focus:ring-accent focus:outline-none"
              />
              <datalist id="team-wallets">
                {teamWallets.map((wallet) => (
                  <option key={wallet.address} value={wallet.address} label={wallet.label} />
                ))}
              </datalist>
              <span className="mt-1.5 block text-[11px] text-white/45">
                {teamWallets[0] === undefined
                  ? 'Authorities revoked: paste the team’s wallet.'
                  : `The ${teamWallets[0].label.toLowerCase()} on mainnet.`}
              </span>
            </label>
          )}
        </div>

        <PanelAction
          label={call === undefined ? `Open the call and ${verb.toLowerCase()}` : verb}
          isAttested={isAttested}
        />
      </form>
    </section>
  );
}

function statusOf(call: GradeCall, isMet: boolean, readAt: number): string {
  const deadline = formatDeadline(call);
  switch (call.outcome) {
    case 'backed': {
      return `Backers won: ${call.target} reached before ${deadline}.`;
    }
    case 'doubted': {
      return `Doubters won: no ${call.target} by ${deadline}.`;
    }
    case 'void': {
      return 'Void: one side was empty, so every stake goes back.';
    }
    case 'open': {
      break;
    }
  }
  if (readAt >= call.deadline) {
    return 'The deadline passed: doubters win once someone settles.';
  }
  return isMet
    ? `${call.target} reached: backers win once someone settles.`
    : `Open until ${deadline}.`;
}

function CallRow({
  call,
  position,
  grade,
  readAt,
  teamLabel,
  isConnected,
  busy,
  onTakeSide,
  onSettle,
  onCollect,
}: {
  readonly call: GradeCall;
  readonly position: Stakes | undefined;
  readonly grade: Grade;
  readonly readAt: number;
  readonly teamLabel: string | undefined;
  readonly isConnected: boolean;
  readonly busy: string | undefined;
  readonly onTakeSide: () => void;
  readonly onSettle: () => void;
  readonly onCollect: () => void;
}) {
  const isBusy = busy !== undefined;
  const isOpen = call.outcome === 'open';
  const isMet = gradeRank(grade) <= gradeRank(call.target);
  const canSettle = isOpen && (isMet || readAt >= call.deadline);
  const collected = position === undefined ? 0n : payout(call, position, call.outcome);
  const mine = [
    position !== undefined && position.backed > 0n && `backed ${formatSol(position.backed)}`,
    position !== undefined && position.doubted > 0n && `doubted ${formatSol(position.doubted)}`,
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[15px] tabular-nums">
          <GradeBadge grade={call.target} />
          by {formatDeadline(call)}
          <span className="text-white/50">· {formatSol(call.backed + call.doubted)} pot</span>
        </p>
        <p className="mt-1 text-xs text-white/50">
          Backed <span className="text-emerald-300">{formatSol(call.backed)}</span> · Doubted{' '}
          <span className="text-red-300">{formatSol(call.doubted)}</span> · Team{' '}
          <a
            href={explorerAddress(call.payee)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-white/80 hover:underline"
          >
            {shortAddress(call.payee)}
          </a>
          {teamLabel === undefined ? '' : ` (${teamLabel.toLowerCase()})`}
        </p>
        <p className="mt-1 text-xs text-white/65">{statusOf(call, isMet, readAt)}</p>
        {mine.length > 0 && <p className="mt-0.5 text-xs text-white/65">You {mine.join(', ')}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {isLive(call, grade, readAt) && (
          <button type="button" onClick={onTakeSide} className="button-soft">
            Take a side
          </button>
        )}
        {isConnected && canSettle && (
          <button type="button" disabled={isBusy} onClick={onSettle} className={PRIMARY}>
            Settle
          </button>
        )}
        {isConnected && !isOpen && position !== undefined && (
          <button type="button" disabled={isBusy} onClick={onCollect} className={PRIMARY}>
            {collected > 0n ? `Collect ${formatSol(collected)}` : 'Close my position'}
          </button>
        )}
      </div>
    </li>
  );
}

/** The token's calls, for the page's overview, with the actions that follow a call's end. */
export function GradeCallList({ teamWallets }: { readonly teamWallets: readonly TeamWallet[] }) {
  const { grade, listing, connection, busy, select, run } = useCalls();
  const teamLabels = new Map(teamWallets.map((wallet) => [wallet.address, wallet.label]));

  function takeSide(call: GradeCall) {
    select(call.address);
    document.querySelector<HTMLInputElement>(`#${STAKE_INPUT}`)?.focus();
  }

  function settle(call: GradeCall) {
    run('list', `settle:${call.address}`, 'Settled.', async () => [
      settleInstruction({
        call: call.address,
        attestation: await attestationAddress(call.mint),
        payee: call.payee,
      }),
    ]);
  }

  function collect(call: GradeCall, amount: bigint) {
    const success = amount > 0n ? `Collected ${formatSol(amount)}.` : 'Position closed.';
    run('list', `collect:${call.address}`, success, async (owner) => [
      collectInstruction({
        owner,
        call: call.address,
        position: await positionAddress(call.address, owner),
      }),
    ]);
  }

  let body: ReactNode;
  if (listing === undefined) {
    body = <p className="py-5 text-[13px] text-white/65">Reading calls from Solana…</p>;
  } else if (listing === 'failed') {
    body = <p className="py-5 text-[13px] text-red-300">Solana did not answer. Try again soon.</p>;
  } else if (listing.calls.length === 0) {
    body = (
      <p className="py-5 text-[13px] text-white/65">
        No calls on this token yet. Open the first from the side panel.
      </p>
    );
  } else {
    body = (
      <ul className="divide-y divide-white/[0.06]">
        {listing.calls.map((call) => {
          const position = listing.positions.get(call.address);
          return (
            <CallRow
              key={call.address}
              call={call}
              position={position}
              grade={grade}
              readAt={listing.readAt}
              teamLabel={teamLabels.get(call.payee)}
              isConnected={connection !== undefined}
              busy={busy}
              onTakeSide={() => {
                takeSide(call);
              }}
              onSettle={() => {
                settle(call);
              }}
              onCollect={() => {
                collect(call, position === undefined ? 0n : payout(call, position, call.outcome));
              }}
            />
          );
        })}
      </ul>
    );
  }

  return (
    <div className="mt-12">
      <h3 className="text-[15px]">Grade calls</h3>
      <p className="mt-1 text-[13px] leading-5 text-white/50">
        Holders take a side on whether this token’s grade on Solana reaches a target before a
        deadline. The winning side splits the pot; when the grade gets there, the team’s wallet
        earns 10% of it, so every call is also a bounty for the team. The{' '}
        <a
          href={explorerAddress(CALL_PROGRAM)}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-white"
        >
          grade-call program
        </a>{' '}
        reads the NotchX attestation and settles each call itself. A devnet prototype.
      </p>
      <div className="mt-4 surface-inset px-5">{body}</div>
      <NoticeLine place="list" className="mt-3" />
    </div>
  );
}
