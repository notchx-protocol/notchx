#!/bin/sh
# Installs the NotchX site into the host nginx. Run once, as root, from the repo checkout:
#   sudo deploy/nginx/install.sh
# 1. Serves ACME challenges for the three hostnames over plain HTTP.
# 2. Issues one certificate with the user-level certbot (renewed by the user's existing cron).
# 3. Installs the TLS site from deploy/nginx/notchx.site.conf.
set -eu

OWNER=cuyvps
HOME_DIR=/home/$OWNER
SITE=/etc/nginx/sites-available/notchx.site
HOSTS='notchx.site app.notchx.site api.notchx.site'
HERE=$(dirname "$0")

reload() { nginx -t && systemctl reload nginx; }

if [ ! -f "$HOME_DIR/le/config/live/notchx.site/fullchain.pem" ]; then
  cat > "$SITE" <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $HOSTS;
    location /.well-known/acme-challenge/ { root $HOME_DIR/acme; }
    location / { return 404; }
}
CONF
  ln -sf "$SITE" /etc/nginx/sites-enabled/notchx.site
  reload
  runuser -u "$OWNER" -- certbot certonly --non-interactive --webroot -w "$HOME_DIR/acme" \
    --config-dir "$HOME_DIR/le/config" --work-dir "$HOME_DIR/le/work" --logs-dir "$HOME_DIR/le/logs" \
    --cert-name notchx.site -d notchx.site -d app.notchx.site -d api.notchx.site
fi

install -m 644 "$HERE/notchx.site.conf" "$SITE"
ln -sf "$SITE" /etc/nginx/sites-enabled/notchx.site
reload
echo "notchx.site, app.notchx.site and api.notchx.site are live."
