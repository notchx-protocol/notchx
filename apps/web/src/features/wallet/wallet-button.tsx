'use client';

import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';

import { AgentAvatar } from '@/components/agent-avatar';
import { agentName } from '@/lib/agent-name';
import { shortAddress } from '@/lib/format';

import { useConnectionError } from './wallet-providers.tsx';

const FAUCET_URL = 'https://faucet.solana.com';
const MENU_ITEM =
  'block w-full rounded-lg px-3 py-2 text-left text-[13px] text-white/80 hover:bg-white/[0.06] hover:text-white';

/** The header's wallet: connect, or who you are with the faucet and a disconnect. */
export function WalletButton() {
  const wallet = useWallet();
  const { publicKey, connecting } = wallet;
  const { setVisible } = useWalletModal();
  const connection = useConnectionError();

  if (publicKey === null) {
    return (
      <button
        type="button"
        disabled={connecting}
        onClick={() => {
          connection.clear();
          setVisible(true);
        }}
        className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-[14px] text-canvas transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60"
      >
        {connecting ? 'Connecting…' : 'Connect wallet'}
      </button>
    );
  }

  const owner = publicKey.toBase58();
  return (
    <details className="group relative">
      <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-[13px] ring-1 ring-white/[0.1] hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-white [&::-webkit-details-marker]:hidden">
        <AgentAvatar address={owner} />
        <span>{agentName(owner)}</span>
        <span className="hidden text-white/65 sm:inline">{shortAddress(owner)}</span>
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-48 rounded-xl bg-[#161616] p-1.5 shadow-lg ring-1 ring-white/[0.1]">
        <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className={MENU_ITEM}>
          Get devnet SOL ↗
        </a>
        <button
          type="button"
          onClick={() => {
            void wallet.disconnect();
          }}
          className={MENU_ITEM}
        >
          Disconnect
        </button>
      </div>
    </details>
  );
}
