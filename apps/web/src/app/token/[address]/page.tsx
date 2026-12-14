import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BrandIcon } from '@/components/brand-icon';
import { DataTable } from '@/components/data-table';
import { DetailLayout, DetailTitle, Row } from '@/components/detail-layout';
import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { env } from '@/env';
import { RatingChange } from '@/features/ratings/rating-change';
import { loadReceipts } from '@/features/receipts/load';
import { ReceiptPanel } from '@/features/receipts/receipt-panel';
import { TokenReceipts } from '@/features/receipts/token-receipts';
import { FactorList } from '@/features/token/factor-list';
import { GradePath } from '@/features/token/grade-path';
import { PriceChart } from '@/features/token/price-chart';
import { SectionTabs } from '@/features/token/section-tabs';
import { TokenLinks, tokenLinks } from '@/features/token/token-links';
import { getMethodology, getRatings, getToken } from '@/lib/api';
import { DOCS_URL } from '@/lib/documentation';
import { formatDateTime, formatPrice, formatUsd, humanize, shortAddress } from '@/lib/format';
import { gradeRank } from '@/lib/grades';
import { sameTicker } from '@/lib/same-ticker';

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
  const { symbol, name, grade, score, runId } = data.rating;
  if (!data.current) {
    return {
      title: `${symbol} not rated`,
      description: `${name} (${symbol}) left the NotchX rated universe after run ${String(runId)}.`,
    };
  }
  return {
    title: `${symbol} rated ${grade}`,
    description: `${name} (${symbol}) holds a NotchX risk grade of ${grade} (score ${score.toFixed(1)} of 100).`,
  };
}

const CARD_HEADING = 'text-[13px] text-white/65';

/** A headline figure under a small label; the dotted label explains it on hover. */
function Stat({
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

const HISTORY_COLUMNS = [
  { label: 'Run time', sortable: true },
  { label: 'Grade', sortable: true },
  { label: 'Score', sortable: true, align: 'right' },
] as const;

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'factors', label: 'Factors' },
  { id: 'path', label: 'Upgrade path' },
  { id: 'history', label: 'History' },
] as const;

export default async function TokenPage({ params }: Properties) {
  const { address } = await params;
  const [data, methodology, latest, receipts] = await Promise.all([
    getToken(address),
    getMethodology(),
    getRatings(),
    loadReceipts({ mint: address }),
  ]);
  if (data === undefined) {
    notFound();
  }
  const { current: isCurrent, rating: token, run, history, prices, attestation } = data;
  const twins = sameTicker(latest?.ratings ?? [], token);
  const { metadata, market } = token;
  const description = metadata?.description ?? null;
  const capDescriptions = new Map(
    methodology?.methodology.caps.map((cap) => [cap.id, cap.description]),
  );
  const pageUrl = new URL(`/token/${address}`, env.SITE_URL).href;
  const shareText = isCurrent
    ? `${token.symbol} is rated ${token.grade} by NotchX, risk grades for Solana's long tail.`
    : `${token.symbol} is no longer rated by NotchX, risk grades for Solana's long tail.`;
  const shareUrl = `https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`;
  const isCapped = token.rating.grade !== token.rating.scoreGrade;
  const badgeUrl = new URL(`/v1/badges/${address}.svg`, env.NOTCHX_PUBLIC_API_URL).href;
  const embeds = [
    ['Markdown', `[![NotchX grade](${badgeUrl})](${pageUrl})`],
    ['HTML', `<a href="${pageUrl}"><img src="${badgeUrl}" alt="NotchX grade" height="20"></a>`],
  ] as const;

  return (
    <DetailLayout
      aside={
        <ReceiptPanel
          mint={address}
          symbol={token.symbol}
          grade={token.grade}
          rpcUrl={env.SOLANA_RPC_URL}
          isAttested={attestation !== null}
          callers={receipts?.map((receipt) => receipt.caller)}
        />
      }
    >
      <section>
        <div className="flex items-center gap-5">
          <TokenLogo
            src={metadata?.largeImageUrl ?? metadata?.imageUrl ?? null}
            symbol={token.symbol}
            size="lg"
          />
          <DetailTitle lead={token.symbol} rest={token.name} />
        </div>

        <ul className="mt-[18px] flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-white/95">
          <li>
            <a
              href={`https://explorer.solana.com/address/${token.address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="-mx-3 rounded-lg px-3 py-1 transition hover:bg-white/5"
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
          {run !== null && (
            <li>
              <Link
                href={`/runs/${String(run.id)}`}
                className="-mx-3 rounded-lg px-3 py-1 transition hover:bg-white/5"
              >
                Verify run {run.id} on Solana
              </Link>
            </li>
          )}
          <li>
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="-mx-3 flex items-center gap-1.5 rounded-lg px-3 py-1 transition hover:bg-white/5"
            >
              <BrandIcon brand="x" />
              Share
            </a>
          </li>
          {metadata?.categories.map((category) => (
            <li key={category} className="chip">
              {category}
            </li>
          ))}
        </ul>

        {twins.length > 0 && (
          <p className="mt-4 text-[13px] text-amber-200">
            {twins.length === 1
              ? 'Another rated token uses'
              : `${String(twins.length)} other rated tokens use`}{' '}
            the ticker {token.symbol}:{' '}
            {twins.map((twin, index) => (
              <span key={twin.address}>
                {index > 0 && ', '}
                <Link
                  href={`/token/${twin.address}`}
                  className="underline hover:text-white"
                  title={twin.address}
                >
                  {shortAddress(twin.address)}
                </Link>
              </span>
            ))}
            . Copycats reuse tickers, so check the address.
          </p>
        )}

        {description !== null && (
          <p className="mt-12 line-clamp-3 text-[13px] leading-5 text-white/65">{description}</p>
        )}
        <div className="mt-5">
          <TokenLinks links={tokenLinks(token.address, metadata)} />
        </div>
        {metadata?.gtVerified !== true && (
          <p className="mt-3 text-[11px] text-white/45">
            Project details and links come from the project via GeckoTerminal and are not verified.
          </p>
        )}
        {!isCurrent && (
          <p
            role="status"
            className="mt-6 rounded-[20px] border-[0.5px] border-amber-400/25 bg-amber-400/[0.06] p-5 text-[13px] text-amber-100"
          >
            {token.symbol} left the rated universe after run {token.runId} and has no current grade.
            The price, liquidity, volume and rating details below are from that run.
          </p>
        )}
      </section>

      <dl className="mt-12 grid grid-cols-2 gap-x-8 gap-y-10 xl:grid-cols-4">
        <Stat
          label="NotchX grade"
          hint="From AAA (safest) to D (riskiest). It follows the score, six weighted risk factors from 0 to 100, unless a cap holds it lower."
          value={
            isCurrent ? (
              <GradeBadge grade={token.grade} size="lg" />
            ) : (
              <span className="text-2xl text-white/65">Not rated</span>
            )
          }
          note={
            isCurrent ? (
              <>
                <span className="text-white/65">Score {token.score.toFixed(1)}</span>
                {isCapped && (
                  <span className="text-amber-200"> · capped from {token.rating.scoreGrade}</span>
                )}{' '}
                · <RatingChange from={token.previousGrade} to={token.grade} />
              </>
            ) : (
              <span className="text-white/65">
                Last {token.grade} in run {token.runId}
              </span>
            )
          }
        />
        <Stat
          label="Price"
          hint="The latest price in the token’s most liquid pool, via GeckoTerminal. Below it, the 24-hour change."
          value={formatPrice(market.priceUsd)}
          note={<PercentChange value={market.priceChangePercent24h} />}
        />
        <Stat
          label="Liquidity"
          hint="USD liquidity in the token’s most liquid pool, via GeckoTerminal."
          value={formatUsd(market.reserveUsd)}
          note="Main pool"
        />
        <Stat
          label="24h volume"
          hint="USD traded in the last 24 hours, via GeckoTerminal. Below it, the fully diluted valuation."
          value={formatUsd(market.volumeUsd24h)}
          note={`FDV ${formatUsd(market.fdvUsd)}`}
        />
      </dl>

      <SectionTabs sections={SECTIONS} />

      <section id="overview" aria-labelledby="overview-heading" className="scroll-mt-48 pt-12">
        <h2 id="overview-heading" className="display text-2xl font-normal">
          Overview
        </h2>
        {token.rating.caps.length > 0 && (
          <div className="mt-6 rounded-[20px] border-[0.5px] border-amber-400/25 bg-amber-400/[0.06] p-5">
            <h3 className="text-[15px] text-amber-200">Caps that limit this grade</h3>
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
          </div>
        )}
        <h3 className="mt-6 text-[15px]">Rating details</h3>
        <dl className="mt-2 grid gap-x-16 sm:grid-cols-2 [&>div]:border-b [&>div]:border-white/[0.06]">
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
              <Row label="Methodology">{run.methodology}</Row>
            </>
          )}
        </dl>
        <div className="mt-10 surface-inset p-8">
          <PriceChart prices={prices} history={history} />
        </div>
        <p className="mt-3 text-[11px] text-white/45">
          Hourly prices from the token’s most liquid pool via GeckoTerminal, recorded with every run
          since the first grade, including after a token leaves the universe.
        </p>
        <TokenReceipts receipts={receipts} prices={prices} />
        <div className="mt-12 grid gap-3 sm:grid-cols-2 sm:items-start">
          <section aria-labelledby="onchain-heading" className="space-y-3 surface-inset p-5">
            <h3 id="onchain-heading" className={CARD_HEADING}>
              On Solana
            </h3>
            {attestation === null ? (
              <p className="text-[13px] text-white/65">
                Not attested right now. Only tokens in the latest run hold a live attestation.
              </p>
            ) : (
              <>
                <p className="text-[13px] text-white/80">
                  A Solana Attestation Service record from run {attestation.runId}, on devnet. It
                  lives at its own address, derived from the mint, so wallets and programs find it
                  without the NotchX API. It expires three hours after its run unless a newer run
                  replaces it.
                </p>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  <a
                    href={attestation.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                  >
                    View attestation account ↗
                  </a>
                  <a
                    href={`${DOCS_URL}/solana/attestations`}
                    className="text-white/65 hover:text-white"
                  >
                    How to read it
                  </a>
                </p>
              </>
            )}
          </section>

          <section aria-labelledby="embed-heading" className="space-y-3 surface-inset p-5">
            <h3 id="embed-heading" className={CARD_HEADING}>
              Embed this grade
            </h3>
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
        </div>
      </section>

      <section id="factors" aria-labelledby="factors-heading" className="scroll-mt-48 pt-16">
        <h2 id="factors-heading" className="display text-2xl font-normal">
          Factors
        </h2>
        <p className="mt-1 text-[13px] text-white/50">
          0 is riskiest, 100 safest. Missing data scores as worst case.
        </p>
        <div className="mt-6 surface-inset px-5">
          <FactorList factors={token.rating.factors} />
        </div>
      </section>

      <section id="path" aria-labelledby="path-heading" className="scroll-mt-48 pt-16">
        <h2 id="path-heading" className="display text-2xl font-normal">
          Upgrade path
        </h2>
        <p className="mt-1 text-[13px] text-white/50">
          What would raise this grade, and by how much.
        </p>
        <GradePath rating={token.rating} />
      </section>

      <section id="history" aria-labelledby="history-heading" className="scroll-mt-48 pt-16">
        <h2 id="history-heading" className="display text-2xl font-normal">
          Grade history
        </h2>
        <div className="mt-6">
          <DataTable
            caption="Grade history, newest first"
            cardClassName="surface-inset"
            columns={HISTORY_COLUMNS}
            rows={history.map((point) => ({
              key: String(point.runId),
              sort: [Date.parse(point.asOf), gradeRank(point.grade), point.score],
              cells: (
                <>
                  <td className="text-white/65">{formatDateTime(point.asOf)}</td>
                  <td>
                    <GradeBadge grade={point.grade} />
                  </td>
                  <td className="text-right">{point.score.toFixed(1)}</td>
                </>
              ),
            }))}
          />
        </div>
      </section>
    </DetailLayout>
  );
}
