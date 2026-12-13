import Link from 'next/link';

import { GradeDistribution } from '@/features/ratings/grade-distribution';
import { GradeMixChart } from '@/features/ratings/grade-mix-chart';
import { RatingsTable } from '@/features/ratings/ratings-table';
import { getGradeMix, getRatings } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { isInvestmentGrade } from '@/lib/grades';

export default async function RatingsPage() {
  const [data, mix] = await Promise.all([getRatings(), getGradeMix(168)]);
  if (data === undefined || data.run === null) {
    return <p className="text-zinc-400">No ratings yet. The first run will appear here.</p>;
  }
  const { run, ratings, meta } = data;
  const investmentGrade = ratings.filter((token) => isInvestmentGrade(token.grade)).length;

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Risk grades for Solana’s long tail
        </h1>
        <p className="max-w-2xl text-zinc-400">
          Actively traded Solana tokens, graded AAA to D from liquidity, trading activity, price
          stability, holder distribution, token controls and market age. Every run is hashed and
          committed on Solana, so the record cannot be rewritten.
        </p>
      </section>

      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 p-5">
          <dt className="text-xs text-zinc-500">Tokens rated</dt>
          <dd className="mt-1 text-2xl font-semibold">{ratings.length}</dd>
        </div>
        <div className="rounded-2xl border border-white/10 p-5">
          <dt className="text-xs text-zinc-500">Investment grade (BBB or better)</dt>
          <dd className="mt-1 text-2xl font-semibold">
            {investmentGrade} <span className="text-base text-zinc-500">of {ratings.length}</span>
          </dd>
        </div>
        <div className="rounded-2xl border border-white/10 p-5">
          <dt className="text-xs text-zinc-500">Run {run.id}</dt>
          <dd className="mt-1 text-sm">
            {formatDateTime(run.asOf)}
            <Link
              href={`/runs/${String(run.id)}`}
              className="mt-1 block text-emerald-300 underline-offset-4 hover:underline"
            >
              {run.commitment === null ? 'Not committed yet' : 'Committed on Solana · verify →'}
            </Link>
          </dd>
        </div>
      </dl>

      <GradeDistribution grades={ratings.map((token) => token.grade)} />
      {mix !== undefined && mix.runs.length > 1 && (
        <section aria-labelledby="mix-heading" className="space-y-3">
          <h2 id="mix-heading" className="text-sm font-medium text-zinc-400">
            Grade mix by run, last {mix.runs.length} runs
          </h2>
          <GradeMixChart runs={mix.runs} />
        </section>
      )}
      <RatingsTable ratings={ratings} />
      <p className="text-xs text-zinc-500">{meta.source}.</p>
    </div>
  );
}
