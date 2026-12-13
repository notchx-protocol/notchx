import { env } from '@/env';
import { getAttestations } from '@/lib/api';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Ratings API',
  description:
    'Public JSON API for NotchX grades, rating actions, the track record, run proofs and embeddable badges.',
};

interface Endpoint {
  readonly path: string;
  readonly description: string;
}

const ENDPOINTS: readonly Endpoint[] = [
  {
    path: '/v1/ratings',
    description:
      'The latest grade of every token in the latest run, with market data and the run’s Solana commitment.',
  },
  {
    path: '/v1/ratings/{address}',
    description:
      'One token’s latest rating: grade, score, factors, caps and flags, plus its grade history and hourly prices since its first grade.',
  },
  {
    path: '/v1/actions?limit=50',
    description: 'Initial ratings, upgrades and downgrades, newest first. The limit is 1 to 200.',
  },
  { path: '/v1/actions/feed', description: 'The same rating actions as an Atom 1.0 feed.' },
  {
    path: '/v1/track-record',
    description:
      'Outcomes after each token’s first committed grade by band, grade migrations, and every token’s result.',
  },
  {
    path: '/v1/grade-mix?runs=168',
    description: 'How many tokens held each grade, run by run. The runs are 1 to 720.',
  },
  {
    path: '/v1/runs/latest',
    description: 'The latest run: time, token count, payload SHA-256 and Solana commitment.',
  },
  { path: '/v1/runs/{id}', description: 'The same summary for any run.' },
  {
    path: '/v1/runs/{id}/payload',
    description:
      'The exact bytes committed on Solana. Their SHA-256 equals the hash in the run’s memo.',
  },
  {
    path: '/v1/methodology',
    description: 'Factors, weights, caps and the grade scale, straight from the grading code.',
  },
  {
    path: '/v1/attestations',
    description:
      'The Solana Attestation Service program, credential and schema, and every live attestation.',
  },
  {
    path: '/v1/badges/{address}.svg',
    description:
      'An SVG badge of the token’s current grade, for launchpads, token lists and project sites.',
  },
];

const CODE_BLOCK =
  'overflow-x-auto rounded-xl border border-white/10 bg-white/[0.03] p-4 font-mono text-xs text-white/80';

const FIELDS = [
  ['grade', 'String', 'AAA to D'],
  ['score_x10', 'U16', 'The score times ten, 0 to 1000'],
  ['run_id', 'U32', 'The run that set the grade'],
  ['payload_sha256', 'Vec<u8>', 'The run payload’s SHA-256, the same hash as its memo'],
  ['methodology', 'String', 'The methodology version, such as notchx-v1'],
] as const;

export default async function DevelopersPage() {
  const base = new URL(env.NOTCHX_PUBLIC_API_URL).origin;
  const onchain = await getAttestations();
  const credential = onchain?.credential ?? 'CREDENTIAL';
  const schema = onchain?.schema ?? 'SCHEMA';
  const cluster = onchain?.cluster ?? 'devnet';

  return (
    <div className="page space-y-12 pt-8">
      <section className="space-y-4">
        <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">Ratings API</h1>
        <p className="max-w-2xl text-white/65">
          Everything on this site comes from a public, read-only JSON API. It is free during the
          beta and needs no key. Responses are cached for 60 seconds, so there is no need to poll
          faster than that.
        </p>
        <dl className="grid max-w-2xl gap-2 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-white/50">Base URL</dt>
          <dd className="font-mono text-white/90">{base}</dd>
          <dt className="text-white/50">Format</dt>
          <dd className="text-white/80">
            GET over HTTPS. JSON, except the Atom feed and the SVG badges. Errors are{' '}
            <code className="font-mono">{'{"error": "not_rated"}'}</code> with status 400 or 404.
          </dd>
          <dt className="text-white/50">Attribution</dt>
          <dd className="text-white/80">
            Data responses carry <code className="font-mono">meta.source</code> and{' '}
            <code className="font-mono">meta.disclaimer</code>. Show both wherever you display the
            data: market figures come from GeckoTerminal via the Coingecko API, and grades are
            NotchX’s own computation, not investment advice.
          </dd>
        </dl>
      </section>

      <section aria-labelledby="endpoints" className="space-y-4">
        <h2 id="endpoints" className="display text-2xl font-normal">
          Endpoints
        </h2>
        <ul className="divide-y divide-white/5 surface">
          {ENDPOINTS.map((endpoint) => (
            <li key={endpoint.path} className="space-y-1 px-5 py-4">
              <p className="font-mono text-sm">
                <span className="mr-3 text-emerald-300">GET</span>
                {endpoint.path}
              </p>
              <p className="text-sm text-white/65">{endpoint.description}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="verify" className="space-y-4">
        <h2 id="verify" className="display text-2xl font-normal">
          Check a run without trusting NotchX
        </h2>
        <p className="max-w-2xl text-sm text-white/65">
          Hash a run’s payload yourself and compare it with the memo in the run’s Solana transaction
          (<code className="font-mono">commitment.explorerUrl</code> in the run summary). Every run
          page on this site does the same in your browser.
        </p>
        <pre className={CODE_BLOCK}>
          <code>{`curl -s ${base}/v1/runs/latest
curl -s ${base}/v1/runs/RUN_ID/payload | shasum -a 256`}</code>
        </pre>
      </section>

      <section aria-labelledby="onchain" className="space-y-4">
        <h2 id="onchain" className="display text-2xl font-normal">
          Read a grade on Solana
        </h2>
        <p className="max-w-2xl text-sm text-white/65">
          Every token in the latest run holds a Solana Attestation Service attestation of its grade,
          keyed by its mint and replaced every run. A wallet, bot or program can read it straight
          from Solana ({cluster}). Anyone can create a credential, so check that it is this one.
          Treat an attestation past its expiry, three hours after its run, as no grade.
        </p>
        <dl className="grid max-w-2xl gap-2 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-white/50">Program</dt>
          <dd className="font-mono break-all text-white/90">
            {onchain?.program ?? '22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG'}
          </dd>
          <dt className="text-white/50">Credential</dt>
          <dd className="font-mono break-all text-white/90">{credential}</dd>
          <dt className="text-white/50">Schema</dt>
          <dd className="font-mono break-all text-white/90">{schema}</dd>
        </dl>
        <table className="w-full max-w-2xl text-left text-sm">
          <caption className="sr-only">Attestation fields</caption>
          <thead className="text-xs text-white/50">
            <tr>
              <th className="py-1 font-normal">Field</th>
              <th className="py-1 font-normal">Type</th>
              <th className="py-1 font-normal">Meaning</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {FIELDS.map(([field, type, meaning]) => (
              <tr key={field}>
                <td className="py-1.5 font-mono text-white/90">{field}</td>
                <td className="py-1.5 font-mono text-white/65">{type}</td>
                <td className="py-1.5 text-white/65">{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <pre className={CODE_BLOCK}>
          <code>{`import {
  deserializeAttestationData,
  fetchMaybeAttestationFromSeeds,
  fetchSchema,
} from '@solana/attestation';
import { address, createSolanaRpc } from '@solana/kit';

const rpc = createSolanaRpc('https://api.${cluster}.solana.com');
const credential = address('${credential}');
const schema = address('${schema}');
const nonce = address('TOKEN_ADDRESS');

const attestation = await fetchMaybeAttestationFromSeeds(rpc, { credential, schema, nonce });
const now = BigInt(Math.floor(Date.now() / 1000));
if (attestation.exists && attestation.data.expiry > now) {
  const layout = await fetchSchema(rpc, schema);
  const fields = deserializeAttestationData<{ grade: string; score_x10: number }>(
    layout.data,
    attestation.data.data,
  );
  console.log(fields.grade, fields.score_x10 / 10);
}`}</code>
        </pre>
      </section>

      <section aria-labelledby="embed" className="space-y-4">
        <h2 id="embed" className="display text-2xl font-normal">
          Embed a grade
        </h2>
        <p className="max-w-2xl text-sm text-white/65">
          The badge always shows the grade from the latest run, or “not rated” once a token leaves
          the rated universe. Every token page has a ready-made snippet.
        </p>
        <pre className={CODE_BLOCK}>
          <code>{`<a href="${env.SITE_URL}/token/TOKEN_ADDRESS">
  <img src="${base}/v1/badges/TOKEN_ADDRESS.svg" alt="NotchX grade" height="20">
</a>`}</code>
        </pre>
      </section>
    </div>
  );
}
