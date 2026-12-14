#!/bin/sh
# Installs the NotchX site into the host nginx. Run as root from the repo checkout, once and again
# whenever deploy/nginx/notchx.site.conf or the hostnames change:
#   sudo deploy/nginx/install.sh
# 1. Serves ACME challenges for every hostname over plain HTTP.
# 2. Issues one certificate with the system certbot, expanding it when a hostname is new. Its
#    timer renews it, and the deploy hook reloads nginx so a renewed certificate is served.
# 3. Installs the TLS site from deploy/nginx/notchx.site.conf.
set -eu

SITE=/etc/nginx/sites-available/notchx.site
ACME=/var/www/acme
HOSTS='notchx.site app.notchx.site api.notchx.site docs.notchx.site'
HERE=$(dirname "$0")

reload() { nginx -t && systemctl reload nginx; }

# Keeps the certificate while it covers every hostname; otherwise reissues it with all of them.
issue() {
  domains=''
  for host in $HOSTS; do domains="$domains -d $host"; done
  # shellcheck disable=SC2086 # one -d flag per hostname
  certbot certonly --non-interactive --agree-tos --register-unsafely-without-email \
    --webroot -w "$ACME" --cert-name notchx.site --expand --keep-until-expiring \
    --deploy-hook 'systemctl reload nginx' $domains
}

mkdir -p "$ACME"
install -m 644 "$HERE/tls.conf" /etc/nginx/snippets/notchx-tls.conf
if [ ! -f /etc/letsencrypt/live/notchx.site/fullchain.pem ]; then
  cat > "$SITE" <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $HOSTS;
    location /.well-known/acme-challenge/ { root $ACME; }
    location / { return 404; }
}
CONF
  ln -sf "$SITE" /etc/nginx/sites-enabled/notchx.site
  reload
  issue
fi

# The full site serves ACME challenges for every hostname, so a new one can be added to the
# certificate after it is installed.
install -m 644 "$HERE/notchx.site.conf" "$SITE"
ln -sf "$SITE" /etc/nginx/sites-enabled/notchx.site
reload
issue
reload
echo "$HOSTS are live."
