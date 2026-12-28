#!/bin/sh
# Runs the tests of the pure parts of the engine. They don't touch the page, so they run without a browser.
# They need a package of their own: `blood test` refuses the linker settings that the page's build needs.
set -e
cd "$(dirname "$0")/engine"
export PATH="$HOME/.blood/bin:$PATH"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
for part in "${@:-space data gl draw geo people shade sound pack editor}"; do
  for folder in $part; do [ -d "$folder" ] && cp -r "$folder" "$out/"; done
done
echo 'Package { name: "krew", ffi: Ffi { symbols: ["gl_*"] } }' > "$out/package.blood"
cd "$out" && blood test .
