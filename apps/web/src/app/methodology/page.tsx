import Link from 'next/link';
import { notFound } from 'next/navigation';

import { DetailLayout, DetailTitle, Row } from '@/components/detail-layout';
import { GradeBadge } from '@/components/grade-badge';
import { FACTOR_LABELS } from '@/features/token/metrics';
import { SectionTabs } from '@/features/token/section-tabs';
import { getMethodology } from '@/lib/api';
import { humanize } from '@/lib/format';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Methodology',
  description:
    'How NotchX grades Solana long-tail tokens, and how each run is committed on Solana.',
};

const SECTIONS = [
  { id: 'scale', label: 'Scale' },
  { id: 'factors', label: 'Factors' },
  { id: 'caps', label: 'Caps' },
  { id: 'proof', label: 'Proof' },
  { id: 'data', label: 'Data' },
] as const;

export default async function MethodologyPage() {
  const data = await getMethodology();
  if (data === undefined) {
    notFound();
  }
  const { methodology } = data;
  const stats = [
    ['Factors', methodology.factors.length],
    ['Caps', methodology.caps.length],
    ['Grades', methodology.scale.length],
    ['Investment grade', `${methodology.investmentGradeFloor}+`],
  ] as const;

  return (
    <DetailLayout
      aside={
        <>
          <dl className="divide-y divide-white/[0.06] surface-inset px-5 py-2">
            <Row label="Version">
              <span className="font-mono">{methodology.version}</span>
            </Row>
            <Row label="Factors">{methodology.factors.length}</Row>
            <Row label="Caps">{methodology.caps.length}</Row>
            <Row label="Investment grade">{methodology.investmentGradeFloor} and above</Row>
            <Row label="Proof">Solana memo and SAS</Row>
          </dl>
          <div className="grid gap-2">
            <Link href="/ratings" className="button-soft w-full">
              See the latest grades
            </Link>
            <Link href="/developers" className="button-soft w-full text-white/80">
              Read the ratings API
            </Link>
          </div>
        </>
      }
    >
      <article>
        <DetailTitle lead="Methodology" rest={methodology.version} />
        <p className="mt-5 max-w-2xl text-[13px] leading-5 text-white/65">
          Published from the same code that computes the grades. {methodology.scoring}
        </p>

        <dl className="mt-12 grid grid-cols-2 gap-x-8 gap-y-8 xl:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[13px] text-white/65">{label}</dt>
              <dd className="display mt-3 truncate text-[2.375rem] leading-[2.75rem] font-normal tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <SectionTabs sections={SECTIONS} />

        <section
          id="scale"
          aria-labelledby="scale-heading"
          className="scroll-mt-48 space-y-3 pt-12"
        >
          <h2 id="scale-heading" className="display text-2xl font-normal">
            Scale
          </h2>
          <p className="text-sm text-white/65">
            {methodology.investmentGradeFloor} and above is investment grade. Below it, risk is
            speculative to severe.
          </p>
          <ul className="flex flex-wrap gap-3">
            {methodology.scale.map((step) => (
              <li key={step.grade} className="flex items-center gap-2 text-sm text-white/65">
                <GradeBadge grade={step.grade} /> ≥ {step.minScore}
              </li>
            ))}
          </ul>
        </section>

        <section
          id="factors"
          aria-labelledby="factors-heading"
          className="scroll-mt-48 space-y-3 pt-12"
        >
          <h2 id="factors-heading" className="display text-2xl font-normal">
            Factors
          </h2>
          <dl className="divide-y divide-white/[0.06] surface-inset">
            {methodology.factors.map((factor) => (
              <div key={factor.id} className="grid gap-1 p-5 sm:grid-cols-[12rem_1fr]">
                <dt className="font-medium">
                  {FACTOR_LABELS[factor.id] ?? factor.id}
                  <span className="block text-xs font-normal text-white/50">
                    Weight {Math.round(factor.weight * 100)}%
                  </span>
                </dt>
                <dd className="text-sm text-white/65">{factor.description}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-white/65">{methodology.pools}</p>
          <p className="text-sm text-white/65">{methodology.missingData}</p>
        </section>

        <section id="caps" aria-labelledby="caps-heading" className="scroll-mt-48 space-y-3 pt-12">
          <h2 id="caps-heading" className="display text-2xl font-normal">
            Caps
          </h2>
          <p className="text-sm text-white/65">
            Some risks outweigh any score. When one applies, the grade cannot be better than its
            cap.
          </p>
          <ul className="divide-y divide-white/[0.06] surface-inset">
            {methodology.caps.map((cap) => (
              <li key={cap.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <GradeBadge grade={cap.maxGrade} />
                <span className="font-medium">{humanize(cap.id)}</span>
                <span className="text-white/65">{cap.description}</span>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="proof"
          aria-labelledby="proof-heading"
          className="scroll-mt-48 space-y-3 pt-12"
        >
          <h2 id="proof-heading" className="display text-2xl font-normal">
            Proof on Solana
          </h2>
          <p className="text-sm text-white/65">
            Each run&apos;s ratings are written as canonical JSON, sorted by token address. Its
            SHA-256 is sent to Solana in an SPL Memo transaction,{' '}
            <span className="font-mono">notchx-run-v1 run=&lt;id&gt; sha256=&lt;hash&gt;</span>. The
            API serves the exact bytes, so anyone can hash them and compare. The run page also
            checks that the NotchX wallet signed the memo within an hour of the run, so a past grade
            cannot be changed without breaking that match.
          </p>
        </section>

        <section id="data" aria-labelledby="data-heading" className="scroll-mt-48 space-y-3 pt-12">
          <h2 id="data-heading" className="display text-2xl font-normal">
            Data
          </h2>
          <p className="text-sm text-white/65">
            Onchain market data comes from GeckoTerminal via the Coingecko API: pool screening
            (megafilter), token info (holders, authorities, honeypot checks), token pools and daily
            OHLCV. Coingecko categories keep stablecoins, wrapped and bridged assets, tokenized
            stocks and liquid-staking tokens out of the rated universe. When several mints share a
            ticker, only those listed on Coingecko stay: copycats reuse tickers. Grades are computed
            by NotchX and are not investment advice.
          </p>
        </section>
      </article>
    </DetailLayout>
  );
}
