<img src="docs/icon.svg" alt="" width="96" align="right">

# BleedEngine

**A small 3D game engine for the browser, with a real editor inside.** Open one page and you have the scene, the
scripts, the timeline and a Play button. No account, no server, nothing to install, and no network once it has loaded.

**[▶ Open the editor](https://entropyhunter.github.io/BleedEngine/editor.html)** · [play the example](https://entropyhunter.github.io/BleedEngine/) · [see a whole game made with it](https://entropyhunter.github.io/an-unexpected-guest/)

![The editor with a cellar scene](docs/pictures/editor.png)

BleedEngine is made for moody, low-resolution first-person games: brick, lamplight and long shadows, in the spirit of the
first PlayStation. The engine and the editor are both written in [Blood](https://github.com/anomalyco/blood) and
compiled to WebAssembly. The engine is 3.4 MB, the editor 9 MB, and neither uses a JavaScript framework or any npm package.

| | |
|---|---|
| ![The example running inside the editor](docs/pictures/play.png) | ![A script as a list of steps](docs/pictures/steps.png) |
| Play inside the editor. This example is five short scripts and one scene file | A script reads as a list of steps, in sentences |
| ![A wheel of tools around a crate](docs/pictures/wheel.png) | ![The same script as a board of nodes](docs/pictures/nodes.png) |
| Right click: the five things you do most with what is under the mouse | The same script as a board of nodes |
| ![Fire in the editor of particles](docs/pictures/particles.png) | ![A drawer of things to add under the view](docs/pictures/drawer.png) |
| Particles change while you drag their numbers | A drawer of things to add: your own, ready basics, or glTF and OBJ files |

## Why you might like it

- **The editor is part of the page.** It ships beside your game. Open `editor.html`, move a lamp, press **F5** and walk
  up to it.
- **Scenes are text.** Walls, lamps, people and movements are readable JSON, so a change of a scene is a readable diff.
- **A script has three looks.** Steps, a board of nodes and coloured text show one and the same `.bleed` file. Change it
  in any of them and the others follow.
- **It tells you what happens.** Click a thing and the panel says what the player sees, hears and starts there, with the
  line of the script behind it.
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
stretched pixel by pixel; wavering air. Particles live on the graphics card and take any model as their shape: smoke and
sparks, but also leaves, debris or a flock of birds. The picture is clean by default; an old television is a shader in
`library/` that you may add.

**World.** Boxes, tubes, lathes and models built from data; walking, stairs and obstacles; bodies with weight, ice and
friction; ropes, hinges and sledges; wind, falling and lying snow with footprints in it.

**People.** Jointed figures that walk, sit, hold things, turn their heads and move their mouths, with poses you can edit.

**Time and sound.** Keyframes for cameras, people, lamps and any property; cutscenes with sound, voice and music on the
same timeline; hearing that knows about walls and distance.

**Editor.**
- a 3D view where a click picks the whole thing and a drag moves it along the floor, with snapping and distances to its
  neighbours
- a wheel of tools under the right button, with a palette of everything else that you can search and pin
- the scene as a list of rooms with the things in them, and a panel that says what happens at each
- a drawer of things to add: furniture, people, lamps, action spots, sounds, effects. With one block from `library/` even
  a new person with a talk comes into the game without a script of its own
- tools that build rooms and cut doors and windows, also in walls that are already there
- scripts as steps, nodes or text, with suggestions while you type and names checked before you play
- a live view of a running script: values in the rows, glowing wires, stops, and a slider that goes back over the last steps
- textures you can drag onto anything, and see large with Space; a texture painter
- an editor of particles with a live preview and ready smoke, fire, sparks, dust, drops, debris, fireflies and birds
- import of glTF and OBJ models, pictures and sounds by dropping them on the window, and a set of basics to start from
- a screen for talks: who says what as a script or as joined blocks, recordings of lines, and trying a talk without the
  game; a timeline with curves and a sound editor with filters
- areas you can split and join, workspaces, undo history, search across the project and a list of problems that takes you
  to each one
- Play from the entrance or from the camera, with pause, single steps, slow motion, a free camera and a profiler

**Files.** Textures, sounds, scripts and data travel in `.pak` containers of at most 16 MB, so a game with thousands of
recordings is a handful of files.

## Try it

In the browser, with nothing to install: [the editor](https://entropyhunter.github.io/BleedEngine/editor.html) with a small
example, or [the example alone](https://entropyhunter.github.io/BleedEngine/). Your changes stay in your browser.

On your own computer you need [node](https://nodejs.org) and any web server. The engine is already built: clone the
repository, or take a zip from [Releases](https://github.com/EntropyHunter/BleedEngine/releases). The zip with the
example is packed, so unzip it and serve the folder.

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

`library/` holds things to copy: basic models, textures and sounds, ready particles and lamp rhythms, walking somewhere,
lights on a time switch, an old television.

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
- imported models come as still shapes with colour pictures: no skins, animations or other material maps;
- there are no terrain or material editors, and no shared editing by many people at once;
- it is tested in Chromium most of all.

Reports and pull requests are welcome.

## Licence

[MIT](LICENSE). Fonts and the web host of the editor window come from others, see [THIRD_PARTY.md](THIRD_PARTY.md).
