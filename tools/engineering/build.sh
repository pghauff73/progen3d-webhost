#!/bin/sh
set -eu
# Pass the upstream Linux checkout as argument 1. Built with Zig 0.15.2.
cd "$(dirname "$0")/../.."
revision=56fa6c9e2e959e7a2b73a27c0ed0b85d9cdd3410
headers=$(mktemp -d)
trap 'rm -rf "$headers"' EXIT
for file in spatial/energy/EnergyGraph.h spatial/energy/EnergyCatalog.h geometry/service/SolidIntegrity.h; do
  git -C "$1" show "$revision:include/$file" > "$headers/${file##*/}"
done
zig c++ -std=c++17 -target wasm32-wasi -mexec-model=reactor -O2 -fno-exceptions -s -I"$headers" \
  tools/engineering/checks.cpp -o assets/paper-studio/modules/engineering.wasm
