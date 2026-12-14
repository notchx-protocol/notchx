'use client';

import './wallet-modal.css';

import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';

import type { ComponentProps, ReactNode } from 'react';

/** Wallets come from Wallet Standard (Phantom, Solflare, Backpack…): no adapters to bundle. */
const NO_ADAPTERS: ComponentProps<typeof WalletProvider>['wallets'] = [];

/** The Solana Wallet Adapter, its connect modal and an RPC connection for `children`. */
export function WalletProviders({
  rpcUrl,
  onError,
  children,
}: {
  readonly rpcUrl: string;
  /** A failed or cancelled connection. */
  readonly onError: NonNullable<ComponentProps<typeof WalletProvider>['onError']>;
  readonly children: ReactNode;
}) {
  return (
    <ConnectionProvider endpoint={rpcUrl}>
      <WalletProvider wallets={NO_ADAPTERS} autoConnect onError={onError}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
