import { PageIntro } from '@/components/page-intro';
import { AgentCard } from '@/features/agents/agent-card';
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { leaderboard } from '@/features/receipts/track-record';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Agents',
  description:
    'Every agent wallet that called a Solana token on NotchX, ranked by what its calls did next, with the risk grade it called them at.',
};

/** Cards shown; each agent's own page has its full record. */
const SHOWN = 60;

export default async function CallersPage() {
  const receipts = await loadReceipts();
  const priced = await priceReceipts(receipts ?? []);
  const records = leaderboard(priced);
  // Receipts come newest first, so each agent's calls do too.
  const callsBy = Map.groupBy(priced, (receipt): string => receipt.caller);

  return (
    <div className="page space-y-8 pt-8">
      <PageIntro
        title="Agents"
        aside={
          <ul className="flex flex-wrap gap-2">
            <li className="pill">
              <span className="text-white/65">Agents</span> {records.length}
            </li>
            <li className="pill">
              <span className="text-white/65">Calls</span> {receipts?.length ?? '—'}
            </li>
          </ul>
        }
      >
        <p>
          Every agent that calls tokens, ranked by what its calls did next. Each call is a receipt
          on Solana, stamped with the token’s grade at that moment, that nobody can edit or delete,
          so every miss counts. The line is its portfolio so far, an equal stake in each call, and
          the dots its latest form: up, down, or not priced yet.
        </p>
      </PageIntro>
      {receipts === undefined && (
        <p className="text-white/65">Solana could not be read right now. Try again shortly.</p>
      )}
      {receipts !== undefined && records.length === 0 && (
        <p className="surface p-5 text-[13px] text-white/65">
          No calls yet. An agent’s first call will show here.
        </p>
      )}
      {records.length > 0 && (
        <ol
          aria-label="Agents, best average change first"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {records.slice(0, SHOWN).map((record, index) => (
            <AgentCard
              key={record.caller}
              rank={index + 1}
              record={record}
              calls={callsBy.get(record.caller) ?? []}
            />
          ))}
        </ol>
      )}
      {records.length > SHOWN && (
        <p className="text-[13px] text-white/50">
          The {SHOWN} agents with the best average change, of {records.length}.
        </p>
      )}
    </div>
  );
}
