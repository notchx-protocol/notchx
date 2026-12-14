import { address, createSolanaRpc } from '@solana/kit';
import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-avatar';
import { agentName } from '@/lib/agent-name';
import { formatSol } from '@/lib/format';
import { accountBytes, betAddress, betPayout, decodeBet, decodeSeason } from '@notchx/programs';
import type { Bet } from '@notchx/programs';

import { ClaimBet } from './claim-bet.tsx';

import type { LeagueSeason } from '@/lib/api';

/** A bet still on Solana and what closing it pays now: undefined until its season ends. */
export interface WalletBet {
  readonly bet: Bet;
  readonly payout: bigint | undefined;
}

/**
 * The wallet's bets still on Solana, at most one a season; undefined when Solana cannot be read.
 * A bet's account closes when it pays out, so this is the open and unclaimed ones, each priced
 * from its own season's account.
 */
export async function loadWalletBets(
  rpcUrl: string,
  wallet: string,
  seasons: readonly LeagueSeason[],
): Promise<WalletBet[] | undefined> {
  if (seasons.length === 0) {
    return [];
  }
  try {
    const seasonAddresses = seasons.map((season) => address(season.address));
    const accounts = await Promise.all(
      seasonAddresses.map((season) => betAddress(season, address(wallet))),
    );
    const { value } = await createSolanaRpc(rpcUrl)
      .getMultipleAccounts([...accounts, ...seasonAddresses], { encoding: 'base64' })
      .send();
    const now = Math.floor(Date.now() / 1000);
    const loaded = accounts.map((account, index) => {
      const info = value[index];
      const seasonInfo = value[accounts.length + index];
      const bet = info ? decodeBet(account, accountBytes(info.data[0])) : undefined;
      const season =
        seasonInfo && seasonAddresses[index] !== undefined
          ? decodeSeason(seasonAddresses[index], accountBytes(seasonInfo.data[0]))
          : undefined;
      return bet === undefined || season === undefined
        ? undefined
        : { bet, payout: betPayout(season, bet, now) };
    });
    return loaded.filter((item) => item !== undefined);
  } catch {
    return undefined;
  }
}

function outcome({ bet, payout }: WalletBet): {
  text: string;
  className: string;
  action?: string;
} {
  if (payout === undefined) {
    return { text: 'Live', className: 'text-white/65' };
  }
  if (payout > bet.stake) {
    return {
      text: `Won ${formatSol(payout)}`,
      className: 'text-emerald-300',
      action: `Claim ${formatSol(payout)}`,
    };
  }
  if (payout > 0n) {
    return {
      text: 'Stake returned',
      className: 'text-white/65',
      action: `Take back ${formatSol(payout)}`,
    };
  }
  return { text: 'Lost', className: 'text-white/50', action: 'Close the bet' };
}

/**
 * Each bet: the season, the agent it backs, the stake and how it ended, with the button that
 * pays it out for the wallet that placed it.
 */
export function WalletBets({
  rpcUrl,
  bets,
  seasons,
}: {
  readonly rpcUrl: string;
  readonly bets: readonly WalletBet[];
  readonly seasons: readonly LeagueSeason[];
}) {
  return (
    <ol className="divide-y-[0.5px] divide-white/[0.07]">
      {bets.map((item) => {
        const { bet } = item;
        const season = seasons.find((candidate) => candidate.address === bet.season);
        const result = outcome(item);
        return (
          <li key={bet.address} className="flex items-center gap-3 py-3 text-[13px]">
            <AgentAvatar address={bet.agent} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate">
                <Link href={`/callers/${bet.agent}`} className="hover:text-accent">
                  {agentName(bet.agent)}
                </Link>
                <span className="text-white/50"> · season {season?.id ?? '?'}</span>
              </p>
              <p className={`text-[11px] ${result.className}`}>{result.text}</p>
            </div>
            <span className="tabular-nums">{formatSol(bet.stake)}</span>
            {result.action !== undefined && (
              <ClaimBet
                rpcUrl={rpcUrl}
                bettor={bet.bettor}
                season={bet.season}
                bet={bet.address}
                label={result.action}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
