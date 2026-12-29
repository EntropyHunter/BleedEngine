#!/bin/sh
# Builds the editor's window (web/editor.wasm) with the engine inside it.
export PATH="$HOME/.blood/bin:$PATH"
set -e
cd "$(dirname "$0")/desk"
blood build . --release --opt 3 --lto full --symbols --target wasm32-unknown-unknown --emit cdylib -o ../web/editor.wasm
node ../tools/export-stack.js ../web/editor.wasm
