#!/usr/bin/env bash
# Instala el backend de Karitop3 como servicio en Linux.
# Funciona en Zorin OS / Ubuntu / Debian (apt) y en Omarchy / Arch (pacman).
# Uso:  ./setup.sh https://TU-SITIO.netlify.app
set -euo pipefail

ORIGIN="${1:-}"
if [[ -z "$ORIGIN" ]]; then
  echo "Uso: $0 https://TU-SITIO.netlify.app" >&2
  exit 1
fi
ORIGIN="${ORIGIN%/}"
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"

if command -v apt-get &>/dev/null; then
  echo "==> Paquetes del sistema (apt)"
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl unzip ffmpeg python3
  # Node 22 desde NodeSource: el de los repos de Ubuntu es muy viejo para Express 5.
  if ! command -v node &>/dev/null || (( $(node -p 'process.versions.node.split(".")[0]') < 20 )); then
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
    sudo apt-get install -y nodejs
  fi
  # deno: runtime de JavaScript que yt-dlp necesita para YouTube.
  if ! command -v deno &>/dev/null; then
    curl -fsSL https://deno.land/install.sh | sudo DENO_INSTALL=/usr/local sh -s -- -y
  fi
  if ! command -v tailscale &>/dev/null; then
    curl -fsSL https://tailscale.com/install.sh | sh
  fi
  NOLOGIN=/usr/sbin/nologin
elif command -v pacman &>/dev/null; then
  echo "==> Paquetes del sistema (pacman)"
  sudo pacman -S --needed --noconfirm nodejs npm ffmpeg deno tailscale
  NOLOGIN=/usr/bin/nologin
else
  echo "No reconozco esta distribución (no hay apt ni pacman)." >&2
  exit 1
fi

echo "==> yt-dlp (binario oficial, se actualiza solo con un timer diario)"
sudo curl -fL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux \
  -o /usr/local/bin/yt-dlp
sudo chmod 755 /usr/local/bin/yt-dlp

echo "==> Usuario y carpetas"
id karitop3 &>/dev/null || sudo useradd --system --home-dir /var/lib/karitop3 --shell "$NOLOGIN" karitop3
sudo install -d -o karitop3 -g karitop3 -m 750 /var/lib/karitop3
sudo install -d -m 755 /opt/karitop3
sudo install -m 644 "$REPO/server.js" /opt/karitop3/server.js
echo '{ "name": "karitop3-server", "private": true, "type": "module" }' | sudo tee /opt/karitop3/package.json >/dev/null
(cd /opt/karitop3 && sudo npm install --omit=dev --no-audit --no-fund express@5)

echo "==> Configuración (/etc/karitop3.env)"
if [[ ! -f /etc/karitop3.env ]]; then
  sudo tee /etc/karitop3.env >/dev/null <<CONF
PORT=3001
ALLOWED_ORIGIN=$ORIGIN
COOKIES_FILE=/var/lib/karitop3/cookies.txt
CONF
fi

echo "==> Que el PC nunca se duerma (ni con la tapa cerrada)"
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
sudo install -d /etc/systemd/logind.conf.d
sudo tee /etc/systemd/logind.conf.d/karitop3.conf >/dev/null <<CONF
[Login]
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
HandleLidSwitchDocked=ignore
IdleAction=ignore
CONF

echo "==> Servicios"
sudo install -m 644 "$HERE/karitop3.service" "$HERE/yt-dlp-update.service" "$HERE/yt-dlp-update.timer" /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now tailscaled yt-dlp-update.timer
sudo systemctl enable karitop3

if [[ ! -f /var/lib/karitop3/cookies.txt ]]; then
  echo
  echo "!! Falta el archivo de cookies. Sigue el paso 3 de deploy/linux/README.md"
  echo "   y luego:  sudo systemctl start karitop3"
else
  sudo systemctl restart karitop3
fi
echo
echo "Listo. Revisa:  curl http://localhost:3001/api/health"
