# NotchX

Risk grades for Solana long-tail tokens, built on Coingecko API data.

NotchX grades tokens on liquidity, volatility, holder concentration and contract controls, publishes the grades on-chain, and checks them against what happened afterwards.

## Repository layout

```
apps/
  api/        Public HTTP API that serves grades
  indexer/    Background worker that computes grades from Coingecko data
  web/        Product app (Next.js)
  landing/    Marketing site for notchx.site (Next.js)
packages/     Shared libraries used by the apps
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

| Command            | What it does                                                                       |
| ------------------ | ---------------------------------------------------------------------------------- |
| `pnpm dev`         | Runs every app in watch mode                                                       |
| `pnpm build`       | Builds every workspace through Turborepo                                           |
| `pnpm typecheck`   | Type-checks every workspace                                                        |
| `pnpm lint`        | Lints the whole repo; any warning fails                                            |
| `pnpm format`      | Formats the repo with Prettier                                                     |
| `pnpm deps:check`  | Lists outdated dependencies                                                        |
| `pnpm deps:update` | Updates dependencies to their latest versions (holds are explained in `.ncurc.js`) |

## Contributing

- Every change starts from a labeled issue and lands through a labeled pull request that is squash-merged.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- Git hooks (installed by `pnpm install`): lint-staged and a gitleaks secret scan before each commit, commitlint on the message, typecheck before push.
- Security issues: see [SECURITY.md](SECURITY.md).

## Attribution

Market and onchain data provided by [Coingecko](https://www.coingecko.com/en/api) and [GeckoTerminal](https://www.geckoterminal.com/).
