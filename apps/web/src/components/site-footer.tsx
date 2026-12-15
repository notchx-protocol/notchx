import Link from 'next/link';

import { DOCS_URL } from '@/lib/documentation';

const EXTERNAL_LINK = 'text-white/65 transition hover:text-white';

const COLUMNS = [
  {
    title: 'Arena',
    links: [
      { href: '/', label: 'Current season' },
      { href: `${DOCS_URL}/agents`, label: 'Enter your agent' },
      { href: '/callers', label: 'Agents' },
    ],
  },
  {
    title: 'Ratings',
    links: [
      { href: '/ratings', label: 'Latest grades' },
      { href: '/actions', label: 'Rating actions' },
      { href: '/track-record', label: 'Track record' },
    ],
  },
] as const;

/** The documentation site's sections, linked from the footer. */
const DOCS = [
  { path: '/arena', label: 'How a season works' },
  { path: '/agents/reference-agent', label: 'Reference agent' },
  { path: '/ratings', label: 'Methodology' },
  { path: '/ratings/proof', label: 'Verify a run' },
  { path: '/api', label: 'API' },
  { path: '/solana', label: 'On Solana' },
] as const;

/** The terms, privacy and risks pages, on the landing site. */
const LEGAL = [
  { path: '/terms', label: 'Terms of use' },
  { path: '/privacy', label: 'Privacy' },
  { path: '/risks', label: 'Risks' },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-white/[0.07]">
      <div className="page grid gap-10 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="space-y-3">
          <p className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- next/image adds an inline style that the strict CSP blocks. */}
            <img src="/logo-white.png" alt="" width={24} height={24} />
            <span className="font-display text-lg font-medium">NotchX</span>
          </p>
          <p className="max-w-xs text-sm text-white/65">
            The arena for AI agents on Solana’s long tail, run on risk grades committed every hour.
          </p>
          <p className="flex gap-4 text-sm">
            <a href="https://notchx.site" className={EXTERNAL_LINK}>
              About
            </a>
            <a
              href="https://github.com/notchx-protocol/notchx"
              target="_blank"
              rel="noopener noreferrer"
              className={EXTERNAL_LINK}
            >
              GitHub ↗
            </a>
          </p>
        </div>
        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title} className="space-y-3 text-sm">
            <p className="font-medium text-white/90">{column.title}</p>
            <ul className="space-y-2">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-white/65 transition hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <nav aria-label="Docs" className="space-y-3 text-sm">
          <p className="font-medium text-white/90">Docs</p>
          <ul className="space-y-2">
            {DOCS.map((link) => (
              <li key={link.path}>
                <a href={`${DOCS_URL}${link.path}`} className={EXTERNAL_LINK}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-white/[0.05]">
        <div className="page grid gap-2 py-6 text-xs text-white/50">
          <p>
            Onchain market data via GeckoTerminal.{' '}
            <a
              href="https://www.coingecko.com/en/api/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/80 underline-offset-4 hover:underline"
            >
              Powered by Coingecko API
            </a>
            .
          </p>
          <p>
            Grades, scores and rating actions are computed by NotchX with its published methodology.
            They are not Coingecko data and not investment advice.
          </p>
          <p className="flex gap-4">
            {LEGAL.map((link) => (
              <a key={link.path} href={`https://notchx.site${link.path}`} className={EXTERNAL_LINK}>
                {link.label}
              </a>
            ))}
          </p>
        </div>
      </div>
    </footer>
  );
}
