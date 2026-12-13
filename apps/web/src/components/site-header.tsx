import Link from 'next/link';

import { NavLinks } from './nav-links';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 bg-canvas/85 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6 md:h-[70px] md:py-0">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-white"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- next/image adds an inline style that the strict CSP blocks; a 24px static logo needs no optimization. */}
          <img src="/logo-white.png" alt="" width={24} height={24} />
          <span className="font-display text-xl tracking-tight">NotchX</span>
        </Link>
        <NavLinks />
        <p className="ml-auto flex h-10 items-center gap-2 rounded-lg px-3 text-[13px] text-white/80">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
          Proofs on Solana devnet
        </p>
      </div>
    </header>
  );
}
