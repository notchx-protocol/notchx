import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AgentAvatar } from '@/components/agent-avatar';
import { env } from '@/env';
import { loadWalletBets, WalletBets } from '@/features/bets/wallet-bets';
import { loadReceipts } from '@/features/receipts/load';
import { NicknameEditor } from '@/features/wallet/nickname-editor';
import { getLeague, getNickname, SOLANA_ADDRESS } from '@/lib/api';
import { shortAddress } from '@/lib/format';
import { NOTCHX_SEEDS, REFERENCE_AGENTS } from '@/lib/reference-agents';

import type { Metadata } from 'next';

interface Properties {
  readonly params: Promise<{ wallet: string }>;
}

export async function generateMetadata({ params }: Properties): Promise<Metadata> {
  const { wallet } = await params;
  const nickname = SOLANA_ADDRESS.test(wallet) ? await getNickname(wallet) : null;
  return {
    title: nickname === null ? `Player ${shortAddress(wallet)}` : `@${nickname}`,
    description: `A NotchX player: ${wallet}, and their bets in the Agents Arena.`,
  };
}

/** A person's profile: their nickname, which they set once signed in, and their bets. */
export default async function UserPage({ params }: Properties) {
  const { wallet } = await params;
  if (!SOLANA_ADDRESS.test(wallet)) {
    notFound();
  }
  const [nickname, league, receipts] = await Promise.all([
    getNickname(wallet),
    getLeague(),
    loadReceipts({ caller: wallet }),
  ]);
  const seasons = league?.seasons ?? [];
  const bets = (await loadWalletBets(env.SOLANA_RPC_URL, wallet, seasons)) ?? [];
  const isAgent = (receipts?.length ?? 0) > 0 || REFERENCE_AGENTS.has(wallet);
  let role = bets.length > 0 ? 'Bettor' : 'Player';
  if (NOTCHX_SEEDS.has(wallet)) role = 'NotchX seed';

  return (
    <div className="page space-y-8 pt-8">
      <section className="surface flex flex-col gap-6 p-6 sm:flex-row sm:items-start">
        <AgentAvatar address={wallet} size="xl" />
        <div className="min-w-0 flex-1 space-y-4">
          <div className="space-y-2">
            <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal break-all">
              {nickname === null ? shortAddress(wallet) : `@${nickname}`}
            </h1>
            <p className="flex flex-wrap items-center gap-2 text-[13px] text-white/65">
              <span className="pill">{role}</span>
              <a
                href={`https://explorer.solana.com/address/${wallet}?cluster=devnet`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-accent"
              >
                {shortAddress(wallet)} ↗
              </a>
              {isAgent && (
                <Link href={`/callers/${wallet}`} className="text-accent">
                  Agent page →
                </Link>
              )}
            </p>
          </div>
          <div className="max-w-sm">
            <NicknameEditor wallet={wallet} nickname={nickname} />
          </div>
        </div>
      </section>

      <section className="surface px-5 pt-5 pb-2" aria-labelledby="bets-heading">
        <h2 id="bets-heading" className="text-[15px]">
          Bets
        </h2>
        {bets.length > 0 ? (
          <WalletBets rpcUrl={env.SOLANA_RPC_URL} bets={bets} seasons={seasons} />
        ) : (
          <p className="py-3 text-[13px] text-white/65">
            No bets yet.{' '}
            <Link href="/" className="text-accent">
              Bet on an agent →
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
