#!/bin/sh
# Every function of every script is made into rows of steps; nothing written in it may be missing from them.
#
#   check-steps.sh <folder with .bleed scripts>
set -e
[ $# -eq 1 ] || { echo "Usage: check-steps.sh <folder with scripts>" >&2; exit 2; }
engine=$(cd "$(dirname "$0")/../engine" && pwd)
tools=$(cd "$(dirname "$0")" && pwd)
scripts=$(cd "$1" && pwd)
export PATH="$HOME/.blood/bin:$PATH"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# A package of its own with the parts that read scripts and make boards; they don't touch the page.
mkdir -p "$work/package/vm"
cp -r "$engine/steps" "$engine/graph" "$engine/project" "$engine/data" "$engine/space" "$work/package/"
rm "$work"/package/graph/*tests*.blood "$work"/package/project/*tests*.blood
rm -f "$work"/package/steps/*tests*.blood
for file in ast lexer parser strings shapes value check; do cp "$engine/vm/$file.blood" "$work/package/vm/"; done
cp "$tools/check-steps.blood" "$work/package/main.blood"
echo 'Package { name: "bleed_engine", entry: "bleed_engine.main" }' > "$work/package/package.blood"
(cd "$work/package" && blood build . -o "$work/round" > "$work/build.log" 2>&1) || { cat "$work/build.log"; exit 1; }
(cd "$scripts" && find . -name '*.bleed' | sort > "$work/list" && "$work/round" < "$work/list" | tee "$work/result")
tail -1 "$work/result" | grep -q 'wrong: 0$'
