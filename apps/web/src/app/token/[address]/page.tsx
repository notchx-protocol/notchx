import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BrandIcon } from '@/components/brand-icon';
import { GradeBadge } from '@/components/grade-badge';
import { TokenLogo } from '@/components/token-logo';
import { env } from '@/env';
import { RatingChange } from '@/features/ratings/rating-change';
import { FactorList } from '@/features/token/factor-list';
import { PriceChart } from '@/features/token/price-chart';
import { TokenLinks, tokenLinks } from '@/features/token/token-links';
import { getMethodology, getToken } from '@/lib/api';
import { formatDateTime, formatPercent, formatPrice, formatUsd, humanize } from '@/lib/format';

import type { Metadata } from 'next';

interface Properties {
  readonly params: Promise<{ address: string }>;
}

export async function generateMetadata({ params }: Properties): Promise<Metadata> {
  const { address } = await params;
  const data = await getToken(address);
  if (data === undefined) {
    return { title: 'Token not rated' };
  }
  const { symbol, name, grade, score } = data.rating;
  return {
    title: `${symbol} rated ${grade}`,
    description: `${name} (${symbol}) holds a NotchX risk grade of ${grade} (score ${score.toFixed(1)} of 100).`,
  };
}

export default async function TokenPage({ params }: Properties) {
  const { address } = await params;
  const [data, methodology] = await Promise.all([getToken(address), getMethodology()]);
  if (data === undefined) {
    notFound();
  }
  const { rating: token, run, history, prices, attestation } = data;
  const { metadata } = token;
  const description = metadata?.description ?? null;
  const capDescriptions = new Map(
    methodology?.methodology.caps.map((cap) => [cap.id, cap.description]),
  );
  const pageUrl = new URL(`/token/${address}`, env.SITE_URL).href;
  const shareText = `${token.symbol} is rated ${token.grade} by NotchX, risk grades for Solana's long tail.`;
  const isCapped = token.rating.grade !== token.rating.scoreGrade;
  const badgeUrl = new URL(`/v1/badges/${address}.svg`, env.NOTCHX_PUBLIC_API_URL).href;
  const embeds = [
    ['Markdown', `[![NotchX grade](${badgeUrl})](${pageUrl})`],
    ['HTML', `<a href="${pageUrl}"><img src="${badgeUrl}" alt="NotchX grade" height="20"></a>`],
  ] as const;

  return (
    <div className="space-y-10">
      <Link href="/" className="text-sm text-zinc-400 hover:text-white">
        ← All ratings
      </Link>

      <section className="flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-3xl space-y-4">
          <div className="flex items-center gap-4">
            <TokenLogo
              src={metadata?.largeImageUrl ?? metadata?.imageUrl ?? null}
              symbol={token.symbol}
              size="lg"
            />
            <div className="min-w-0 space-y-1">
              <h1 className="text-4xl font-semibold tracking-tight">
                {token.symbol} <span className="text-zinc-500">{token.name}</span>
              </h1>
              <p className="font-mono text-xs break-all text-zinc-500">{token.address}</p>
            </div>
          </div>
          {description !== null && (
            <p className="line-clamp-4 text-sm text-zinc-400">{description}</p>
          )}
          {metadata !== null && metadata.categories.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Categories">
              {metadata.categories.map((category) => (
                <li
                  key={category}
                  className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs text-zinc-400"
                >
                  {category}
                </li>
              ))}
            </ul>
          )}
          <TokenLinks links={tokenLinks(token.address, metadata, token.market.mainPoolAddress)} />
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-500">
            <span>
              {metadata?.gtVerified === true
                ? 'Project details verified by GeckoTerminal.'
                : 'Project details and links come from the project via GeckoTerminal and are not verified.'}
            </span>
            <a
              href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white"
            >
              <BrandIcon brand="x" />
              Share this grade
            </a>
          </p>
        </div>
        <div className="flex items-center gap-5 rounded-2xl border border-white/10 p-5">
          <GradeBadge grade={token.grade} size="lg" />
          <div className="text-sm">
            <p>
              Score <span className="font-mono text-lg">{token.score.toFixed(1)}</span>
              <span className="text-zinc-500"> / 100</span>
            </p>
            <p className="text-zinc-500">
              {isCapped ? `Score alone: ${token.rating.scoreGrade}, capped` : 'Not capped'}
            </p>
            <p className="text-xs">
              <RatingChange from={token.previousGrade} to={token.grade} />
            </p>
          </div>
        </div>
      </section>

      {token.rating.caps.length > 0 && (
        <section
          aria-labelledby="caps-heading"
          className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5"
        >
          <h2 id="caps-heading" className="font-semibold text-amber-200">
            Caps that limit this grade
          </h2>
          <ul className="mt-2 space-y-1 text-sm text-zinc-300">
            {token.rating.caps.map((cap) => (
              <li key={cap.id}>
                <span className="font-medium">{humanize(cap.id)}</span> (at most {cap.maxGrade})
                {capDescriptions.has(cap.id) && (
                  <span className="text-zinc-400">: {capDescriptions.get(cap.id)}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="price-heading" className="space-y-3">
        <h2 id="price-heading" className="text-lg font-semibold">
          Price since NotchX first graded it
        </h2>
        <PriceChart prices={prices} history={history} />
        <p className="text-xs text-zinc-500">
          Hourly prices from the token’s most liquid pool via GeckoTerminal, recorded with every
          run, including after a token leaves the universe.
        </p>
      </section>

      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <section aria-labelledby="factors-heading">
          <h2 id="factors-heading" className="text-lg font-semibold">
            Factor breakdown
          </h2>
          <p className="text-sm text-zinc-500">
            0 is riskiest, 100 safest. Missing data scores as worst case.
          </p>
          <FactorList factors={token.rating.factors} />
        </section>

        <aside className="space-y-6">
          <section
            aria-labelledby="market-heading"
            className="rounded-2xl border border-white/10 p-5"
          >
            <h2 id="market-heading" className="font-semibold">
              Market
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              {[
                ['Price', formatPrice(token.market.priceUsd)],
                ['24h change', formatPercent(token.market.priceChangePercent24h)],
                ['Liquidity', formatUsd(token.market.reserveUsd)],
                ['24h volume', formatUsd(token.market.volumeUsd24h)],
                ['FDV', formatUsd(token.market.fdvUsd)],
                ['Market cap', formatUsd(token.market.marketCapUsd)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-zinc-500">{label}</dt>
                  <dd className="font-mono">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-zinc-500">Main pool data via GeckoTerminal.</p>
          </section>

          <section
            aria-labelledby="history-heading"
            className="rounded-2xl border border-white/10 p-5"
          >
            <h2 id="history-heading" className="font-semibold">
              Grade history
            </h2>
            <ol className="mt-3 space-y-2 text-sm">
              {history.map((point) => (
                <li key={point.runId} className="flex justify-between gap-3">
                  <span className="text-zinc-400">{formatDateTime(point.asOf)}</span>
                  <span className="font-mono">
                    {point.grade} · {point.score.toFixed(1)}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {run !== null && (
            <section
              aria-labelledby="proof-heading"
              className="rounded-2xl border border-white/10 p-5 text-sm"
            >
              <h2 id="proof-heading" className="font-semibold">
                Proof
              </h2>
              <p className="mt-2 text-zinc-400">
                Rated in run {run.id}. Its SHA-256 is{' '}
                <span className="font-mono break-all text-zinc-300">{run.payloadSha256}</span>
              </p>
              <Link
                href={`/runs/${String(run.id)}`}
                className="mt-3 inline-block text-emerald-300 hover:underline"
              >
                Verify run {run.id} →
              </Link>
            </section>
          )}

          <section
            aria-labelledby="onchain-heading"
            className="rounded-2xl border border-white/10 p-5 text-sm"
          >
            <h2 id="onchain-heading" className="font-semibold">
              On Solana
            </h2>
            {attestation === null ? (
              <p className="mt-2 text-zinc-400">
                Not attested right now. Only tokens in the latest run hold a live attestation.
              </p>
            ) : (
              <>
                <p className="mt-2 text-zinc-400">
                  This grade is a Solana Attestation Service attestation from run{' '}
                  {attestation.runId}, keyed by the token’s mint. Wallets and programs can read it
                  without the NotchX API. It expires three hours after its run unless a newer run
                  replaces it.
                </p>
                <a
                  href={attestation.explorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block text-emerald-300 hover:underline"
                >
                  Attestation on Solana Explorer ↗
                </a>
                <Link
                  href="/developers#onchain"
                  className="mt-1 block text-zinc-300 hover:underline"
                >
                  How to read it →
                </Link>
              </>
            )}
          </section>

          <section
            aria-labelledby="embed-heading"
            className="rounded-2xl border border-white/10 p-5 text-sm"
          >
            <h2 id="embed-heading" className="font-semibold">
              Embed this grade
            </h2>
            <p className="mt-2 text-zinc-400">
              The badge always shows the grade from the latest run.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element -- An SVG from the API; next/image adds an inline style that the strict CSP blocks. */}
            <img
              src={badgeUrl}
              alt={`NotchX grade badge for ${token.symbol}`}
              height={20}
              loading="lazy"
              className="mt-3 h-5 w-auto"
            />
            {embeds.map(([label, code]) => (
              <div key={label} className="mt-3">
                <p className="text-xs text-zinc-500">{label}</p>
                <pre className="mt-1 rounded-lg bg-white/5 p-2 font-mono text-[11px] break-all whitespace-pre-wrap text-zinc-300 select-all">
                  <code>{code}</code>
                </pre>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </div>
  );
}
