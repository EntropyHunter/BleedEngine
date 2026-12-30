# BleedEngine

**A small 3D game engine for the browser, with a real editor inside.** Open one page and you have the scene, the
scripts, the timeline and a Play button. No account, no server, nothing to install, and no network once it has loaded.

![The editor with a cellar scene](docs/pictures/editor.png)

BleedEngine is made for moody, low-resolution first-person games: brick, lamplight and long shadows, in the spirit of the
first PlayStation. The engine and the editor are both written in [Blood](https://github.com/anomalyco/blood) and
compiled to WebAssembly. The engine is 3 MB, the editor 7 MB, and neither uses a JavaScript framework or any npm package.

| | |
|---|---|
| ![The example running inside the editor](docs/pictures/play.png) | ![A script as a board of nodes](docs/pictures/nodes.png) |
| Play inside the editor. This example is five short scripts and one scene file | Every function is also a board of nodes |

## Why you might like it

- **The editor is part of the page.** It ships beside your game. Open `editor.html`, move a lamp, press **F5** and walk
  up to it.
- **Scenes are text.** Walls, lamps, people and movements are readable JSON, so a change of a scene is a readable diff.
- **Nodes and code are the same thing.** A board of nodes is saved as an ordinary `.bleed` script. Edit either one, and
  the other follows.
- **Scripts stay short.** Light, shadows, walking, ropes, snow and sound are counted by the engine. A script says *what*:

  ```js
  // the lamp over the far table goes out when someone comes near
  let shy = stage.lamp("shy")
  shy.power = () => Math.smoothStep(1.6, 3.4, distanceTo(shy))
  ```

- **It works offline.** After the first load the game and the editor run without a network.
- **It is generic.** The engine has building blocks and no game in it: no fixed hero, no fixed inventory, no quests.

## What is in the box

**Picture.** Light baked into the geometry with soft shadows and dark corners; lamps that flicker by rhythms written as
data; moving shadows from every lamp in reach; a torch; fog, glows and light shafts; a low-resolution picture
stretched pixel by pixel; particles and wavering air counted on the graphics card.

**World.** Boxes, tubes, lathes and models built from data; walking, stairs and obstacles; bodies with weight, ice and
friction; ropes, hinges and sledges; wind, falling and lying snow with footprints in it; flocks of birds.

**People.** Jointed figures that walk, sit, hold things, turn their heads and move their mouths, with poses you can edit.

**Time and sound.** Keyframes for cameras, people, lamps and any property; cutscenes with sound, voice and music on the
same timeline; hearing that knows about walls and distance.

**Editor.**
- a 3D view with move, rotate and scale handles, areas you can split and join, and workspaces
- outliner, properties, undo history and search across the whole project
- scripts as nodes, with breakpoints, glowing wires and values on the pins while the game runs
- talks as boards, a timeline with curves, a sound editor with filters, a texture painter
- a list of problems that takes you to each one
- Play from the entrance or from the camera, with pause, single steps, slow motion, a free camera and a profiler

**Files.** Textures, sounds, scripts and data travel in `.pak` containers of at most 16 MB, so a game with thousands of
recordings is a handful of files.

## Try it

You need [node](https://nodejs.org) and any web server. The engine is already built.

```sh
git clone https://github.com/EntropyHunter/BleedEngine.git
cd BleedEngine
sh tools/pack-game.sh examples/cellar
python3 -m http.server 8000 --directory examples/cellar/dist
```

- <http://localhost:8000> is the game. Walk with W A S D, look with the mouse, F is the torch.
- <http://localhost:8000/editor.html> is the editor with the same cellar in it.

Browsers need WebGL 2. The editor is made for a desktop screen, a mouse and a keyboard.

## Make your own game

Copy `examples/cellar` anywhere and change it. A game is a folder with a page, scripts, data, textures and sounds; one
command packs it into static files that you can put on any host, GitHub Pages included.

| Read | To learn |
|---|---|
| [A game folder and how to pack it](docs/PROJECT.md) | what goes where, `scripts.json`, packing |
| [The editor](docs/EDITOR.md) | the window, tools, shortcuts, bringing changes back |
| [The script language](docs/LANGUAGE.md) | Bleed scripts and the engine's building blocks |
| [Scenes and other data](docs/SCENES.md) | the scene file, models, sequences, weather |
| [Architecture](docs/ARCHITECTURE.md) | how the engine works inside |
| [Play mode](docs/PLAY.md) | how the editor talks to a running game |

`library/` holds things to copy: walking somewhere, lights on a time switch, ready lamp rhythms, an old television.

## Build the engine

Only if you change the engine itself. You need [Blood](https://github.com/anomalyco/blood) 0.0.28 and node.

```sh
./build.sh          # engine/ → web/bleed-engine.wasm, about a minute
./build-editor.sh   # desk/   → web/editor.wasm
./test.sh           # tests of the engine, the language and the data files
```

## Where it stands

BleedEngine grew out of one long game and was then taken out of it, so it is proven in that kind of game and young in every
other. Before you build on it, know that:

- it draws on one thread, and people, bodies and ropes are simple by design;
- the format of data and the names of script functions may still change between versions;
- there is no import of glTF or other 3D formats; solids are built from data or in the editor;
- there are no terrain, material or particle editors, and no shared editing by many people at once;
- it is tested in Chromium most of all.

Reports and pull requests are welcome.

## Licence

[MIT](LICENSE). Fonts and the web host of the editor window come from others, see [THIRD_PARTY.md](THIRD_PARTY.md).
