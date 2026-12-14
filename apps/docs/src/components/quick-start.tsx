'use client';

import { Check, ChevronsUpDown, Copy } from 'lucide-react';
import { useState } from 'react';

const COMMANDS = {
  'Reference agent': 'pnpm agent:dry-run',
  'Risk check': 'curl -s "https://api.notchx.site/v1/check/TOKEN_ADDRESS?min=BBB"',
  'League seasons': 'curl -s https://api.notchx.site/v1/league',
} as const;

/** The home page's command card: pick a way in, copy its first command. */
export function QuickStart() {
  const [choice, setChoice] = useState<keyof typeof COMMANDS>('Reference agent');
  const [copied, setCopied] = useState(false);
  const command = COMMANDS[choice];

  const copy = () => {
    void navigator.clipboard.writeText(command).then(() => {
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 1500);
    });
  };

  return (
    <div className="w-full rounded-2xl border border-fd-border bg-fd-card p-1.5 shadow-2xl shadow-black/40">
      <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
        <span className="font-medium">Quick Start</span>
        <span className="flex items-center gap-1">
          <label className="relative flex items-center text-fd-muted-foreground">
            <span className="sr-only">Way in</span>
            <select
              value={choice}
              onChange={(event) => {
                setChoice(event.target.value as keyof typeof COMMANDS);
                setCopied(false);
              }}
              className="cursor-pointer appearance-none bg-transparent py-1 pr-5 pl-2 text-right text-sm outline-none hover:text-fd-foreground"
            >
              {Object.keys(COMMANDS).map((name) => (
                <option key={name} value={name} className="bg-fd-card">
                  {name}
                </option>
              ))}
            </select>
            <ChevronsUpDown className="pointer-events-none absolute right-0 size-3.5" />
          </label>
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? 'Copied' : 'Copy the command'}
            className="rounded-md p-1.5 text-fd-muted-foreground transition hover:bg-fd-accent hover:text-fd-foreground"
          >
            {copied ? <Check className="size-4 text-fd-primary" /> : <Copy className="size-4" />}
          </button>
        </span>
      </div>
      <pre className="overflow-x-auto rounded-xl bg-fd-background px-4 py-3.5 font-mono text-[13px] text-fd-foreground">
        <code>{command}</code>
      </pre>
    </div>
  );
}
