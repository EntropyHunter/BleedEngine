# Requests to the editor (`Studio.command`)

`Studio.command` (`engine/editor/studio_command.blood`) takes a JSON record with the deed in `do`; the answer has `ok`,
and `error` when it failed. These are the requests for building and posing; the file lists the others. `x` and `y` are
parts of the view from its top left corner (0 to 1). Every change is one step to undo.

## Placing and order

| `do` | fields | what it does |
| --- | --- | --- |
| `place` | `value` (a node, e.g. `{"model": "chair"}`), `x`, `y` | puts it on the surface under the mouse, or with its back to the wall; answers with `path` |
| `seat` | `x`, `y` | moves the one chosen thing to the surface under the mouse |
| `line up` | `axis` x/y/z, `edge` low/middle/high | puts the chosen things in line with the last one |
| `spread` | `axis` | equal gaps between the chosen things |
| `scatter` | `models`, `count`, `apart`, `room`, `scale` [from, to], `seed`, `name` | copies on the ground of the chosen area |
| `measure`, `end measure` | `x`, `y` | two calls give `distance` and `by` |
| `portrait` | `value` (a node) | draws it alone; copy the canvas at once, the next frame shows the scene |

## Sides of boxes

`tool` with `"tool": "walls"` lights up the side under the mouse and pulls it. `wall` {x, y} answers with `path`, `side`
(px, nx, py, ny, pz, nz), `texture` and `face` (its own settings). `paint wall` {path, side, texture}, `pull wall` {path, side,
by}, `set wall` {path, side, name, value}: `tile` (metres), `shift` [u, v], `tint`; `null` takes the setting away.

## A model used in the scene

`instance` {path, inner} → `value` (the inside with own changes), `changes` [{path, was, now, lost}].
`change instance` {path, inner, value}, `revert instance` {path, inner or "" for all}, `instance to model` {path, inner or ""}.
`model` {name} makes a model of the chosen thing.

## Views

- `show`: `solids`, `covers`, `floors`, `points`, `lamps`, `grid`, `fog`, `light`, `sight` (what every person sees; the chosen
  one always shows it), `cut` (height in metres above which nothing is drawn; 0 = everything).
- `moment`: `on`, `night` 0–1, `power` 0–1.5, `blackSky` 0–1, `snow` 0–1; `cover`: `none`, `dark` (red where the player is most
  afraid), `triangles` (red where triangles are smallest).
- `faults` → `faults` [{kind: hanging/flicker/blocked/ground/lamp, path, message, at}] for the list of problems.

## Poses

The page first opens `data/poses.json` and `data/looks.json` (the builds of the characters) with `open`. While a pose is
open, the 3D view shows a mannequin at the place of the chosen person, built like them (on an empty floor, an ordinary
one), and the left button drags its handles. `undo`, `redo`, `text` and `saved` without `file` are then about the file of
poses. The editor's news has `pose`: what `pose` answers.

| `do` | fields | what it does |
| --- | --- | --- |
| `open pose` | `name`, `ground` (feet stay on the ground, default true) | opens it, makes a standing one when new; answers like `pose` |
| `close pose` | | |
| `pose` | | `name`, `value`, `person`, `character`, `ground`, `inside` (limbs in the body), `handles` {name: [x, y]} |
| `pose ground` | `on` | |
| `pull` | `handle`, `x`, `y`, `more` (join the step before) | handles: head, chest, hips, left/right elbow, hand, knee, foot |
| `mirror pose` | | swaps the sides |
| `seat pose` | `x`, `y` | sits on the surface under the mouse |
| `set pose` | `path` (`lean`, `arms/0/1`, `label`…), `value` | |
