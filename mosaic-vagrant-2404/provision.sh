#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y docker.io
  if apt-cache show docker-compose-v2 >/dev/null 2>&1; then
    apt-get install -y docker-compose-v2
  elif ! docker compose version >/dev/null 2>&1; then
    apt-get install -y docker-compose
  fi
fi
systemctl enable --now docker

compose() {
  if docker compose version >/dev/null 2>&1; then
    docker compose "$@"
  else
    docker-compose "$@"
  fi
}

if [ ! -f /opt/mosaic/.copy-complete ]; then
  mkdir -p /opt/mosaic
  for entry in /mnt/mosaic-source/*; do
    case "$(basename "$entry")" in frontend|.git) continue ;; esac
    cp -R "$entry" /opt/mosaic/
  done
  # Only the private copy inside this VM is adjusted for image compatibility.
  sed -i 's/^        image: postgres$/        image: postgres:17/' /opt/mosaic/docker-compose.yml
  sed -i 's/^        image: mongo$/        image: mongo:4.4/' /opt/mosaic/docker-compose.yml
  sed -i 's/\r$//' /opt/mosaic/apiService/build.sh /opt/mosaic/taskService/init
  chmod +x /opt/mosaic/apiService/build.sh /opt/mosaic/taskService/init
  chown -R vagrant:vagrant /opt/mosaic
  touch /opt/mosaic/.copy-complete
fi

cd /opt/mosaic
compose config -q
compose build
compose up -d --no-build postgresql mysql mongo
for attempt in $(seq 1 60); do
  if compose exec -T postgresql pg_isready >/dev/null 2>&1 &&
     compose exec -T mysql mysqladmin ping -h localhost --silent >/dev/null 2>&1 &&
     compose exec -T mongo mongo --quiet --eval 'db.adminCommand("ping")' >/dev/null 2>&1; then
    break
  fi
  sleep 3
done
compose up -d --no-build
compose ps
