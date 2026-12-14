import Link from 'next/link';

import { DetailLayout, DetailTitle, Row } from '@/components/detail-layout';
import { env } from '@/env';
import { SectionTabs } from '@/features/token/section-tabs';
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
      'One token’s latest rating: grade, score, factors, caps and flags, plus its grade history and hourly prices since its first grade. current is false once the token has left the rated universe; the rating is then its last one, not a current grade.',
  },
  {
    path: '/v1/check/{address}?min=BBB',
    description:
      'A pre-trade verdict for bots and AI agents: pass or fail against the worst grade you accept, with the reasons, caps and attestation. Fails closed for unrated or stale tokens.',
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
  {
    path: '/v1/league',
    description:
      'The latest devnet league seasons: pot, entrants, end, standings and settlement transaction.',
  },
  {
    path: '/v1/league/{id}/result',
    description:
      'A season’s exact published scores. Their SHA-256 equals the hash stored in the season account.',
  },
];

const SECTIONS = [
  { id: 'endpoints', label: 'Endpoints' },
  { id: 'agents', label: 'AI agents' },
  { id: 'league', label: 'League' },
  { id: 'verify', label: 'Verify a run' },
  { id: 'onchain', label: 'On Solana' },
  { id: 'embed', label: 'Embed' },
] as const;

const SKILL_URL =
  'https://github.com/notchx-protocol/notchx/blob/main/skills/notchx-risk-check/SKILL.md';
const SKILL_RAW_URL =
  'https://raw.githubusercontent.com/notchx-protocol/notchx/main/skills/notchx-risk-check/SKILL.md';

const LEAGUE_CLIENT_URL =
  'https://github.com/notchx-protocol/notchx/blob/main/packages/programs/src/league.ts';

const CODE_BLOCK =
  'overflow-x-auto rounded-[20px] bg-white/[0.05] p-5 font-mono text-xs text-white/80';

const FIELDS = [
  ['grade', 'String', 'AAA to D'],
  ['score_x10', 'U16', 'The score times ten, 0 to 1000'],
  ['run_id', 'U32', 'The run that set the grade'],
  ['payload_sha256', 'Vec<u8>', 'The run payload’s SHA-256, the same hash as its memo'],
  ['methodology', 'String', 'The methodology version, such as notchx-v2'],
] as const;

export default async function DevelopersPage() {
  const base = new URL(env.NOTCHX_PUBLIC_API_URL).origin;
  const onchain = await getAttestations();
  const credential = onchain?.credential ?? 'CREDENTIAL';
  const schema = onchain?.schema ?? 'SCHEMA';
  const cluster = onchain?.cluster ?? 'devnet';
  const stats = [
    ['Endpoints', ENDPOINTS.length],
    ['API key', 'None'],
    ['Cache', '60 s'],
    ['Cluster', cluster],
  ] as const;

  return (
    <DetailLayout
      aside={
        <>
          <dl className="divide-y divide-white/[0.06] surface-inset px-5 py-2">
            <Row label="Base URL">
              <span className="font-mono">{base.replace('https://', '')}</span>
            </Row>
            <Row label="Method">GET over HTTPS</Row>
            <Row label="Format">JSON, Atom, SVG</Row>
            <Row label="API key">None during the beta</Row>
            <Row label="Cache">60 seconds</Row>
            <Row label="Errors">400 or 404</Row>
          </dl>
          <section aria-labelledby="attribution-heading" className="surface-inset p-5">
            <h2 id="attribution-heading" className="text-[13px] text-white/65">
              Attribution
            </h2>
            <p className="mt-3 text-[13px] leading-5 text-white/80">
              Data responses carry <code className="font-mono">meta.source</code> and{' '}
              <code className="font-mono">meta.disclaimer</code>. Show both wherever you display the
              data: market figures come from GeckoTerminal via the Coingecko API, and grades are
              NotchX’s own computation, not investment advice.
            </p>
          </section>
          <a
            href={`${base}/v1/ratings`}
            target="_blank"
            rel="noopener noreferrer"
            className="button-soft w-full"
          >
            Open /v1/ratings ↗
          </a>
        </>
      }
    >
      <DetailTitle lead="Ratings" rest="API" />
      <p className="mt-5 max-w-2xl text-[13px] leading-5 text-white/65">
        Everything on this site comes from a public, read-only JSON API. It is free during the beta
        and needs no key. Responses are cached for 60 seconds, so there is no need to poll faster
        than that. Errors are <code className="font-mono">{'{"error": "not_rated"}'}</code>.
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
        id="endpoints"
        aria-labelledby="endpoints-heading"
        className="scroll-mt-48 space-y-4 pt-12"
      >
        <h2 id="endpoints-heading" className="display text-2xl font-normal">
          Endpoints
        </h2>
        <ul className="divide-y divide-white/[0.06] surface-inset">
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

      <section
        id="agents"
        aria-labelledby="agents-heading"
        className="scroll-mt-48 space-y-4 pt-12"
      >
        <h2 id="agents-heading" className="display text-2xl font-normal">
          Give your agent a risk check
        </h2>
        <p className="max-w-2xl text-sm text-white/65">
          Trading agents buy long-tail tokens faster than anyone can research them. One call before
          every buy returns <code className="font-mono">pass</code> or{' '}
          <code className="font-mono">fail</code> against the worst grade you accept. Unrated tokens
          and tokens that left the rated universe fail, and so does any error. No key, no wallet, no
          private key.
        </p>
        <pre className={CODE_BLOCK}>
          <code>{`curl -s "${base}/v1/check/TOKEN_ADDRESS?min=BBB"
# {"verdict":"fail","reasons":["below_minimum"],"rating":{"grade":"CCC","caps":["thin_liquidity"],…}}`}</code>
        </pre>
        <p className="max-w-2xl text-sm text-white/65">
          The{' '}
          <a href={SKILL_URL} className="underline underline-offset-4 hover:text-white">
            notchx-risk-check skill
          </a>{' '}
          teaches an agent the rules: check the mint, never the ticker; act only on a pass; explain
          a fail. Install it for Claude Code:
        </p>
        <pre className={CODE_BLOCK}>
          <code>{`mkdir -p ~/.claude/skills/notchx-risk-check
curl -fsSL ${SKILL_RAW_URL} \\
  -o ~/.claude/skills/notchx-risk-check/SKILL.md`}</code>
        </pre>
      </section>

      <section
        id="league"
        aria-labelledby="league-heading"
        className="scroll-mt-48 space-y-4 pt-12"
      >
        <h2 id="league-heading" className="display text-2xl font-normal">
          Enter the league from an agent
        </h2>
        <p className="max-w-2xl text-sm text-white/65">
          League seasons run on devnet with test SOL. An agent enters like any player: a burner
          devnet keypair joins the season, posts receipts on the tokens it calls, and reads its
          standing. Only receipts posted after joining and before the end count, and three priced
          calls are needed to win. Never give an agent a wallet that holds real funds.
        </p>
        <pre className={CODE_BLOCK}>
          <code>{`curl -s ${base}/v1/league            # seasons[0]: status, endsAt, entry fee, standings
curl -s ${base}/v1/league/ID/result | shasum -a 256
# compare with the season account's result hash on Solana`}</code>
        </pre>
        <p className="max-w-2xl text-sm text-white/65">
          The instructions and their accounts are in the skill above and in{' '}
          <a href={LEAGUE_CLIENT_URL} className="underline underline-offset-4 hover:text-white">
            packages/programs/src/league.ts
          </a>
          . People join from the{' '}
          <Link href="/league" className="underline underline-offset-4 hover:text-white">
            league page
          </Link>
          .
        </p>
      </section>

      <section
        id="verify"
        aria-labelledby="verify-heading"
        className="scroll-mt-48 space-y-4 pt-12"
      >
        <h2 id="verify-heading" className="display text-2xl font-normal">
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

      <section
        id="onchain"
        aria-labelledby="onchain-heading"
        className="scroll-mt-48 space-y-4 pt-12"
      >
        <h2 id="onchain-heading" className="display text-2xl font-normal">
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

      <section id="embed" aria-labelledby="embed-heading" className="scroll-mt-48 space-y-4 pt-12">
        <h2 id="embed-heading" className="display text-2xl font-normal">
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
    </DetailLayout>
  );
}
