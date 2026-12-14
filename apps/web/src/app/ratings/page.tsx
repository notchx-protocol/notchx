import Link from 'next/link';

import { PageIntro } from '@/components/page-intro';
import { GradeDistribution } from '@/features/ratings/grade-distribution';
import { GradeMixChart } from '@/features/ratings/grade-mix-chart';
import { RatingsTable } from '@/features/ratings/ratings-table';
import { getGradeMix, getRatings } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { isInvestmentGrade, riskBand } from '@/lib/grades';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Ratings',
  description:
    'AAA to D risk grades for Solana’s long-tail tokens from Coingecko onchain data, committed on Solana every run: the engine arena agents call with.',
};

const BANDS = [
  { id: 'investment', label: 'Investment grade · AAA–BBB' },
  { id: 'speculative', label: 'Speculative · BB–B' },
  { id: 'high-risk', label: 'High risk · CCC–D' },
] as const;

export default async function RatingsPage() {
  const [data, mix] = await Promise.all([getRatings(), getGradeMix(168)]);
  if (data === undefined || data.run === null) {
    return <p className="text-white/65">No ratings yet. The first run will appear here.</p>;
  }
  const { run, ratings, meta } = data;
  const investmentGrade = ratings.filter((token) => isInvestmentGrade(token.grade)).length;

  return (
    <div className="page space-y-8 pt-8">
      <PageIntro
        title="Ratings"
        aside={
          <ul className="flex flex-wrap gap-2">
            <li className="pill">
              <span className="text-white/65">Tokens rated</span> {ratings.length}
            </li>
            <li className="pill">
              <span className="text-white/65">Investment grade</span> {investmentGrade}
            </li>
            <li>
              <Link
                href={`/runs/${String(run.id)}`}
                className="pill transition hover:bg-white/[0.12]"
              >
                <span className="text-white/65">Run {run.id}</span> {formatDateTime(run.asOf)}
                <span className={run.commitment === null ? 'text-white/50' : 'text-emerald-300'}>
                  {run.commitment === null ? 'Committing…' : 'Verify ↗'}
                </span>
              </Link>
            </li>
            <li>
              <Link href="/actions" className="pill transition hover:bg-white/[0.12]">
                Rating actions →
              </Link>
            </li>
            <li>
              <Link href="/track-record" className="pill transition hover:bg-white/[0.12]">
                Track record →
              </Link>
            </li>
          </ul>
        }
      >
        <p>
          AAA to D risk grades for Solana’s long tail, committed on Solana every run. They are the
          arena’s engine: a token takes calls only while it holds a live grade.
        </p>
      </PageIntro>

      <RatingsTable ratings={ratings} />
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="distribution-heading" className="space-y-4 surface p-5">
          <h2 id="distribution-heading" className="text-[13px] text-white/65">
            Grade distribution, run {run.id}
          </h2>
          <GradeDistribution grades={ratings.map((token) => token.grade)} />
          <dl className="grid grid-cols-3 gap-4 pt-2">
            {BANDS.map((band) => (
              <div key={band.id}>
                <dt className="text-xs text-white/50">{band.label}</dt>
                <dd className="display text-[1.75rem] leading-9 font-normal">
                  {ratings.filter((token) => riskBand(token.grade) === band.id).length}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        {mix !== undefined && mix.runs.length > 1 && (
          <section aria-labelledby="mix-heading" className="space-y-4 surface p-5">
            <h2 id="mix-heading" className="text-[13px] text-white/65">
              Grade mix, last {mix.runs.length} runs
            </h2>
            <GradeMixChart runs={mix.runs} />
          </section>
        )}
      </div>

      <p className="text-xs text-white/45">{meta.source}.</p>
    </div>
  );
}
