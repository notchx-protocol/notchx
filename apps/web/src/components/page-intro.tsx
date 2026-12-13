import type { ReactNode } from 'react';

/** The top of a page: its title, a short lead, and optional summary pills on the right. */
export function PageIntro({
  title,
  children,
  aside,
}: {
  readonly title: ReactNode;
  readonly children?: ReactNode;
  readonly aside?: ReactNode;
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
      <div className="max-w-3xl space-y-1">
        <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">{title}</h1>
        {children !== undefined && (
          <div className="space-y-2 text-[0.9375rem] text-white/65">{children}</div>
        )}
      </div>
      {aside}
    </section>
  );
}
