#!/usr/bin/env bash
set -euo pipefail
cp /mnt/mosaic-source/projectService/service.py /opt/mosaic/projectService/service.py
cp /mnt/mosaic-source/projectService/api.py /opt/mosaic/projectService/api.py
cd /opt/mosaic
docker compose build project
docker compose up -d --no-deps --no-build project
docker compose ps project
