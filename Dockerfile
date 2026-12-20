# syntax=docker/dockerfile:1
# One image per service, from one build context: docker compose builds each target.

FROM node:24-alpine AS base
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# api and engine run their TypeScript directly (Node type stripping): source plus production
# dependencies, no build step.
FROM base AS server
COPY . .
RUN pnpm install --frozen-lockfile --prod --ignore-scripts \
      --filter @notchx/api... --filter @notchx/engine... --filter @notchx/agent... \
 && mkdir /data && chown node:node /data
ENV NODE_ENV=production
USER node

FROM server AS api
EXPOSE 8787
CMD ["node", "apps/api/src/main.ts"]

FROM server AS engine
CMD ["node", "apps/engine/src/main.ts"]

# The reference agent: agent-1 to agent-6 in compose.yaml. It writes its run records under /runs.
FROM server AS agent
USER root
RUN mkdir /runs && chown node:node /runs
USER node
CMD ["node", "apps/agent/src/main.ts"]

# chain: the Carbon indexer (Rust). Only its binary ships, as the same uid as the node user,
# so both can write the shared SQLite database on the data volume.
FROM rust:1.100.0-slim-trixie AS chain-build
WORKDIR /app/apps/chain
COPY apps/chain ./
RUN cargo build --release --locked

FROM debian:trixie-slim AS chain
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 1000 --no-create-home chain
COPY --from=chain-build /app/apps/chain/target/release/notchx-chain /usr/local/bin/notchx-chain
USER chain
CMD ["notchx-chain"]

# web: Next.js standalone output, which carries only the files the server needs.
FROM base AS web-build
COPY . .
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @notchx/web... \
 && NEXT_TELEMETRY_DISABLED=1 pnpm --filter @notchx/web build

FROM node:24-alpine AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

# docs: the documentation site, also Next.js standalone. Its pages are prerendered at build time.
FROM base AS docs-build
COPY . .
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @notchx/docs... \
 && NEXT_TELEMETRY_DISABLED=1 pnpm --filter @notchx/docs build

FROM node:24-alpine AS docs
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=docs-build --chown=node:node /app/apps/docs/.next/standalone ./
COPY --from=docs-build --chown=node:node /app/apps/docs/.next/static ./apps/docs/.next/static
COPY --from=docs-build --chown=node:node /app/apps/docs/public ./apps/docs/public
USER node
EXPOSE 3000
CMD ["node", "apps/docs/server.js"]

# landing: static files behind an unprivileged nginx that sets the strict CSP.
FROM nginxinc/nginx-unprivileged:alpine AS landing
COPY deploy/landing.nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/landing/public /usr/share/nginx/html
EXPOSE 8080
