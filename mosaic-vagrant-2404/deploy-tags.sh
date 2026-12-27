#!/usr/bin/env bash
set -euo pipefail
source=/mnt/mosaic-source
target=/opt/mosaic
cp "$source/protos/api/api.proto" "$target/protos/api/api.proto"
cp "$source/protos/api/api.pb.go" "$source/protos/api/api_grpc.pb.go" "$source/protos/api/api.pb.gw.go" "$target/protos/api/"
cp "$source/protos/api/api.pb.go" "$source/protos/api/api_grpc.pb.go" "$source/protos/api/api.pb.gw.go" "$target/protos/api/"
cp "$source/apiService/server/server.go" "$target/apiService/server/server.go"
build=$(mktemp -d /tmp/mosaic-gateway-build.XXXXXX)
cp -R "$target/apiService" "$target/protos" "$build/"
docker build -f /vagrant/Gateway.Dockerfile -t microservice/demo/api "$build"
cd "$target"
docker compose up -d --no-deps --no-build --force-recreate api api-gateway
docker compose ps
