import type { ReactNode } from 'react';

/**
 * Morpho's detail page: a panel inset 10px from the viewport, with the content column on the
 * left and a sticky side column on the right.
 */
export function DetailLayout({
  children,
  aside,
}: {
  readonly children: ReactNode;
  readonly aside: ReactNode;
}) {
  return (
    <div className="mx-2.5 mb-2.5 rounded-[20px] border-[0.5px] border-white/[0.07] bg-panel">
      <div className="page grid gap-12 pt-12 pb-16 lg:grid-cols-[minmax(0,1fr)_21.8rem] lg:gap-20 lg:pt-24">
        <div className="min-w-0">{children}</div>
        <aside className="min-w-0 space-y-3 lg:sticky lg:top-[94px] lg:max-h-[calc(100dvh-110px)] lg:self-start lg:overflow-y-auto">
          {aside}
        </aside>
      </div>
    </div>
  );
}

/** A label and value on one line, as in Morpho's side panel. */
export function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-xs text-white/65">{label}</dt>
      <dd className="min-w-0 truncate text-right text-[13px] tabular-nums">{children}</dd>
    </div>
  );
}

/** The large two-tone title of a detail page: the subject in white, the rest dimmed. */
export function DetailTitle({ lead, rest }: { readonly lead: string; readonly rest: ReactNode }) {
  return (
    <h1 className="display min-w-0 text-5xl leading-[1.1] break-words sm:text-[3.75rem]">
      {lead} <span className="text-white/65">{rest}</span>
    </h1>
  );
}

/** A headline figure under a small label; the dotted label explains it on hover. */
export function DetailStat({
  label,
  hint,
  value,
  note,
}: {
  readonly label: string;
  readonly hint: string;
  readonly value: ReactNode;
  readonly note: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-white/65">
        <span title={hint} className="cursor-help border-b border-dotted border-white/45">
          {label}
        </span>
      </dt>
      <dd className="display mt-3 truncate text-[1.75rem] leading-9 font-normal tabular-nums sm:text-[2.375rem] sm:leading-[2.75rem]">
        {value}
      </dd>
      <dd className="mt-3 text-[13px]">{note}</dd>
    </div>
  );
}
