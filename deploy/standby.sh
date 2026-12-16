#!/bin/sh
# Keeps a standby copy of the public services beside the Coolify stack, for zero-downtime deploys.
# A Coolify deploy stops every old container before it starts the new ones, so the host nginx
# falls back to these copies (its `backup` upstreams, deploy/nginx/notchx.site.conf) meanwhile.
# Each copy clones the live container: the same image, environment and volumes, on the live host
# port + 10, in its own network, so the standby web reaches the standby API.
# Root's crontab runs it every minute (deploy/coolify.md). It only acts once every live container
# has run for two minutes, so it never replaces a copy while nginx may need it.
set -eu

PROJECT=sjpklbgtz4h2lzq2uyl3vst0
NETWORK=notchx-standby
SERVICES='api web docs landing'
SETTLED_SECONDS=120

live() {
  docker ps -q -f "label=com.docker.compose.project=$PROJECT" \
    -f "label=com.docker.compose.service=$1" | head -n 1
}

now=$(date +%s)
for service in $SERVICES; do
  id=$(live "$service")
  [ -n "$id" ] || exit 0 # a deploy is under way
  started=$(date -d "$(docker inspect -f '{{.State.StartedAt}}' "$id")" +%s)
  [ $((now - started)) -ge "$SETTLED_SECONDS" ] || exit 0
done

docker network inspect "$NETWORK" > /dev/null 2>&1 || docker network create "$NETWORK" > /dev/null
env_file=$(mktemp)
trap 'rm -f "$env_file"' EXIT

for service in $SERVICES; do
  id=$(live "$service")
  name="notchx-standby-$service"
  image=$(docker inspect -f '{{.Image}}' "$id")
  [ "$(docker inspect -f '{{.Image}}' "$name" 2> /dev/null || true)" != "$image" ] || continue

  # Each public service publishes one port: 127.0.0.1:<host port>:<container port>.
  binding=$(docker inspect -f \
    '{{range $port, $to := .HostConfig.PortBindings}}{{(index $to 0).HostPort}} {{$port}}{{end}}' "$id")
  host_port=${binding%% *}
  container_port=${binding#* }
  docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$id" > "$env_file"
  # shellcheck disable=SC2046 # one -v flag per named volume
  set -- $(docker inspect -f \
    '{{range .Mounts}}{{if eq .Type "volume"}}-v {{.Name}}:{{.Destination}}{{if not .RW}}:ro{{end}} {{end}}{{end}}' "$id")

  docker rm -f "$name" > /dev/null 2>&1 || true
  # The image carries the stack's compose labels; without its own project label the copy would
  # count as one of the stack's containers, to Coolify's `docker compose up` and to live() above.
  docker run -d --name "$name" --restart unless-stopped --init \
    --label "com.docker.compose.project=$NETWORK" \
    --user "$(docker inspect -f '{{.Config.User}}' "$id")" \
    --security-opt no-new-privileges:true --cap-drop ALL \
    --log-opt max-size=10m --log-opt max-file=3 \
    --network "$NETWORK" --network-alias "$service" \
    --env-file "$env_file" "$@" \
    -p "127.0.0.1:$((host_port + 10)):${container_port%/tcp}" "$image" > /dev/null
  echo "$(date -u +%FT%TZ) $name: image $(echo "$image" | cut -c8-19), port $((host_port + 10))"
done
