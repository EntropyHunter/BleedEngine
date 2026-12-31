# Play mode: the editor and the running game

The editor shows the game in an iframe: `<iframe src="index.html?play" allow="autoplay">` (same origin). The two talk
with `postMessage`; both sides accept only their own origin. Messages are plain objects. Every order may carry `id`; the
answer repeats it as `re`. Orders are done one after another, and all but `start` are refused until the game has
started. Sound starts only after a click somewhere in the page, and keys reach the game while the iframe has the focus.

## What the game provides

`web/play.js` is the page's side: it builds the machine anew for every start, gives the scripts their own clock (so that
the game can stand, step and change speed) and passes orders on. The game's side is a few scripts named in
`scripts.json`:

```json
"play": { "scripts": ["play"], "keep": [] }
```

- `scripts` run after all other scripts, only in play mode.
- `keep` names the entries of `localStorage` that scripts may read (settings). Play works on a copy that is thrown away,
  so it never writes the player's saves or settings.

[`examples/cellar/scripts/play.bleed`](../examples/cellar/scripts/play.bleed) is a small example.

### The `editorPlay` object

The play scripts answer through `editorPlay`, which exists only in play mode.

| call | when |
| --- | --- |
| `editorPlay.offer({...})` | once, with the functions below |
| `editorPlay.launched()` | the game has started; a play script wraps the game's own start to call it (see `launch` in `examples/cellar/scripts/play.bleed`) |
| `editorPlay.placed()` | `place` or `setState` is done |
| `editorPlay.orderFailed(message, stack)` | `place` or `setState` could not be done |
| `editorPlay.enter(part)`, `editorPlay.leave()` | around work the profiler should count apart; `part` is `drawing`, `people`, `shadows` or `sound` |

While `play.js` waits for `launched()` or `placed()`, it runs the scripts' timers at once instead of waiting for them.

`editorPlay.offer({...})` takes these functions:

| function | what it does or returns |
| --- | --- |
| `place(order)` | begins the game as the `start` order says, then calls `placed()` |
| `stand(on)` | stops or resumes the game |
| `closePause()` | closes a pause screen, after `resume` |
| `eject(on)` | free camera on or off |
| `isEjected()` | whether the free camera is on |
| `scene()` | the id of the current scene, or `null`; asked every frame |
| `readState()` | the state |
| `setState(state)` | sets the given fields, then calls `placed()` |
| `changes()` | the list of what has moved |
| `people()` | `{ scene, list }` |
| `sounds()` | `{ listener, sources, recent }` |
| `light(at)` | `{ at, color, darkness, shadows }`; `at` may be `null` |
| `buttons()` | the game's own buttons, shown in this order after the camera's: `[{ id, label, icon }]` |
| `tabs()` | the game's own tabs, shown in this order: `[{ id, label, buttons: [{ id, label, icon }] }]` |
| `tab(id)` | what the open tab says now: a list of lines, each a text or `{ text, dim }` |
| `press(id)` | a button was pressed: `{ on, text, failed }`, all of it optional. A button that is `on` stays lit; `text` is said to the player, as a mistake when `failed` |
| `sequence(name, data, isCue)` | plays a sequence or a cue alone; `data` is the file as the editor has it. Gives back `null`, or a sentence that says why it cannot be tried here |
| `look(look, wires, marks)` | changes what the picture shows |
| `lamps(on)` | draws the lamps over the picture |
| `measure(on)` | the profiler is switched on or off |

Only `place`, `stand`, `scene`, `readState`, `setState` and `look` are needed. The editor shows no tab and no button for
what a game doesn't offer: the example has no `people`, `sounds`, `changes`, `measure` or `lamps`. `icon` is the name of
a picture of the editor's wheel, such as `search`, `eye`, `spark` or `power` (see `engine/pie/icons.blood`).

## Editor → game

| type | fields | what happens |
|---|---|---|
| `start` | `scene`, `at: [x, y, z]`, `turn`, `tilt`, `state`, `files: {path: text}`, `marks` | A new game. The game's `place` decides where the player stands when `at` is missing. Answers `progress`, then `started` or `startFailed`. Sent again, it restarts in the same page |
| `hold` / `resume` | | The game stands (still drawn, so the free camera flies) / goes on |
| `step` | `frames` (1) | Holds and lets that many frames of 1/60 s happen |
| `speed` | `value` 0.05–4 | Slower or faster |
| `eject` | `on` | Free camera / back to the player |
| `focus` | | Keys go to the game |
| `state` | | Answer `state` |
| `setState` | `state` | Sets the fields given, answer `state`; `refused` when it cannot be done |
| `watch` | `watch: {file, from, to}`, `stops: [{file, at}]` | Reports what runs (see `engine/vm/trace.blood`); needs `start` with `marks: true`. `at`, `from` and `to` count bytes of the file |
| `go` | | Goes on after `caught` |
| `sequence` | `name`, `data`, `cue` | Plays a sequence (or, with `cue`, a sound cue) alone; `refused` with the reason when the game cannot |
| `changes` | | Answer `changes`: what moved since the start |
| `people` | | Answer `people` |
| `sounds` | | Answer `sounds` |
| `light` | `at: [x, y, z]` | Answer `light` |
| `tab` | `tab` | Answer `tab` |
| `press` | `button` | Presses a button of the game's own; answer `pressed` |
| `look` | `look`, `wires`, `marks` | What the picture shows: `""` the game, `unlit`, `light`, `shadows`, `facing`, `distance`, `wire`; `wires` adds edges of triangles; `marks` lists outlines: `obstacles`, `walls`, `floors`, `places`, `people`, `triggers` |
| `lamps` | `on` | Draws the lamps over the picture |
| `profile` | `on` | While on, a `profile` message every second |
| `perf` | `on` | While on, a `perf` message four times a second, for the performance overlay |
| `stop` | | Takes the game off the page |

Fields of `start`: `turn` and `tilt` are in degrees (`turn` as `rotation` of a scene's entrances). `files` are the
editor's changed files by their path in the game folder (`scripts/game.bleed`, `data/scenes/house.json`); they replace
the served ones for this play. `state` is applied over a new game. `data/situations.json` is optional and holds ready
states to start from: `[{name, title, state}]`.

## State

`{ scene, answers, hour, weather, weatherNow, weathers, light: { night, power, torch } }` and the fields of the
game's state that its `data/facts.json` looks at (`of`), such as `stage`, `flags` or `stuff`

The game's `readState` and `setState` decide what the fields mean; a game gives those it has, and the editor shows rows
for those only.

- Records of names (name → 1, such as `flags`) and `answers` are whole records: what is sent replaces what there was.
- `hour` sets the time of day; `null` gives it back to the story.
- `weather` is a name, or `null` for the story's own. `weatherNow` is read only.
- `weathers` is a list of names that the editor's weather button goes through; without it the button does nothing.
- `light`: `night` and `power` (0 to 1) stay as set until `null`; `torch` is true or false.

The editor sends only the field that changed. It shows − and + for the numbers the facts compare; the stage buttons
step through the stages named by the ready situations.

## Game → editor

| type | fields |
|---|---|
| `ready` | the page waits for `start` |
| `progress` | `part`: `scripts`, `scene`; `left`: bytes of the files it waits for that have not come yet |
| `started` | `restart`, `ms`, `stages: {loaded, placed}`, `can` (the names of the functions offered), `buttons`, `tabs` |
| `startFailed`, `refused` | `text` |
| `status` | `held`, `speed`, `ejected`, `scene`; after changes of them |
| `error` | `text`, `file`, `line`, `column` (`null` when unknown), `stack`, `count` (how often since the last one; at most one a second for the same) |
| `hits` | `hits: [at]`, at most 10 times a second |
| `caught` | `steps`, `around` (the calls the stop stands in, the nearest first), `cut` (the game holds until `go`) |
| `state` | `state` |
| `changes` | `list: [{scene, kind: person/prop/place, name, was: {place, turn}, now: {place, turn}}]` |
| `people` | `scene`, `list: [{name, character, place, turn, pose, present, sees: {reach, angle, headTurn}}]`. `name` is the key in the scene file. `sees`: they turn their head to the player within `reach` metres and `angle` degrees |
| `sounds` | `listener`, `sources: [{name, place, range, loudness}]` (standing sources heard now; `place` is `null` when the source has no fixed one), `recent: [{name, loudness, age}]` (started in the last 2 s) |
| `light` | `at`, `color: [r, g, b]`, `darkness` 0–1, `shadows: [{lamp, strength, does}]` |
| `tab` | `tab`, `lines` |
| `pressed` | `button`, `on`, `text`, `failed` |
| `perf` | `frames` since the last one (a `Float64Array`, 8 numbers a frame: when, gap, work, scripts, drawing, people, shadows, sound), `engine`, `graphics`, `page` (bytes; `page` -1 when unknown), `calls`, `triangles` (the last frame), `gpu` (ms, -1 when unknown) |
| `profile` | `frames` in the last second, `frame: {ms, scripts, drawing, people, shadows, sound}` (ms a frame), `drawCalls`, `triangles` (a frame), `objects`, `all`, `functions: [{function, file, line, own, whole, calls, made}]` |

In a shadow, `lamp` is `torch`, `moon`, `sky` or the number of a lamp (`0` for a lamp of another scene). `does` says what
the lamp does with the player's shadow: `cast`, `comes` (fading in), `fades` (fading out), `covered`, `touchesPlayer`
(the lamp is right at the player), `notLit`, `offFrame`; the editor shows anything else as too weak next to other lamps.
