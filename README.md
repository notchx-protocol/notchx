<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-white.png">
    <img src=".github/assets/logo-black.png" alt="NotchX" width="72" height="72">
  </picture>
</p>

<h1 align="center">NotchX</h1>

<p align="center">Risk grades for Solana long-tail tokens, built on Coingecko API data.</p>

NotchX grades tokens on liquidity, volatility, holder concentration and contract controls, publishes the grades on-chain, and checks them against what happened afterwards.

## Repository layout

```
apps/
  api/        Public HTTP API that serves grades
  indexer/    Background worker that computes grades from Coingecko data
  web/        Product app (Next.js)
  landing/    Marketing site for notchx.site (static HTML, CSS and JS)
packages/
  coingecko/      Typed, server-only Coingecko Pro API client
  eslint-config/  Shared lint policy
```

## Requirements

- Node.js 24 (see `.nvmrc`)
- pnpm 10 (the exact version is pinned in `package.json` under `packageManager`)
- A Coingecko Pro API key (Analyst plan or higher)

## Getting started

```bash
pnpm install
cp .env.example .env   # then set COINGECKO_PRO_API_KEY
pnpm typecheck
pnpm build
```

The API key is read only by server-side code (`apps/api`, `apps/indexer`). It never reaches a browser bundle.

## Scripts

| Command                 | What it does                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------- |
| `pnpm dev`              | Runs every app in watch mode                                                       |
| `pnpm build`            | Builds every workspace through Turborepo                                           |
| `pnpm typecheck`        | Type-checks every workspace                                                        |
| `pnpm lint`             | Lints the whole repo; any warning fails                                            |
| `pnpm test`             | Runs every test suite                                                              |
| `pnpm test:unit`        | Unit tests (`src/**/*.test.ts`)                                                    |
| `pnpm test:integration` | Integration tests (`test/integration/`)                                            |
| `pnpm test:regression`  | Regression tests (`test/regression/`)                                              |
| `pnpm test:coverage`    | All suites with coverage (`coverage/lcov.info`)                                    |
| `pnpm format`           | Formats the repo with Prettier                                                     |
| `pnpm deps:check`       | Lists outdated dependencies                                                        |
| `pnpm deps:update`      | Updates dependencies to their latest versions (holds are explained in `.ncurc.js`) |

## Testing

Each workspace keeps its tests in three places, which map to three Vitest suites:

- **Unit** — `src/**/*.test.ts`, next to the code. Pure logic, no I/O.
- **Integration** — `test/integration/`. Real module wiring with fakes only at the edges (network, clock).
- **Regression** — `test/regression/`. Pinned behaviour and recorded payloads that must not drift; every bug fix adds one.

## Continuous integration

Every pull request runs:

- **Quality gate**: lint, format check, typecheck, tests with coverage, build, `pnpm audit --audit-level high`, and SonarQube Cloud analysis once `SONAR_TOKEN` is configured
- **Secret scan**: TruffleHog on the new commits, without live verification
- **Pull request hygiene**: at least one `type:` label and a Conventional Commit title

Dependabot opens grouped weekly updates for npm and GitHub Actions.

## Contributing

- Every change starts from a labeled issue and lands through a labeled pull request that is squash-merged.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- Git hooks (installed by `pnpm install`): lint-staged and a gitleaks secret scan before each commit, commitlint on the message, typecheck and unit tests before push.
- Security issues: see [SECURITY.md](SECURITY.md).

## Attribution

Market and onchain data provided by [Coingecko](https://www.coingecko.com/en/api) and [GeckoTerminal](https://www.geckoterminal.com/).
