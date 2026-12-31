#!/bin/sh
# What moves in a game, as the editor knows it: every sequence with its name, sentence, starters and scenes, and the
# count of those that are known.
#
#   moves.sh <game folder> [--list | --check]
#
# --check prints every name and sentence of the list and of the strip that still says a name of code or a part of a
# degree, and how many there are.
set -e
[ $# -ge 1 ] || { echo "Usage: moves.sh <game folder> [--list | --check]" >&2; exit 2; }
engine=$(cd "$(dirname "$0")/../engine" && pwd)
tools=$(cd "$(dirname "$0")" && pwd)
game=$(cd "$1" && pwd)
export PATH="$HOME/.blood/bin:$PATH"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/package/vm" "$work/package/timeline"
cp -r "$engine/moves" "$engine/steps" "$engine/graph" "$engine/project" "$engine/data" "$engine/space" "$work/package/"
for file in model read value strip; do cp "$engine/timeline/$file.blood" "$work/package/timeline/"; done
rm -f "$work"/package/*/*tests*.blood
for file in ast lexer parser strings shapes value check; do cp "$engine/vm/$file.blood" "$work/package/vm/"; done
cp "$tools/moves.blood" "$work/package/main.blood"
echo 'Package { name: "bleed_engine", entry: "bleed_engine.main" }' > "$work/package/package.blood"
(cd "$work/package" && blood build . -o "$work/moves" > "$work/build.log" 2>&1) || { cat "$work/build.log"; exit 1; }
(cd "$game" && { case "$2" in --list|--check) echo "$2";; esac; find scripts -name '*.bleed'; find data -name '*.json'; } | sort | "$work/moves")
