import { env } from '@/env';
import { ArenaLive } from '@/features/league/arena-live';

import type { LeagueSeason } from '@/lib/api';
import type { ReactNode } from 'react';

/** An API time as Unix seconds, as the program keeps it. */
export const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/**
 * Reads the season live for the standings and the bet slip inside it; nothing without a season.
 * `picked` starts the bet slip on that agent.
 */
export function SeasonLive({
  season,
  picked,
  children,
}: {
  readonly season: LeagueSeason | undefined;
  readonly picked?: string;
  readonly children: ReactNode;
}) {
  if (season === undefined) {
    return <>{children}</>;
  }
  return (
    <ArenaLive
      rpcUrl={env.SOLANA_RPC_URL}
      bookUrl={new URL(`/v1/league/${String(season.id)}/book`, env.NOTCHX_PUBLIC_API_URL).href}
      seasonAddress={season.address}
      status={season.status}
      startsAt={unix(season.startsAt)}
      endsAt={unix(season.endsAt)}
      ranking={season.standings.toSorted((a, b) => a.rank - b.rank).map((s) => s.player)}
      picked={picked}
    >
      {children}
    </ArenaLive>
  );
}
