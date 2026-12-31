# Bleed: the script language (`.bleed` files)

Bleed is the script language of BleedEngine: a small language with plain English words, used to write what happens in a game. The engine runs the scripts
itself, so a change made in the editor works at once: no server, no build and nothing to install.

A game keeps its scripts in `scripts/` and its data (JSON) in `data/`. In the editor every function is a board of nodes,
and the script text is generated from it, so you don't have to write the text by hand. A small working game is in
`examples/cellar`; reusable script blocks are in `library/scripts/`.

## Contents

- [A first look](#a-first-look)
- [Syntax basics](#syntax-basics)
- [Values](#values)
- [Variables](#variables)
- [Functions](#functions)
- [Wrapping a method](#wrapping-a-method)
- [Control flow](#control-flow)
- [Operators](#operators)
- [Classes](#classes)
- [Built-ins](#built-ins)
- [The engine's building blocks](#the-engines-building-blocks)
  - [Physics](#physics)
  - [Movement over time](#movement-over-time)
  - [Things that move by themselves](#things-that-move-by-themselves)
  - [Things that ride along](#things-that-ride-along)
  - [Walking to a place](#walking-to-a-place)
  - [A light on a time switch](#a-light-on-a-time-switch)
  - [Easing towards a goal](#easing-towards-a-goal)
  - [Conditions written as data](#conditions-written-as-data)
  - [A picture that changes](#a-picture-that-changes)
  - [A flock of birds](#a-flock-of-birds)
  - [Camera shake](#camera-shake)
  - [What people do](#what-people-do)
  - [All engine objects](#all-engine-objects)

## A first look

```
const Door = {
    timesTried: 0,
    /// The player presses the handle.
    task open() {
        if not State.hasKey {
            subtitle("Locked.")
            return
        }
        self.timesTried += 1
        play("door", 0.8)
        wait 0.5
        wait for talk("behindTheDoor")
    },
}
```

`State`, `subtitle`, `play` and `talk` stand for things that the game's own scripts define. Keep names and comments in the
code, and keep text meant for the player in JSON files.

## Syntax basics

- Comments: `//` to the end of the line; `///` above a function is its description. There are no other comments.
- A statement ends at the end of the line or at `;`. It goes on when: you are inside `(` or `[`, or between the fields of
  an object; the line ended with an operator, a comma or an opening bracket; or the next line starts with `.` `?.` `and`
  `or` `??` `?` `:` `*` `/` `%` `==` `!=` `<` `>` `<=` `>=` `is` `=>` `else` `catch` `finally`, or with `+` or `-` followed
  by a space. `(` and `[` at the start of a line begin a new statement.
- Keywords: `let const function task generator class if else while repeat for in match try catch finally throw
  return break continue new self super true false null none and or not is wait yield delete`. `wrap` is a keyword only at
  the start of a statement, before a name. After a dot and as a field name each of these is an ordinary name
  (`list.match`, `{ task: 1 }`). A variable cannot have such a name.
- Names: letters (non-ASCII letters too), digits, `_` and `$` (not first).

## Values

| Written as | What it is |
| --- | --- |
| `1` `0.5` `1e-3` `0xff` `1_000` | number |
| `"text"` | string; `$name` or `${expression}` inserts a value, `$$` is a plain dollar; `\n \t \r \" \\ \0 \u{17c}`; may span several lines |
| `r"…"`, `r#"…"#` | raw string: no insertions and no `\` escapes (e.g. shader code) |
| `true` `false` | yes or no |
| `null` | empty on purpose; `none`: there is no such value or field |
| `[1, 2, ..other]` | list; `..` spreads another list |
| `{ x: 1, y, "key with a space": 2, [expression]: 3, ..other }` | object; a lone `y` means `y: y` |
| `{ function count(a) { … }, task go() { … }, generator g() { … }, prop diameter { return … }, prop diameter = v { … } }` | object with functions; `prop` is computed at every read, and `prop … = v` runs on assignment |
| `regex(r"\d+", "g")` | regular expression |

Fields of an object are separated by commas (one may follow the last). `prop` is a keyword only where a name comes right
after it. A statement cannot start with an object: a `{` at its start is a block.

## Variables

```
let a = 1                            // a `let` variable can be changed
const AT_MOST = 5                    // at the top level of a file: a name every script sees
let [x, y = 2, ..rest] = list        // takes a list apart
let { name, age: years = 10, ..others } = person
[a, b] = [b, a]
```

A variable lives to the end of its `{ }` block. A function created in a loop gets its own copy of the loop variable.

## Functions

```
function add(a, b = 1, ..rest) { return a + b }
task greeting() { wait 1; wait for playOut(conversation) }
generator steps() { yield 1; yield ..moreSteps() }
```

- A `task` is a function that can wait. Called plainly (`greeting()`), it runs alongside the rest of the game;
  `wait for greeting()` waits for it to end and gives its result.
- `wait 0.5` holds the task for half a second. It is the same as `wait for pause(0.5)`, where `pause` is a function the
  game provides (that way the game decides what a paused game does to waiting). `wait` followed by `for` always waits for
  the result of a task.
- `yield` gives the next value of a generator.
- Short functions: `x => x * 2`, `(a, b) => a + b`, `() => finish()`, `(a, { x, y }, [p, q], b = 1) => { … }`. They can
  wait too: `task x => …`, `task (a, b) => { … }`. They take `self` from their surroundings. Without braces they return
  the value of the expression; with braces they need `return`. To return an object: `x => ({ x })`.
- Unnamed functions with their own `self`: `function (a) { … }`, `task function (a) { … }`, `generator (a) { … }`.
- `f(..list)` spreads a list into arguments.

## Wrapping a method

```
/// Shadows are painted after the frame is begun.
wrap Picture.begin(camera) {
    let result = next(camera)
    Shadows.paint()
    return result
}
```

`wrap object.method(parameters) { … }` (or `wrap function(…)` for a function held in a variable) replaces the method with
this function. `next(…)` calls what the method was a moment ago (on the same object), so you can do something before,
after or instead, or change the arguments. When one method is wrapped several times, the last wrap is on top: the order of
the scripts in the game's script list (`codeList` in `examples/cellar/scripts.json`) counts. `wrap task …` wraps a method
that can wait. On a board a wrap is a separate function with a `wrap …` header.

## Control flow

```
if condition { … } else if other { … } else { … }
let v = condition ? 1 : 2
while condition { … }
repeat { … } while condition
for x in list { … }                          // list, string, Map, Set, generator
for [key, v] in Object.entries(o) { … }
for i in 0..n { … }                          // i = 0, 1, …, n-1; n is evaluated once, before the loop
for let i = 0, n = 5; i < n; i += 2 { … }    // full loop; each of the three parts may be empty
outer: for x in list { … break outer … continue outer }
match x { 1 => …, "a", "b" => { … }, else => … }   // compares with ==; after => a statement or a block
try { … } catch error { … } finally { … }    // the error name and the `finally` part may be left out
throw new Error("description")
return 5        break        continue
```

Conditions need no parentheses. Braces are required. In a condition (`if`, `while`, `for`, `match`) an object or a
function with braces must be in parentheses. In `match`, cases are separated by a line end, or by a comma after a block or
statement; several values of one case are separated by commas.

## Operators

From the loosest binding:

`=` `+=` `-=` `*=` `/=` `%=` `**=` `|=` `&=` `^=` `<<=` `>>=` `>>>=` · `? :` · `??` · `or` · `and` · `not` · `|` · `^` · `&` ·
`==` `!=` · `<` `>` `<=` `>=` `is` · `<<` `>>` `>>>` · `+` `-` · `*` `/` `%` · `**` (right to left) · prefixes `-` `+` `~`
`wait for` `yield` `delete` `new` · `.field` `[i]` `(…)` `?.field` `?.[i]` `?.(…)`.

- `not a == b` means `not (a == b)`. `yield` and `wait` (without `for`) take the whole expression to their right, like an
  assignment: `wait a + b`.
- `==` and `!=` compare strictly, with no type conversion.
- `a and b`, `a or b`, `a ?? b` give one of the values: `name or "nobody"`. `false`, `0`, `""`, `null`, `none` and NaN
  count as false.
- An assignment inside an expression goes in parentheses: `let gl = (self.gl = x)`. There are also `i++`, `++i`, `i--`,
  `--i`.
- Several expressions in a row, giving the last one: `(a = 1; b)`.
- `x is Person`: whether an object is of that class.
- `typeof(x)`: `"number"`, `"string"`, `"boolean"`, `"undefined"` (`none`), `"function"`, `"object"` (`null` too).
- `has(object, "name")`: whether an object or its class has such a field. `delete o.field`.

## Classes

```
class Cat extends Animal {
    function new(name) { super(name); self.name = name }
    function purr() { … }
    prop loud { return true }
    static function fromShelter() { … }      // called on the class: Cat.fromShelter()
}
let c = new Cat("Felix")
super.purr()                                 // in a method: the version of the parent class
```

`extends`, `static` and `prop` are keywords only inside a class, and `new` is the name of the constructor. `new` also
creates built-in things: `new Map()`, `new Float32Array(3)`, `new (window.A or window.B)()`.

## Built-ins

`Math Object Array String Number JSON Promise Map Set WeakMap Date performance Error Float32Array Float64Array Uint8Array
Uint8ClampedArray Int8Array Int16Array Uint16Array Int32Array Uint32Array ArrayBuffer isNaN isFinite parseInt parseFloat
setTimeout clearTimeout setInterval clearInterval requestAnimationFrame console`. Lists, strings and maps have the same
methods as in JavaScript (`push`, `map`, `filter`, `length`…). `Math` also has what JavaScript lacks:
`clamp(x, from, to)`, `lerp(from, to, share)`, `mix` (the same for three numbers), `smoothStep(from, to, x)`,
`shortWay(from, to)` (how far to turn the shorter way), `approach` (see below), `dot`, `cross` and `randomFrom(seed)`.

A name that no script defines is looked up in the browser (`document`, `localStorage`, `innerWidth`…). Script files see
each other's top-level names and run one after another.

Leave calculations over many numbers (grids, vertices, samples, matrices) to the engine: one call replaces a loop of
millions of steps. When many things share a condition, give them one shared arrow function (`condition: isNight`): the
engine then asks it once, not once for each thing.

## The engine's building blocks

The descriptions of all engine functions are in the editor, in the node catalogue, and in the source as `///` comments in
`engine/vm/part_*.blood`.

### Physics

Whatever falls, slides, rolls, bounces or is dragged on a string is a **body**. The script gives it a position, a velocity
(`vx`, `vy`, `vz`) and `matter` (the numbers of a material from `data/matter.json`), and calls one thing every frame:

```
let strength = Bodies.step(ball, scene, dt)
if strength > 0.5 { play("thud", 0.3) }
```

The engine finds the floor and the obstacles of the scene itself, and moves a fast body in small steps so that it doesn't
jump through anything. It returns how hard the body ran into something, or 0; the body gets `hit`, `struck` (what),
`landed` (how hard it fell), `force` and `taut` (of the cord). An optional fourth argument says what is different:
`ground(x, z)` instead of the floors, `slope`, `friction`, `boxes` instead of the obstacles, `rounds` (legs, posts),
`fence`, and for a string `cord` and `holder` (the hand that holds it), `load`. The script only decides what follows: which
sound, who says something, whether it is a goal. `Bodies.clear` takes a body out of what stands in its way without moving
it on.

A **rope** (`Rope.step`) is a chain of points with weight: a rope, a string, a leash. You hold one end (`from`) or two
(`to`), and the engine fills `rope.points` for `Draw.cord`. It can rest on the floor and snow (`ground`, `above`,
`clearance`), meet legs (`bodies`), feel the `wind` and carry a `weight` on its free end. A rope that doesn't move sleeps
and costs nothing, and an end moved far away lays it anew.

```
Rope.step(line, scene, dt, { from: handle, to: hook, length: 2.4, pieces: 14, ground: 0, above: 0.6, clearance: 0.01 })
Draw.cord(line.points, thread)
```

Here `thread` holds the options of `Draw.cord` (`mesh`, `radius`, `light`…). `rope.motion = none` lays the rope out anew:
a rope with `restless` then starts already swung out and sways fully. `rope.kick = [vx, vy, vz]` yanks it once, `restless`
makes the free end keep swinging for ever, and `turned` says that a swing turned back.

A **hinge** (`Hinge.step`) is a thing turning about one axis (`how.axis`): it has a `momentum` (`momentumX` and
`momentumZ` for `rx` and `rz`), friction, weight (`pull`, a pendulum) or a spring (`spring`) towards `rest`, ends of
travel (`low`, `high`) with a bounce (`bounce`), and pushing by a body (`brush`). To push it, add to the momentum;
`happened` hears `"hit"`, `"creak"` and `"stop"`.

```
bell.momentumX += 2.4
Hinge.step(bell, dt, HingeData.shipBell)
```

The numbers of ropes and hinges are best kept as data (for example `data/ropes.json`, `data/hinges.json`). `World.swing`
(a swing) and `World.spin` (a merry-go-round) are ready-made hanging and spinning things.

Don't use physics where a thing must always end up in the same place: that is what keyframes are for.

### Movement over time

Don't write your own loop that shifts something every frame. There are these tools:

- **Keyframes** (`data/sequences/*.json`, edited on the timeline), for when the course is known in advance: a door opens,
  a hand knocks, lights fail. The script only does
  `wait for Sequence.play("door-knocks", { skippable: false })`. The game loads the files with `Sequence.load` and
  `Sequence.loadCue`, gives the engine a "stage" object once with `Sequence.stage` (it shows and sounds what a sequence
  does), and calls `Sequence.update()` every frame.
  A key's value may also be a place known only while the game runs: `{ "of": "now" }` (as it is now, so the movement starts
  smoothly from any position), `{ "of": "held" }` (as in the key before) or the name of a thing; `add` adds an offset. A
  track of the kind `property` moves any field, and the stage decides what its target refers to.
- **`Sequence.pose(name, time, options)`**, for when the keys say what something looks like but the script keeps the time
  and does the moving (the player's hands, for instance). Nothing plays and nothing moves: you get
  `{ target: { channel: value } }` for that moment, angles in radians. A camera track gives a ready `camera`, and a
  sequence with a loop goes round in it. `points` says where the places `{ "of": name }` are (what the script does not give
  stays where the key's `shown` puts it), `lasting` stretches or squeezes the whole into that many seconds, and `since`
  calls the events after that moment up to `time`. `Sequence.stop()` without a name ends everything that plays, for example
  when the player leaves to the menu.
- **`Glides.glide(thing, goal, seconds, ease)`**, for when the goal comes from the game: the camera returns to the eyes, a
  cup slides to a random place.
  `wait for Glides.glide(camera, { x: 3, yaw: Math.PI, fov: 0.8 }, 1.2)` takes the listed numbers from their current values;
  angles (`yaw`, `pitch`, `roll`, `rx`, `ry`, `rz`) go the shorter way. `ease` is `"inOut"` (default), `"line"`, `"in"` or
  `"out"`. A new glide of the same field takes it over from the old one (whose promise gives false). When the numbers can't
  be given this way, `Glides.passage(seconds, (share) => …)` calls the function every frame with a share growing from 0
  to 1. Time passes for both only when you call `Glides.step(dt)`, so a game that skips it while paused stops them.
  `Glides.stop(thing)` leaves a thing where it is.
- **`Movements.of(scene, …)`** (`library/scripts/movements.bleed`, copy it into the game) runs the list `movements`
  of a scene file: things that move when pressed, when the player comes near or all the time, as the editor wrote
  them. See docs/SCENES.md and the cellar in `examples/`.

### Things that move by themselves

Before you write a per-frame function, check whether an entry in the data is enough. The engine counts these itself:

| What happens | Where to write it |
|---|---|
| A thing sways, shivers, spins, breathes | the thing's `motion`, a list of entries with `kind` (`sway`: there and back; `nod`: to one side only; `spin`: round and round; `repeat`: from start to end and again; `twitch` and `burst`: a shiver now and then), `field`, `by`, `speed`, `phase`; `strength` names a field of the thing that strengthens or damps the motion (a spin then stops where it was). `field`: `x y z turnX turnY turnZ size width height transparency`. `Draw.things` applies it |
| A lamp blinks, dies down, lights like a fluorescent tube | `rhythm` of a lamp or glow; give the rhythms to `World.learnRhythms` (ready ones are in `library/data/lampRhythms.json`) and call `World.blinkLamps` every frame |
| A glow around a light | the scene's glows (`halos`, drawn by `Draw.glows`): place, size, colour, `follows`, `fadesNear`, `rhythm`. The scene file writes `at`, `size`, `tint`; the game's scripts make the engine's objects from them |
| Something is there only sometimes | a `condition` function on a lamp, glow or thing. A scene file's `when` is for the game's scripts to turn into one |
| A thing shines by itself, now brighter, now dimmer | `glowing`: a colour, a function, or `{ base, tint, power }`, also with `rhythm` or `follows` |
| A chimney smokes, something drips in a corner | `Particles.run(sources)`: each source has `effect`, `x`, `y`, `z`, maybe a `condition` and changes of its own |
| A flock of birds circles over the roofs | an effect in the effects data whose `shape` is a model of a bird, with `faces`, `flaps` and `circles`. Birds that sit or react to something are `World.flock` |
| Smoke, sparks or crumbs at the moment of an event | `Particles.release("puff", x, y, z)`; looks are read with `Particles.describe` (`data/effects.json`), and `like` starts from another effect |
| Several sounds one after another | `Sequence.cue("bang")`, a set such as `data/cues/bang.json` |
| Something hangs and sways, turns when pushed, flaps | `Hinge.step`, `World.swing`, `World.spin` |
| A rope, string or leash | `Rope.step` and `Draw.cord` |

### Things that ride along

A lamp, glow, smoke or bag attached to a car or a person has `carriedBy` (the carrier) and `carriedAt` `[ahead, up, side]`
in the carrier's frame. With `carriedTurn` it also turns with the carrier, and `blows` `[ahead, up, side]` becomes the
`motion` of the smoke in the world. `World.carry(list)` puts them in place; call it every frame.

### Walking to a place

Don't write a loop around `stride`. `walking(person, points, options)` from `library/scripts/walks.bleed` leads a person
through points `[x, z]` and leaves them standing. Options: `speed`, `turnSpeed`, `floor` (a scene, or a function that gives
the height), `before` (every frame), `hold` (stand this frame), `stopIf` (give up), `stepLength` and `stepped` (the sound
of a step), `face` (at the end turn to an angle or a place). In a generator: `yield ..walking(…)`; in a `task`:
`wait for Walks.walk(…)`, which needs `Walks.step(dt)` every frame that is not paused. For a moving target call
`Walks.towards(person, x, z, speed, dt)` every frame; for turning alone, `Walks.turn(person, angle, rate, dt)`.

```
yield ..walking(person, [[2, 4.9], [0.6, 5.1]], { speed: 1.05, floor: scene, stepLength: 0.55, stepped: knock })
wait for Walks.walk(guard, [post], { speed: 1.6, face: -Math.PI / 2 })
```

Such a walk goes straight from point to point. When something may stand in the way, let the engine find the points:

```
let ground = Ways.ground(scene, { x0: 0, z0: 0, side: 0.4, columns: 60, rows: 40 },
    { radius: 0.3, low: 0.32, high: 1.3, above: 0.3, snow: 2.2, deepest: 0.74 })
let way = Ways.find(ground, person.x, person.z, 12, 7.5)
if way { yield ..walking(person, way, { speed: 1.4 }) }
```

`Ways.ground` looks at the obstacles, floors and snow of a scene once and gives a grid with the cost of each square; keep
it. Obstacles lower than `low` are stepped over, those above `high` are passed under, each metre of snow makes a square
dearer by `snow`, and no way leads through snow deeper than `deepest`. `Field.paint(ground.costs, ground, areas, cost)`
makes a lawn dear or a puddle forbidden (0). `Ways.find` gives the cheapest way as a list of points, or nothing when there
is none; `Ways.straight` tells whether one can walk straight there, `Ways.cost` what a place costs. In a crowd or a chase
call `Walks.along(person, ground, way, speed, dt)` every frame: whoever gets stuck finds another way, and
`Walks.keepOut` and `Walks.giveWay` keep people out of obstacles and of each other.

The block uses two names the game has to define: `stride(person, x, z, speed, dt, turnSpeed)` (one step towards a point,
true on arrival, as `Beings.stride` does) and `distance(dx, dz)`.

### People and spots that come by themselves

`Placed.bring(description, { person, spot })` from `library/scripts/placed.bleed` calls `person(name, record)` and
`spot(name, record)` for the records of a scene file marked `"appears": "by itself"` (the editor writes it for what is
added from its drawer). The game decides what the calls make.

### Views laid over the game

`library/scripts/overlays.bleed` has two calls. `overlayElement(id, html)` gives the element with that id, made and put
on the page the first time. `startListening(rows)` starts listening, a row being `[where, event, handler, options]` (`none` as
`where` for the browser window), and gives back the function that stops all of it.

```
let view = overlayElement("notebook", "<canvas></canvas><p></p>")
let stopListening = startListening([[none, "keydown", onKey, true], [view, "mousedown", onClick]])
// ...
stopListening()
```

### A light on a time switch

A switched-on light shines, warns before the end and goes out. How it starts and how it warns is data
(`data/timedLights.json`, loaded as `TimedLights`; `starting` and `ending` give the seconds and the lamp rhythm). The
script only counts down and decides what darkness means. The block is `library/scripts/timedLight.bleed`, with sample data
in `library/data/timedLights.json`.

```
scene.time -= dt
if TimedLight.show(scene, "stairwell") { Sequence.cue("click") }       // true in the frame it goes out
let level = TimedLight.brightness("tube", sinceOn, left)               // the brightness alone
```

### Easing towards a goal

`Math.approach(value, goal, rate, dt)` moves a value towards a goal by the share of the way that `dt` seconds give
(1 - e^(-rate·dt)), so it looks the same at any frame rate. A share `f` "per frame" at 60 frames per second is a rate of
`-60·ln(1-f)` (0.04 → 2.45; 0.1 → 6.3; 0.25 → 17.3).

```
refresh: (wing, moment, dt) => { wing.ry = Math.approach(wing.ry, -1.25, 3.7, dt) }
```

### Conditions written as data

The engine checks conditions such as `{ "stage": ">=2", "has": ["key"] }` with
`Conditions.holds(condition, facts, values)`. What each field means is told once by the game:

```
Conditions.describe({ stage: { asks: "compare", of: "stage" }, has: { asks: "every", of: "inventory" } })
```

`"compare"` checks one fact, `"ask"` calls the description's function `ask`, `"every"` and `"none"` check a list of names,
`"each"` has its own pattern for each name. Other fields of a description are left alone (see SCENES.md, `data/facts.json`). `any`, `all`, `not`, `check` and `checkNot` always exist. A pattern is a value or a text with a sign (`">=3"`,
`"!=2"`); `Conditions.fits(value, pattern)` compares a single one. No condition always holds.

### A picture that changes

`Draw.changeTexture(number, picture)` paints a texture anew while the game runs (a television, a machine's display, mist
on a window). You may call it as often as you paint: the engine makes the smaller copies itself and does not send the
graphics card a picture that looks the same as the last one. Take the canvas of such a picture with
`getContext("2d", { willReadFrequently: true })`: the engine reads its pixels, and without this the browser keeps them on
the card and waits.

`Draw.putTexture(number, picture)` gives one texture its picture while the others are still on their way; a texture
painted in the meantime by `changeTexture` stays as painted. See [PROJECT.md](PROJECT.md#firstjson).
`Draw.readTexture(number, canvas)` copies a texture into a canvas of its size.

### The look of the whole picture

The engine shows a clean picture. A game that wants another look gives its own shader for the last step:

```bleed
Draw.lens(wait for (wait for fetch("data/crt.glsl")).text())
Draw.end(1, tint, [0.05, 0.75, 0.12, 0.04])
```

The shader is the body of a fragment program with `void main()`. It reads the picture from `uPicture` and writes `o`. It
also has `v` (the place in the picture, 0 to 1), `uTime`, and what `Draw.end` was given: `uBrightness`, `uTint` and two
groups of four numbers, `uFirst` and `uSecond`, that mean what you want. `Draw.lens()` brings the clean picture back.
The other ways of looking (`Draw.look`) never use the lens. `library/shaders/crt.glsl` is a ready one: an old console on
an old television. Textures that bend on slanted walls, as they did there, are `textureBend` of the surroundings, from 0
to 1.

### A flock of birds

`World.flock(birds, how, dt, moment)` runs a flock. The description `how` is data (for example `data/flocks.json`): `peck`,
`flap` (separate wings) or `beat` (two shapes), `away` (flying off) or `circle`. A bird is an object with `thing`,
`x y z`, `phase` and `off`: nothing means it sits, below 0 is the number of seconds it still waits, from 0 on is how long
it has been flying. The script only decides when a bird takes fright.

```
dove.off = -dove.phase * 0.35              // startled: it takes off in a moment
World.flock(flock, Flocks.roofPigeons, dt, Game.time)
```

### Camera shake

A shake is data (for example `data/shakes.json`): for each direction (`side`, `lift`, `along`, `turn`, `tilt`, `roll`) a
list of waves `[size, speed, phase, threshold]`, plus `seconds` (how long it lasts) and `fade` (how long it dies down). It
is added to what the camera shows, so it turns nobody's head and does not add up over frames.

Read the descriptions once with `World.learnShakes(shakes)`. Then each frame call
`World.shakeCamera(camera, name, strength, moment, age)` on a camera with `x y z yaw pitch roll`, where `age` is the time
since the shake began. It returns false when a shake with `seconds` is over. A shake without `seconds` lasts as long as
you keep calling it.

### What people do

- `person.animation = "person-sweeps"` plays a movement from `data/sequences/` in a loop; `animationTempo` changes its
  speed.
- `person.work = "person-knits"` is an occupation: the person breaks it off when you come within `workReach` metres, and
  looks at you.
- `person.gazeAt` is the thing or person they look at. Those with `look` turn to a player nearby and look them in the
  eyes, which are `player.eyes` metres above the feet (usually 1.6).
- A track of the kind `held` moves a thing held in the hand. Its `target` is the name of a field of the person, and its
  channels are `at`, `turn`, `leftHand` and `rightHand`. The thing and the hands are one movement, so they don't drift
  apart.
- A key with `"value": null` means: from now on this channel says nothing, and the hand returns to the usual posture.

### All engine objects

| Object | What it is for |
|---|---|
| `Geo` | solids, scenes, models, light |
| `Draw` | drawing |
| `People` | matrices for bodies of people and animals |
| `Beings` | all the people and animals of a scene |
| `Shade` | shadows |
| `World` | movement, lamps, walking, flocks, shakes |
| `Lamps` | setting up blinking lamps |
| `Bodies`, `Rope`, `Hinge` | physics |
| `Particles` | smoke, sparks and other small pieces |
| `Winter`, `Air` | weather that changes, gusts and wind, tracks on soft ground, flakes, haze (see [SCENES.md](SCENES.md#weather-that-changes)) |
| `Zones` | triggers: places that react to the player |
| `Hearing` | sounds nearby |
| `Samples` | work on sound samples |
| `Field` | numbers on a grid seen from above: roofs, shelter, distances, noise |
| `Ride` | routes, laying things on the floor |
| `Ways` | where one can walk, the way round obstacles |
| `Sequence` | timeline and sound cues |
| `Glides` | smooth passages of numbers |
| `Conditions` | conditions written as data |
