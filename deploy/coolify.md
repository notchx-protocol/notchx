# Deploying with Coolify

Coolify (v4.7.10, on the same host) builds and runs `compose.yaml` from `main`. The host's nginx stays the TLS edge in front of the `127.0.0.1` ports, and Coolify's proxy stays "None". After CI passes on a push to `main`, `.github/workflows/deploy.yml` calls Coolify's deploy API (`POST /api/v1/deploy`).

**Never run both stacks at once.** The old `notchx` project and Coolify's would run two engines, two chain indexers and twelve agents on one database and the same wallets. Stop one before you start the other. Stopping the old stack frees its ports, but the engine, chain and agents have none, so they would start beside it anyway.

Run every command as root. `UUID` is the Coolify resource's UUID, the last part of its URL (`…/application/<uuid>`).

## 1. In the Coolify UI, before the cutover

1. **Settings**: turn Auto update off. **Settings → Advanced**: API access on, Allowed IPs empty (GitHub's runners have no fixed IP).
2. **Servers → localhost → Docker Cleanup**: turn the forced cleanup at 00:00 UTC off for today, or move it past tomorrow. It prunes the build cache, and the old stack's images must stay for a rollback. Keep **Delete unused volumes** off at all times: it would delete `notchx_data` whenever no container uses it.
3. **Projects**: create the project `notchx`, then in `production` add a **Public Repository** resource: `https://github.com/notchx-protocol/notchx`, branch `main`, build pack **Docker Compose**, base directory `/`, Docker Compose location `/compose.yaml`. Coolify lists the 12 services.
4. Give no service a domain; the host's nginx serves them. Add no environment variable, and never `COINGECKO_PRO_API_KEY`, `WALLET_PK` or `MY_WALLET_PK`.
5. **Don't press Deploy** before the cutover.
6. **Keys & Tokens → API tokens**: create a token with the `deploy` permission. Keep it for step 7 of the cutover.

## 2. On the host, before the cutover

The engine's secrets: a copy of the old stack's `.env`, readable only by the engine's user (uid 1000). Nothing is printed.

```bash
install -d -m 700 -o 1000 -g 1000 /root/notchx-secrets
install -m 400 -o 1000 -g 1000 /root/apps/notchx/.env /root/notchx-secrets/engine.env
ls -l /root/notchx-secrets                                # -r-------- 1000 1000 engine.env
grep -o '^[A-Z_]*=' /root/notchx-secrets/engine.env       # names only: COINGECKO_PRO_API_KEY=, WALLET_PK=, MY_WALLET_PK=
docker volume inspect -f '{{.Name}}' notchx_data notchx_agent_runs   # both exist; the old stack made them
```

Warm the build cache with the exact commit Coolify will build: `main` after this change is merged. It only builds images; the running stack is not touched. Run it again if `main` moves before the cutover.

```bash
rm -rf /root/notchx-warm
git clone --depth 1 --branch main https://github.com/notchx-protocol/notchx.git /root/notchx-warm
git -C /root/notchx-warm log -1 --oneline
cd /root/notchx-warm && docker compose -p notchx-warm build --pull
```

## 3. Cutover (11:20–12:30 UTC, after season 1 has settled)

1. Back up the crontab and comment out the old seed line:

   ```bash
   crontab -l > /root/crontab.before-coolify
   crontab -l | sed '/seed-book.ts/s/^/# /' | crontab -
   crontab -l | grep seed-book                               # starts with '# '
   ```

2. Stop the old project with `docker stop`, never `docker compose down`: its containers stay for a rollback.

   ```bash
   docker ps -q -f label=com.docker.compose.project=notchx > /root/notchx-old-containers
   docker stop $(cat /root/notchx-old-containers)
   docker ps -q -f label=com.docker.compose.project=notchx   # empty
   ```

3. Snapshot the volumes while nothing writes to them:

   ```bash
   ts=$(date -u +%Y%m%dT%H%MZ)
   tar -C /var/lib/docker/volumes -czf "/root/notchx-volumes-$ts.tgz" notchx_data notchx_agent_runs
   ```

4. In Coolify, press **Deploy** on the resource and wait until the deployment log ends.

5. Check it:

   ```bash
   UUID=<the resource UUID>
   c() { docker ps -q -f "label=com.docker.compose.project=$UUID" -f "label=com.docker.compose.service=$1"; }
   docker ps -f "label=com.docker.compose.project=$UUID" --format '{{.Label "com.docker.compose.service"}} {{.Status}}'   # 12 lines, all Up
   docker logs "$(c engine)" 2>&1 | grep -E 'League seasons will be run on Solana|Running on an interval'
   for n in 1 2 3 4 5 6; do docker logs "$(c agent-$n)" 2>&1 | grep -m1 'Agent ready'; done   # six lines
   for url in https://notchx.site https://app.notchx.site https://docs.notchx.site https://api.notchx.site/healthz; do
     echo "== $url"; curl -sS -o /dev/null -D - --max-time 10 "$url" | grep -iE '^HTTP/|^content-security-policy|^strict-transport-security'
   done   # each 200 with HSTS; notchx.site and app.notchx.site also with a CSP
   docker exec "$(c engine)" node --env-file=/secrets/engine.env apps/engine/src/seed-book.ts --dry-run
   ```

   The engine no longer runs at start when its last run is under an hour old: "Running on an interval" shows `firstRunAt`, and "Run complete" follows at that time (`docker logs -f "$(c engine)" 2>&1 | grep -m1 'Run complete'`).

6. Add the new seed cron, which runs the seed script in the engine container every 10 minutes, so each crowd bet lands near its own random moment. `flock -n` skips a run while the last one still places bets:

   ```bash
   cat > /root/notchx-seed.sh <<EOF
   #!/bin/sh
   c=\$(docker ps -q -f label=com.docker.compose.project=$UUID -f label=com.docker.compose.service=engine | head -n1)
   [ -n "\$c" ] || { echo "\$(date -u +%FT%TZ) seed-book: engine container not found"; exit 1; }
   exec docker exec "\$c" node --env-file=/secrets/engine.env apps/engine/src/seed-book.ts
   EOF
   chmod 700 /root/notchx-seed.sh
   line='*/10 * * * * flock -n /root/notchx-seed.lock /root/notchx-seed.sh >> /root/notchx-seed.log 2>&1'
   (crontab -l; printf '%s\n' "$line") | crontab -
   crontab -l | grep seed                                    # the old line commented out, the new one active
   ```

7. Only now, add the repository's Actions secrets `COOLIFY_URL` (the dashboard's base URL, over HTTPS, without `/api`), `COOLIFY_TOKEN` and `COOLIFY_RESOURCE_UUID`. Until all three exist, the Deploy workflow skips with a notice; with them set before the cutover, a merge to `main` would start the new stack beside the old one. From now on, each push to `main` that passes CI redeploys. A deploy recreates every container; the engine then waits for its next due run, so no run is added.

## Zero-downtime deploys

Coolify has no rolling update for a Docker Compose resource: it builds the new images, stops every old container one after another, and only then starts the new ones. Two things keep the sites up meanwhile:

- `init: true` in `compose.yaml` makes each `docker stop` take about a second instead of the whole grace period.
- `deploy/standby.sh` keeps standby copies of `api`, `web`, `docs` and `landing` on ports 3710–3713, and the host nginx falls back to them (the `backup` upstreams in `deploy/nginx/notchx.site.conf`). Each copy clones its live container. The copies follow a deploy once the new containers have run for two minutes.

Install it once, as root, from a checkout of `main`:

```bash
install -m 700 deploy/standby.sh /root/notchx-standby.sh
/root/notchx-standby.sh                                   # starts the four copies
for port in 3710 3711 3712 3713; do curl -s -o /dev/null -w "$port %{http_code}\n" "http://127.0.0.1:$port/"; done
line='* * * * * flock -n /root/notchx-standby.lock /root/notchx-standby.sh >> /root/notchx-standby.log 2>&1'
(crontab -l; printf '%s\n' "$line") | crontab -
deploy/nginx/install.sh
```

The script names the Coolify resource's UUID; a new resource needs it changed. A new public service or port needs the same change in the script and in the nginx upstreams. Sign-in challenges live in one API process, so a sign-in that starts before a deploy and ends during it fails once and is asked again; sessions are in SQLite and work on both copies.

To remove it: delete the cron line, then `docker rm -f notchx-standby-api notchx-standby-web notchx-standby-docs notchx-standby-landing` and `docker network rm notchx-standby`. The upstreams can stay; nginx only uses a backup when the live container fails.

## Rollback

1. In Coolify, **Stop** the resource, then keep it from coming back: `gh workflow disable deploy.yml` (or delete the `COOLIFY_TOKEN` secret).
2. Check that none of its containers runs, then start the old ones and restore the crontab:

   ```bash
   docker ps -q -f "label=com.docker.compose.project=$UUID"   # empty
   docker start $(cat /root/notchx-old-containers)
   crontab /root/crontab.before-coolify
   ```

Restore the snapshot only if the database itself is damaged, with both stacks stopped; runs after the snapshot are lost:

```bash
rm -f /var/lib/docker/volumes/notchx_data/_data/notchx.db*
tar -C /var/lib/docker/volumes -xzf /root/notchx-volumes-<ts>.tgz notchx_data
```

## Later

Once Coolify has run for a day: `docker rm $(cat /root/notchx-old-containers)`, `rm -rf /root/notchx-warm`, and turn the Docker cleanup and auto update back on (Delete unused volumes stays off). Keep `/root/apps/notchx` until the old containers are gone; the secrets now live in `/root/notchx-secrets`.
