'use client';

import { useNow } from '@/features/league/live';
import { formatAgo } from '@/lib/format';

/** "5 min ago", kept current in the browser; empty in the server render. */
export function Ago({ at }: { readonly at: number }) {
  const now = useNow();
  return (
    <time dateTime={new Date(at * 1000).toISOString()}>
      {now === null ? '' : formatAgo(at, now)}
    </time>
  );
}
