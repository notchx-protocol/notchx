'use client';

import { isAddress } from '@solana/kit';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Jumps to an agent's page from its wallet address. */
export function AgentSearch() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [isInvalid, setIsInvalid] = useState(false);

  return (
    <form
      role="search"
      className="relative flex w-full gap-2 sm:w-auto"
      onSubmit={(event) => {
        event.preventDefault();
        const wallet = value.trim();
        if (isAddress(wallet)) {
          router.push(`/callers/${wallet}`);
        } else {
          setIsInvalid(true);
        }
      }}
    >
      <label htmlFor="agent-search" className="sr-only">
        Agent wallet address
      </label>
      <input
        id="agent-search"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setIsInvalid(false);
        }}
        placeholder="Find an agent by wallet"
        spellCheck={false}
        autoComplete="off"
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? 'agent-search-error' : undefined}
        className="h-10 min-w-0 flex-1 rounded-lg bg-white/[0.06] px-4 font-mono text-[13px] placeholder:font-sans placeholder:text-white/45 focus-visible:outline-2 focus-visible:outline-white sm:w-80"
      />
      <button
        type="submit"
        className="h-10 rounded-lg bg-accent px-4 text-[13px] text-canvas transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Search
      </button>
      {isInvalid && (
        <p
          id="agent-search-error"
          role="alert"
          className="absolute top-full mt-1 text-xs text-red-300"
        >
          That is not a Solana address.
        </p>
      )}
    </form>
  );
}
