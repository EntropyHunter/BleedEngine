# Architecture

BleedEngine is a small 3D game engine with its own editor. The engine is written in the Blood language and compiled to
WebAssembly. Games are data files and short scripts in the Bleed language ([LANGUAGE.md](LANGUAGE.md)). Once a page
has loaded, everything runs in the browser: the game, the editor and the compiling of scripts.

- **The engine** does the heavy work: building geometry, light, drawing, movement, sound.
- **Data** (scenes, solids, lamps, obstacles, people, texts) is JSON, changed in the editor. See [SCENES.md](SCENES.md).
- **Scripts** (`.bleed`) say how things behave, where data cannot. They build no pictures and talk to no graphics card.
- **Textures and sounds** are delivered in `.pak` containers.
- **Nodes** are a second way of writing scripts, one board for each function. A board is saved as ordinary `.bleed`
  text, so a game never knows about nodes and changes read well in version control.

## Folders and layers

| Folder | Contents |
|---|---|
| `engine/` | the engine, in Blood |
| `desk/` | the editor's window, in Blood (package `ui`) |
| `web/` | the page: `host.js` (bridge to the machine), `gl.js`, `packs.js`, `sounds.js`, `game.js`, `play.js`, `offline.js`, the editor's page, and the built `bleed-engine.wasm` and `editor.wasm` |
| `tools/` | node tools for packing and checking |
| `library/` | script blocks and data that games can take, and the editor's basic models, textures and sounds |
| `examples/` | example games; `examples/cellar` is one small room |
| `docs/` | documentation |

Inside `engine/`:

| Folder | Contents |
|---|---|
| `vm/` | the script machine; `part_*.blood` are the entries from scripts into parts of the engine |
| `geo/` | solids, cubes, baked light |
| `world/`, `motion/`, `physics/`, `ride/`, `ways/` | lamps, triggers, walking, motions, ropes, bodies, routes, ways round obstacles |
| `people/` | bodies of people and animals |
| `particles/`, `weather/`, `field/` | small pieces, wind and tracks, grids seen from above |
| `shade/`, `draw/`, `gl/` | light of lamps, the picture, the way to the graphics card |
| `sound/`, `timeline/` | work on samples and hearing, sequences and cues |
| `data/`, `pack/`, `space/` | data files, containers, vectors and boxes |
| `importing/` | OBJ and glTF files read into model files |
| `rooms/` | passages of doors, the boxes of the rooms the editor builds, and holes cut through walls |
| `pie/` | the editor's wheel: its places, dials and the list under More, without drawing |
| `things/` | a scene read as things in rooms: names, what goes together (and moves with it), the rows of the list, what scripts say of a thing, what moves in a scene |
| `graph/`, `editor/`, `project/`, `picture/` | nodes, scene editing, the whole game as the editor knows it, the texture painter |
| `steps/` | a function as rows of steps, the outline and card of a script, and changes to its text that touch only what they must |
| `moves/` | what moves in a game: each sequence with a name, a sentence, who starts it and in which scene; `tools/moves.sh` tells it for a game |
| `suggest/`, `textedit/` | suggestions and colours for a script being typed; the text, cursor and selection of the text editor |

The layers, from the top:

1. scripts of the game (`.bleed`);
2. the script machine (`engine/vm/`), which gives scripts the parts of the engine and the objects of the browser;
3. parts of the engine: plain functions and structures that know nothing of the machine, with tests;
4. the page (`web/*.js`), which only does what a browser must do.

An entry from scripts (`engine/vm/part_geo.blood`, for example) unpacks the arguments and calls the engine.

A game is a folder of its own:

    page/          index.html and what it needs
    scripts.json   lists for the game's scripts and for the tools
    scripts/       .bleed
    data/          scenes, models and other JSON
    textures/      files, and/or
    sounds/        files, and/or
    packs/         the same already packed

`tools/pack-game.sh <game> [<out>]` writes a folder that can be served, by default `<game>/dist`.

## How a page starts

The page of a game loads `offline.js`, `gl.js`, `host.js`, `packs.js` and `game.js`, then calls
`Game.start('bleed-engine.wasm')`:

1. the engine is compiled and `packs.json` read;
2. a machine is made, with the functions for the graphics card;
3. the page gives scripts `openDrawing`, `runScripts`, `fetch`, `packIndex`, `loadPack`, `packBytes`,
   `loadTextures` and `bringTextures`;
4. the script `start.bleed` runs.

Everything else is the game's. In the cellar, `start.bleed` reads `scripts.json`, loads the models, scenes and lamp
rhythms, runs the other scripts in the listed order and calls `launch()`.

`Game.fetch` answers first from files the editor has handed over, then from the packs, then from the server. A data
file from the packs comes in its compact form, which the engine reads directly.

With `?play` in the address the page is the editor's play mode instead ([PLAY.md](PLAY.md)).

**Memory of the page.** Containers are not held in memory. `offline.js` writes each file into the browser's store as it
comes, and `packs.js` reads from there the pieces that are asked for and lets go of them after 15 s without use. A browser
that stores nothing (a private window) or has no room keeps the files itself; the game notices no difference.

**Without network.** `offline.js` fetches in the background every file listed in `offline.json` (made by
`tools/make-offline.js`); the page does not wait, and a corner shows how much is left. After a new version is put on
the server, the next visit fetches the changed scripts first and begins again, so that old scripts never meet a new
engine. The files also go into the browser's cache, and `offline-worker.js` serves them on a later visit without
network. Where the browser refuses, for example in a sandboxed frame, the page works without this.

## The .pak container

    8 bytes   "BLEEDPK1"
    u32 LE    length of the index in bytes
    index     JSON in UTF-8: [{ "name": "sounds/effects/door.mp3", "at": 0, "size": 15960, …extra data }, …]
    zeros     up to a multiple of 16
    data      the files one after another; "at" counts from the start of the data, every file starts at a multiple of 16

A container is at most 16 000 000 bytes. A file does not span containers. `packs.json` says what lies where and
repeats the indexes (without `at`), so that files can be asked about before any container is fetched:

    { "packs": [{ "file": "sounds-0.pak", "size": 15900000, "folders": ["sounds/effects/", …],
                  "entries": […], "sum": 123456789 }] }

`sum` changes whenever anything inside does. A folder stays in one container unless it does not fit; then several
list it. A container may be gzipped on the server (those of scripts and data are); the page unpacks it on arrival.

- `engine/pack/` reads, writes, splits and changes containers; `engine/exports_pack.blood` offers that to the page.
- `web/packs.js`: `Packs.open`, `info`, `list`, `load`, `bytes`, `raw`, `image`, `sound`; for the editor `put`,
  `remove`, `rename`, `save` (changes stay in IndexedDB).
- `x.info.json` beside a file `x` gives its extra data when packing.

**Data files** (`data/**/*.json`) are packed in a compact binary form, described at the top of
`engine/data/binary.blood`; the sources stay readable JSON. The engine reads both (`JSON.parse` and `Geo.load` take
the bytes). `Packs.bytes` gives text back, `Packs.raw` what is stored.

**Projects.** `Packs.exportProject` / `importProject` save and load a whole project as one file in the same format,
holding the containers and a `project.json` with check sums; the 16 MB limit does not apply to it.
`exportChanges` / `importChanges` carry only what differs from the published game, and `reset` goes back to it.

**A new version of a game does not lose an author's work.** With every change the page keeps the file it was made
from. When the published game changes, the changes are laid on the new version: a file only the author changed stays,
a file only the game changed comes new, and a file both changed stays the author's and is listed by
`Packs.conflicts()`; `conflictBytes` and `resolve(name, 'mine' | 'theirs')` read and settle it.

## Changed sounds

`data/soundEdits.json` keeps recipes: lists of steps done to a recording, which itself is never changed. It is a
list because names contain slashes.

```json
{"sounds": [
  {"sound": "sounds/effects/door.mp3", "frames": 51840, "steps": [{"do": "speed", "rate": 1.25}]},
  {"sound": "sounds/effects/door_far.wav", "title": "door_far", "source": "sounds/effects/door.mp3",
   "frames": 51840, "steps": [{"do": "lowpass", "hz": 650, "q": 0.8}]}
]}
```

- `sound` is a name in the packs. With `source` it is a variant, which has no file; `title` is its name for scripts
  and boards.
- `frames` is the number of samples, at 24 kHz, that the recording has before the steps.
- Steps (a step with `"off": true` is skipped; times are in seconds): `trim{from,to}`, `silence{before,after}`,
  `fade{in,out}`, `volume{db}`, `normalize{peak}`, `envelope{points:[[s, level]]}`, `speed{rate}`, `tempo{rate}`,
  `pitch{semitones}`, `reverse`, `lowpass|highpass|bandpass{hz,q}`, `eq{low,mid,high}`,
  `echo{time,feedback,mix}`, `reverb{size,damping,mix}`, `crush{bits,hz,drive}`,
  `compressor{threshold,ratio,attack,release,makeup}`, `loop{from,to,cross}`.

The engine does the samples (`engine/sound/`, `engine/exports_sound.blood`), in a worker when the browser allows.
`web/sounds.js` gives scripts the changed sound as a WAV. The game and the editor's preview use the same code. For
variants, and for files under `sounds/effects/` and `sounds/music/`, the index the scripts see also carries the new
length; other changed files keep their index entry. Without the file, `sounds.js` is not loaded at all.

## Rendering

Scripts do not know the graphics card. They tell the `Draw` part what to draw and how: `Draw.begin`, `draw`,
`things`, `glows`, `blend`, `ghost`, `end` and so on. `engine/draw/` sets up the programs, light, fog and shadows,
and reaches the browser only through `engine/gl/gl.blood` (the other side is `web/gl.js`, WebGL 2). The same code
draws the game and the editor's view. All graphics programs are in the engine, except the last one: the finished
picture goes to the screen as it is, unless the game gives a [lens](LANGUAGE.md#the-look-of-the-whole-picture).

The picture can be looked at in other ways (`engine/draw/look.blood`, `Draw.look`): wireframe, unlit, light only,
shadows only, directions of walls, distance, besides the usual one (and plain shapes for the editor). `Draw.marks`
draws outlines of obstacles, walls, floors, places and people over it.

## Baked light and shadows

The light of a scene is computed once, at every vertex (`engine/geo/bake.blood`): the surrounding light, a sun or
moon, the lamps and the light each throws back off the floor. Faces are cut into pieces so that there are enough
vertices. Two things cast baked shadows: light blockers (`cover`), and a grid of small cubes filled from the walls
of the mesh (0.11 m indoors, 0.22 m outdoors by default), which also darkens corners.

A vertex keeps two lights apart, the part that is always there and the part that goes with the power, so switching
it off costs nothing. A vertex lit by a flickering lamp also keeps which one and how strongly; each frame the card
gets the brightness of those lamps. Vertices are packed into 32 bytes.

Shadows of people and things in lamp light are drawn every frame (`Shade`, `engine/vm/shadow_*.blood`,
`engine/draw/shadows.blood`): every pair of a caster and a lamp has a tile on one large sheet, holding the thing as
the lamp sees it. Tiles of things that stand still are painted once.

## Particles and air on the graphics card

The graphics card computes where every particle is. The processor only says what, where and when; what it looks like
is data.

- **Released pieces** (`Particles`, `data/effects.json`): smoke, breath, sparks, crumbs of glass. A piece is written
  to the card once, at birth (from where, how fast, how long), and a program does the rest. A script calls
  `Particles.release("steam", x, y, z)`; what never stops is a source of the scene.
- **Solid pieces** have the shape of a block or of any model (`shape`): the model is on the card once and is drawn for all
  its pieces together. Circling, leaning into turns and beating sides are plain numbers of a piece, so a flock of birds needs
  no code of its own.
- **Pieces that fill the air around the eye** (`Air`): flakes, snow dragged along the ground, plumes off roofs,
  curtains, haze. A script says once a frame how much there is and which way it blows. A map of ground and roofs
  tells the program where nothing falls. Window panes (`Air.panes`) have their own flakes and rime.

A wavering of the world is also done on the card: `surroundings.wave` and `surroundings.squeeze` are plain numbers
(how many metres, how fast, from what distance, how far walls move). The same piece of program bends the scene, the
snow and the particles, so they stay together.

## Memory of a big scene

The memory of a WebAssembly program only grows, so what counts is the highest point, and the highest point is the making
of a scene. Structures that are small from the start keep it low:

- **Long lists of numbers** (`engine/data/packed.blood`, `engine/vm/packed_lists.blood`) are packed in pieces of 2000
  triangles that know nothing of each other. Two pieces are open at a time; the one used longest ago is packed again, if
  it changed. Everything that walks the vertices takes them a piece at a time.
- **The cubes of the baked light** (`engine/geo/voxels.blood`) are kept in blocks of 8 × 8 × 8, and a block exists only
  where something stands. What the bake remembers of neighbouring points lies in blocks that never move.
- **The editor** keeps the tree of the scene that is shown; every other scene is its packed text and a few notes
  (names, uses, problems), and is opened again when somebody goes there. Textures stay packed too, except those on the
  screen.

## Data layout and SIMD

The header of a script object takes exactly one processor cache line (64 bytes). The values of the fields of all
objects lie side by side in one array (`Vm.values`), in blocks aligned to cache lines. Boxes of lamps, walls and
standing things are compared four at a time (`engine/space/box_table.blood`), and matrices are multiplied two rows
at a time (`engine/people/matrix.blood`). SIMD helps where the same operations run over many numbers; running
scripts, where every step differs, has nothing to vectorise.

## What the engine counts in every frame

Scripts say what is in the game. The loops over all things, lamps, people and floors of a scene belong to the engine.

| Work | A script calls | Where |
|---|---|---|
| Light at a point | `Geo.lightAt` | `engine/vm/point_light.blood` |
| What is underfoot, what the player looks at | `Geo.floorUnder`, `Geo.lookedAt` | `engine/vm/around_player.blood` |
| Shadows | `Shade.gather`, `Shade.paint` | `engine/vm/shadow_casters.blood`, `engine/vm/shadow_draw.blood` |
| Drawing things and halos | `Draw.things`, `Draw.glows` | `engine/vm/scene_draw.blood` |
| Motions of things | `Draw.things`, `World.moveThing` | `engine/vm/moving_things.blood` |
| Flickering lamps | `World.blinkLamps` | `engine/vm/moving_things.blood` |
| Smoke, steam, sparks, crumbs | `Particles.step`, `Particles.paint` | `engine/vm/part_particles.blood` |
| Snow and haze around the eye | `Air.paint` | `engine/vm/part_air.blood` |
| Weather and tracks in snow | `Winter.blow`, `Winter.walkTracks` | `engine/vm/weather_air.blood`, `engine/vm/tracks.blood` |
| Things that travel in a loop | `Draw.travellers`, `Draw.sprite` | `engine/vm/streams.blood` |
| Movement and drawing of people and animals | `Beings.update`, `Beings.drawAll` | `engine/vm/part_beasts.blood`, `engine/vm/people_draw.blood` |
| Bodies that fall, slide and roll | `Bodies.step` | `engine/vm/part_bodies.blood` |
| The player's walk | `World.stride`, `World.walk` | `engine/vm/walking.blood` |
| Triggers | `Zones.watch` | `engine/vm/part_triggers.blood` |
| The way round obstacles | `Ways.ground`, `Ways.find` | `engine/vm/part_ways.blood`, `engine/ways/` |
| Sources of sound | `Hearing.renew`, `Hearing.conduct` | `engine/vm/hearing.blood` |
| Sequences and cues | `Sequence.update` | `engine/vm/part_sequence.blood` |

There are also building blocks for scenes and movement: `Field` (numbers on a grid seen from above, which it can
paint, blur, resample and find edges in), `Geo.sheet` (ground, snow or water over such a grid), `Geo.cut`,
`Geo.touching`, `Ride` (closed routes with rounded bends, the eyes of a rider), `Ways` (finding a way on foot), `Rope`, `Hinge` and `Samples`
(noise, room response and loudness of samples).

## How scripts and the engine talk

A part of the engine is an enum with a description above every function (`engine/vm/part.blood`):

    @derive(Copy, Eq, Part) pub enum GeoFun {
        /// box(mesh, x0, y0, z0, x1, y1, z1, names, options): A solid with flat walls between two corners.
        Box
    }

From that the compiler makes, through Blood's metaprogramming, the name in scripts (`Geo.box`) and a node with pins,
a title and a description. The parts are `Geo`, `People`, `Shade`, `Draw`, `Samples`, `Field`, `Conditions`,
`World`, `Hearing`, `Ride`, `Lamps`, `Beings`, `Winter`, `Particles`, `Air`, `Glides`, `Bodies`, `Rope`, `Hinge`,
`Sequence`, `Zones` and `Ways`.

Parts work directly on the script's own objects: a script keeps the state and calls a part once a frame.

A value in the machine is 64 bits: a number, or a tagged reference. Between the machine and the page values travel
as lists of such words; the format is at the top of `engine/vm/host.blood`, and `web/host.js` reads and writes it.
Scripts use the browser's objects through this bridge, and the browser can call script functions. A promise of the
browser can be awaited by a task.

## The editor's parts

The editor works on the same world with the same engine. Choosing, moving, undo, adding, saving a scene and baking
light again all happen in Blood.

- The 3D view asks the graphics card for a deep buffer (`engine/draw/depth.blood`), so that hidden points aren't worked
  out, and draws the nearest stretches of the scene first (`engine/draw/stretches.blood`). The game keeps the way that
  works on every card.
- The light of the scene in the editor is counted by a worker (`web/desk/light-worker.js`), in which the editor's own
  program runs a second time (`desk/bench.blood`). It gets a copy of the mesh and the lamps (`engine/geo/light_task.blood`)
  and sends the light back in parts, which go to the card a few blocks in a frame (`engine/editor/light_apart.blood`).
  Without a worker the editor counts light itself, a slice in a frame.
- `engine/editor/`: the open files, the scene being edited, choosing and placing, handles, snapping, relighting.
- Adding from the drawer: `engine/things/catalogue.blood` says which models are versions of one thing,
  `engine/things/offers.blood` the people of the project and the order of a search (`engine/things/talk_list.blood`
  and `desk/talk_pick.blood`: the list of talks to pick from), `engine/editor/gaps.blood` the
  free way around a box, and `engine/editor/adding.blood` keeps what follows the mouse (by its kind of `Ghost`: a model,
  a person, a lamp, a mark) and writes it into the scene. `desk/add_*.blood` draws the drawer, its panel and the labels
  in the view.
- `desk/`: the window and its panels (outliner, properties, timeline, sounds, painting, play), drawn with the `ui`
  package.
- `web/desk/`: the page only loads files, passes on the mouse and keys and keeps changes in the browser. `painted.js`
  leaves out painting a window that looks the same, and `pace.js` keeps the 3D view flowing on slow graphics cards.
- `engine/project/`: every script and data file and every name used in them: problems, search, renaming, history.
- Play mode: the game runs in a frame of the editor ([PLAY.md](PLAY.md)).

Using the editor is described in [EDITOR.md](EDITOR.md), the commands it sends to the engine in
[EDITOR_COMMANDS.md](EDITOR_COMMANDS.md).

### Nodes (`engine/graph/`)

    .bleed text ──Script.open──▶ functions ──graph_of──▶ board ──text_of──▶ .bleed text

- `script.blood` splits a file into pieces: every function, task and function passed as an argument has its own board.
- `build.blood` makes nodes and wires from a function, `write.blood` makes the text again. White wires are the
  order, the others are values. Saving an untouched function changes neither its meaning nor its comments.
- `look.blood` says how a node looks (title, pins, size), `layout.blood` places the nodes.
- `board.blood` is an open board: adding, connecting, typing, copying, undo. When something is wrong it names the
  node, and the script keeps its last good version. Places set by hand are kept in `graphs/<script>.json`.
- `catalog.blood` is the searchable list of new nodes: functions of the game's scripts, functions of the engine and
  nodes of the language.

## Building, tests and tools

`./build.sh` builds `web/bleed-engine.wasm` and `./build-editor.sh` builds `web/editor.wasm`. They need Blood 0.0.28
(<https://github.com/anomalyco/blood>) and node.

| Command | What it does |
|---|---|
| `./test.sh [parts]` | tests of the pure parts of the engine; without arguments also the two node tests below, on the built engine |
| `node tools/test-language.js` | what scripts may rely on, run in `bleed-engine.wasm` without a browser |
| `node tools/test-data-binary.js` | the compact form of data agrees with `JSON.parse` |
| `node tools/test-packs.js` | containers, projects and carrying changes to a new version |
| `tools/check-boards.sh <scripts>` | every function goes to a board and back without changing |
| `node tools/check-scripts.js <game>` | every script compiles; listed scripts, sequences and cues exist; angles are in degrees; each scene file holds what its build asks for |
| `tools/pack-game.sh <game> [<out>]` | checks the scripts, copies the engine, editor and page, packs the rest, writes the offline list |
| `tools/pack-game.sh <game> --unpack <folder> [--all]` | takes textures and sounds (with `--all` also scripts and data) out of the containers |
| `node tools/make-packs.js <folder> <out>` | packs any folder tree into containers |

`blood test` does not accept the linker settings of the page's build, so `test.sh` runs the tests on a copy of the
parts with a package file of its own.

## Conventions of the Blood code

Names and comments are in English. Functions are short, every public one has a description, and names are not
abbreviated. The engine's parts are pure functions and structures that know nothing of the script machine, with
tests; the entries from scripts are kept apart in `engine/vm/`. Calculations are done in `f64`; single precision is
used where numbers go to the graphics card or to the SIMD sieve.
