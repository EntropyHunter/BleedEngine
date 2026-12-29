#!/bin/sh
# Makes bleed/game ready to play from its own files, without the old game: brings in the engine and the editor from
# bleed/web, checks the scripts, makes the editor's situations from the story, packs scripts, data, sounds and textures
# and writes the list for work without network. See pack-game.js.
#
#   pack-game.sh [<game folder>]
#   pack-game.sh [<game folder>] --unpack <folder>    takes the sounds and textures out of the packs, to edit them
set -e
tools=$(cd "$(dirname "$0")" && pwd)
case " $* " in
    *" --unpack "*) exec node "$tools/pack-game.js" "$@" ;;
esac
game=${1:-$tools/../game}
web="$tools/../web"
for f in index.html style.css overlays.css sounds.js host.js packs.js game.js play.js offline.js offline-worker.js bleed.wasm editor.html editor.wasm gl.js; do
    cp "$web/$f" "$game/$f"
done
rm -rf "$game/fonts" "$game/desk" "$game/ui"
cp -r "$web/fonts" "$web/desk" "$web/ui" "$game/"
node "$tools/check-scripts.js" "$game"
node "$tools/make-situations.js" "$game/data/story.json" "$game/data/situations.json"
node "$tools/pack-game.js" "$game"
