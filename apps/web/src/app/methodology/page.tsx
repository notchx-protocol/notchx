import { notFound } from 'next/navigation';

import { GradeBadge } from '@/components/grade-badge';
import { FACTOR_LABELS } from '@/features/token/metrics';
import { getMethodology } from '@/lib/api';
import { humanize } from '@/lib/format';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Methodology',
  description:
    'How NotchX grades Solana long-tail tokens, and how each run is committed on Solana.',
};

export default async function MethodologyPage() {
  const data = await getMethodology();
  if (data === undefined) {
    notFound();
  }
  const { methodology } = data;

  return (
    <article className="page space-y-12 pt-8 [&>*]:max-w-3xl">
      <header className="space-y-3">
        <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">Methodology</h1>
        <p className="text-white/65">
          Version <span className="font-mono">{methodology.version}</span>. Published from the same
          code that computes the grades. {methodology.scoring}
        </p>
      </header>

      <section aria-labelledby="scale-heading" className="space-y-3">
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

      <section aria-labelledby="factors-heading" className="space-y-3">
        <h2 id="factors-heading" className="display text-2xl font-normal">
          Factors
        </h2>
        <dl className="divide-y divide-white/5 surface">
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
        <p className="text-sm text-white/65">{methodology.missingData}</p>
      </section>

      <section aria-labelledby="caps-heading" className="space-y-3">
        <h2 id="caps-heading" className="display text-2xl font-normal">
          Caps
        </h2>
        <p className="text-sm text-white/65">
          Some risks outweigh any score. When one applies, the grade cannot be better than its cap.
        </p>
        <ul className="divide-y divide-white/5 surface">
          {methodology.caps.map((cap) => (
            <li key={cap.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <GradeBadge grade={cap.maxGrade} />
              <span className="font-medium">{humanize(cap.id)}</span>
              <span className="text-white/65">{cap.description}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="proof-heading" className="space-y-3">
        <h2 id="proof-heading" className="display text-2xl font-normal">
          Proof on Solana
        </h2>
        <p className="text-sm text-white/65">
          Each run&apos;s ratings are written as canonical JSON, sorted by token address. Its
          SHA-256 is sent to Solana in an SPL Memo transaction,{' '}
          <span className="font-mono">notchx-run-v1 run=&lt;id&gt; sha256=&lt;hash&gt;</span>. The
          API serves the exact bytes, so anyone can hash them and compare. A past grade cannot be
          changed without breaking that match.
        </p>
      </section>

      <section aria-labelledby="data-heading" className="space-y-3">
        <h2 id="data-heading" className="display text-2xl font-normal">
          Data
        </h2>
        <p className="text-sm text-white/65">
          Onchain market data comes from GeckoTerminal via the Coingecko API: pool screening
          (megafilter), token info (holders, authorities, honeypot checks), token pools and daily
          OHLCV. Coingecko categories keep stablecoins, wrapped and bridged assets, tokenized stocks
          and liquid-staking tokens out of the rated universe. Grades are computed by NotchX and are
          not investment advice.
        </p>
      </section>
    </article>
  );
}
