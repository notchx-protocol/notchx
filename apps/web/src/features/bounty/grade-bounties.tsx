'use client';

import { address, createSolanaRpc, isAddress } from '@solana/kit';
import { useEffect, useState } from 'react';

import { GradeBadge } from '@/components/grade-badge';
import { formatDateTime, shortAddress } from '@/lib/format';
import { GRADES, gradeRank } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import {
  accountBytes,
  attestationAddress,
  BOUNTY_PROGRAM,
  BOUNTY_SIZE,
  bountyAddress,
  bountyErrorMessage,
  claimInstruction,
  contributionAddress,
  decodeBounty,
  decodeContribution,
  formatSol,
  fundInstruction,
  MAX_DURATION_DAYS,
  openInstruction,
  parseSol,
  refundInstruction,
} from './program.ts';
import { connect, signAndSend, useSigningWallets } from './wallet.ts';

import type { Bounty } from './program.ts';
import type { TeamWallet } from './team-wallets.ts';
import type { Connection, SigningWallet } from './wallet.ts';
import type { Address, Base58EncodedBytes, Instruction } from '@solana/kit';
import type { ReactNode, SubmitEvent } from 'react';

const DAY_SECONDS = 86_400;
const DEADLINE_DAYS = [7, 30, MAX_DURATION_DAYS] as const;
const FAUCET_URL = 'https://faucet.solana.com';
const INPUT =
  'h-11 rounded-lg bg-white/[0.06] px-3 text-[15px] text-white ring-1 ring-white/10 ring-inset focus:ring-accent focus:outline-none';
const FIELD = `${INPUT} mt-1 w-full`;
const PRIMARY =
  'inline-flex h-11 items-center justify-center rounded-lg bg-accent px-5 text-[15px] text-white transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60';

type Status = 'open' | 'paid' | 'ended';

interface Listing {
  readonly bounties: readonly Bounty[];
  /** Lamports the connected wallet has in each bounty, by bounty address. */
  readonly mine: ReadonlyMap<Address, bigint>;
  /** Unix seconds when the accounts were read. */
  readonly readAt: number;
}

interface Notice {
  readonly isError: boolean;
  readonly text: string;
  readonly signature?: string;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

function statusOf(bounty: Bounty, now: number): Status {
  if (bounty.isPaid) {
    return 'paid';
  }
  return now < bounty.deadline ? 'open' : 'ended';
}

const STATUS_ORDER: Record<Status, number> = { open: 0, paid: 1, ended: 2 };

async function loadListing(
  rpcUrl: string,
  mint: Address,
  contributor: Address | undefined,
): Promise<Listing> {
  const rpc = createSolanaRpc(rpcUrl);
  const accounts = await rpc
    .getProgramAccounts(BOUNTY_PROGRAM, {
      encoding: 'base64',
      filters: [
        { dataSize: BigInt(BOUNTY_SIZE) },
        { memcmp: { offset: 8n, bytes: mint as string as Base58EncodedBytes, encoding: 'base58' } },
      ],
    })
    .send();
  const readAt = nowSeconds();
  const bounties = accounts
    .flatMap(({ pubkey, account }) => decodeBounty(pubkey, accountBytes(account.data[0])) ?? [])
    // Refunded in full: nothing left to show.
    .filter((bounty) => bounty.isPaid || bounty.lamports > 0n)
    .toSorted(
      (left, right) =>
        STATUS_ORDER[statusOf(left, readAt)] - STATUS_ORDER[statusOf(right, readAt)] ||
        left.deadline - right.deadline,
    );
  if (contributor === undefined || bounties.length === 0) {
    return { bounties, mine: new Map(), readAt };
  }
  const contributions = await Promise.all(
    bounties.map((bounty) => contributionAddress(bounty.address, contributor)),
  );
  const { value } = await rpc.getMultipleAccounts(contributions, { encoding: 'base64' }).send();
  const mine = new Map(
    bounties.map((bounty, index) => {
      const account = value[index];
      const lamports = account ? decodeContribution(accountBytes(account.data[0])) : 0n;
      return [bounty.address, lamports] as const;
    }),
  );
  return { bounties, mine, readAt };
}

function describeError(error: unknown): string {
  const text = error instanceof Error ? error.message : 'Something went wrong.';
  const fallback = /reject|cancel|denied/i.test(text) ? 'Cancelled in the wallet.' : text;
  return bountyErrorMessage(error) ?? fallback;
}

/** A text field of a submitted form; empty if it is missing or a file. */
function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** Midnight UTC about `days` from now: holders who pick the same terms share one bounty. */
function deadlineIn(days: number): number {
  return Math.floor((nowSeconds() + days * DAY_SECONDS) / DAY_SECONDS) * DAY_SECONDS;
}

const explorerAddress = (account: string) =>
  `https://explorer.solana.com/address/${account}?cluster=devnet`;

function WalletBar({
  wallets,
  connection,
  onConnect,
  onDisconnect,
}: {
  readonly wallets: readonly SigningWallet[];
  readonly connection: Connection | undefined;
  readonly onConnect: (wallet: SigningWallet) => void;
  readonly onDisconnect: () => void;
}) {
  if (connection !== undefined) {
    return (
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-white/80">
        <span>
          {connection.wallet.name} · {shortAddress(connection.account.address)}
        </span>
        <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="text-accent">
          Get devnet SOL ↗
        </a>
        <button type="button" onClick={onDisconnect} className="text-white/65 hover:text-white">
          Disconnect
        </button>
      </p>
    );
  }
  if (wallets.length === 0) {
    return (
      <p className="text-[13px] text-white/65">
        No Solana wallet found in this browser. Install Phantom, Solflare or Backpack to take part;
        anyone can read the bounties below.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {wallets.map((wallet) => (
        <button
          key={wallet.name}
          type="button"
          onClick={() => {
            onConnect(wallet);
          }}
          className="button-soft"
        >
          Connect {wallet.name}
        </button>
      ))}
    </div>
  );
}

function BountyRow({
  bounty,
  status,
  mine,
  grade,
  teamLabel,
  isConnected,
  busy,
  onFund,
  onClaim,
  onRefund,
}: {
  readonly bounty: Bounty;
  readonly status: Status;
  readonly mine: bigint;
  readonly grade: Grade;
  readonly teamLabel: string | undefined;
  readonly isConnected: boolean;
  readonly busy: string | undefined;
  readonly onFund: (lamports: bigint) => void;
  readonly onClaim: () => void;
  readonly onRefund: () => void;
}) {
  const isBusy = busy !== undefined;
  const isMet = gradeRank(grade) <= gradeRank(bounty.target);
  const deadline = formatDateTime(new Date(bounty.deadline * 1000).toISOString());
  const statusText: Record<Status, string> = {
    open: `Open until ${deadline}`,
    paid: 'Paid out to the team',
    ended: `Ended unpaid on ${deadline}: holders can take their SOL back`,
  };
  const actions: ReactNode[] = [];
  if (isConnected && status === 'open') {
    actions.push(
      <form
        key="fund"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const lamports = parseSol(field(new FormData(event.currentTarget), 'amount'));
          if (lamports !== undefined && lamports > 0n) {
            onFund(lamports);
          }
        }}
      >
        <input
          name="amount"
          inputMode="decimal"
          defaultValue="0.1"
          aria-label="Devnet SOL to add"
          className={`${INPUT} w-24`}
        />
        <button type="submit" disabled={isBusy} className="button-soft disabled:opacity-60">
          Add
        </button>
      </form>,
    );
  }
  if (isConnected && status === 'open' && isMet) {
    actions.push(
      <button key="claim" type="button" disabled={isBusy} onClick={onClaim} className={PRIMARY}>
        Pay out
      </button>,
    );
  }
  if (isConnected && status === 'ended' && mine > 0n) {
    actions.push(
      <button key="refund" type="button" disabled={isBusy} onClick={onRefund} className={PRIMARY}>
        Take mine back
      </button>,
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[15px] tabular-nums">
          <GradeBadge grade={bounty.target} />
          {formatSol(bounty.lamports)}
          <span className="text-white/50">{status === 'paid' ? 'paid' : 'pooled'}</span>
        </p>
        <p className="mt-1 text-xs text-white/50">
          Pays{' '}
          <a
            href={explorerAddress(bounty.payee)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-white/80 hover:underline"
          >
            {shortAddress(bounty.payee)}
          </a>
          {teamLabel === undefined ? '' : ` (${teamLabel.toLowerCase()})`} · {statusText[status]}
        </p>
        {mine > 0n && <p className="mt-0.5 text-xs text-white/65">Yours: {formatSol(mine)}</p>}
      </div>
      {actions.length > 0 && <div className="flex flex-wrap gap-2">{actions}</div>}
    </li>
  );
}

export interface GradeBountiesProperties {
  readonly mint: string;
  /** The grade in the token's current attestation. */
  readonly grade: Grade;
  readonly suggestedTarget: Grade | null;
  readonly teamWallets: readonly TeamWallet[];
  readonly rpcUrl: string;
  readonly isAttested: boolean;
}

/** Holders fund bounties that pay the team only if the grade on Solana reaches a target. */
export function GradeBounties({
  mint,
  grade,
  suggestedTarget,
  teamWallets,
  rpcUrl,
  isAttested,
}: GradeBountiesProperties) {
  const wallets = useSigningWallets();
  const [connection, setConnection] = useState<Connection>();
  const [listing, setListing] = useState<Listing | 'failed'>();
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState<string>();
  const [reloads, setReloads] = useState(0);
  const contributor = connection === undefined ? undefined : address(connection.account.address);
  const targets = GRADES.filter((candidate) => gradeRank(candidate) < gradeRank(grade));
  const defaultTarget =
    suggestedTarget !== null && targets.includes(suggestedTarget)
      ? suggestedTarget
      : targets.at(-1);
  const teamLabels = new Map(teamWallets.map((wallet) => [wallet.address, wallet.label]));

  useEffect(() => {
    let isCurrent = true;
    async function load() {
      try {
        const next = await loadListing(rpcUrl, address(mint), contributor);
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
  }, [rpcUrl, mint, contributor, reloads]);

  async function run(
    key: string,
    success: string,
    build: (contributor: Address) => Promise<Instruction[]>,
  ) {
    if (connection === undefined) {
      return;
    }
    setBusy(key);
    setNotice(undefined);
    try {
      const instructions = await build(address(connection.account.address));
      const signature = await signAndSend(connection, rpcUrl, instructions);
      setNotice({ isError: false, text: success, signature });
      setReloads((count) => count + 1);
    } catch (error) {
      setNotice({ isError: true, text: describeError(error) });
    } finally {
      setBusy(undefined);
    }
  }

  function fund(bounty: Address, lamports: bigint) {
    void run(`fund:${bounty}`, `Added ${formatSol(lamports)}.`, async (from) => [
      fundInstruction({
        contributor: from,
        bounty,
        contribution: await contributionAddress(bounty, from),
        lamports,
      }),
    ]);
  }

  function claim(bounty: Bounty) {
    void run(`claim:${bounty.address}`, 'Paid out to the team.', async () => [
      claimInstruction({
        bounty: bounty.address,
        attestation: await attestationAddress(bounty.mint),
        payee: bounty.payee,
      }),
    ]);
  }

  function refund(bounty: Address) {
    void run(`refund:${bounty}`, 'Your SOL is back in your wallet.', async (from) => [
      refundInstruction({
        contributor: from,
        bounty,
        contribution: await contributionAddress(bounty, from),
      }),
    ]);
  }

  function open(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const target = GRADES.find((candidate) => candidate === field(form, 'target'));
    const payee = field(form, 'payee');
    if (target === undefined || !isAddress(payee)) {
      setNotice({ isError: true, text: 'The payee must be a Solana address.' });
      return;
    }
    const lamports = parseSol(field(form, 'amount'));
    if (lamports === undefined || lamports === 0n) {
      setNotice({ isError: true, text: 'Stake some devnet SOL, such as 0.1.' });
      return;
    }
    const terms = {
      mint: address(mint),
      payee,
      target,
      deadline: deadlineIn(Number(field(form, 'days'))),
    };
    void run('open', `Bounty opened with ${formatSol(lamports)}.`, async (creator) => {
      const bounty = await bountyAddress(terms);
      const contribution = await contributionAddress(bounty, creator);
      const deposit = fundInstruction({ contributor: creator, bounty, contribution, lamports });
      // Same terms as a bounty opened today: add to it instead.
      const { value: existing } = await createSolanaRpc(rpcUrl)
        .getAccountInfo(bounty, { encoding: 'base64' })
        .send();
      if (existing !== null) {
        return [deposit];
      }
      const attestation = await attestationAddress(terms.mint);
      return [openInstruction({ ...terms, creator, attestation, bounty }), deposit];
    });
  }

  async function connectTo(wallet: SigningWallet) {
    try {
      setConnection(await connect(wallet));
    } catch (error) {
      setNotice({ isError: true, text: describeError(error) });
    }
  }

  let list: ReactNode;
  if (listing === undefined) {
    list = <p className="py-5 text-[13px] text-white/65">Reading bounties from Solana…</p>;
  } else if (listing === 'failed') {
    list = <p className="py-5 text-[13px] text-red-300">Solana did not answer. Try again soon.</p>;
  } else if (listing.bounties.length === 0) {
    list = <p className="py-5 text-[13px] text-white/65">No bounties on this token yet.</p>;
  } else {
    list = (
      <ul className="divide-y divide-white/[0.06]">
        {listing.bounties.map((bounty) => (
          <BountyRow
            key={bounty.address}
            bounty={bounty}
            status={statusOf(bounty, listing.readAt)}
            mine={listing.mine.get(bounty.address) ?? 0n}
            grade={grade}
            teamLabel={teamLabels.get(bounty.payee)}
            isConnected={connection !== undefined}
            busy={busy}
            onFund={(lamports) => {
              fund(bounty.address, lamports);
            }}
            onClaim={() => {
              claim(bounty);
            }}
            onRefund={() => {
              refund(bounty.address);
            }}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className="mt-6 space-y-3">
      <div className="surface-inset space-y-4 p-5">
        <p className="text-[13px] leading-5 text-white/80">
          Holders lock devnet SOL for the team. The bounty program pays it out only if this token’s
          grade on Solana reaches the target before the deadline; otherwise every holder takes
          theirs back. Nobody, NotchX included, can move the SOL any other way.
        </p>
        <WalletBar
          wallets={wallets}
          connection={connection}
          onConnect={(wallet) => {
            void connectTo(wallet);
          }}
          onDisconnect={() => {
            setConnection(undefined);
          }}
        />
        <div aria-live="polite" className="text-[13px]">
          {notice !== undefined && (
            <p className={notice.isError ? 'text-red-300' : 'text-emerald-300'}>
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
      </div>

      <div className="surface-inset px-5">
        <h3 className="pt-5 text-[13px] text-white/65">Bounties on this token</h3>
        {list}
      </div>

      {defaultTarget === undefined ? (
        <p className="surface-inset p-5 text-[13px] text-white/80">
          AAA is the top of the scale: there is no higher grade to fund.
        </p>
      ) : (
        <form onSubmit={open} className="surface-inset space-y-4 p-5">
          <h3 className="text-[13px] text-white/65">Open a bounty</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-[13px] text-white/80">
              Target grade
              <select name="target" defaultValue={defaultTarget} className={FIELD}>
                {targets.map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {candidate}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[13px] text-white/80">
              Deadline
              <select name="days" defaultValue="30" className={FIELD}>
                {DEADLINE_DAYS.map((days) => (
                  <option key={days} value={days}>
                    In about {days} days
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[13px] text-white/80">
              Your stake (devnet SOL)
              <input name="amount" inputMode="decimal" defaultValue="0.1" className={FIELD} />
            </label>
            <label className="text-[13px] text-white/80 sm:col-span-3">
              Pays the team’s wallet
              <input
                name="payee"
                defaultValue={teamWallets[0]?.address ?? ''}
                list="team-wallets"
                spellCheck={false}
                autoComplete="off"
                placeholder="A Solana address"
                className={`${FIELD} font-mono text-[13px]`}
              />
              <datalist id="team-wallets">
                {teamWallets.map((wallet) => (
                  <option key={wallet.address} value={wallet.address} label={wallet.label} />
                ))}
              </datalist>
              <span className="mt-1 block text-xs text-white/50">
                {teamWallets[0] === undefined
                  ? 'Both authorities are revoked, so paste the wallet the team publishes. Holders see it before they add.'
                  : `Prefilled with the ${teamWallets[0].label.toLowerCase()}, read from the mint on mainnet: the team’s key.`}
              </span>
            </label>
          </div>
          <button
            type="submit"
            disabled={connection === undefined || busy !== undefined || !isAttested}
            className={PRIMARY}
          >
            {busy === 'open' ? 'Waiting for Solana…' : 'Open and fund'}
          </button>
          {connection === undefined && (
            <p className="text-xs text-white/50">Connect a wallet to open a bounty.</p>
          )}
          {!isAttested && (
            <p className="text-xs text-white/50">
              This token has no live grade on Solana right now, so no bounty can open.
            </p>
          )}
        </form>
      )}

      <p className="text-[11px] text-white/45">
        A devnet prototype. The{' '}
        <a
          href={explorerAddress(BOUNTY_PROGRAM)}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-white"
        >
          bounty program
        </a>{' '}
        reads the grade from the token’s NotchX attestation, which the hourly run replaces. It pays
        the payee named when the bounty opened, so check it before you add.
      </p>
    </div>
  );
}
