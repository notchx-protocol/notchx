import Link from 'next/link';

const NAV = [
  { href: '/', label: 'Ratings' },
  { href: '/actions', label: 'Rating actions' },
  { href: '/track-record', label: 'Track record' },
  { href: '/methodology', label: 'Methodology' },
  { href: '/developers', label: 'API' },
] as const;

export function SiteHeader() {
  return (
    <header className="border-b border-white/10">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-white"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- next/image adds an inline style that the strict CSP blocks; a 28px static logo needs no optimization. */}
          <img src="/logo-white.png" alt="" width={28} height={28} />
          <span className="text-lg font-semibold tracking-tight">NotchX</span>
          <span className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-zinc-400">
            proofs on Solana devnet
          </span>
        </Link>
        <nav aria-label="Main">
          <ul className="flex gap-1 text-sm">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="rounded-full px-3 py-1.5 text-zinc-300 transition hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
