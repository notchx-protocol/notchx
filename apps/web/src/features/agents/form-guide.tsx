/** One call's result: up, down, or not priced yet. */
function result(change: number | undefined): 'up' | 'down' | 'pending' {
  if (change === undefined) {
    return 'pending';
  }
  return change > 0 ? 'up' : 'down';
}

const DOT = { up: 'bg-emerald-400', down: 'bg-red-400', pending: 'bg-white/20' } as const;

/** An agent's latest calls, newest first, as a row of dots, like a team's form. */
export function FormGuide({
  calls,
}: {
  readonly calls: readonly { readonly address: string; readonly change: number | undefined }[];
}) {
  if (calls.length === 0) {
    return <span className="text-[11px] text-white/50">No calls yet</span>;
  }
  const results = calls.map((call) => result(call.change));
  return (
    <span
      role="img"
      aria-label={`Latest ${String(calls.length)} calls, newest first: ${results.join(', ')}`}
      className="inline-flex items-center gap-1"
    >
      {calls.map((call, index) => (
        <span
          key={call.address}
          className={`size-2.5 rounded-full ${DOT[results[index] ?? 'pending']}`}
        />
      ))}
    </span>
  );
}

/** How many of the calls went up and down, and how many are not priced yet. */
export function tally(calls: readonly { readonly change: number | undefined }[]) {
  const results = calls.map((call) => result(call.change));
  return {
    up: results.filter((value) => value === 'up').length,
    down: results.filter((value) => value === 'down').length,
    pending: results.filter((value) => value === 'pending').length,
  };
}
