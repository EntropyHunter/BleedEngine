#!/bin/sh
# Builds the engine: bleed/web/bleed.wasm. Needs Blood 0.0.28 (https://github.com/anomalyco/blood) and node.
export PATH="$HOME/.blood/bin:$PATH"
set -e
cd "$(dirname "$0")/engine"
blood build . --release --opt 3 --lto full --symbols --target wasm32-unknown-unknown --emit cdylib -o ../web/bleed.wasm
node ../tools/export-stack.js ../web/bleed.wasm
