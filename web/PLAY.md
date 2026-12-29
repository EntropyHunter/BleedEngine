# Play mode: the messages between the editor and the game

The editor shows the game in an iframe: `<iframe src="…/index.html?play" allow="autoplay">` (same origin). Messages are
plain objects sent with `postMessage`; both sides accept only their own origin. Every order may carry `id`; the answer
repeats it as `re`. Orders are done one after another. The sound starts only after a click somewhere in the page, and
keys reach the game while the iframe has the focus.

The code: `web/play.js` (the page: clock, restart, messages), `web/editorPlay.bleed` (what needs the scripts).
`tools/pack-game.sh` copies both into the game folder.

## Editor → game

| type | fields | what happens |
|---|---|---|
| `start` | `scene`, `at: [x, y, z]`, `turn`, `tilt`, `state`, `files: {path: text}`, `marks` | A new game without menu and intro: Tomek stands at `at` (on the floor under it), or at the first entrance of the scene. Answers: `progress`, then `started` or `startFailed`. Sent again, it restarts in the same page |
| `hold` / `resume` | | The game stands (still drawn, so the free camera flies) / goes on |
| `step` | `frames` (1) | Holds and lets that many frames of 1/60 s happen |
| `speed` | `value` 0.05–4 | Slower or faster |
| `eject` | `on` | Free camera (WASD, E/Q, Shift, wheel, drag to look) / back into Tomek |
| `focus` | | Keys go to the game |
| `state` | | Answer `state` |
| `setState` | `state` | Sets the fields given, answer `state`; `refused` at once when it cannot be done (a stage the story does not have), with an `error` |
| `watch` | `watch: {file, from, to}`, `stops: [{file, at}]` | As `engine/vm/trace.blood`; needs `start` with `marks: true`. `at`, `from`, `to` count bytes of the file |
| `go` | | Goes on after `caught` |
| `changes` | | Answer `changes`: what moved since the start |
| `people` | | Answer `people` |
| `sounds` | | Answer `sounds` |
| `light` | `at: [x, y, z]` (Tomek's chest) | Answer `light` |
| `director` | | Answer `director` |
| `scare` | one of `thread`, `apparition`, `vision` | Shows it now; answer `scared` with `shown` (null: not possible here) |
| `glass` | `on` | Looks through the green glass shard, also without owning it |
| `look` | `look`, `wires`, `marks` | What the picture shows: `""` the game, `unlit`, `light`, `shadows`, `facing`, `distance`, `wire`; `wires` adds edges of triangles; `marks` lists outlines: `obstacles`, `walls`, `floors`, `places`, `people` |
| `lamps` | `on` | Draws the lamps over the picture: rings, reach on the floor, lines of Tomek's shadow |
| `profile` | `on` | While on, a `profile` message every second |
| `stop` | | Takes the game off the page |

Fields of `start`: `turn` and `tilt` in degrees (`turn` as `rotation` of a scene's entrances). `files` are the editor's
unsaved files by their path in the game folder (`scripts/engine/gameLoop.bleed`, `data/scenes/house.json`); they replace
the served ones for this play. `state` as below, over a new game; `data/situations.json` holds ready ones
(`[{name, title, state}]`, made by `tools/make-situations.js`). Play never writes the player's saves or settings.

## State

`{stage, chapter, money, scene, flags, things, answers, hour, weather, weatherNow, fear, light: {night, power, torch}}`

- `flags`, `things` (name → 1), `answers` are whole records: what is sent replaces what there was.
- `hour`: the game has no clock; it is the hour of the kitchen clock at this stage. Setting it sets the darkness of
  that hour; `null` gives it back to the story.
- `weather`: `day`, `dusk`, `blizzard`, `intermission`, `quietly`, `star`, `christmasEve`, `pasterka`, `night`, or
  `null` for the story's. `weatherNow` is read only.
- `fear`: 0–1, set once; it goes on from there.
- `light`: `night` 0–1 and `power` 0–1 stay as set until `null`; `torch` true or false. Send only what was changed:
  what is read is what is there now.
- When `stage`, `chapter`, `scene`, `flags`, `things` or `answers` change, the world is built from the state as after
  loading a save; in the same scene Tomek stays where he is.

## Game → editor

| type | fields |
|---|---|
| `ready` | the page waits for `start` |
| `progress` | `part`: `scripts`, `scene` |
| `started` | `restart`, `ms`, `stages: {loaded, placed}` |
| `startFailed`, `refused` | `text` (Polish) |
| `status` | `held`, `speed`, `ejected`, `scene`; after every change of them |
| `error` | `text`, `file`, `line`, `column` (null for errors while running), `stack`, `count` (how often since the last one; at most one a second for the same) |
| `hits` | `hits: [at]`, at most 10 times a second |
| `caught` | `steps`, `cut` (the game holds until `go`) |
| `state` | `state` |
| `changes` | `list: [{scene, kind: person/prop/place, name, was: {place, turn}, now: {place, turn}}]`; also what the story itself moved |
| `people` | `scene`, `list: [{name, character, place, turn, pose, present, sees: {reach, angle, headTurn}}]`. `name` is the key in the scene file, else the field of the scene, else `character#number`. `sees`: they turn the head to Tomek within `reach` metres and `angle` degrees |
| `sounds` | `listener`, `sources: [{name, place, range, loudness}]` (standing sources heard now; `place` null when the source has no fixed one), `recent: [{name, loudness, age}]` (started in the last 2 s; no place) |
| `light` | `at`, `color: [r, g, b]`, `darkness` 0–1 (what fear of the dark measures) |
| `director` | `phase`, `phaseTime`, `phaseLength`, `tension`, `ceiling`, `thread`, `secondThread`, `allowedHere`, `threads: [{name, here, weight, times}]`, `apparitions`, `visions` |
| `profile` | `frames` in the last second, `frame: {ms, scripts, drawing, people, shadows, sound}` (ms a frame), `drawCalls`, `triangles` (a frame), `objects`, `all`, `functions: [{function, file, line, own, whole, calls, made}]` |
