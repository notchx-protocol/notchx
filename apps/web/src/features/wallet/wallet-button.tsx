'use client';

import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { AgentAvatar } from '@/components/agent-avatar';
import { agentName } from '@/lib/agent-name';
import { shortAddress } from '@/lib/format';

import { useSession } from './session.tsx';
import { useConnectionError } from './wallet-providers.tsx';

const FAUCET_URL = 'https://faucet.solana.com';
const MENU_ITEM =
  'block w-full rounded-lg px-3 py-2 text-left text-[13px] text-white/80 hover:bg-white/[0.06] hover:text-white';

/** The header's wallet: connect, or who you are with your profile, the faucet and a disconnect. */
export function WalletButton() {
  const wallet = useWallet();
  const { publicKey, connecting } = wallet;
  const { setVisible } = useWalletModal();
  const connection = useConnectionError();
  const session = useSession();
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (menu.current !== null) {
      menu.current.open = false;
    }
  };

  useEffect(() => {
    // A <details> menu has no light dismiss: close it on a press outside or on Escape.
    function dismiss(event: KeyboardEvent | PointerEvent) {
      const details = menu.current;
      if (details?.open !== true) {
        return;
      }
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') {
          details.open = false;
          details.querySelector('summary')?.focus();
        }
      } else if (!(event.target instanceof Node && details.contains(event.target))) {
        details.open = false;
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, []);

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
    <details ref={menu} className="group relative">
      <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-[13px] ring-1 ring-white/[0.1] hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-white [&::-webkit-details-marker]:hidden">
        <AgentAvatar address={owner} />
        <span>
          {session.account?.nickname === null || session.account === undefined
            ? agentName(owner)
            : `@${session.account.nickname}`}
        </span>
        <span className="hidden text-white/65 sm:inline">{shortAddress(owner)}</span>
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-48 rounded-xl bg-[#161616] p-1.5 shadow-lg ring-1 ring-white/[0.1]">
        <Link href={`/users/${owner}`} onClick={close} className={MENU_ITEM}>
          Your profile
        </Link>
        {session.account === undefined && (
          <button
            type="button"
            disabled={session.isSigningIn}
            onClick={() => {
              void session.signIn();
            }}
            className={MENU_ITEM}
          >
            {session.isSigningIn ? 'Check your wallet…' : 'Sign in'}
            {session.error !== undefined && (
              <span className="block text-[11px] text-white/50">{session.error}</span>
            )}
          </button>
        )}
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
