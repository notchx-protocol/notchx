'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import { closeBetInstruction, leagueErrorMessage } from '@notchx/programs';

import type { Address } from '@solana/kit';

/**
 * Pays out a bet from a finished season, shown only to the wallet that placed it: the Arena
 * offers this for the current season alone, so older bets are claimed from the bettor's page.
 */
export function ClaimBet({
  rpcUrl,
  bettor,
  season,
  bet,
  label,
}: {
  readonly rpcUrl: string;
  readonly bettor: Address;
  readonly season: Address;
  readonly bet: Address;
  readonly label: string;
}) {
  const router = useRouter();
  const signer = useWalletSigner();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (signer.owner !== bettor) {
    return null;
  }
  async function claim() {
    setIsBusy(true);
    setError(undefined);
    try {
      await signer.send(
        bettor,
        rpcUrl,
        [closeBetInstruction({ bettor, season, bet })],
        leagueErrorMessage,
      );
      router.refresh();
    } catch (error_) {
      setError(describeWalletError(error_, leagueErrorMessage));
    } finally {
      setIsBusy(false);
    }
  }
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={isBusy}
        onClick={() => {
          void claim();
        }}
        className="rounded-full bg-accent px-3 py-1 text-[12px] text-black disabled:opacity-50"
      >
        {isBusy ? 'Waiting for Solana…' : label}
      </button>
      {error !== undefined && (
        <span role="alert" className="max-w-56 text-right text-[11px] text-rose-300">
          {error}
        </span>
      )}
    </span>
  );
}
