# A game folder and how to pack it

A game is a folder of its own. It can lie anywhere; the engine is best kept beside it as a git submodule. The smallest
complete one is [examples/cellar](../examples/cellar).

```
my-game/
  page/            index.html and what it needs (styles, fonts); copied as it is
  scripts.json     which scripts run and in what order
  scripts/         .bleed files; start.bleed runs first
  data/            JSON: scenes/, models/, sequences/ and whatever your scripts read
  textures/        square PNG files, all of one size
  sounds/          mp3, ogg or wav files
  graphs/          where nodes lie on their boards (made by the editor, optional)
  packs/           textures and sounds that are already in containers (optional)
  dist/            what packing makes; not for version control
```

A file `x.info.json` beside a file `x` holds what the containers should know about `x`. For a texture that is
`{"layer": 7}`, its number on the graphics card; a texture without a number gets the lowest free one. Fix the numbers
only when scripts depend on them.

## scripts.json

```json
{
  "codeList": ["mesh", "stage", "game"],
  "play": { "scripts": ["play"], "keep": ["my-game-settings"], "scene": "cellar" },
  "sequenceHelpers": ["Play.sequence"]
}
```

| Field | Meaning |
|---|---|
| `codeList` | the scripts in order, without `.bleed`. `start.bleed` runs before them and asks for them with `runScripts(list)` |
| `play.scripts` | scripts that run last and only inside the editor's Play; they answer its questions, see [PLAY.md](PLAY.md) |
| `play.keep` | names in the browser's storage that the game may read in Play; everything else in it stays hidden |
| `play.scene` | the scene the editor opens first; without it, the first one |
| `sequenceHelpers` | functions of the game whose first argument is the name of a sequence, so that the checker knows such names |

Your scripts may keep more lists there. The cellar keeps the names of its scenes and models.

When the game asks for `scripts.json`, the page adds every file in `data/models/` to its `models` list. A model made or
imported in the editor therefore needs no entry by hand.

## The page

`page/index.html` needs a canvas, the engine's scripts and one call:

```html
<canvas id="screenView" tabindex="0"></canvas>
<script src="offline.js"></script>
<script src="gl.js"></script>
<script src="host.js"></script>
<script src="packs.js"></script>
<script src="game.js" data-scripts="scripts/" data-packs="packs/packs.json"></script>
<script>Game.start('bleed-engine.wasm')</script>
```

The player sees one text from the engine: how much is still being saved for work without a network. To put it in the
language of your game, give `offline.js` the attributes `data-saving` and `data-no-network`, with `{size}` where the
number of megabytes goes.

Take [the page of the cellar](../examples/cellar/page/index.html) as a start.

## Packing

```sh
sh tools/pack-game.sh my-game            # writes my-game/dist
sh tools/pack-game.sh my-game some/place
```

It needs only node, not Blood: the engine and the editor are built already (`web/*.wasm`). It

1. compiles every script and checks its names, so a slip shows before the page does;
2. puts scripts, data, textures and sounds into `.pak` containers of at most 16 MB
   (see [The .pak container](ARCHITECTURE.md#the-pak-container));
3. copies the page, the engine and the editor;
4. writes the list by which the page keeps everything for work without a network;
5. copies the basics of `library/` to `dist/basics`, for the editor's **Add basics…**. Players do not download them.

`dist` is a folder of static files. Any web server will do, a folder of a bigger site or GitHub Pages too. A page opened
straight from the disk (`file://`) won't work, because browsers don't let it read WebAssembly.

## Taking files out of containers

```sh
sh tools/pack-game.sh my-game --unpack some/folder         # textures, sounds and graphs
sh tools/pack-game.sh my-game --unpack some/folder --all   # scripts and data too
```

This reads `my-game/packs`. Large games can keep their recordings only as containers there: a container replaces
thousands of small files, and the scripts and data that people edit stay ordinary text.

## Bringing the editor's work back

The editor keeps changes in the browser. **File → Save files to a folder…** (Chromium) writes every changed file to the
place it has in the game folder, so point it at the folder itself and look at the result with `git diff`. In other
browsers use **File → Download changed packs**, put the packs into `packs/` and take the files out with `--unpack … --all`.
