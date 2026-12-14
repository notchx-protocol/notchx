'use client';

import './wallet-modal.css';

import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { createContext, use, useState } from 'react';

import { SessionProvider } from './session.tsx';

import type { ComponentProps, ReactNode } from 'react';

/** Wallets come from Wallet Standard (Phantom, Solflare, Backpack…): no adapters to bundle. */
const NO_ADAPTERS: ComponentProps<typeof WalletProvider>['wallets'] = [];

interface ConnectionError {
  /** The last failed or cancelled connection, until the next attempt. */
  readonly error: Error | undefined;
  readonly clear: () => void;
}

const ConnectionErrorContext = createContext<ConnectionError>({
  error: undefined,
  clear: () => {
    // Outside the providers there is no connection to fail.
  },
});

/** The last failed or cancelled wallet connection, for the panel that shows notices. */
export function useConnectionError(): ConnectionError {
  return use(ConnectionErrorContext);
}

/** The Solana Wallet Adapter, its connect modal, an RPC connection and the sign-in session. */
export function WalletProviders({
  rpcUrl,
  apiUrl,
  children,
}: {
  readonly rpcUrl: string;
  /** apps/api as the browser reaches it, for signing in. */
  readonly apiUrl: string;
  readonly children: ReactNode;
}) {
  const [error, setError] = useState<Error>();
  return (
    <ConnectionProvider endpoint={rpcUrl}>
      <WalletProvider wallets={NO_ADAPTERS} autoConnect onError={setError}>
        <ConnectionErrorContext
          value={{
            error,
            clear: () => {
              setError(undefined);
            },
          }}
        >
          <WalletModalProvider>
            <SessionProvider apiUrl={apiUrl}>{children}</SessionProvider>
          </WalletModalProvider>
        </ConnectionErrorContext>
      </WalletProvider>
    </ConnectionProvider>
  );
}
