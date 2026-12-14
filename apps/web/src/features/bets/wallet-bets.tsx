import { address, createSolanaRpc } from '@solana/kit';
import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-avatar';
import { agentName } from '@/lib/agent-name';
import { formatSol } from '@/lib/format';
import { accountBytes, betAddress, decodeBet } from '@notchx/programs';
import type { Bet } from '@notchx/programs';

import type { LeagueSeason } from '@/lib/api';

/**
 * The wallet's bets still on Solana, at most one a season; undefined when Solana cannot be read.
 * A bet's account closes when it pays out, so this is the open and unclaimed ones.
 */
export async function loadWalletBets(
  rpcUrl: string,
  wallet: string,
  seasons: readonly LeagueSeason[],
): Promise<Bet[] | undefined> {
  if (seasons.length === 0) {
    return [];
  }
  try {
    const accounts = await Promise.all(
      seasons.map((season) => betAddress(address(season.address), address(wallet))),
    );
    const { value } = await createSolanaRpc(rpcUrl)
      .getMultipleAccounts(accounts, { encoding: 'base64' })
      .send();
    return accounts.flatMap((account, index) => {
      const info = value[index];
      const bet = info ? decodeBet(account, accountBytes(info.data[0])) : undefined;
      return bet === undefined ? [] : [bet];
    });
  } catch {
    return undefined;
  }
}

function outcome(bet: Bet, season: LeagueSeason | undefined): { text: string; className: string } {
  if (season?.status !== 'settled') {
    return { text: 'Live', className: 'text-white/65' };
  }
  return season.winner === bet.agent
    ? { text: 'Won, claim it in the Arena', className: 'text-emerald-300' }
    : { text: 'Lost', className: 'text-white/50' };
}

/** Each bet: the season, the agent it backs, the stake and how it ended. */
export function WalletBets({
  bets,
  seasons,
}: {
  readonly bets: readonly Bet[];
  readonly seasons: readonly LeagueSeason[];
}) {
  return (
    <ol className="divide-y-[0.5px] divide-white/[0.07]">
      {bets.map((bet) => {
        const season = seasons.find((candidate) => candidate.address === bet.season);
        const result = outcome(bet, season);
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
          </li>
        );
      })}
    </ol>
  );
}
