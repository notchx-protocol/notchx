import type { ReactNode } from 'react';

/** The outcome of the last thing the player did, with its transaction. */
export interface Notice {
  readonly isError: boolean;
  readonly text: string;
  readonly signature?: string;
}

export function NoticeLine({ notice }: { readonly notice: Notice | undefined }) {
  return (
    <div aria-live="polite">
      {notice !== undefined && (
        <p className={`mb-2 text-[13px] ${notice.isError ? 'text-red-300' : 'text-emerald-300'}`}>
          {notice.text}{' '}
          {notice.signature !== undefined && (
            <a
              href={`https://explorer.solana.com/tx/${notice.signature}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent"
            >
              View transaction ↗
            </a>
          )}
        </p>
      )}
    </div>
  );
}

const PRIMARY =
  'inline-flex h-11 w-full items-center justify-center rounded-lg bg-accent px-5 text-[15px] text-canvas transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60';

export function PrimaryButton({
  disabled,
  onClick,
  children,
}: {
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={PRIMARY}>
      {children}
    </button>
  );
}
