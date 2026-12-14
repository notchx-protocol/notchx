'use client';

import './wallet-modal.css';

import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { createContext, use, useState } from 'react';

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

/** The Solana Wallet Adapter, its connect modal and an RPC connection for the whole app. */
export function WalletProviders({
  rpcUrl,
  children,
}: {
  readonly rpcUrl: string;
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
          <WalletModalProvider>{children}</WalletModalProvider>
        </ConnectionErrorContext>
      </WalletProvider>
    </ConnectionProvider>
  );
}
