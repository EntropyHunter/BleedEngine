#!/bin/sh
# Makes the files of a release in release/: the engine with the editor, and the example packed to be played at once.
#
#   make-release.sh <version>      for example v0.1.0
#
# Needs git, node and zip.
set -e
[ $# -eq 1 ] || { echo "Usage: make-release.sh <version>" >&2; exit 2; }
cd "$(dirname "$0")/.."
version=$1
rm -rf release
mkdir -p release
# The built engine and editor, tools, ready things to copy, the example and the docs; the source code stays in the repository.
git archive --format=zip --prefix="BleedEngine-$version/" -o "release/BleedEngine-$version.zip" HEAD \
    web tools library examples docs README.md LICENSE THIRD_PARTY.md
sh tools/pack-game.sh examples/cellar "release/BleedEngine-example-$version"
(cd release && zip -qr "BleedEngine-example-$version.zip" "BleedEngine-example-$version")
rm -rf "release/BleedEngine-example-$version"
ls -l release
