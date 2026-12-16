'use client';

import { useWallet } from '@solana/wallet-adapter-react';
import { createContext, use, useEffect, useRef, useState } from 'react';

import { SignInDialog } from './sign-in-dialog.tsx';

import type { ReactNode } from 'react';

export interface Account {
  readonly address: string;
  readonly nickname: string | null;
}

interface Session {
  /** The connected wallet, once it has signed in; undefined before. */
  readonly account: Account | undefined;
  /** Opens the sign-in dialog, where the wallet signs once the terms are accepted. */
  readonly promptSignIn: () => void;
  /** Saves the nickname; resolves to why it was refused, or undefined once saved. */
  readonly setNickname: (nickname: string) => Promise<string | undefined>;
}

function promptNothing() {
  // Outside a SessionProvider there is no wallet to sign in.
}

const SessionContext = createContext<Session>({
  account: undefined,
  promptSignIn: promptNothing,
  setNickname: () => Promise.resolve('Connect a wallet first.'),
});

/** The signed-in wallet and what it can do. */
export function useSession(): Session {
  return use(SessionContext);
}

const NICKNAME_ERRORS: Record<string, string> = {
  nickname_taken: 'Someone already has that nickname.',
  invalid_nickname: '3 to 20 letters, digits or underscores.',
  reserved_nickname: 'That name is kept for NotchX and its agents.',
  not_signed_in: 'Sign in again to change it.',
};

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCodePoint(...bytes));

/**
 * Signs the connected wallet in to apps/api by signing a one-time message, from a dialog where its
 * owner accepts the terms first: once on connect, again from the wallet menu if that was declined.
 * The session is an HttpOnly cookie on the API; the page only learns which wallet it belongs to.
 * Disconnecting signs out.
 */
export function SessionProvider({
  apiUrl,
  children,
}: {
  /** apps/api as the browser reaches it. */
  readonly apiUrl: string;
  readonly children: ReactNode;
}) {
  const { publicKey, signMessage } = useWallet();
  const owner = publicKey?.toBase58();
  /** The last account the API confirmed; it counts only while that wallet is connected. */
  const [confirmed, setAccount] = useState<Account>();
  const account = confirmed?.address === owner ? confirmed : undefined;
  /** The wallet the sign-in dialog is open for; a disconnect or another wallet closes it. */
  const [promptedFor, setPromptedFor] = useState<string>();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState<string>();
  /** Wallets asked to sign once already, so a declined dialog does not come back by itself. */
  const asked = useRef(new Set<string>());
  const previous = useRef<string>(undefined);

  async function call(path: string, init: RequestInit = {}): Promise<Response | undefined> {
    try {
      return await fetch(new URL(path, apiUrl), {
        ...init,
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
      });
    } catch {
      return undefined;
    }
  }

  async function signIn() {
    if (owner === undefined || signMessage === undefined) {
      setError('This wallet cannot sign messages.');
      return;
    }
    setIsSigningIn(true);
    setError(undefined);
    try {
      const challenge = await call('/v1/auth/challenge', {
        method: 'POST',
        body: JSON.stringify({ address: owner }),
      });
      if (challenge?.ok !== true) throw new Error('NotchX could not start a sign-in.');
      const { nonce, message } = (await challenge.json()) as { nonce: string; message: string };
      const signature = await signMessage(new TextEncoder().encode(message));
      const session = await call('/v1/auth/session', {
        method: 'POST',
        body: JSON.stringify({ nonce, signature: toBase64(signature) }),
      });
      if (session?.ok !== true) throw new Error('The signature was not accepted. Try again.');
      setAccount((await session.json()) as Account);
      setPromptedFor(undefined);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'Sign-in failed.');
    } finally {
      setIsSigningIn(false);
    }
  }

  useEffect(() => {
    const before = previous.current;
    previous.current = owner;
    if (owner === undefined) {
      // A wallet that was connected and is not any more: end its session too, and ask it again
      // when it reconnects.
      if (before !== undefined) {
        asked.current.delete(before);
        void call('/v1/auth/session', { method: 'DELETE' });
      }
      return;
    }
    const stale = new AbortController();
    void (async () => {
      const response = await call('/v1/auth/session', { signal: stale.signal });
      const current = response?.ok === true ? ((await response.json()) as Account) : undefined;
      if (stale.signal.aborted) return;
      // Clears a confirmation the API no longer holds, such as after signing out.
      setAccount(current);
      if (current?.address === owner || asked.current.has(owner)) {
        return;
      }
      asked.current.add(owner);
      setError(undefined);
      setPromptedFor(owner);
    })();
    return () => {
      stale.abort();
    };
    // signIn and call change every render; the session only follows the connected wallet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

  function promptSignIn() {
    setError(undefined);
    setPromptedFor(owner);
  }

  async function setNickname(nickname: string): Promise<string | undefined> {
    const response = await call('/v1/profiles/me', {
      method: 'PUT',
      body: JSON.stringify({ nickname }),
    });
    if (response === undefined) return 'NotchX could not be reached. Try again.';
    const body = (await response.json()) as Account & { error?: string };
    if (!response.ok) {
      if (response.status === 401) setAccount(undefined);
      return NICKNAME_ERRORS[body.error ?? ''] ?? 'The nickname was not saved.';
    }
    setAccount({ address: body.address, nickname: body.nickname });
    return undefined;
  }

  return (
    <SessionContext value={{ account, promptSignIn, setNickname }}>
      {children}
      {promptedFor !== undefined && promptedFor === owner && account === undefined && (
        <SignInDialog
          isSigningIn={isSigningIn}
          error={error}
          onSignIn={() => {
            void signIn();
          }}
          onClose={() => {
            setPromptedFor(undefined);
          }}
        />
      )}
    </SessionContext>
  );
}
