# The scene file

A game's world is data. Scripts hold behaviour; geometry, lamps, obstacles, places and timing are kept in JSON files
under the game's `data/` folder, where the editor can change them. This document describes those files. The script
language is described in [LANGUAGE.md](LANGUAGE.md), the engine in [ARCHITECTURE.md](ARCHITECTURE.md).

| File | What it holds |
|---|---|
| `data/scenes/<name>.json` | one scene |
| `data/models/<name>.json` | a model: a pattern that scenes use any number of times |
| `data/lampRhythms.json` | how lamps flicker |
| `data/sequences/<name>.json` | a sequence on the timeline |
| `data/cues/<name>.json` | a sound cue |
| `data/effects.json`, `data/weather.json` | particle effects, layers of air and weather |
| `data/tracks.json` | [prints and furrows](#tracks-datatracksjson) that walkers leave |
| `data/people.json` | what holds for everybody: `inverseKinematics` (see [Sequences](#sequences-and-cues)) |
| `data/soundEdits.json` | [changed sounds](ARCHITECTURE.md#changed-sounds) |

The examples below come from `examples/cellar/data/scenes/cellar.json`.

## Who reads what

A scene file is read in two places.

- The **engine** builds `actors`, takes `lights`, and bakes light. It also has parts that act on motions, lamp
  rhythms, lamp changes, triggers, conditions, particle sources and sounds once a script hands them over.
- The **game's scripts** get the rest of the file from `Geo.load` and decide what it means: the atmosphere at run
  time, halos, entrances, people, places and so on.

Where a section below says that a field is a convention of the scripts, the engine does not require it; the editor
knows the usual names and shows them.

```bleed
SceneFiles[name] = Geo.load("scenes/${name}", bytes)   // what is left without the solids and lamps
let mesh = new Mesh()                                  // the script's own builder object
let made = Geo.scene(mesh, name)                       // { lights, moving, problems }
Geo.model(mesh, "glow")                                // one model, where the mesh is now
```

`Geo.load` takes `"scenes/…"` or `"models/…"`, as text or as the bytes of the file. `Geo.scene` builds the nodes
into the mesh, with their obstacles, floors and light blockers. A node with a mistake is left out and reported in
`problems` with its path, such as `actors/3/parts/0`.

## Top level of a scene

```json
{
  "atmosphere": {"fog": {"from": 5, "to": 26}, "fogColor": [0.018, 0.018, 0.024],
                 "surroundingLight": {"fromTop": [0.2, 0.21, 0.27], "fromBottom": [0.12, 0.11, 0.12]},
                 "tint": [1.1, 1.03, 0.95]},
  "light": {"ambient": 0.5},
  "entrances": {"stairs": {"x": 4.75, "y": 0, "z": 6.35, "rotation": -14}},
  "lights": [ … ],
  "halos": [ … ],
  "actors": [ … ]
}
```

Lengths are in metres, `y` points up, angles in files are in degrees, colours are `[r, g, b]` with 1 as full.

`"outdoors": true` puts the scene under the open sky: its light is counted in larger cubes and up to where the world of
the scene ends, the walls of rooms muffle nothing, and the editor shows areas where it shows rooms of a building.
`heightCounts` (usually 1) is how many metres a metre up or down counts for in hearing; 2 suits a tall stairwell.

`detail` (at the top or on a node) is the longest side of the pieces that faces are cut into, which sets how finely
light is baked; `detailFactor` multiplies it.

## Nodes (`actors`)

`actors` is a tree. A node may have a `name`, a place (`at`), angles (`turn`, `pitch`, `roll`), a `scale`, children
(`parts`), a model (`model`) and shapes.

```json
{"name": "stack", "parts": [
  {"name": "lower", "model": "crate", "at": [8.3, 0, 5.9], "turn": 8},
  {"name": "next",  "model": "crate", "at": [7.45, 0, 6.1], "turn": -14}]}
```

`turn` is around the upright axis, `pitch` around the axis to the side, `roll` around the axis to the front. Roll is
applied first and turn last, so a thing that is tilted and then turned keeps its tilt. A missing angle is 0. Solids,
their light and their shadows are tilted exactly. Obstacles and light blockers stay boxes aligned with the world
axes: a tilted obstacle takes the whole box around it. A tilted floor becomes a slope; one steeper than about 60°
cannot be stood on.

### Shapes

| Field | Contents |
|---|---|
| `box` | `from`, `to`, `texture` (a name, or `{"all": "planks", "py": "paper"}` by side: `px nx py ny pz nz`) |
| `quad` | `corners` (four points), `texture` |
| `lathe` | `rings` (`y`, `r` or `rx` and `rz`, `v`, `dx`, `dz`), `sides` (8), `texture` |
| `tube` | `from`, `to`, `r` (0.05), `sides` (4), `texture` |
| `cross` | `at`, `width`, `height`, `sides` (2), `turn`, `texture`: crossed flat faces, for bushes |
| `mesh` | `points`, `uv`, `groups`: any triangles, see [meshes](#meshes) |
| `solid` | `from`, `to`: an obstacle |
| `limit` | `from`, `to`: the edge of the world |
| `cover` | `from`, `to`: a light blocker |
| `floor` | `x0`, `z0`, `x1`, `z1`, `y`, `y2`, `axis` (`"x"` or `"z"`), `ground` (what it is made of), `steps` (a slope that stands for stairs: how many, so that people put their feet on them), `sunk` (the slope goes through the upper edges of the steps, not the lower) |

```json
{"name": "wallNorth", "box": {"from": [-0.3, 0, -0.3], "to": [9.3, 2.7, 0], "texture": "brick",
                              "solid": 1, "cover": 1, "tile": 2, "piece": 0.5}}
{"name": "walkable", "floor": {"x0": 0, "z0": 0, "x1": 9, "z1": 7, "y": 0, "ground": "concrete"}}
```

### Meshes

A `mesh` is a list of triangles. Imported 3D files become meshes.

```json
{"name": "body", "mesh": {"points": [0, 0, 0,  1, 0, 0,  0, 1, 0],
                          "uv": [0, 1,  1, 1,  0, 0],
                          "groups": [{"texture": "planks", "tint": [1, 1, 1], "triangles": [0, 1, 2]}]}}
```

`points` holds three numbers for each point. `uv` holds two for each point: the place in the picture, with `v` 0 at the
top. Each group has one texture and three point numbers for each triangle. A triangle shows its front to the side from
which its corners run anticlockwise. A group may also have the [settings of surfaces](#settings-of-surfaces), which
override those of the mesh. `flip`, `tile`, `repeat` and `uv` as a setting have no use here. `solid` and `cover` make
the box around the whole mesh an obstacle or a light blocker.

### Settings of surfaces

| Setting | Meaning |
|---|---|
| `tint` | colour the texture is multiplied by |
| `glow` | the surface shines by itself |
| `glass` | see-through |
| `tile` | metres one repetition of the texture covers |
| `repeat`, `uv` | how the texture is laid, `[u, v]` or `[u0, v0, u1, v1]` |
| `piece` | longest side of a piece for this shape, instead of `detail` |
| `flip` | turns the face the other way |

A box also has `skip` (sides left out, such as `"ny"`), `whole` (the whole texture on each side, or on the sides
named), `solid` (also an obstacle), `cover` (also a light blocker) and `faces`, which gives single sides their own
settings and a `shift` of the texture: `"faces": {"px": {"shift": [0.25, 0]}}`. A lathe also has `cap` (`true` or a
texture name), `bulge`, `repeatU`, `repeatV` and `turn`. With `smooth` light falls on it as on
a heap, by the slope of its rings; without the word only a lathe with a texture named `snow…` is lit so.

### Other settings of a node

| Setting | Meaning |
|---|---|
| `kind` | what the editor takes the node for instead of guessing by its name, see [PROJECT.md](PROJECT.md#what-the-editor-should-know-dataeditorjson) |
| `hangs` | the node hangs on purpose: the editor does not list it as a thing in mid-air |
| `moving` | the node gets a mesh of its own, see [moving things](#moving-things); it needs an `id` |
| `after` | the node belongs to a layer built later: `Geo.scene(mesh, name, "scripts")` builds the nodes with `"after": "scripts"`, for example things that lie on what a script has put up |
| `item` | `{"list", "form", "value"}`: puts the node on a list of the mesh that scripts ask about. `"form": "place"` gives `[x, y, z, turn]`, `"ground"` gives `[x, z]`, otherwise `value` is given |
| `loose` | the node only places its parts; they stay separate things for the shadows of lamps |

## Models

A model file is an object with `parts` (or `actors`), a single node, or a list of nodes. Models may use other models.

```json
{"parts": [
  {"name": "body", "box": {"from": [-0.4, 0.02, -0.3], "to": [0.4, 0.6, 0.3], "texture": "planks",
                           "tile": 0.8, "cover": 1, "solid": 1}}]}
```

A scene places an instance with `model` and `at`. An instance that differs in a few values keeps only the
differences, by path; a part is named by its `name`, or by its number, and `null` takes it away:

```json
{"model": "door", "at": [1, 0, 2], "changes": {"parts/handle/turn": 40, "parts/3/box/tint": [1, 0, 0]}}
```

## Moving things

A node with `"moving": true` and an `id` is not baked into the scene. `Geo.scene` returns it in `moving`, around its
own middle, with its place, and the script keeps it as an object that scripts, sequences or `motion` can move. Its
obstacles, floors and light blockers stay in the scene where the file puts them. The settings handed on with it are
`motion`, `when`, `highlight`, `large` (drawn from far away too), `glowing`, `add` (its colour is added to the picture, as
that of a flame), `transparency`, `shadowless`, and the sizes `scaling`, `sx` and `sy`, which `motion` and scripts can change.

A thing with `transparency` or `"seeThrough": true` is drawn after the solid ones. One with `"unseen": true` is not seen in
the game at all, but hides the see-through things behind it: laid on a wall between windows it keeps a silhouette that walks
behind the panes from coming out onto the wall. Whatever else a game keeps on its things
goes under `fields` and is handed on as it is: `"fields": {"castsShadow": 1, "shadowHeight": 0.08}`.

### `movements`

A scene can say itself which sequence a thing makes and what starts it; the editor writes this where it asks "When
does it start?". The game runs it with `Movements.of` (`library/scripts/movements.bleed`), and loads the sequences
the list names.

```json
"movements": [{"thing": "lonelyCrate", "sequence": "cellar-crate-slides", "starts": "press", "label": "Push the crate", "back": true}]
```

| Field | Meaning |
|---|---|
| `thing` | the `id` of a node with `"moving": true` |
| `who` | instead of `thing`: the name of a person of the scene who does the movement (their `body` track). A `person` track with `at` takes them that way from where they stand; the sequence's sounds are heard from them and its lines said, when the game gives `Movements.of` the `sound` and `line` callbacks |
| `sequence` | the file `sequences/<sequence>.json`; every track whose `target` is a moving thing moves it, so a pair of doors is one movement with two tracks |
| `starts` | `press` (the player, at the thing), `near`, `always`, or `script` (waits for `moving.start(…)`) |
| `label` | with `press`: what is offered at the thing |
| `closeLabel` | with `press` and `back`: what is offered while it is open |
| `at` | with `press`: `[x, y, z]`, where it is offered (else at the thing) |
| `within` | with `near`: how near, in metres (1.5); with `press`: from how far |
| `back` | the next press plays it backwards, also from halfway; with `near`, it goes back when the player leaves |
| `remembers` | the name of a flag that holds whether it is open. It is there at once after a saved game is loaded, and follows the flag when something else sets it |
| `openSound`, `closeSound` | sound cues (`cues/<name>.json`) played when it sets off to the end and back; a sound track of the sequence is heard only on the way forward |

An animation made to be used in many places (`"mine": true` in its file) names its rows `self`, for whatever the
entry's `thing` is, or after the things it was made with. An entry may add:

| Field | Meaning |
|---|---|
| `who` | instead of `thing`: a person of `persons` does the movement. The game gives `Movements.of` a `person` callback |
| `asks` | `{"row": "thing"}`: which thing plays a row of the sequence; `""` leaves the row out. A thing that is not the one the row was made with takes the way from where it stands, turned as it is turned |
| `dials` | `{"name": value}`: this place's values of the dials the sequence lets be set (docs/SCENES.md, "Sequences and cues") |
| `once` | `true`: it starts by itself or by a press only the first time, kept in the `flags` record |
| `held` | `"keep"` leaves a person's hands as they are; otherwise what the `holds` callback gives is not seen while the movement lasts |

A person's record may say what they hold in words (`"holds": "a bag in each hand"`); the editor then asks what to do
with it meanwhile.

The pieces of a movement that stands for one thing, like the two doors of a cupboard, carry the same `"together"` key,
so that the editor lists and turns them as one.

A script is told when a movement sets off (`turned` of `Movements.of`), for example to say a line when a door opens.

The thing keeps its place in the scene and moves from there as the keys do from their first one.

A sequence made from a ready movement also has `made` (its kind, dials and thing), which only the editor reads: the
keys are what plays. With `made.twins` (`who`, `start`, `box`, `mirrored`), others do the same as the first, each from
its own place and, when mirrored, hinged on the other side; a dial changes them all.

### `motion`

`motion` is a list of movements that the engine computes for any thing that has it. All of them are added to where
the thing stands.

```json
{"name": "swingingLamp", "id": "swingingLamp", "moving": true, "at": [3.1, 2.7, 3.15], "parts": [ … ],
 "motion": [{"kind": "sway", "field": "turnZ", "by": 0.07, "speed": 1.1}]}
```

| `kind` | Movement |
|---|---|
| `sway` | there and back |
| `nod` | like `sway`, but only to one side of the middle |
| `twitch` | a quick shiver from time to time (`calmSpeed`, `above`) |
| `spin` | round and round |
| `repeat` | from the start to the end, then at once from the start again |
| `burst` | a shiver that lasts `lasts` seconds (0.7) of every `every` seconds (6) |

`field` is one of `x`, `y`, `z`, `turnX`, `turnY`, `turnZ`, `size`, `width`, `height`, `transparency`. `by` is how
far (metres, radians or parts of the size), `speed` is in radians a second (for `repeat`, times a second), `phase`
tells apart things that move the same way. `strength` names a field of the thing (a number or a function) that says
how strong the movement is now; a spin switched off this way stays where it stopped.

A thing may also shine: `glowing` is a colour, a function, or `{"base", "tint", "power"}` with `follows` (shines
with a lamp) or `rhythm` (flickers like one).

## Lamps (`lights`)

```json
{"id": 2, "name": "candle", "at": [3.55, 1.12, 3.0], "tint": [1, 0.6, 0.25], "range": 2.6, "lux": 28,
 "rhythm": "flame", "number": 1, "by": 0.3}
```

| Field | Meaning |
|---|---|
| `at`, `tint`, `range` | place, colour, reach in metres (white and 5 when missing) |
| `lux` | brightness in lux a metre away from the lamp, 40 when missing; see [Brightness](#brightness) |
| `shadows`, `bounce` | on unless set to 0: light blockers shade it; the floor throws some of it back |
| `soft` | softer baked light |
| `electric` | its light goes with the scene's power |
| `name` | what scripts, halos and other lamps call it |
| `rhythm` | how it flickers, a name from [`lampRhythms.json`](#lamp-rhythms) or `"script"` |
| `number` | tells apart lamps with one rhythm, so that they do not flicker together |
| `by` | how strongly the rhythm makes it waver |
| `blinksWith` | the name of a lamp it flickers together with |
| `crackles` | there is a crackle when it dims: `true`, or the place it comes from |
| `bare` | only light; the bulb glass and halos nearby are left alone |

A lamp with `"rhythm": "script"` needs a name. A script then sets its `power`, the share of its `lux` it
shines with, as a number or as a function of the moment that returns 0 to 1:

```bleed
let shy = stage.lamp("shy")        // a method of the game's own scene class
shy.power = () => Math.smoothStep(1.6, 3.4, distanceTo(shy))
```

`Lamps.ownRhythms(scene)` sets up the lamps that have `rhythm` or `blinksWith`. `Lamps.settle(scene, mesh, changes)`,
after the scene is built, makes their bulb glass and the halos near them flicker with them and applies the lamp
changes. `World.blinkLamps` computes the brightness every frame.

### Brightness

`lux` is how brightly the lamp lights a surface one metre away from it, before `range` lets the light fade to nothing.
A lamp can be measured or looked up, so a scene can be lit with the lamps of a real room:

| `lux` | Like |
|---|---|
| 1 | a candle |
| 9 | a 15 W bulb |
| 33 | a 40 W bulb |
| 56 | a 60 W bulb |
| 107 | a 100 W bulb |
| 172 | a 150 W bulb |

The picture has no eye that gets used to the dark, so small lights look right a good deal brighter than life: the
candle above has 28. A lamp of 40 lux gives the light of its `tint` as it is; the engine reckons with lux divided by
40 (`USUAL_LUX`). Lamps that scripts make carry `lux` too. How a lamp flickers, and the `power` a script or a sequence
gives it, are shares of this brightness.

### Lamp changes (`lampChanges`)

A change alters the lamps that stand at given places, including those that a model or a script has put up.

```json
{"at": [3.1, 1.88, 3.15], "radius": 0.7, "rhythm": "dying", "crackles": true}
```

`at` is a point, or a list of points that flicker together. `radius` is 0.7 when missing. What can change: `tint`,
`range`, `lux`, `rhythm` (with `number`, `by`, `crackles`, `name`), or `"out": 1`, a burnt-out bulb: its light and
halo are removed and its glass is dark (radius 0.5).

## Halos and shafts

Halos are the glows around bulbs and flames. The engine draws them (`Draw.glows`); reading them from the file is up
to the scripts. The cellar uses:

```json
{"at": [3.55, 1.06, 3.0], "size": 0.5, "tint": [0.6, 0.32, 0.1], "follows": "candle"}
```

`follows` makes the halo as bright as that lamp. `Draw.glows` also honours `fadesNear: [goneAt, fullAt]` (the halo
disappears as the player walks up to it), a condition and `motion` along `x`, `y` and `z`, for smoke or a firefly.

Shafts of light from windows (`shafts`) are likewise a convention of the scripts. The usual fields are `at`, `width`,
`height`, `direction`, `tint`, `floor` and `strength`; the editor lists them with the lamps.

## Atmosphere and light

`atmosphere` holds the look of the picture: `tint`, `fog` (`from`, `to`), `fogColor` and `surroundingLight`
(`fromTop`, `fromBottom`), the light that comes from no lamp.

`light` holds the settings of the bake: `ambient` (strength of the surrounding light), `core` (two numbers: how
strong a lamp is far off and how much stronger near it), `reach` (how far corners are looked for), `cube` (side of
the cubes that give shadows), `above`, `below`, `sun` (`direction`, `color`), and for scenes under the sky
`outdoors` and `limits` (six numbers bounding the cubes). `above` and `below` override `surroundingLight`.

The editor's view bakes from these settings. A game's script calls `Geo.fillVoxels` and `Geo.bake` with options of
its own, which it may or may not take from the file.

## Conditions (`when`)

A condition is data such as `{"stage": ">=2", "has": ["key"]}`. The game tells the engine once what each field asks
about, with `Conditions.describe`:

| Description | The field holds when |
|---|---|
| `{compare: "name"}` | the fact `name` fits the value |
| `{ask: function}` | what the function gives fits the value |
| `{every: "name"}` | every name in the value is in the fact `name` |
| `{none: "name"}` | none of them is |
| `{each: "name"}` | for each key of the value, that entry of the fact fits |

`any`, `all`, `not`, `check` and `checkNot` are built in. A value fits a pattern when it is the same, or as the
pattern `">=3"`, `"<1"` or `"!=2"` says. `Conditions.holds(condition, facts, values)` answers; no condition always
holds.

A scene file writes `when`. The engine's loops over lamps, halos, things and particle sources ask a function named
`condition` on the object, so the scripts turn one into the other, for example
`condition: () => Conditions.holds(when, facts, checks)`.

## Triggers

`triggers` is a record by name of places that notice the player. A script passes the list to
`Zones.watch(triggers, around)` once a frame; `around` supplies `player`, `dt`, `locked`, `flags`, `find`, `ready`
and `fire`.

| Field | Meaning |
|---|---|
| `x`, `z` | middle |
| `radius` | a circle; without it `width`, `depth` and `rotation` give a turned box |
| `y`, `height` | heights of the feet it notices (height 2.2); without `y`, any height |
| `near` | the name of a thing the area moves with; `x`, `y`, `z` are then relative to it |
| `on` | `"enter"` (default), `"leave"` or `"inside"` |
| `every` | for `inside`: seconds between firings |
| `once` | a flag name; when that flag is set the trigger is finished |
| `evenLocked` | fires while the player is locked too |

What a trigger does (the editor knows `run`, `say`, `think`) is for the game's scripts.

## Entrances, people and places

These are conventions of the scripts that the editor understands. Each is a record by name.

- `entrances`: `x`, `y`, `z`, `rotation`, the direction the player looks in on arriving. A door elsewhere in the
  data that names a `scene` and an `entrance` is checked by the editor.
- `persons`: a place, `rotation` and `character`.
- `places` and `things`: spots where something can be done, and things that can be picked up.

A record of `persons` or `places` with `"appears": "by itself"` is brought in without a script of its own; it may name a
`talk` or a `script`. `library/scripts/placed.bleed` is the block that finds such records; a game calls it when it
builds a scene. Without the field a record is there when a script asks for it.

People and entrances always stand upright: they have only `rotation`.

## Sounds

`sounds` lists the sources of sound of a scene. A source has a `position` and a `range`; the editor shows both.
`Hearing.renew` and `Hearing.conduct` work on the list a script gives them: they set volume, muffling behind walls
and side for every source. A source may instead stand at the nearest of several points (`near`), differ by where
the listener is (`areas`), move along with the listener (`follow`), or have a condition. `falloff` says how quickly it
grows quiet with the distance (usually 1.7).

Sources that would drown each other take turns. The script's `turns` is a list of groups, each `{ name, pause: [from, to] }`
in seconds, and a source names its `group`: in a group one source speaks at a time, the louder and the longer waiting
first. A group may be `quiet` for a while, have longer pauses (`pauseTimes`) and wait until another one has finished
(`after`). A source with `constant` goes on by itself. While the script's `ear` lies ahead of now, somebody listens closely
to the source in `listenedTo`: it speaks out of turn and louder, unless it has `noTurns`.

## Particle sources

Things that smoke or drip without end are sources of the scene, kept going by `Particles.run(sources)`:

```json
"sources": [{"effect": "steam", "x": 2.0, "y": 1.1, "z": 3.0}]
```

A source may have a condition and may give other numbers than its effect's description.

## Effects, air and weather

### Effects (`data/effects.json`)

A record of effects by name, read by `Particles.describe(effects, textures)` and released with
`Particles.release(name, x, y, z, changes)`. A range is a number or `[least, most]`.

| Field | Meaning |
|---|---|
| `picture` | texture of a piece |
| `shape` | a model whose walls are the shape of every piece; without `shape` and `block`, a piece is a glowing square that faces the viewer |
| `block` | sides of a solid block covered with `picture` |
| `count`, `every` | pieces at once; seconds between, for a source |
| `lasts` | seconds a piece lives |
| `spread` | size of the box pieces are born in |
| `size`, `grows` | size at birth and its change over the life |
| `motion`, `flies`, `rises` | common speed, sideways speed, upward speed |
| `gravity`, `wind`, `spins`, `rests` | fall, share of the wind, turning, seconds lying where it fell |
| `color`, `brightness`, `appears`, `fades` | look, and the parts of life in which it appears and fades |
| `far` | stands far away, moves with the viewer, no fog |
| `faces` | a solid piece keeps its front, the side of +z, ahead and leans into turns |
| `circles` | a piece goes round the place where it was born: `radius`, `speed` in metres a second, `stretch` of the circle along x and z, `bob` (how high, how many times a second), `comes` and `goes` (the parts of life at which it joins the circle and leaves it), `sinks` (how fast it comes down on its way in) |
| `flaps` | the sides of a solid piece, along x, beat like wings: `beats` a second, `by` how many radians, `glides` (the share of time without beating), `from` (how far from the middle the moving part starts), `joint` (how long its first part is; the rest beats a little later) |
| `like` | another effect of the file to start from |

There is no special kind of effect for birds: a flock is the model `library/models/bird.json` with `faces`, `flaps` and
`circles`. Leaves, bats, fish, butterflies or a swarm of bolts are the same few fields with another model. A shape may have
at most 2000 triangles; each piece has one light, that of the place where it was born.

The editor has [an editor of effects](EDITOR.md#particles) with a live preview. `library/data/effects.json` is a ready set.

### Layers of air (`data/weather.json`)

Flakes, drifting snow or haze around the eye come in sets of layers, read with `Air.describe(name, layers)`. A layer
has `kind` (`flakes`, `grains`, `whirl`, `slump`, `carpet`, `plumes`, `curtains`, `haze`), `amount` (the name of
the number that says how much there is), `count`, `power`, `from`, `box`, `size`, `near` and `streaks`. A script
calls `Air.paint` once a frame with the amounts and the wind.

### Weather that changes

A script keeps an object with the state of the weather and hands it to `Winter` once a frame. Its `situation` holds the
traits, numbers from 0 to 1 by names of the game's own; only `wind`, `gusts` and `large` (big flakes fall slower) mean
something to the engine. When the weather changes, and to what, is up to the script:

- `Winter.approach(weather, aim, dt)` moves every trait towards `aim`: `{ goal, second, progress, buildup, seconds, swells,
  strength, jump }`. `goal` holds the same traits as the `situation`, `second` with `progress` mixes another one in,
  `buildup` (`{trait: [times at first, times at last, seconds]}`) lets a trait grow over the `seconds` this has lasted, and
  `jump` puts everything there at once. `weather.PACE` says how many seconds each trait takes, `weather.WANDERING` how
  much it wanders by itself (`weather.phases` holds a random number for each), and `weather.requests`
  (`{trait: [value, until]}`) come before the goal.
- `Winter.wave(state, rules, dt)` is for storms that come and go: `rules` hold `lasts`, `breaks` and `strength`, each
  `[least, most]`; `state` keeps `time`, `isOngoing` and `strength`. `swells` in the aim names the traits a wave drives.
- `Winter.blow(weather, dt, tempo)` counts the gusts (`gust`), the wind (`windPower`, `windDirection`, around
  `mainDirection`) and how far the flakes have flown (`offset`, `snowSpeed`).
- `Winter.probeSpot(weather, scene, player, quiet, dt)` looks on the map of the scene (`weather.maps`, made with `Field`)
  where the player stands. `weather.cover` gets, from 0 to 1, `opening` (in the wind), `roof`, `street` (between things
  taller than `weather.TALL`, usually 9 m), `gap` (a passage through one) and `interior`.

### Tracks (`data/tracks.json`)

Whoever walks leaves prints, and what rolls or slides leaves furrows, on ground whose `surface` takes them.
`Winter.trackRules(data, textures, game)` reads the file, `Winter.walkTracks(scene, { player, still, running, onStep, people,
human })` lays what is due once a frame and `Winter.paintTracks` draws it.

```json
{
  "soft": ["sand"], "hard": ["trodden sand"],
  "prints": {
    "boot": {"texture": "tracks", "atlas": [0, 0.25, 0, 0.5], "halfWidth": 0.07, "halfLength": 0.16},
    "tread": {"texture": "tracks", "atlas": [0.5, 1, 0, 0.5], "halfWidth": 0.2}
  },
  "flocks": [{"name": "wheels", "parcels": 20}, {"name": "steps", "parcels": 30, "fadeAfter": 300, "fadeOver": 420}],
  "walkers": [
    {"who": "player", "every": 0.45, "running": 0.6, "jump": 1.6, "print": "boot", "flock": "steps"},
    {"who": "people", "every": 0.5, "jump": 2.2, "print": "boot", "flock": "steps", "unless": {"pose": "sits"}},
    {"who": "things", "has": "wheels", "every": 0.7, "jump": 3, "print": "tread", "flock": "wheels", "rows": [-1.1, 1.1]}
  ]
}
```

- `soft` (else `snow`) and `hard` (else `packed`) are kinds of ground that take prints; on the hard ones the second row of
  the picture is used.
- How deep snow, sand or mud lies is up to the scene: `scene.deepSnow` is `[x0, z0, columns, rows, side]`, a grid with
  `side` metres between its points (else 1.2), and `scene.snowDepths` holds a depth for each point, row after row. Feet,
  runners and prints sink into it.
- `prints` say what each print looks like. `aside` is how far from the middle the feet go and `turned` how far they turn
  out, `perPlace` how many fit in one place, `anyGround` lays it anywhere, `widens` makes it wider in deep snow.
- `flocks` are painted in the order given. `parcels` (of `parcel` prints) is the most there are of one flock; the oldest fade
  after `fadeAfter` seconds. `snowedOver` lets `Winter.ageTracks` hurry them.
- `walkers` say who leaves what; the first rule that fits counts. `who` is `player`, `people`, `animals` or `things`
  (the scene's `props`), `has` names a field that only some have, `under` takes people smaller than that. `every` is metres
  between prints, for people times their stature, and a farther move than `jump` is no walking. `unless` lists fields
  with the word (or `true` for anything) that stops it, `size` is a fixed size of the print, and `rows` makes furrows in place
  of steps: how far to each side of the middle they run.
- `watched` and `drawn` are how many metres from the player walkers leave tracks and tracks are drawn.

## Lamp rhythms

`data/lampRhythms.json` is a record of rhythms by name, read by `World.learnRhythms`.
`library/data/lampRhythms.json` is a ready set (`flame`, `contact`, `dying`, `television`, `tube` and others).

```json
"blink": {"label": "Steady blinking", "cycle": {"turns": 1.3}, "parts": [{"to": 0.5, "level": 1}, {"level": 0}]}
```

- `label` is the name and sentence shown in the editor (`"Loose bulb: shines, stutters…"`); `says`, when given,
  is the short line under the name on the editor's tile. `group` is a word or a list of words: the editor shows
  the rhythms of a group under a button with that word.
- `cycle`: `turns` a second (places run from 0 to 1) or `seconds` a round; `turnsByNumber`, `secondsByNumber`,
  `every` and `shiftByNumber` make lamps with different numbers differ.
- `parts`: the first whose end `to` has not been reached, and whose `when` holds, gives the brightness: `level`,
  plus `slope` from the start of the part, `bump` (an arc over the part), `random` (a new level each round) and
  `waves` (`{"by", "of": [[speed, perNumber, phase], …], "abs"}`, products of sines).
- `when` and `sputter` are `{"waves", "above"}`; a `sputter` replaces the brightness with its `level`, or adds
  `add`, while the product is above the threshold.
- `strength` is how much the rhythm counts when the lamp has no `by`: brightness is `1 − s + s · value`.
  `shiftSecondsByNumber` shifts the waves.

A field nobody reads is refused, so that a typing mistake does not go unnoticed. `library/` also has lights on a
time switch (`data/timedLights.json`, `scripts/timedLight.bleed`): a rhythm for starting and one for ending.

## Sequences and cues

A sequence (`data/sequences/<name>.json`) is a timeline: camera moves, things and people moving, lamps, fades,
sounds, lines and calls of script functions. A cue (`data/cues/<name>.json`) is made of sounds only, with room for
chance. Scripts load them (`Sequence.load`, `Sequence.loadCue`), play them (`Sequence.play`, `Sequence.cue`,
`Sequence.pose`) and call `Sequence.update()` every frame. What a track does to the game is up to the "stage", an
object the scripts give once with `Sequence.stage`.

```json
{"length": 3, "tracks": [
  {"kind": "actor", "target": "door", "channels": {"ry": [
    {"time": 0, "value": 0, "ease": "inOut"}, {"time": 2, "value": 90}]}},
  {"kind": "sound", "clips": [{"start": 0, "sound": "creak", "volume": 0.6}]},
  {"kind": "events", "events": [{"time": 2, "call": "doorOpened"}]}]}
```

The names of targets, channels, sounds and functions in this example are the game's.

| Level | Fields |
|---|---|
| sequence | `scene`, `length` (else to the last thing in it), `once`, `loop` (`[from, to]`), `repeat`, `markers` (`time`, `name`), `fade`, `givesWay`, `tracks` |
| track | `kind`, `name`, `target`, `mute`, `solo`, `lock`, `pick` (`"one"`: one clip or group plays; `"other"`: never the same twice running), `channels`, `clips`, `events` |
| key of a channel | `time`, `value` (number, list, word, `null`, or a place only the game knows), `ease` (`hold`, `line`, `smooth`, `in`, `out`, `inOut`, `curve`, `turn`), `handles`, `cut` |
| clip | `start`, `length` (the whole recording if missing), `sound` (a name or a list to pick from), `from`, `volume`, `speed`, `fadeIn`, `fadeOut`, `side`, `loop`, `volumeKeys`, `who`, `text`, `talk` |
| event | `time`, `call`, `arguments`, `wait` (time waits until the function is done), `seconds` |

Kinds of track: `camera`, `actor`, `person`, `body`, `held`, `touch`, `lamp`, `fade`, `property`, `sound`, `voice`, `music`,
`subtitle`, `events`.

`repeat` (`{"from": 1.0, "to": 1.8, "times": 3}`) makes a stretch play that many times before the sequence goes on;
calls and sounds inside it come every round, and the whole plays `(times - 1) * (to - from)` seconds longer than its
`length`. A key at `to` with the value of the one at `from` leads softly into the next round. `times: 0` goes round
until something stops it, like `loop`. The `picture`, `label`, `says` and `mine` of an animation made in the editor
are for the editor, as is `madeOn`: the look of the person a person's animation was made on.

`dials` lists what one place of use may set: `{"name", "label", "kind", "from", "to", "is"}`, where `kind` is `times`
(rounds of the `repeat`), `length` (all of it is stretched), `size` (how far hands, body or things go, within what a
body can do), `side` (mirrored) or `part` (one piece of an animation made of pieces, with `part` and `dial`).
`Sequence.load(name, data, {"name": value})` keeps the sequence as it plays with those values and gives back how long
it plays; without values, or with values equal to `is`, the file plays as it is.

A movement of a body (a `body` track) has channels for the arms, hands, legs, trunk, head and turn. `hips` moves the
hips of a standing person up or down, as a share of their height: a crouch, or a hop when the feet leave the ground.
With `"feet": "stay"` on the sequence, what goes from one key to the next is where the feet are, not the angles of the
legs: a foot that stands in two keys stays where it is all the way between them. `legsApart` turns each leg out to its
side, `[left, right]` in radians.

People who stand or walk near the viewer put each foot on the ground right under it: a step (a `floor` with `steps`), a
slope, a drift. The lower foot carries them and the other leg bends.

A `touch` track leads the hands of the one who moves to points of a thing and keeps them there, also while the thing
or the person moves: a handle, the edge of a table, a railing. `target` is a field of the person or a name the stage's
`thing(name, person)` knows, usually the id of a thing; without it the points are places of the scene. Its channels
`leftHand` and `rightHand` hold the point `[x, y, z]` in the frame of the thing; the key with `null` lets go. The arm
bends by itself. When it is too short, the trunk leans and turns and the knees bend, no more than needed, and the feet
stay where they are. It goes before the arm and hand channels of the `body` track.

```json
{"kind": "touch", "target": "door", "channels": {"rightHand": [
  {"time": 0.4, "value": [0.85, 1.05, 0.04]}, {"time": 1.6, "value": null}]}}
```

Limbs that bend by themselves (inverse kinematics), feet on the ground and hands that touch, can be turned off with
`"inverseKinematics": false`. Then the body does only what the pose and the keys say.

| Where | Whom it concerns |
|---|---|
| `data/people.json` | everybody in the game; a script passes the file to `Beings.rules(data)`, also while the game runs |
| a record of `persons` in a scene | that person; in scripts the field `inverseKinematics` of a person or of their options |
| a sequence | whoever plays that movement, while it lasts |

What a movement holds or leads by itself (`held`, `leftHand`, `rightHand` of a `body` track) is not touched by this.

A walk to a place is a `person` track with `at` and `turn`; the legs go by themselves while the place changes.

A key of the `head` channel may say whom the person looks at from that moment on: `"looks": "player"`, or the id of a
person or a thing of the scene (a key without it looks at nobody). The head turns there and back softly, no further
than a neck reaches. A person or a thing is found by the game: the kit it gives `Beings.update` has
`named(id)`.

A clip of a cue can also leave things to chance. `start`, `volume`, `speed`, `side`, `from` and `variant` may be
`[low, high]`; `after` and `then` count the start from the start or the end of the clip before; `repeat`, `every`,
`rest`, `over`, `chance`, `weight` and `group` control repetition and picking.

## Talks

Talks are lists of steps (lines, questions, conditions, sounds, camera) kept in data files, which the editor shows
as nodes. The steps the editor knows are listed in `engine/graph/story.blood`; playing them is the job of the game's
scripts.
