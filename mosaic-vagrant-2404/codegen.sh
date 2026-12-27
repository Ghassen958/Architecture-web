#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y golang-go protobuf-compiler curl
export GOBIN=/tmp/mosaic-codegen/bin
export PATH="$GOBIN:$PATH"
mkdir -p "$GOBIN" /tmp/mosaic-codegen/google/api /tmp/mosaic-codegen/out
go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.25.0
go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.0.1
go install github.com/grpc-ecosystem/grpc-gateway/v2/protoc-gen-grpc-gateway@v2.0.1
curl -fsSL https://raw.githubusercontent.com/googleapis/googleapis/master/google/api/annotations.proto -o /tmp/mosaic-codegen/google/api/annotations.proto
curl -fsSL https://raw.githubusercontent.com/googleapis/googleapis/master/google/api/http.proto -o /tmp/mosaic-codegen/google/api/http.proto
cd /mnt/mosaic-source
protoc -I . -I protos -I /tmp/mosaic-codegen -I /usr/include \
  --go_out=/tmp/mosaic-codegen/out --go_opt=paths=source_relative \
  --go-grpc_out=/tmp/mosaic-codegen/out --go-grpc_opt=paths=source_relative \
  --grpc-gateway_out=/tmp/mosaic-codegen/out --grpc-gateway_opt=paths=source_relative \
  protos/api/api.proto
chmod -R a+rX /tmp/mosaic-codegen/out
