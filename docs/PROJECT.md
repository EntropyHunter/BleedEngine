# A game folder and how to pack it

A game is a folder of its own. It can lie anywhere; the engine is best kept beside it as a git submodule. The smallest
complete one is [examples/cellar](../examples/cellar).

```
my-game/
  page/            index.html and what it needs (styles, fonts); copied as it is
  scripts.json     which scripts run and in what order
  scripts/         .bleed files; start.bleed runs first
  data/            JSON: scenes/, models/, sequences/ and whatever your scripts read. talks/, facts.json and
                   steps.json describe talks and conditions (SCENES.md); the editor reads them
  textures/        square PNG files; those of another size than most are fitted to it
  sounds/          mp3, ogg or wav files
  graphs/          where nodes lie on their boards (made by the editor, optional)
  first.json       files the game starts with; the others can come later (optional)
  packs/           textures and sounds that are already in containers (optional)
  dist/            what packing makes; not for version control
```

A file `x.info.json` beside a file `x` holds what the containers should know about `x`. For a texture that is
`{"layer": 7}`, its number on the graphics card; a texture without a number gets the lowest free one. Fix the numbers
only when scripts depend on them.

## Recordings of lines

A game that plays recorded lines keeps one file a line, `sounds/voices/<folder>/<key>.mp3` (or ogg, wav). The key is
`voice_key(who, words)`: a 32-bit FNV-1a hash of `who|words`, counted by UTF-16 units and written in base 36. Beside
each, `x.info.json` says `{"who": …, "key": …}`, and `"pitch"` when the game plays the voice faster. The folder is the
speaker's; the editor starts one named after a new speaker.

Other takes of a line lie in `sounds/takes/<folder>/<key>~<number>.<ending>` with `"of"` (the key) in place of `"key"`,
`"take"`, and `"before"` / `"by"` when they were said with other words or by another. A game does not read them; they
are packed into containers of their own.

`data/recordings.json` is optional: `{"silent": ["Name", …]}` names speakers whose words are only shown.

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

## first.json

A list of files, `["textures/wall.png", "sounds/steps/one.mp3"]`. Packing puts them in containers of their own, marked
`first` in `packs.json`, so that the game can start before the rest has come. The script makes room for all textures and
lets them come one by one:

```
Draw.textures(NAMES.length, 128)
let coming = wait for bringTextures(NAMES, Draw.putTexture, showProgress)
showMenu()
coming.finish(() => numbersSomebodyWaitsFor)
```

`bringTextures` waits only for textures marked as first and gives `{ late, finish }`: the numbers of the missing ones, and
the function that brings them; those that somebody waits for come first. A scene can be shown when none of
`Draw.wornTextures()` (the textures on all meshes made so far) is missing. What looks at a texture itself, such as light
that shines through its holes, must wait for that one. Without `first.json` nothing is late. The page keeps no canvases
this way; `Draw.readTexture(number, canvas)` copies a texture back when a script needs its picture.

## What the editor should know: data/editor.json

All of it is optional. A project without the file sees the engine's own words and settings, and every open scene with its
own `atmosphere`.

```json
{
  "press": "E",
  "quick": ["crate", "barrel"],
  "words": {"door": ["tür", "tor"], "wall": ["mauer"], "rooms": {"küche": "Küche"}, "making": {"place": ""}},
  "fields": {"lamp": [{"field": "alarm", "label": "Goes red in an alarm", "kind": "switch", "note": "Read by alarm.bleed."}]},
  "outdoors": {"day": {"sky": [0.4, 0.6, 0.9], "fogColor": [0.75, 0.6, 0.45], "fog": {"from": 150, "to": 900}}}
}
```

| Field | Meaning |
|---|---|
| `press` | the key with which the player acts, for sentences like "The player presses E" |
| `quick` | models at hand in the wheel of the floor; without it the first four of the project |
| `words` | words in names that tell what a thing is, beside the English ones: `door`, `window`, `wall` and `building` are lists; `rooms` maps a word in a name to what the room is called; `making` maps the first word of a model's name, when it is what a script did, to what is said after the rest (`{"furnish": "furnishings"}`: `furnishKitchen` is "Kitchen furnishings") |
| `fields` | settings that only the project's scripts read, by the kind of record: `thing`, `person`, `lamp`, `glow`, `spot`, `text`, `sound`, `trigger`, `entrance`, `effect` |
| `outdoors` | how scenes with `"outdoors": true` look in the editor |

Names only make the editor guess. A node that says what it is with `"kind"` is never guessed: `door`, `window`,
`building` (a wall, a floor), `thing` (one thing, however wide) or `group` (only holds other things). A node with an `id`,
`moving` or `motion` is always one thing.

A setting has `field`, `label`, `kind` (`text`, `number`, `switch`, `condition`, `pose`, `rhythm`, `colour`, `effect`,
`talk`), `unset`: what is said while it is not written, and `note`: a sentence shown with it. A setting the engine has
already is shown the project's way.

`outdoors` has up to three looks, `day`, `night` (else as the day) and `blackSky`, a night with nothing but stars (else as
the night): `tint` multiplies the light from everywhere, `fogColor`, `sky` and `glow` are colours, `fog` is `{from, to}` in
metres, `stars` is from 0 to 1. Beside them stand `moon` (the direction towards it), `clouds` and `snow` from 0 to 1. The
bars of **Section and time** go between the looks.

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
