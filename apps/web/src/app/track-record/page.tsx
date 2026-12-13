import Link from 'next/link';

import { BandSummaries } from '@/features/track-record/band-summaries';
import { TrackedTokensTable } from '@/features/track-record/tracked-tokens-table';
import { TransitionMatrix } from '@/features/track-record/transition-matrix';
import { getTrackRecord } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Track record',
  description:
    'What happened after every NotchX grade: price outcomes by grade band and grade migrations, from grades committed on Solana.',
};

export default async function TrackRecordPage() {
  const data = await getTrackRecord();
  const record = data?.trackRecord;
  if (data === undefined || record === undefined || record.tokens.length === 0) {
    return <p className="text-zinc-400">No graded tokens yet. The track record starts here.</p>;
  }
  const { horizonHours, minSample, severeLossPercent, fromRunId } = record;

  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">Track record</h1>
        <p className="max-w-2xl text-zinc-400">
          Every grade here was committed on Solana before the prices that judge it existed. Each
          hour NotchX records the price of every token it has ever graded, including tokens that
          have since left the rated universe, so failures stay in the record.
        </p>
        <p className="text-sm text-zinc-500">
          Counting from{' '}
          <Link
            href={`/runs/${String(fromRunId)}`}
            className="text-zinc-300 underline-offset-4 hover:underline"
          >
            run {fromRunId}
          </Link>
          {record.since !== null && <> ({formatDateTime(record.since)})</>}.{' '}
          {fromRunId > 1 &&
            'Earlier runs were test runs made before the universe filter excluded stablecoins, wrapped and tokenized assets.'}
        </p>
      </section>

      <section aria-labelledby="horizon" className="space-y-4">
        <h2 id="horizon" className="text-xl font-semibold">
          The first {horizonHours} hours after the first grade
        </h2>
        <BandSummaries
          bands={record.bands}
          tokens={record.tokens}
          horizonHours={horizonHours}
          minSample={minSample}
          severeLossPercent={severeLossPercent}
        />
      </section>

      <section aria-labelledby="migrations" className="space-y-4">
        <h2 id="migrations" className="text-xl font-semibold">
          Where grades went
        </h2>
        <p className="max-w-2xl text-sm text-zinc-400">
          Each token’s first grade against its grade in the latest run. A token leaves the universe
          when it no longer passes the screen (liquidity, volume, FDV or category filters); that is
          not a verdict on its own.
        </p>
        <TransitionMatrix transitions={record.transitions} />
      </section>

      <section aria-labelledby="tokens" className="space-y-4">
        <h2 id="tokens" className="text-xl font-semibold">
          Every graded token
        </h2>
        <TrackedTokensTable tokens={record.tokens} horizonHours={horizonHours} />
      </section>

      <section aria-labelledby="method" className="space-y-3 text-sm text-zinc-400">
        <h2 id="method" className="text-xl font-semibold text-zinc-100">
          How it is measured
        </h2>
        <ul className="max-w-3xl list-disc space-y-2 pl-5">
          <li>
            The baseline is the price recorded in the run that first graded the token. Prices come
            from the token’s most liquid pool on GeckoTerminal, through the Coingecko API.
          </li>
          <li>
            The {horizonHours}-hour outcome uses the first hourly price at least {horizonHours}{' '}
            hours after the grade. The worst fall is the lowest hourly price in that window against
            the baseline; a fall of {Math.abs(severeLossPercent)}% or more counts as a severe loss.
          </li>
          <li>
            Band figures appear once {minSample} or more tokens in the band have {horizonHours}{' '}
            hours of prices. Below that, the count is shown instead of a number.
          </li>
          <li>
            Prices are sampled hourly, so a fall and recovery inside one hour is not seen. Past
            outcomes do not predict future ones, and none of this is investment advice.
          </li>
        </ul>
        <p className="text-xs text-zinc-500">{data.meta.source}.</p>
      </section>
    </div>
  );
}
