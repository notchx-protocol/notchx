import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BrandIcon } from '@/components/brand-icon';
import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { env } from '@/env';
import { RatingChange } from '@/features/ratings/rating-change';
import { FactorList } from '@/features/token/factor-list';
import { PriceChart } from '@/features/token/price-chart';
import { TokenLinks, tokenLinks } from '@/features/token/token-links';
import { getMethodology, getToken } from '@/lib/api';
import { formatDateTime, formatPrice, formatUsd, humanize, shortAddress } from '@/lib/format';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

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

const CARD_HEADING = 'text-[13px] text-white/65';

/** A label and value on one line, as in Morpho's side panel. */
function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-xs text-white/65">{label}</dt>
      <dd className="text-right text-[13px] tabular-nums">{children}</dd>
    </div>
  );
}

/** A headline figure under a small label. */
function Stat({
  label,
  value,
  note,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly note?: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <dt className="text-[13px] text-white/65">{label}</dt>
      <dd className="display truncate text-[1.75rem] leading-9 font-normal tabular-nums xl:text-[2rem]">
        {value}
      </dd>
      {note !== undefined && <dd className="text-[13px] text-white/80">{note}</dd>}
    </div>
  );
}

export default async function TokenPage({ params }: Properties) {
  const { address } = await params;
  const [data, methodology] = await Promise.all([getToken(address), getMethodology()]);
  if (data === undefined) {
    notFound();
  }
  const { rating: token, run, history, prices, attestation } = data;
  const { metadata, market } = token;
  const description = metadata?.description ?? null;
  const capDescriptions = new Map(
    methodology?.methodology.caps.map((cap) => [cap.id, cap.description]),
  );
  const pageUrl = new URL(`/token/${address}`, env.SITE_URL).href;
  const shareText = `${token.symbol} is rated ${token.grade} by NotchX, risk grades for Solana's long tail.`;
  const shareUrl = `https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`;
  const isCapped = token.rating.grade !== token.rating.scoreGrade;
  const badgeUrl = new URL(`/v1/badges/${address}.svg`, env.NOTCHX_PUBLIC_API_URL).href;
  const embeds = [
    ['Markdown', `[![NotchX grade](${badgeUrl})](${pageUrl})`],
    ['HTML', `<a href="${pageUrl}"><img src="${badgeUrl}" alt="NotchX grade" height="20"></a>`],
  ] as const;

  return (
    <div className="surface px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
      <nav aria-label="Breadcrumb" className="text-[13px] text-white/50">
        <Link href="/" className="hover:text-white">
          Ratings
        </Link>
        <span aria-hidden="true"> / </span>
        <span className="text-white/80">{token.symbol}</span>
      </nav>

      <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-12">
          <section className="space-y-6">
            <div className="flex items-center gap-5">
              <TokenLogo
                src={metadata?.largeImageUrl ?? metadata?.imageUrl ?? null}
                symbol={token.symbol}
                size="lg"
              />
              <h1 className="display min-w-0 text-5xl leading-[1.1] break-words sm:text-6xl">
                {token.symbol} <span className="text-white/60">{token.name}</span>
              </h1>
            </div>

            <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-white/80">
              <li>
                <a
                  href={`https://explorer.solana.com/address/${token.address}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono hover:text-white"
                  title={token.address}
                >
                  {shortAddress(token.address)} ↗
                </a>
              </li>
              <li className="flex items-center gap-1.5">
                <BrandIcon brand="solana" />
                Solana
              </li>
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${metadata?.gtVerified === true ? 'bg-emerald-400' : 'bg-white/30'}`}
                />
                {metadata?.gtVerified === true ? 'Verified by GeckoTerminal' : 'Unverified project'}
              </li>
              {metadata?.categories.map((category) => (
                <li key={category} className="chip">
                  {category}
                </li>
              ))}
            </ul>

            {description !== null && (
              <p className="line-clamp-3 max-w-3xl text-[13px] leading-5 text-white/65">
                {description}
              </p>
            )}
            <TokenLinks links={tokenLinks(token.address, metadata, market.mainPoolAddress)} />
            {metadata?.gtVerified !== true && (
              <p className="text-[11px] text-white/45">
                Project details and links come from the project via GeckoTerminal and are not
                verified.
              </p>
            )}
          </section>

          <dl className="grid grid-cols-2 gap-x-8 gap-y-8 md:grid-cols-4">
            <Stat
              label="NotchX score"
              value={token.score.toFixed(1)}
              note={<span className="text-white/50">of 100</span>}
            />
            <Stat
              label="Price"
              value={formatPrice(market.priceUsd)}
              note={<PercentChange value={market.priceChangePercent24h} />}
            />
            <Stat
              label="Liquidity"
              value={formatUsd(market.reserveUsd)}
              note={<span className="text-white/50">main pool</span>}
            />
            <Stat
              label="24h volume"
              value={formatUsd(market.volumeUsd24h)}
              note={<span className="text-white/50">FDV {formatUsd(market.fdvUsd)}</span>}
            />
          </dl>

          {token.rating.caps.length > 0 && (
            <section
              aria-labelledby="caps-heading"
              className="rounded-[20px] border-[0.5px] border-amber-400/25 bg-amber-400/[0.06] p-5"
            >
              <h2 id="caps-heading" className="text-[15px] text-amber-200">
                Caps that limit this grade
              </h2>
              <ul className="mt-2 space-y-1 text-[13px] text-white/80">
                {token.rating.caps.map((cap) => (
                  <li key={cap.id}>
                    <span className="font-medium">{humanize(cap.id)}</span> (at most {cap.maxGrade})
                    {capDescriptions.has(cap.id) && (
                      <span className="text-white/60">: {capDescriptions.get(cap.id)}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="price-heading" className="space-y-4">
            <h2 id="price-heading" className="display text-2xl font-normal">
              Price since the first grade
            </h2>
            <div className="space-y-3 surface-inset p-5">
              <PriceChart prices={prices} history={history} />
            </div>
            <p className="text-[11px] text-white/45">
              Hourly prices from the token’s most liquid pool via GeckoTerminal, recorded with every
              run, including after a token leaves the universe.
            </p>
          </section>

          <section aria-labelledby="factors-heading" className="space-y-4">
            <div className="space-y-1">
              <h2 id="factors-heading" className="display text-2xl font-normal">
                Factor breakdown
              </h2>
              <p className="text-[13px] text-white/50">
                0 is riskiest, 100 safest. Missing data scores as worst case.
              </p>
            </div>
            <div className="surface-inset px-5">
              <FactorList factors={token.rating.factors} />
            </div>
          </section>

          <section aria-labelledby="history-heading" className="space-y-4">
            <h2 id="history-heading" className="display text-2xl font-normal">
              Grade history
            </h2>
            <div className="overflow-x-auto surface-inset">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Run time</th>
                    <th scope="col">Grade</th>
                    <th scope="col" className="text-right">
                      Score
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {history.toReversed().map((point) => (
                    <tr key={point.runId}>
                      <td className="text-white/65">{formatDateTime(point.asOf)}</td>
                      <td>
                        <GradeBadge grade={point.grade} />
                      </td>
                      <td className="text-right">{point.score.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
          <section aria-labelledby="grade-heading" className="space-y-4 surface-inset p-5">
            <h2 id="grade-heading" className={CARD_HEADING}>
              NotchX grade
            </h2>
            <div className="flex items-center justify-between gap-4">
              <GradeBadge grade={token.grade} size="lg" />
              <p className="text-right text-xs">
                <RatingChange from={token.previousGrade} to={token.grade} />
              </p>
            </div>
            <p className="text-[13px] text-white/65">
              {isCapped
                ? `The score alone earns ${token.rating.scoreGrade}; a cap holds it at ${token.grade}.`
                : 'The grade follows the score; no cap applies.'}
            </p>
          </section>

          <dl className="divide-y divide-white/[0.06] surface-inset px-5 py-2">
            <Row label="Market cap">{formatUsd(market.marketCapUsd)}</Row>
            <Row label="FDV">{formatUsd(market.fdvUsd)}</Row>
            {run !== null && (
              <>
                <Row label="Rated in">
                  <Link href={`/runs/${String(run.id)}`} className="hover:underline">
                    Run {run.id}
                  </Link>
                </Row>
                <Row label="Run time">{formatDateTime(run.asOf)}</Row>
                <Row label="Payload SHA-256">
                  <span className="font-mono text-xs" title={run.payloadSha256}>
                    {run.payloadSha256.slice(0, 10)}…
                  </span>
                </Row>
              </>
            )}
            <Row label="Methodology">notchx-v1</Row>
          </dl>

          <div className="grid gap-2">
            {run !== null && (
              <Link href={`/runs/${String(run.id)}`} className="button-soft w-full">
                Verify run {run.id} on Solana
              </Link>
            )}
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="button-soft w-full text-white/80"
            >
              <BrandIcon brand="x" />
              Share this grade
            </a>
          </div>

          <section aria-labelledby="onchain-heading" className="space-y-3 surface-inset p-5">
            <h2 id="onchain-heading" className={CARD_HEADING}>
              On Solana
            </h2>
            {attestation === null ? (
              <p className="text-[13px] text-white/65">
                Not attested right now. Only tokens in the latest run hold a live attestation.
              </p>
            ) : (
              <>
                <p className="text-[13px] text-white/80">
                  A Solana Attestation Service record from run {attestation.runId}, keyed by the
                  mint. Wallets and programs read it without the NotchX API. It expires three hours
                  after its run unless a newer run replaces it.
                </p>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  <a
                    href={attestation.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                  >
                    View attestation ↗
                  </a>
                  <Link href="/developers#onchain" className="text-white/65 hover:text-white">
                    How to read it
                  </Link>
                </p>
              </>
            )}
          </section>

          <section aria-labelledby="embed-heading" className="space-y-3 surface-inset p-5">
            <h2 id="embed-heading" className={CARD_HEADING}>
              Embed this grade
            </h2>
            {/* eslint-disable-next-line @next/next/no-img-element -- An SVG from the API; next/image adds an inline style that the strict CSP blocks. */}
            <img
              src={badgeUrl}
              alt={`NotchX grade badge for ${token.symbol}`}
              height={20}
              loading="lazy"
              className="h-5 w-auto"
            />
            {embeds.map(([label, code]) => (
              <div key={label}>
                <p className="text-[11px] text-white/50">{label}</p>
                <pre className="mt-1 rounded-lg bg-black/40 p-2 font-mono text-[11px] break-all whitespace-pre-wrap text-white/75 select-all">
                  <code>{code}</code>
                </pre>
              </div>
            ))}
            <p className="text-[11px] text-white/45">The badge always shows the latest grade.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
