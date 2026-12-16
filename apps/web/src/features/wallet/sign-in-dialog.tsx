'use client';

import { useEffect, useRef, useState } from 'react';

const LEGAL_LINK = 'text-accent underline-offset-2 hover:underline';

/**
 * Asks the connected wallet to sign in, once its owner accepts the terms. Mounted only while
 * open: a native modal <dialog>, so focus stays inside and Escape closes it.
 */
export function SignInDialog({
  isSigningIn,
  error,
  onSignIn,
  onClose,
}: {
  readonly isSigningIn: boolean;
  /** Why the last sign-in failed. */
  readonly error: string | undefined;
  readonly onSignIn: () => void;
  readonly onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [hasAccepted, setHasAccepted] = useState(false);

  useEffect(() => {
    if (dialog.current?.open === false) {
      dialog.current.showModal();
    }
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="sign-in-title"
      aria-describedby="sign-in-description"
      onClose={onClose}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl bg-[#161616] p-6 text-white ring-1 ring-white/[0.1] backdrop:bg-black/70"
    >
      <h2 id="sign-in-title" className="font-display text-xl font-medium">
        Sign in to NotchX
      </h2>
      <p id="sign-in-description" className="mt-2 text-sm text-white/65">
        Your wallet signs a message to prove it is yours. It sends no transaction and costs nothing.
      </p>
      <label className="mt-5 flex cursor-pointer gap-3 rounded-xl bg-white/[0.04] p-3 text-[13px] leading-relaxed text-white/80 ring-1 ring-white/[0.08]">
        <input
          type="checkbox"
          checked={hasAccepted}
          onChange={(event) => {
            setHasAccepted(event.target.checked);
          }}
          className="mt-1 size-4 shrink-0 cursor-pointer accent-accent"
        />
        <span>
          I have read and accept the{' '}
          <a
            href="https://notchx.site/terms"
            target="_blank"
            rel="noopener noreferrer"
            className={LEGAL_LINK}
          >
            Terms of use
          </a>
          , the{' '}
          <a
            href="https://notchx.site/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={LEGAL_LINK}
          >
            Privacy policy
          </a>{' '}
          and the{' '}
          <a
            href="https://notchx.site/risks"
            target="_blank"
            rel="noopener noreferrer"
            className={LEGAL_LINK}
          >
            Risk disclosure
          </a>
          . I understand that NotchX runs on Solana devnet, where bets use test SOL with no value.
        </span>
      </label>
      {error !== undefined && (
        <p role="alert" className="mt-3 text-[13px] text-rose-300">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            dialog.current?.close();
          }}
          className="h-10 rounded-lg px-4 text-[14px] text-white/80 ring-1 ring-white/[0.1] transition hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Not now
        </button>
        <button
          type="button"
          disabled={!hasAccepted || isSigningIn}
          onClick={onSignIn}
          className="h-10 rounded-lg bg-accent px-4 text-[14px] text-canvas transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSigningIn ? 'Check your wallet…' : 'Sign in'}
        </button>
      </div>
    </dialog>
  );
}
