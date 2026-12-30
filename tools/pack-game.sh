#!/bin/sh
# Makes a folder that can be served: the page of the game, the engine, the editor, and the packs with everything else.
#
#   pack-game.sh <game folder> [<out folder>]               out: <game folder>/dist
#   pack-game.sh <game folder> --unpack <folder> [--all]    takes the files out of the game's packs, to edit them
#
# The game folder holds page/ (index.html and what it needs), scripts.json, scripts/, data/, and its textures and
# sounds as files (textures/, sounds/) or already packed (packs/). See docs/PROJECT.md. Needs only node.
set -e
tools=$(cd "$(dirname "$0")" && pwd)
[ $# -gt 0 ] || { echo "Usage: pack-game.sh <game folder> [<out folder>]" >&2; exit 2; }
case " $* " in
    *" --unpack "*) exec node "$tools/pack-game.js" "$@" ;;
esac
game=$1
out=${2:-$game/dist}
web="$tools/../web"
node "$tools/check-scripts.js" "$game"
mkdir -p "$out"
cp "$web"/*.js "$web"/*.wasm "$web/editor.html" "$web/icon.svg" "$out/"
cp -r "$web/desk" "$web/ui" "$out/"
cp -r "$game/page/." "$out/"
cp "$game/scripts.json" "$out/"
node "$tools/pack-game.js" "$game" "$out"
