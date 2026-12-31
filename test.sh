#!/bin/sh
# Runs the tests of the pure parts of the engine. They don't touch the page, so they run without a browser.
# They need a package of their own: `blood test` refuses the linker settings that the page's build needs.
set -e
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/engine"
export PATH="$HOME/.blood/bin:$PATH"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
for part in "${@:-space data gl draw geo people motion physics particles world weather ride shade sound pack editor picture graph project steps suggest textedit timeline importing things pie rooms moves ways talks perf}"; do
  for folder in $part; do
    [ -d "$folder" ] && cp -r "$folder" "$out/"
    # A recipe for a sound is data.
    [ "$folder" = sound ] && cp -r data space "$out/"
    [ "$folder" = particles ] && cp -r data space "$out/"
    [ "$folder" = importing ] && cp -r data space "$out/"
    [ "$folder" = rooms ] && cp -r data space "$out/"
    [ "$folder" = ways ] && cp -r field data space "$out/"
    # Things are read from a scene file.
    [ "$folder" = things ] && cp -r data space moves graph project steps suggest "$out/"
    # Talks are read with the nodes of graphs and the names of things.
    [ "$folder" = talks ] && cp -r space data moves graph project steps suggest things "$out/"
    # The nodes need only the part of the language that reads scripts.
    if [ "$folder" = project ] || [ "$folder" = steps ] || [ "$folder" = suggest ] || [ "$folder" = moves ]; then cp -r space data graph project steps suggest "$out/"; fi
    if [ "$folder" = graph ] || [ "$folder" = project ] || [ "$folder" = steps ] || [ "$folder" = suggest ] || [ "$folder" = moves ] || [ "$folder" = things ] || [ "$folder" = talks ]; then
      mkdir -p "$out/vm"
      for file in ast lexer parser strings shapes value check; do cp "vm/$file.blood" "$out/vm/"; done
    fi
  done
done
echo 'Package { name: "bleed_engine", ffi: Ffi { symbols: ["gl_*"] } }' > "$out/package.blood"
cd "$out" && blood test .
# What scripts rely on, checked in the built engine (web/bleed-engine.wasm: build.sh makes it from these sources).
[ $# -gt 0 ] || node "$here/tools/test-language.js"
[ $# -gt 0 ] || node "$here/tools/test-data-binary.js"
