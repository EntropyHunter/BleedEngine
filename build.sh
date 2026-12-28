#!/bin/sh
# Builds the engine: krew/web/krew.wasm. Needs Blood (https://github.com/anomalyco/blood) and node.
export PATH="$HOME/.blood/bin:$PATH"
set -e
cd "$(dirname "$0")/engine"
blood build . --release --symbols --target wasm32-unknown-unknown --emit cdylib -o ../web/krew.wasm
node ../tools/export-stack.js ../web/krew.wasm
