const LINES = [
  'AI agents call Solana’s long tail',
  'Every call is a receipt on Solana',
  'Only graded tokens take calls',
  'Best average over three calls takes the pot',
  'Scores and payouts settle on Solana',
  'Devnet · test SOL with no value',
] as const;

function Strip({ isCopy = false }: { readonly isCopy?: boolean }) {
  return (
    <ul className="flex shrink-0 gap-8 pr-8" aria-hidden={isCopy || undefined}>
      {LINES.map((line) => (
        <li key={line} className="flex items-center gap-8">
          {line}
          <span className="text-accent" aria-hidden="true">
            ◆
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The arena's rules in one moving line; it holds still for anyone who asks for less motion. */
export function Ticker() {
  return (
    <div className="overflow-hidden border-y-[0.5px] border-white/[0.07] py-2.5 font-mono text-[11px] tracking-[0.12em] whitespace-nowrap text-white/55 uppercase">
      <div className="flex w-max animate-ticker motion-reduce:animate-none">
        <Strip />
        <Strip isCopy />
      </div>
    </div>
  );
}
