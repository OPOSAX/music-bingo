#!/usr/bin/env bash
# Instala o actualiza Caravana Fest en el servidor (como root):
#   cd /opt/music-bingo && git pull && bash caravana-fest/deploy.sh caravanafest.com
# - Crea .env con una contraseña del panel del equipo la primera vez (se muestra al final).
# - Construye y arranca el contenedor (datos en el volumen caravana-fest_caravana_data).
# - Si existe el proxy nginx de VitaLink (vitalink-tls), lo conecta y le añade el sitio del dominio,
#   reutilizando la configuración HTTPS de bingohit.cl (Cloudflare en modo "Full").
set -euo pipefail
DOMAIN="${1:-caravanafest.com}"
PROXY="${PROXY:-vitalink-tls}"
CONF_DIR="${CONF_DIR:-/root/tls-proxy/conf.d}"
cd "$(dirname "$0")"
log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

if [ ! -f .env ]; then
  log "Creando .env con la contraseña del panel del equipo"
  printf 'ADMIN_PASSWORD=%s\n' "$(tr -dc 'A-Za-z0-9' </dev/urandom | head -c 20)" > .env
  chmod 600 .env
fi

log "Construyendo y arrancando Caravana Fest"
docker compose up -d --build --remove-orphans
for _ in $(seq 1 30); do curl -fsS -m 3 http://127.0.0.1:3020/health >/dev/null 2>&1 && break; sleep 2; done
curl -fsS -m 3 http://127.0.0.1:3020/health && echo

if docker ps --format '{{.Names}}' | grep -qx "$PROXY"; then
  log "Conectando el proxy $PROXY a la red de Caravana Fest"
  docker network connect caravana-fest_default "$PROXY" 2>/dev/null || true
  CONF="$CONF_DIR/caravanafest.conf"
  if [ ! -f "$CONF" ]; then
    TEMPLATE="$CONF_DIR/bingohit.conf"
    [ -f "$TEMPLATE" ] || TEMPLATE="$(grep -ls 'ssl_certificate' "$CONF_DIR"/*.conf | head -1 || true)"
    if [ -z "$TEMPLATE" ] || ! grep -q 'ssl_certificate' "$TEMPLATE"; then
      echo "No encontré una configuración HTTPS de ejemplo en $CONF_DIR; añade el sitio a mano (ver README.md)." >&2
    else
      log "Creando $CONF a partir de $(basename "$TEMPLATE")"
      LISTEN="$(grep -E '^\s*listen\s+[^;]*443' "$TEMPLATE" | sort -u || true)"
      [ -n "$LISTEN" ] || LISTEN="    listen 443 ssl;"
      SSL="$(grep -E '^\s*(ssl_[a-z_]+|http2)\s' "$TEMPLATE" | sort -u)"
      cat > "$CONF" <<NGINX
# Caravana Fest (generado por caravana-fest/deploy.sh)
server {
$LISTEN
    server_name $DOMAIN www.$DOMAIN;
$SSL
    client_max_body_size 12m;
    # Resolver de Docker: si el contenedor se recrea y cambia de IP, nginx la vuelve a buscar (evita el 502).
    resolver 127.0.0.11 valid=10s ipv6=off;
    set \$caravana http://caravana-fest-web-1:3020;
    location / {
        proxy_pass \$caravana;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
NGINX
    fi
  fi
  if docker exec "$PROXY" nginx -t; then
    docker exec "$PROXY" nginx -s reload
  else
    echo "La configuración de nginx no valida: retiro $CONF para no afectar a las otras webs." >&2
    rm -f "$CONF"
    docker exec "$PROXY" nginx -t && docker exec "$PROXY" nginx -s reload || true
    exit 1
  fi
else
  echo "No hay un contenedor $PROXY: Caravana Fest queda en http://127.0.0.1:3020 para tu propio proxy (ver README.md)."
fi

log "Listo. https://$DOMAIN (cuando el dominio apunte a este servidor por Cloudflare)"
echo "Panel del equipo: https://$DOMAIN/equipo.html"
echo "Contraseña del panel: $(grep '^ADMIN_PASSWORD=' .env | cut -d= -f2-)"
