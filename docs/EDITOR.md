# The editor

The editor changes a game's scenes, scripts, talks, sequences, particles, textures and sounds in the browser, and runs the game
beside them. This guide covers its window, its tools and how to bring your changes back into the game's sources.

## Start the editor

Pack the game, serve the result over http and open `editor.html`:

```sh
sh tools/pack-game.sh <game folder>
python3 -m http.server -d <game folder>/dist
```

Then open `http://localhost:8000/editor.html`. Add `?scene=name` to the address to open a particular scene, or
`?sequence=name` to open a sequence with its timeline.

## Saving

**Ctrl+S** (**File → Save**) saves into the browser, not onto your disk. A dot and a number beside the **File** menu
count the files that are not saved yet. The game opened from the same address reads the saved changes too. To change the
game's sources, see [Bring changes back to the sources](#bring-changes-back-to-the-sources).

The **History** area keeps versions: one on every save, and one every minute while something changes. **Restore this
version** brings one back.

## Import and basics

**File → Import…** takes one or many files at once. You can also drop files on the editor. A list then says what was
done with each file.

- **3D**: `.obj` (choose its `.mtl` and pictures with it) and glTF 2.0: `.glb`, or `.gltf` (choose its `.bin` with it).
  The result is a model in the **Models** list. Skins and animation are left out. The model stands on `y` 0 around its
  own middle. A model wider than 50 m or smaller than 5 cm is scaled to 1 m. More than 65,536 triangles are refused.
- **Textures**: png, jpg and webp, resized to the size of the game's textures.
- **Sounds**: mp3, ogg and wav, stored as mono recordings.

Importing the same file again replaces what it made before. A picture replaces the texture of the same name. A sound
replaces only a sound that you imported under that name.
A model that the game got another way is kept, and the new one gets a number after its name.

**File → Add basics…** copies a ready model, texture or sound into the game: simple solids, furniture, stairs, an arch,
walls and floors, clicks and loops. They come from [library/](../library), under the MIT licence.

## The window

The window is a tree of areas. The first button in an area's header chooses what it shows:

- **3D viewport**, **Outliner**, **Properties**, **Story map**, **Problems**, **History**, **Section and time**
- **Timeline**, **Talks**
- **Node graph**, **Graphs**, **Usages**
- **Data**, **Models**, **Textures**, **Sounds**

You can open several 3D viewports and node graphs, each with its own point of view. The other kinds exist once in a
workspace: choosing one that stands elsewhere swaps the two areas. Keys act on the area you clicked last.

- **Resize**: drag the gap between areas (**Ctrl** snaps).
- **Split**: drag a corner of a header into the same area, sideways or downwards.
- **Join, move or swap**: drag a corner onto another area. The middle of the neighbouring area joins the two, a side
  docks there, and **Ctrl** swaps them. The status bar says what letting go would do, and **Esc** cancels.
- **Area menu**: right-click a header or a gap to split, join, swap, maximize or close.
- **Maximize**: **Ctrl+Space** fills the window with one area and back.
- **Menus**: the 3D viewport has **View**, **Select**, **Add** and **Object**; the node graph has **View**, **Select**,
  **Add** and **Node**. In a narrow area they fold into one button.

The top bar has the **File**, **Edit**, **View** and **Help** menus, the scene list and **▶ Play**. **Help** lists the
keys.

### Workspaces

The workspaces are **Layout**, **Scripts**, **Talks**, **Animation**, **Sound**, **Textures** and **Play**. Each
remembers its areas. **+** duplicates the current one; **▾** duplicates, renames, deletes or resets. **Ctrl+PageUp** and
**Ctrl+PageDown** step through them. The browser remembers the layouts, and **Export the whole project** writes them
into the file too.

### Outliner

The header chooses the list (**Scene**, **Graphs**, **Data**, **Models**, **Textures**, **Sounds**) and searches it.

The **Scene** list shows things, not records. They stand in rooms, which are found from the floors and walls; what is
outside every room, the **Building** and the settings of the **Scene** have their own headings. A thing carries what
belongs to it (**+4** beside its name): its lamps, glows and look-at texts, and its parts under **Parts**. Things of one
name stand in one row (**Chair, 3 of them**). The filters above the list show one kind with its count, and the search
looks at names, labels and texts and says in which room each find is. A long room ends with **Show more**. A room built
with the Room tool lists what it was made of: walls, doors and windows, floor, ceiling and lamp, then what was put in it.

Each row has an eye (hide in the viewport); the chosen one also a pointer (ignore clicks in the viewport). Drag down a
column to set many at once, and double-click a name to rename it. **Scene ▾ → Records of the file** shows the scene as
the file writes it, with its groups, and **Only selected** narrows the list.

### The chosen thing

The **Properties** show one page about what is chosen:

- its picture, name and room;
- **What happens here**: the texts read when the player looks at it (**Edit texts**), and the places in scripts that
  answer to it, each with **Open steps** or **Open talk**; for a person whose talks only scripts start, those talks,
  the first with its lines. **+ Talk**, **+ Script**, **+ Sound** add one, and **▶ Try it
  here** starts the game beside the thing. **Open steps** (or **Enter**) goes to the line: the step is chosen and in
  view, in whichever look one is in; a line in no function (an entry of a table) opens as text;
- **Settings**: every setting of its kind; one that is not written shows in grey what holds then;
- **Goes together**: what moves with it while **Move them with it** is ticked, as it is from the start. At first it is
  a guess from what lies on the thing or right beside it (lamps, texts, spots; not light shafts, and nothing that is
  as near a door or a window). The first move that takes them along writes the list into the records (a shared
  `together` key), in the same step, and from then on only that list counts: **×** takes one out, **+ Add** and a click
  on a thing puts one in. Deleting and duplicating take the listed ones too. Unticked, the thing keeps
  `together: "alone"`;
- **Place**, **Look** (its textures) and, folded, **Technical** with everything else the record holds.

A link to a script is found only where the script names the thing (its key, or its label in a table by scene). A script
that reaches a thing another way is not listed.

### The scene

With nothing chosen the page is about the scene: ways to start playing, the first steps, the problems of this scene,
light and weather, and folded the entrances, sounds and technical settings. In a big scene the things that hang in the
air or block the way are looked for only when you press the button. A scene with nothing in it offers **Draw a room**,
**Add something** and **Copy from another scene**. **File → New scene…** makes an empty one.

## Search, usages and problems

- **Ctrl+P** or **F3** searches everywhere: names, files and lines. A function can be written as `Owner.function`; it
  is listed with what it takes and does.
- **Usages** lists where a name is created, set and read. **Rename everywhere…** changes all of them, and **Undo
  rename** takes it back. **Show on map** draws who sets and who reads a flag, item or stage.
- **Problems** lists things floating or sunk, surfaces that z-fight, people or entrances inside colliders, lamps
  enclosed in light blockers, names that nothing creates (with a suggested replacement), and dialogue lines without a
  recording. Click an entry to go there.
- **Story map** shows the stages in `data/story.json` (a list `stages`): what advances them, and the side quests.

## The 3D viewport

### Moving around

- The axis gizmo in the corner orbits when dragged and looks along an axis when clicked. The buttons under it zoom, pan,
  look through the selected person's eyes and switch perspective off.
- The middle button orbits (with **Shift**, pans). Hold the right button and move to look around, and fly with
  **W A S D Q E**; the eye slows before walls.
- A wheel zooms to what the pointer is on, by as much as it was turned. On a trackpad two fingers slide, a pinch zooms
  and **Option**+drag circles. **View → Scrolling** says which of the two it is (**Auto**, **Mouse**, **Trackpad**).
- When nothing of the scene is in the picture, **Back to the scene** brings it back.
- Number pad: **1**, **3**, **7** front, right, top (with **Ctrl** the opposite side), **5** perspective, **0** eyes,
  **.** frame the selection. **F** frames the selection and **Home** everything.
- When the graphics card can't keep up, the picture is less sharp while it moves, and sharp again a moment after it
  stops. Baking of light waits while the view is moved.

### Header

The header has three groups. The first sets the axes (**Global** or **Local**) and the pivot. The second is the magnet,
with its switches **floor**, **walls** and **neighbours** and a list with the step. The third chooses what can be
selected, the gizmos, what is shown (grid, room names, people, places, lamps, sight range, triggers, sound ranges,
colliders, floors, light blockers, darkness map, triangle density, game light, fog, ceilings cut off), **X-ray**, and
four ways of shading: **Wireframe**, **Solid**, **Textured** and **As in the game**. A narrow area leaves out the words
and the switches of the magnet; they are in its list.

**Viewport shading** (the arrow after the four discs) offers, depending on the shading, **Studio** or **Flat** lighting,
**Material**, **Texture**, **Single** or **Random** colour, **Backface culling**, **Wireframe** and **X-ray**. **Z** opens
the choice of shading at the mouse.

**Section and time** cuts the scene at a height, shows it at a chosen night, power, black sky and snow, and switches
**Sight range**, **Darkness map** and **Triangles**.

### Choosing

Over the picture stand the names of the rooms with how much is in each, and the names of the people. While nothing is
chosen, **Show in the view** at the bottom switches room names, people, spots, lamps, look-at texts and sounds; at first
only rooms and people are shown.

A click chooses a whole thing (a table, not its leg); the outline and name under the mouse say which. A double click
goes into it, **Esc** goes back up, and the path at the top left (house ▸ room ▸ thing ▸ parts) goes anywhere on the
way. Drag the chosen thing to move it over what is under the mouse; **Shift** keeps it from snapping. The yellow numbers
are the free way to the walls and things around it. Records joined to a thing move, turn and are copied with it.

### The wheel

Click the right button without moving (or tap with two fingers), or hold **Q**, flick towards a place and let go. There
are six places, chosen with the mouse or **1**–**6**; **Esc** closes. Which they are depends on the kind of thing. A dial
(turn, size, height, reach, the brightness of a lamp in lux…) follows the mouse: turned slowly it leans to its marks, **Shift** stops that, a number can
be typed, **Enter** accepts.

The place below is always **More**: every other command for that kind of thing, with a search field and the keys. Pinned
commands come first and can be dragged into another order; the editor keeps the pins for each kind.

### Adding: the drawer

**Add** in a header, **+ Add something**, **From drawer** in the wheel and **Shift+A** away from the view open a
drawer under the view. It offers **Things** (the models of the project), **People**, **Lamps**, **Spots and zones**,
**Sounds**, **Effects** and **Rooms and shapes**, with a search field and four chips: **All**, **In this scene**,
**Recent** (added since the editor was opened) and **Mine** (models that are new or changed here). Models whose names
differ only by a number at the end (`chair`, `chair-2`, `chair-3`) are versions of one thing and share a tile.

Drag a tile into the view, or click it and then click the place. What will be put down follows the mouse, and the
list shows it under its room as **being added**. A thing stands on what is under it, with a yellow base, its box and
the free way to its neighbours. A person is shown as a figure, a lamp as its bulb hanging at the height of the
project's lamps, a spot, a sound or a zone as its mark, an effect as a puff. **R** and the turn appear only for what
has a turn, and the switches of the magnet only where they do something.

**People** lists the people the project's data describes, each with a picture, and **New person**. The first tile of
**Rooms and shapes**, **Room**, starts the room tool. The search puts exact names first, then names that begin with
the word.

| Key | While adding |
| --- | --- |
| **R** | turn by 90° |
| **Shift** | place without snapping |
| **Alt** (**⌥**) | put it down and go on adding |
| **Esc** | cancel |

The right panel shows the versions, the switches of the magnet, and where it goes, as numbers that can be typed.
**+ Look-at text**, **+ Talk** and **+ Script** put it down where it is and go on to that.
**+ Talk** (and **Talk** in the settings of one that comes by itself) opens the talks of the project: each by its name,
with its first line in grey, narrowed by what is typed, and **New talk…** at the top, which makes one in the talk file
of the scene and opens it in Talks. One **Undo** takes one
adding back. The scene file gets only the new record (and a look-at text, if one was asked for).

A new lamp, look-at text, sound or effect is in the game at once. A new person or action spot is written with
`"appears": "by itself"`, which **Settings → In the scene** shows (**by itself** / **when a script asks**). For such a
record to be there after Play the game has to bring it in when it builds a scene: `library/scripts/placed.bleed` walks
the records and leaves to the game what a person looks like (a `character` the game may not know yet) and what using a
person or a spot does. A record may name a `talk` (as the talk files name it) or a `script`, and say when it is there.
Records without `appears` are brought in by scripts, as before.

In the list, shapes nobody named are in a fold **Shapes** at the end of their room.

### Editing objects

| Key | What it does |
| --- | --- |
| **G**, **R**, **S** | move, rotate, scale |
| **Shift+D** | duplicate and move |
| **Shift+A** | the wheel for adding; away from the view, the drawer |
| **X**, **Delete** | delete |
| **H**, **Shift+H**, **Alt+H** | hide the selection, hide the rest, show all |
| **F2** | rename |
| **A**, **Alt+A** | select all, none |
| **B** | box select |
| **L** | select the rest of the group |
| **Tab**, **Shift+Tab** | into a group, out of it |
| **Alt**+arrow | drag a copy |
| **End** | put on the floor |
| **Shift+S** | snap menu: floor, grid, active |
| **Ctrl+G**, **Ctrl+Shift+G** | group, ungroup |
| **Ctrl+D** | duplicate |
| **Ctrl+Z**, **Ctrl+Y** | undo, redo |
| **T** | tool shelf |
| **/** | only the selection, and all again |
| **Enter** | open the talk or script that answers at the selected thing |
| **Shift+T** | try it: play from beside it |
| **?** | all keys |
| **Q** | the wheel |
| **F9** | fold the panel of the last operation |

**G**, **R** and **S** start at once under the mouse. **X**, **Y** or **Z** holds an axis (again: the object's own axis,
a third time: free), with **Shift** all axes but that one. Type a number for an exact value; **Shift** is finer, **Ctrl**
snaps, and the middle button takes the axis the mouse moved along. The left button or **Enter** accepts, the right button
or **Esc** cancels. Afterwards you can correct the numbers in the panel at the bottom left.

**R** alone rotates around the upright axis; a second **R** rotates around the view. People and lamps turn only around
the upright axis.

Click again to select the thing behind, or take **Under here** from the wheel.

### Building

- **Add** makes boxes, planes, lathes, tubes, crosses, groups, lamps and light effects, light blockers, colliders,
  floors, people, action spots, entrances, triggers, sounds and models.
- The tool shelf has **Select**, **Move**, **Turn**, **Size**, **Room**, **Door or window**, **Face** and **Measure**.
- **Face**: click a side of a box or a plane, drag it to move it; the properties set its texture, tile and offset.
- With several things selected the properties offer **Line up** and **Equal gaps**. **Scatter on selection…** places
  copies of models at random over the selected area.
- **Make model…** turns the selection into a model used in many places. Changing the model changes every instance. An
  instance's own changes are listed; **Revert to model** drops them and **Apply to model** moves them into the model.

### Rooms, doors and windows

With **Room**, drag on the floor: the floor, four walls, the ceiling and a lamp in the middle appear at once, with the
textures the scene mostly uses. Click a room with the same tool to choose it: its near walls are seen through, and doors
and windows are tinted and named. Drag a wall or a handle to resize it, or just type digits: they go on the width label,
**Tab** goes on to the depth and the height, **Enter** sets and **Esc** leaves. A yellow label can also be clicked. The
panel has the sizes, the textures, the doors and windows and the lamp. A double click on a wall chooses that wall alone.

**Door or window**: choose door, window or plain opening, then click a wall (or take **Door, window** from the wheel of a
wall). The wall is split around the opening, with a frame. Everything that lies together in the wall at that place is cut
at once: the faces on both sides, the boxes between them and what stops the player or the light; textures stay where they
were. Things that hang there stay (move them yourself). A model or a sloping wall is not cut, and the editor says so. **Leads to…**
of a door asks for a scene and one of its entrances and writes the passage that the game uses.

The file holds plain boxes and planes, which the game draws and collides without knowing of rooms. What a room was built
from is kept in `editor/rooms`, a field that the game passes by; so a room can be changed later. Textures put on one of
its walls by hand stay through such a change; moving a single wall with **Face** does not. **Break into boxes** forgets
the room and leaves the boxes. A room can be moved but not turned.

When the middle of the picture gets no light at all, or shows a built room without a lamp, the view says so and offers
a lamp or the textured shading.

### Triggers and sound sources

The scene tree has the groups **Triggers** and **Sounds** (`triggers` and `sounds` in the scene file). Add them with
**Add**, move them with the gizmo and change the rest in the properties. The **Triggers** overlay draws triggers on the
ground. A sound's range is drawn when it is selected, or for all with **Sound ranges**. **Problems** reports a trigger
whose `run` names no trigger function, whose `say` or `think` names no text, or whose `near` names nothing in the scene.

### Poses

**View → Poses…** opens a mannequin with handles. Drag the balls to pose it; the panel has **New**, **Duplicate**,
**Rename…**, **Mirror**, **Feet on the ground**, **Sit on…**, **On the selected person** and **Apply pose to person**.
Poses are kept in `data/poses.json`; the characters' builds come from `data/looks.json`.

## Node graphs

Scripts, talks and cut scenes are shown as graphs of nodes. Choose one in **Graphs**; **New graph** makes one. A script's function can also
be looked at as **Steps** (below) or as **Text** (words above the area).

A script's function is one column of boxes read from the top down, under a card with its name, what it is for, who calls
it and what it calls. Each box says its step in words. Settings that follow one another share a box, each line chosen on
its own. A talk shows its first line. A `stop here if …` has its way out at the right. What `try`, `if` or a loop holds
stands under it in a dashed frame; the ways of an either-or stand side by side. A function given inside a call is drawn
in the call's box; click **… N more** to open it. Talks keep their left-to-right boards; **Open in Talks ▸** above a
board shows that talk on the **Talks** screen, which is where it is tried.

Click a box to choose it: it shows its pins and what can be added. Click a value to type in place; **Enter** keeps it,
**Tab** goes to the next one, and only that place in the text changes. **+** on the white wire under the mouse adds a step
there. Double-click a one-line `if` to see it as two boxes. Moving boxes about does not change the text; a change of the
steps themselves writes the whole function anew.

No gesture throws steps away unnoticed. Steps that no white wire leads to are outlined in red and a banner counts them;
until they are joined or deleted (**Delete them**) the script keeps its last version.

The list of new nodes describes each entry; the wheel or **Up** and **Down** move through it and **Enter** takes one.
Opened from a wire it holds only what can be joined there, and for a pin of a call that takes a name, the names given to
that call elsewhere come first.

| Key or gesture | What it does |
| --- | --- |
| **Space**, or drag a wire onto empty ground | add a node |
| drop a node onto a wire | put it into the wire |
| **X**, **Delete** | delete |
| **Ctrl+C**, **Ctrl+V**, **Shift+D** | copy, paste, duplicate |
| **F** | join two selected nodes, else show the selection |
| **Home** | fit all |
| **Ctrl+J** | frame the selection |
| **M**, **H** | mute, fold |
| **Ctrl**+right drag | cut wires |
| **Ctrl+1**–**9**, then **1**–**9** | store a view and go back to it |
| **N** | show or hide the side panel |

## Scripts as steps

**Steps** above a script shows a function as a list, one statement to a row, with the number of its line. A condition or
a formula stays whole on its row, values that can be typed stand in boxes, and `if … { return }` reads **stop here
if …**. What an `if`, a loop or a function given to a call holds is set in under it and can be folded; a folded row says
what is inside. A row never takes more than two lines: **…** shows the rest of it and **▴ less** closes it again. A
name that leads nowhere is underlined, with its repair under the row.

The card above the rows stays while they scroll: the function's description, where it is called from and what it
calls. Names on it, and names of functions in the rows, are links.

**On the left**, the outline of the file: its description and its functions under the headings written in it
(`// ---- the performance ----`). A heading folds, and a click opens the function in the look you are in. **Outline ▾**
becomes **Graphs ▾**, the list of all scripts; functions without a name, or written inside another one, are listed there
only when you search for them. **Search all scripts** searches names, files and lines.

**On the right**, what the chosen step is about: its values by name, what the called function does, what is said in a
talk, **▶ Listen** for a sound, a picture of a texture, where else the name is used and what often comes next. With
nothing chosen it shows the card of the function. The outline and this panel stand beside **Graph** and **Text** too,
for the chosen node or the line with the cursor.

Click a value to type a new one: **Enter** keeps it, **Esc** gives up, **Tab** keeps it and goes to the next. **Enter**
on a row opens a line under it to type a new step, with the same suggestions as in Text. Only the letters that have to
change are changed, so comments, blank lines and layout stay; a change that would break the script is refused and the
status bar says why.

| Key or gesture | What it does |
| --- | --- |
| **Up**, **Down** | choose the step above or below |
| **Left**, **Right**, the triangle | fold, unfold |
| **Tab** | type the step's next value |
| **Enter** | add a step below |
| **X**, **Delete** | delete the step |
| **Shift+D** | duplicate |
| **Ctrl+C**, **Ctrl+V** | copy, paste below |
| **G**, or drag | move; **Enter** keeps the place, **Esc** puts it back |
| **M** | mute (wraps the step in `if false`), unmute |
| **Space** | hear the step's sound; on other rows fold and unfold |
| **Alt+Enter** | take the repair under the row |

An empty script offers three beginnings.

## Scripts as text

**Text** above a script shows the whole file, opened at the function you were looking at; going back to **Graph** or
**Steps** shows the function the cursor is in. What you type goes into the script when your hands rest for half a
second (and before anything else happens), and letters typed one after another are one step of **Ctrl+Z**.

A script that cannot be read yet, for instance with a bracket still open, is kept as a **draft**: a line above the text
says so and where the trouble is, the game and **Save** keep the last version that could be read, and nothing typed is
lost while the page is open (the browser asks before closing it). **Discard draft** goes back to that version.

| Key or gesture | What it does |
| --- | --- |
| **Enter** | new line with the same indent, one step deeper after an open bracket |
| **Tab**, **Shift+Tab** | indent or unindent; with a selection, its lines |
| **Ctrl**+arrows, **Home**, **End**, **Page Up**, **Page Down** | move; with **Shift**, select |
| double click, triple click, drag | select a word, a line, a range |
| **Ctrl+A**, **C**, **X**, **V** | select all, copy, cut, paste (without a selection, the whole line) |
| **Ctrl+F** | find in this file; **Enter** next, **Shift+Enter** previous |
| **Ctrl+Space** | suggestions here |
| **Alt+Enter** | take the repair of the underlined name at the cursor |

Brackets and quotes are typed in pairs, and the partner of the bracket by the cursor is framed.

### Suggestions

While you type, a list shows what can stand at the cursor: words of the language and functions of this file and of the
game at the start of a line, the members of an object after a dot, and inside quotes the names that fit that argument
(sounds, textures, scenes, people, talks, effects and others, learned from how the scripts use each call). The names used
often come first. **Up** and **Down** choose, **Enter** or **Tab** takes, **Esc** leaves. Inside a call a line shows its
parameters, the one being written in colour.

### Names that lead nowhere

A sound, texture, scene or particle effect that does not exist, a member of an object or of the engine that nothing
makes, and an object that was never made are underlined, and listed in **Problems**. Point at the underline to read what
is wrong; **Change to …** (or **Alt+Enter**) replaces just that name. Only what can be told for certain is reported:
names put together while the game runs are left alone, and members are reported only when a similar name exists.

## What moves here (the Animation tab)

While the **Animation** workspace is shown, its list, panel and bottom are about movement.

- **On the left**, *What moves here* lists what moves in the scene on view, by rooms: a thing or a person, a short
  sentence and who starts it (the player, a script, the data, or "always"). Movements of the camera and of the
  player stand in a group of their own, with their length. The chips narrow the list, the field searches it, and
  *All things* shows the list of the Layout workspace instead. What the scene itself sets moving (`motion` of a
  record, `rhythm` of a light) is listed too.
  A thing that moves all the time and also on a press or when you come near has a line for each.
- **In the view**, the things that move carry their names. Point at one for a card with *Play here* and *Open*.
- **A click on a thing** that moves opens its movement in the timeline; **Space** plays it, **Esc** lets go of the
  thing and closes it. The panel on the right has a card for each way the thing moves, who starts it (a script's line
  opens on a click), *Try in the game*, the other places that use the same file, and the closed parts *Place*,
  *Moments* and *Technical*. A thing that does not move has **+ Add a movement**, which starts a new sequence with a
  row for it; its name has to be its own, because a sequence finds a thing by name.
- **While a movement is open** the view is its own: the names of other movers and of rooms that are not where it
  moves go away, and come back when it is closed. The card on the right says **What happens here** (the script line
  that starts it, its comment, **Open steps**, **Try in the game**, **Used in N places**) and the values of the lit
  row: **How far** and **How long** (**How wide** and **One stroke** for what goes to and fro) with six ways of
  softness, or, for the camera, where it stands at the start and at the end, what it looks at, the lens and the tilt,
  with **Change this moment**. Opening lights the first row that moves; a click on a row's name lights another. One
  drag of a value is one step of the history.
- **With nothing chosen** the panel tells of the scene: what moves on its own, what the player starts, what scripts
  start.
- **Under the view**, while no movement is open, stand all movements of the game, those of this scene first, with
  chips and a search. A card opens its movement. **+ New animation** makes an empty sequence.

### Ready movements

**+ Add a movement** on a thing (or the wheel, *Add movement*) puts a drawer under the view. **Ready-made** has
*Opens*, *Slides*, *Swings*, *Spins*, *Bounces*, *Shakes*, *Falls over*, *Floats*, *Follows a path*, *Breathes* and
*Nods* (the last two for people only); a tile that does not fit the thing is grey and says why. Pointing at a tile
moves the thing at once, a click (or the keys **1–9**) takes the movement: its dials are on the right, the hinge and
the way are drawn in the view and their dots can be dragged, and *Follows a path* takes clicks on the floor.
**Keep it** writes the sequence, lists it in the scene and gives the thing an `id` if it had none; one **Ctrl+Z**
takes it back, the new file too (a file already saved to disk stays), and redo brings both back. **Cancel** or
**Esc** leaves everything as it was. **Goes with it** adds a recording to the movement, on a Bounces at every
landing. *Stops at what stands in its way* ends a movement where the thing would run into a collider.
The first tile, **New animation**, starts an empty sequence; **Record it** is below. *From the game* lists the
project's own movements. **Keep it in Mine**, on the card of a kept movement, names it and puts it on the shelf
**Mine**.

**Mine** (a shelf of the drawer, and a chip among *All movements of the game*) shows your own animations as tiles: a
picture, the name, who does it and how long it takes. A tile that does not fit the chosen thing or person is grey and
says why. Under the chosen tile are its sentence and poses, **Open and change**, **Duplicate**, **Rename**, **Other
picture…** (then press a pose) and **Put it on** with the people or things of the scene, those that have it ticked.
A tile can also be dragged onto somebody or something in the view.

Putting one on shows it there at once; nothing is written until **Keep it**, and **Esc** or **Cancel** leave all as it
was. The card has the sliders the animation offers for this place alone, what to do with what a person holds, which
thing plays which row (*may be left out* where so), **When does it start?** with *Only the first time*, **What can
be set** (a tick makes a slider for everyone who uses it) and **Used in N places** with the way to each. **Change
all** opens the animation itself, which changes it everywhere; **Make a copy for …** gives this place its own, and
**Take it off** removes it from this one (it stays in Mine). On a person other than the one it was made on, a note in
the view says so and how they differ in height. Where a talk of the person would win over a press, the card says it
under **When does it start?**. A kept animation of one thing keeps the card of that place; press a piece in the strip for
the card of pieces.

The card of a kept movement of a person shows its poses under the view, to be looked at; **Change it** (or **Change all**) opens them.
Whatever would cover the person is left out of the view until the movement is closed.

A kept movement still has its dials (*Movement: …*). Turning one writes the keys again. If the keys were edited by
hand, the card says so and offers to make them from the dials again; **Turn into moments** forgets the dials.

**When does it start?** is *The player presses E at …* (the key is the project's `press` in data/editor.json, docs/PROJECT.md; without one the sentence says *acts* and the
card says so; with the words offered, and whether the next press plays it back), *A script says so*, *The player comes near* (how near, and whether it goes back after) or *It moves all the
time*. It is written in the scene's list `movements` (docs/SCENES.md), which the game runs with
`library/scripts/movements.bleed`.

### A movement of a place

A movement the scene lists with a start of the player (a cupboard, a drawer, a fridge) is shown whole.

- **The view** looks at it from before it, near.
- **The strip** has a row for every thing that moves, with its picture (two doors are *Left door* and *Right door*),
  then a row for every recording of the sound it sets off with: its waveform, how loud it is or how often it plays,
  and how many takes it has. A clip of a cue may carry `label` (the row's name); its block says the folder of the
  recording. When the script that names the sequence has somebody speak afterwards, *Then … says* shows the first of
  the texts and after how long. Under the strip, **Closing: … show** shows the sounds of going back instead.
- **The words about parts** come from the sequence's data: in `made`, `noun` is what one moving part is called
  (*door*, *lid*, *hatch*) and `of` what they belong to. Without them the rows and the card say *part*; nothing is
  guessed from the names of things, and it works the same for something 10 cm or 5 m big.
- **The card** says *What happens here* (with **Open steps**, **Try in the game** and **+ Script**), the dials of
  the movement, *does the same* for a second door (taken off, each door gets its own dials), *Closing goes the same
  way back*, and *Same movement elsewhere*: with **Change all** a turned dial is turned in every place that moves the
  same way, with **Only this one** only here. *Place*, *Moments and curves* and *Technical* are folded.

### Animations put together from pieces

**New animation** (under the gallery, "+ Add" of the list, "New…" of the wheel and of the drawer) asks who or what
moves: the chosen thing, the camera, or several chosen things. "Or start from a copy of" takes a ready movement, one of
the game's movements or one of your own; the original is not changed. **A person** starts an animation made pose by pose (below).

An animation of things has a row for every thing on the strip and a block for every piece: a ready movement with its own
dials. Under the strip are the pieces to add. Drag one to the end of a row and it comes after the last piece there; drop
it at the start of a piece on another row and the two start together; drop it at the end of one and it follows it. A
click on a tile adds after the last piece of the chosen thing. "+ then…" after a row does the same from a list, and
**+ Another thing** takes the chosen thing, or the next one clicked, in. A thing that was part of the room is made
movable by itself. A movement made from one ready movement becomes an animation of pieces when a second one is added.

Drag a block to change when it starts (a linked piece follows the one it is linked to when that gets longer), drag its
right end to change how long it takes, or drag it onto another row. A right press on a block duplicates, removes or
breaks it; one on a thing's name takes the thing out. The card shows the chosen piece: its dials, "Starts" (after
another piece, or at a time of its own), its softness, **Break into moments**, which turns all pieces of that thing
into ordinary keys to move one by one, and under **More ▸** the rest, **Remove** among it. In the view a blue copy shows where the thing starts, an orange one where the
piece before leaves it, and the orange dot can be pulled; on something that falls over it sits at the end of the arc and
sets the angle. Every change is one step of Undo.

Until it is kept, the animation is listed first under "What moves here", in the group **New**. A sound added with
"+ Sound, line…" gets a row of its own, named after the recording's folder. Beside the pieces, **Mine** adds the pieces
of one of your own animations to the chosen thing, and **All** opens the gallery of every ready movement.

The card also has one line for each thing with the question it is asked by where the animation is used elsewhere (click a
line to write it), and **What can be set later**: ticked at first are how far the first piece goes, which way the thing
falls and how long the whole takes; how loud the sound is and everything else wait to be ticked, the latter under
**More ▸**. **Keep it in Mine** and **Cancel** stay at the foot of the card. Cancel takes the animation away and, when
nothing else was changed in the scene meanwhile, leaves the scene as it was. Undo after keeping it brings it back under
**New**. A sound with several numbered recordings in one folder takes the next of them each time it plays. While pieces are edited the view shows no name
chips and no outline of the chosen thing, so that they do not cover the copies and dots.

The file keeps the pieces in `parts` and where each thing stood in `stands`, and always the worked-out keys beside them,
so the game plays it like any other movement (docs/SCENES.md, "movements"). If the keys are changed by hand, the card
offers to make them from the pieces again or to keep the moments.

### A person's own animation

With a person chosen, **+ New animation** (under the view) or the drawer's **New animation** starts an animation made
pose by pose and tried on that person.

- **The strip** has a ruler of seconds with the playhead, and under it the poses as numbered pictures, placed by their
  time. Click one to work on it; **P** or **Add pose** puts another one after it, the arrows go to the next one,
  **Delete** takes it away (the person it is tried on stays). Drag a time between two poses to make the way longer or
  shorter; what follows moves along. The green bar over the pictures is what repeats: drag its ends.
- **Under the poses** are the *Place* row (**Walk there…** and a click on the floor, **Stand still** to undo it), the
  sounds and lines, and **+ Add at … s** for a sound, a line, a lamp, the camera or a script step at the playhead.
- **In the view** pull the balls (hands, elbows, head, chest, hips, knees, feet): only the chosen pose changes, and
  one pull is one step back. The pose before is drawn in blue, the one after in orange, each with its number.
- **On the left** are the project's poses, *My poses* (**+ Keep this pose** adds the chosen one to the project's file
  of poses) and the poses of any other movement, to take one by one. A pose is called by its name in the file, or by
  its optional `called` when the name alone does not say it well. Of the other movements the one nearest by name
  stands with its picture, then one more with how many there are besides; type in the search to see others.
- **Over the view** the path ends with the person and the name of the animation.
- **A thing that is taken and carried** cannot be made by pulling a hand: the thing stays where it stands. It takes a
  track of the kind `held` in the movement's file (a thing the person's record names, with its place and turn in the
  hand); the strip shows and moves such a track, but does not add one.
- **On the right** are the name, the chosen pose's picture with *Mirror*, *Duplicate*, *Remove*, *Feet stay on the
  ground* (a standing foot keeps its place between the poses) and *Looks at the player* (in the running game the head
  turns after the player as far as the neck reaches), then how long and how softly they go to the next pose, *Repeat*
  (once, some times or until stopped; the ends of the green bar say which poses), *What can be set later*, the sliders
  offered where the animation is used, and *When does it start?* (the player presses E at the person, a script says so,
  the player comes near, or they do it all the time). The head turning after the player is not shown in the editor.
- **The view** shows the person whole and from the front, in plain textures (*Textured*), while one of their movements
  is made or put on: what stands well before them (a wall the camera would be behind) is not drawn, and the scene keeps
  it. Where no way from the front is free, what stands between is left out too. The shading and the camera of before come back
  afterwards. The camera moves only when the person changes, so it can be turned.
- A new animation of a person starts with *How many times*, *How long* and *How high the hand goes* (or *How far it
  goes*) ticked.
- **Hands that hold things**: pull a hand's ball onto a thing and let go. From this pose on the hand stays on it, also
  while the thing moves; the trunk leans and the knees bend by themselves, no farther than a person standing would
  (about 50° forward, 40° of turn), and the hand lets go softly of what is still out of reach. While the ball is over a thing it is
  outlined and the status line says what a release would do; hold **Alt** to never take hold. A held ball is green, with
  the thing's name. Pull it away, or press **Let go** on the card, to free the hand from that pose on. Under the poses
  each held stretch is a bar: drag its ends (they keep to poses, **Shift** puts them anywhere), or choose it and press
  **Delete**. *Mirror* swaps the hands. A thing taken hold of is made a moving thing, so that the game can find it.
- **Hands and feet adapt** (inverse kinematics) can be turned off: for one animation (the check box on the card), for
  one person (their settings in Layout) or for the whole game (the ☰ menu of the strip). Off, hands do not reach for
  what they hold and feet do not look for steps and snow: the poses are exactly as set. The held stretches stay in the
  file, greyed.
- **Walk there…** (the row *Place*), then a click on the floor: they walk there while the animation plays. The walk
  is a straight line, and it belongs to the person it was tried on.
- **Keep it in Mine** keeps the animation; from then on a change in it shows everywhere it is used. **Cancel** drops
  it. **Save** writes the files.
- An animation of yours that moves several things opens on the strip; its card has *Used elsewhere, it asks* (the
  question for each thing, and whether it may be left out) and *What can be set later*.

### Recording

**Record** (the drawer's last tile, or the wheel) draws a red frame round the view. Move the thing: every time you
let go, a moment is added, and dots with their times show the way. *While recording* keeps things on the floor or
above it, or follows the mouse in real time instead. **Ctrl+Z** takes back the last move; **Stop** (or **Esc**) puts
the thing back where the scene has it, with the movement left on the strip.

### Lamps

With a lamp chosen, the bottom asks **How does the lamp shine?**: a tile for every rhythm of the project's
`lampRhythms.json`, with eight seconds of it drawn, chips by what the names speak of, a search and *Most used*.
Pointing at a tile makes the lamp in the view shine so, with sixteen seconds of it floating over the view;
**Space** stops the light, a click (or **1–9**) keeps the rhythm. On the right are how strongly it wavers, its
number (two lamps of one rhythm with different numbers do not blink together), its colour, the condition under
which it shines if it has one, the movements it takes part in, the script lines that name it (**+ Script**), its
brightness and reach and, folded, its place and technical name. Brightness is in lux a metre from the lamp, with a
light one knows beside it ("like a 60 W bulb"). A tile's words come from the rhythm's `says`.

### The wheel of a thing

In this tab the wheel of a thing or a person holds *Play here*, *Add movement* (*New…*, *Opens*, *Slides*,
*Bounces*, *All…*), *Who starts it*, *Record*, *Try in game* and *More*. *Play here* and *Who starts it* are there
only for what has a movement.

The player is called by the name of the speaker marked `"player": true` in `speakers.json`, else "Player". A scene
read only from a script around the line that starts a movement is a guess, and the card says so.

What moves is read when the tab is first shown, a part with every frame, and again only for files that changed.
Lists, rows and cards speak in words and whole degrees. A thing with no name of its own is called by its id, taken
apart ("matchStick" is "Match stick").

The logic is in `engine/moves/` and `engine/things/moving.blood`; `tools/moves.sh <game>` prints what it finds, and
with `--check` the names and sentences that still say a name of code or a part of a degree.

## Timeline

While a sequence is open the panel under the view is its **strip**. The header has the movement's name and what starts
it, **back to the start**, **Play here**, **Repeat**, the time of the playhead and the length, **Fit**, and **…** with
everything else: the list of sequences, a new sequence or sound cue, a cut scene turned into a sequence, a new track,
looking through the camera, **Play in game**, the steps, **Auto key**, **Snapping**, the channels **Rotation X** and
**Rotation Z**, the commands on keys and clips, markers and the fields of the sequence.

- A **row** is what moves or is heard: its picture, its name and a sentence about it. Between two moments lies a
  **block** with the way of getting there drawn inside it; a **dot** is a moment. Drag a dot to move it in time, or the
  edge of a sound or a line to change how long it lasts. Sounds show their wave and the name of their recording, and
  a person's **Whole body** row small figures of the poses.
- A talk's row is called by who speaks, and its block says the first line (or the talk's name). Every step of a
  script has a row of its own with its time; the block says what the step does (a line it says, the comment above it,
  or the first thing its code does) and the first thing the call is given. The camera's row shows small pictures of
  what the camera sees at its moments.
- A talk and a waited-for step take no time in the file, but have a width on the strip: the time it takes to read the
  talk, else a second. The ruler says **waits** over that room, the block ends in three dots, and everything later is
  drawn further right. The times in the file do not change.
- Where a camera or a value only jumps (keys that **hold**), the strip shows still pieces apart from each other: the
  value held, or for the camera *cuts to another place*, each with its own small picture.
- A clip with a line of **speed** or **low-pass** has a row of points under its track: drag a point in time, set its
  value on the card, delete it with Delete.
- A **click on a sound** puts its card on the right: start, length (a range, or **given at the start**), volume,
  speed, how often and how far apart, how they change over the times, the rhythm its loudness goes by, where it is
  heard from, and **+ Speed point** / **+ Low-pass point**. A sound can be made **a tune of notes** (the notes in one
  line, `pitch:beats:to`, `-` for a rest; beats a minute, wave) or **chatter of syllables** (how many, a sentence, the
  pause, how it falls). A double click on a **clip of clips** shows its clips as
  rows (drag to move, the card for the rest); **Esc** goes back.
- With a row chosen by its name the card also has, for a sound, where the whole track is heard from, and for a thing
  or a person, **Waits for what is in its way**; and always **Rests between rounds**.
- The card of a moment of a place or a gaze can **fasten** it to somebody or something (which, its part, follows while
  it lasts, lag, the offset), and a moment of a place can say **walks along points from here** (points, speed, a step
  every so many metres, its sound).
- After a walk the playhead still shows the time written in the file; while the walk lasts it stands where the walk
  starts.
- A lamp track aimed at a rhythm or a group (`rhythm:…`, `group:…`) lights those lamps of the scene in the view as
  bright as its **power** says.
- Played here, a sound goes by its rhythm, and one heard from a place is quieter the farther the camera is and comes
  from its side. The game's own stage may do it differently.
- Moments too close to tell apart are named at the bottom, with a button that spreads the first second.
- A row whose thing is no longer in the scene (and that no script builds) is red; a click on its name offers another.
- **Blocks** (**Poses** for a person), **Moments** (the single keys of every channel) and **Curves** (every changing
  number with a scale and unit of its own; drag its dots and handles) are the three looks, at the bottom right.
- **+ Add** puts a movement, sound, line, lamp, camera moment or script step at the playhead.
- **A click on a moment** puts its card on the right: **When**, the values with their units (for the camera where it
  stands, what it looks at, the lens and the tilt), six ways from here to the next moment (**Own** opens the curve;
  for words a seventh, **Written**, letter by letter),
  **Copy**, **Paste**, **Delete**, **The same for all** and **Make it softer**.
- **The right button** opens a wheel: over a block **Duplicate**, **Later or sooner**, **Softness**, **How long** and
  **How far**; over a dot **Duplicate**, **Later or sooner**, **Softness**, **Wait here** and, for the camera, **From
  the view**; over an empty place **Movement**, **Sound**, **Line**, **Script step** and **Camera**. **More** below has
  the rest, searched by typing. One turn of a dial is one step of the history.

While a sequence is open, the letters belong to what the pointer was over last: over the timeline they work on keys,
over the view on the things of the scene. **I** or **K** insert a key from either. **Space** and the arrows go to the
timeline after a click in it.

| Key | What it does |
| --- | --- |
| **Space** | play, pause |
| **←**, **→** (with **Shift**) | one step (to the start or end) |
| **↑**, **↓** | next, previous key |
| **I** or **K** | insert a key |
| **G**, **S** | move, scale about the playhead |
| **Shift+D**, **X** | duplicate, delete |
| **Ctrl+C**, **Ctrl+V** | copy, paste |
| **T** | interpolation |
| **M** | add a marker |
| **Shift+K** | split a clip |
| **Tab** | curves |
| **Home** | show the whole sequence |

A solid, group or
model that gets its first key is switched to **Animatable in sequences** by itself. Its page of motion also lists
what **moves by itself** (`motion`): the kind (also **jump** and **rhythm**, which asks for the rhythm) and the field
are picked from lists.

**… → Play in game** shows the file as it is now in the running game, started in the scene the file names (else
the one on view). A sequence with a camera plays as a cut scene; a movement of things plays where they stand; a
movement of a body is given to somebody who is there. When the game cannot try it, the bottom line says why.

**Space** also plays the sequence in the 3D view, without the game: moved things, people and the camera's pyramid show
in the room. A movement with nobody and nowhere of its own shows a plain figure on the floor.
Afterwards everything is back where the scene has it, the playhead too; the scene itself is never changed.

A movement of the camera is looked at from where its whole way fits, from above if need be. Its first and last
moments are named beside their cameras, and the framed picture at the lower left is what the player sees at the
playhead. A figure that stands for a movement with no person is put where the person whose script starts it stands,
else by the way into the scene, and is seen from the front.

A moved thing draws its way as an orange line with a dot at each moment, faint copies of the thing where else it goes,
and the chosen moment's value beside its dot. Drag a dot to write that key (**Ctrl** snaps to 15° or 5 cm); one
**Ctrl+Z** takes the whole drag back. A teal line marks the hinge or pivot it turns on. A movement of a body shows the
way of the hand and faint figures before and after. A thing that a script builds cannot be shown here; the view says so.

Pinching (or **Ctrl** with the wheel) zooms the timeline by how far the fingers go. In the list of files the sequences
come before the sound cues, and a file with a description shows it.

## Textures

Each row of the **Textures** list shows its texture; click a row to choose it (it is then shown larger under the list, and
goes on the selected solids). **Space** over the list opens a large preview with the size in pixels; the arrows go to the
previous and next texture of the list, as the search leaves it, and **Space** or **Esc** closes it.

Drag a texture from the list onto a solid in the 3D view: the solid under the mouse is outlined, and dropping puts the
texture on the whole of it; with **Shift** or **Alt** held, only on the face of a box under the mouse. **Ctrl+Z** takes it
back; **Esc** gives up the drag.

**+** in the **Textures** list imports a picture; it is resized to the size of the game's textures. **paint** beside a
texture opens it with **Pencil**, **Eraser**, **Fill**, **Eyedropper**, **Line**, **Rectangle**, **Ellipse**, **Select**
and **Move**. **Save texture** writes it.

## Sounds

A recording is never overwritten: the editor stores the steps to apply to it (`data/soundEdits.json`) and applies them
every time it plays.

1. Open the sound window: **edit** or a double click in **Sounds**; **Edit sound…** in the menu of a clip on the
   timeline; **Open in Sound** on a recording in **Talks**; or the **Edit sound** buttons under a selected node.
2. Add steps with **+ Add** (type to search, **Enter** adds) or **Presets** (telephone, radio, television, through a
   wall, stairwell, church, old tape, distant whisper, monster, dreamlike). A preset is made of ordinary steps: each can
   be changed, switched off (**✓**), moved (**≡** or the arrows) or removed (**×**).
3. Listen with **Space**; **O** switches between the original and the edited sound. Drag over the waveform to hear only
   that part (**Loop** repeats it), or to use **Trim to selection** or **Loop from selection**. The wheel zooms.
4. In a **Volume envelope** step, double-click the waveform to add a point and drag to move it.
5. Red parts and the word **Clipping** mean it is too loud: lower it or add **Normalize**.
6. **Save** (**Ctrl+S**). **Ctrl+Z** undoes. **Restore original** removes all steps.

**Save as new sound** makes a variant with a new name and leaves the original as it was; choose the variant wherever a
sound is chosen. **Delete variant** removes it. **Load your own file…** adds an mp3, ogg or wav file as a new mono
recording, and **Export WAV** saves the result to disk. A dialogue line is found by its speaker and text, so to change
how a line sounds, edit its own recording rather than making a variant.

## Talks

The **Talks** workspace is one screen: who says something at the left, the talk in the middle, and everything about the
chosen line at the right.

- **The list** shows **People** or **Places**, by scene, the open one first. The search looks in the words of all talks;
  the chips keep only those **Here**, with **Questions** or with **No recording**, which counts the lines that should
  have a voice and have none (not narration, nor the speakers marked `silent` in `data/recordings.json`). Under a name
  stands where they are in the scene, when something there tells it (what a seated one sits on, a room, a solid thing
  that stays, or who they are with), and how many talks they have. **+ New talk** adds one.
- A speaker is shown by their initials in a circle of their own colour.
- **The strip** above the talk has one bar for each talk of the person, under the stages it belongs to when the project
  has stages (`data/facts.json`): the stages of its condition, else those of the condition under which a scene has the
  person (without the stages an earlier way of the talk takes for itself). A stage with a talk of this person shows its
  name; the others are thin columns that tell their name under the mouse, and **+** there adds a version said in that
  stage. A talk with no `title` and no condition is named by its first words.
- **Script** shows the talk as it is said; **Blocks** shows the same talk as joined blocks on a board: the
  **wheel** zooms, dragging the bare board moves it, **Home** shows all of it, **Tab** goes back to Script and **Space**
  tries the talk. Click a line to change its
  words where they stand. **Enter** writes the next line (the other speaker), in Script **Tab** turns it into narration and back,
  **Backspace** in an empty line removes it, **/** (the **/** button, the key in an
  empty line, or the key while no field is typed into) opens the list of other steps: a question,
  a sound, a memory, a sequence (under **More…** or by searching) and whatever the project describes in
  `data/steps.json`. Drag a line to move it. **Ctrl+Z** takes a change back.
  A chosen step's settings stand at the right; **+ at**, **+ range**, **+ wait** and the others add one, and an emptied
  field takes it away again.
- In **Layout** a person chosen in the list is shown from the front, drawn in their pose, with their talks listed in
  the order of the stages. A condition that asks only about the stage (**There when**) is said with the names of the
  stages and picked from them.
- **At the right**: the words and the speaker, the **Recording** (see below), **Only when…**, how it is shown, when the
  talk starts, what it changes (with the places that use it) and, folded, the file.
- A talk is listed under the one the player talks with; thoughts and talks with nobody else under the player (the
  speaker marked `"player": true` in `speakers.json`).
- A flag is shown in the project's words, `"called": { "metAnna": "she has met Anna" }` under `flags` in
  `data/facts.json`; without them its name is written apart. **Name it…** writes the words there.
- **▶ Try it** (or **Space**) plays the talk without the game, up to the chosen line (from the start when none is
  chosen; **From the start** goes back there), from the talk's own stage and with what its condition asks for, with the sounds and sequences of its steps heard (the picture does not move). **Space** says the next line, **1**–**9** answer, **←**
  goes one step back, **Esc** stops. At the right are the place as one before the person sees it, with the person in the pose of their `posture`
  (`data/poses.json`) and the box of the talk over it (**Bigger**), what has
  already happened, which you can change, the stage of the story, ready situations, what was remembered since the start
  and **While trying**. Nothing done there is saved.

## Recordings of lines

The chosen line has a **Recording** card. A speaker listed as silent (`silent` in `data/recordings.json`) has none.

- **Record** reads the line into the microphone; the button turns into **Stop** with the running time and level. The
  silence at both ends is cut short and the loudness matched to the speaker's other recordings. The microphone is let
  go at once, and recording stops by itself after two minutes or when the Talks tab is left.
- **Add a file…**, or drop one mp3, ogg or wav file on the line. Files dropped anywhere else become ordinary sounds.
- Nothing is overwritten: a new recording becomes the heard one (blue) and the old one stays as a take. Click another
  take to make it the heard one; its triangle only plays it.
- When the words or the speaker of a line change, its recording goes along as a take marked with the old words. The
  game does not play it until **Use it anyway**. Undo brings the line and its recording back.
- **Voice of …** plays another line of the speaker, and **List for recording…** saves a CSV file with speaker, line
  and file name for the lines without a recording. Drop files named that way, several at once: each finds its line,
  the others are chosen by hand, then **Put them in**.

Recordings are saved in this browser at once and are part of **Export changes**, **Save files to a folder**, the whole
project file and the next **Play**. "No recording" in Problems follows them.

## Particles

Smoke, sparks, dust, drops, debris, fireflies and birds are effects described in `effects.json`. Open that file from the **Data**
list, or press **Add → Particle effect ▸** and pick a ready one: smoke, steam, fire, sparks, dust, drops, debris,
fireflies or birds. A project without the file gets one.

While an effect is chosen the 3D view shows it alive on an empty floor, and **Properties** list everything an effect can
have, also what the file does not write yet. Every change is seen at once.

- **Pause**, **Restart** and **On and on / All at once** drive the preview. The **Preview** panel sets how fast the time
  goes, how high above the floor the pieces are born and the wind. None of it is saved.
- **New ▾**, **Duplicate**, **Rename…** and **Delete** work on the effect. Renaming finds the name in scenes and in
  `Particles.release("name", …)` of scripts too.
- **Based on** takes another effect as the start; the file then keeps only the differences. Right-click a field and
  **Delete this field** to go back to the inherited or default value.
- **Shape** takes any model of the project as the shape of every piece; **Solid block** makes them plain blocks. Solid pieces
  take the light of their place, fall and lie on the floor. Without both they are glowing squares.
- **Front goes ahead**, **Circling** and **Sides beat like wings** work with any shape. The ready **birds** are nothing more:
  a small model of a bird with these three on.
- **Put into the scene** adds a source of the effect where the eye looks. A chosen source runs in the view of the scene;
  **Overlays → Particles** runs all of them.

A game runs the sources with `Particles.run`, see [Particle sources](SCENES.md#particle-sources); one-time effects are
released by scripts with `Particles.release`.

## Play

**▶ Play** offers **Play from the entrance**, **Play from camera** and the ready situations in `data/situations.json`, if
the game has that file. **F5** starts from the entrance, and stops a running game. Your changes, saved or not, are used.
From the camera means where the camera stands when a player could stand there, else, for a look from above for example,
the nearest free place to what the camera looks at.
Playing never writes the player's saves or settings.

Click the picture to control the game; **Esc** releases the mouse.

The **Play** workspace puts the game in the middle and its panel on the right. What the panel can show depends on what
the game's play scripts answer; see [PLAY.md](PLAY.md).

- **Pause** / **Resume**, **Step** (one frame), **−** and **+** (speed).
- **Free camera** / **Back to player**, **Keys to the game** and the buttons the game has of its own.
- Script errors, with a button to go to the line.
- **State**: stage, chapter, money, weather (**next** goes through the names the game lists), flags and items. Changes
  apply to the running game. **Search flags or items** finds others.
- **People**, **Sounds**, **Lamps** (light and shadows at the selection or the player), **Changes** and **Profiler**, and
  the tabs the game has of its own.
- **Changes** lists what has moved since the start; **Keep changes in the scene** writes the positions into the scene.

Over the picture you can draw outlines (**Colliders**, **Light blockers**, **Floors**, **Action spots**, **People**,
**Triggers**), **Triangle edges** and **Light range**, and look at it as **Game**, **Wireframe**, **Unlit**, **Lighting
only**, **Shadows only**, **Normals** or **Depth**.

### Watching a script

While the game runs, open a script: the rows, or the wires, the game goes along light up.

Set a stop with **F9** on the chosen step or node, or click left of a row's number (in the graph, the dot at a node's
corner). It can be set before the game starts, and stays with its statement when you edit around it. When the game
reaches it, it holds, and everything the game did from there to the end of that frame can be walked through:

- **Step ▶** (**F10**) goes to the next step of this function, **◀ Back** (**Shift+F10**) to the one before; **Into**
  enters the function that is called, **Out** leaves it. The slider goes to any step.
- A row the game passed has an amber number and, on the right, the value it gave; the branches it did not take are grey.
- **Values now** lists the variables. Press an object to see its fields, and any other value to watch it: **Watched**
  draws how it changed. **Called by** leads to the calls around.
- **▶ Resume** (**F5**) lets the game go on.

## Performance overlay

**Overlays → Performance** in the view, the same switch in the overlays over the running game, **More → Performance overlay** in the wheel, or **Shift+P**,
shows a small panel at the bottom left of the picture:

- frames a second, the work of a frame and the longest frame of the last five seconds. In the editor's view, which
  draws only when something changes, it says **still** while nothing moves;
- the last 120 frames, one bar each: the time from the frame before while the drawing goes on (a frame after a rest has
  only its work), with the work in a stronger colour, on a fixed scale of 50 ms. Lines mark 16.7 and 33.3 ms; a later frame
  is amber or red. Over the game the work is split into scripts,
  drawing, people, shadows and the rest, for a game whose scripts count them. Point at a bar for its numbers;
- memory with a line of its last minute (after the first ten seconds): the engine's, what its textures, buffers and render targets take on the graphics card,
  and the page's scripts where the browser says;
- draw calls and triangles drawn in the last frame, and the time of the graphics card where the browser can measure it.

**Work** is the time the page itself spends on a frame. In the editor's view that is the whole redraw: handling the
input, the panels and what is written over the view, painting the window and drawing the 3D picture. In the game it is
the frame of the game's page. Not counted: the time the graphics card needs afterwards (shown apart where the browser can
measure it), what the browser does to put the page on the screen, and the overlay's own repainting.

Over the game a click on it opens the **Profiler**. A narrow view shows only the first row and the chart.

## Bring changes back to the sources

In a Chromium-based browser:

1. **File → Save files to a folder…** and choose the game folder. The changed files are written into its `data/`,
   `scripts/`, `textures/`, `sounds/` and `graphs/` folders.
2. Review them, then pack the game again.

In a browser without folder access:

1. **File → Download changed packs**. You get the changed containers and `packs.json`.
2. Put them into a folder named `packs` inside an empty folder.
3. Take the files out and copy the ones you changed into the game folder:

   ```sh
   sh tools/pack-game.sh <that folder> --unpack <output folder> --all
   ```

Without `--all`, `--unpack` takes out only textures, sounds and graphs.

The other entries of the **File** menu move work between browsers or people:

- **Export changes** / **Import changes…**: only what differs from the published game.
- **Export the whole project** / **Open project…**: everything, in one file.
- **Revert to the released game…**: forgets all changes kept in this browser.

When a new version of the game is published, your changes are laid over it. A file changed on both sides appears in the
**Conflicts** tab, where you choose which version to keep.

## Known limits

- **Save files to a folder…** does not delete files you removed; delete those by hand.
- There is no heightmap terrain and no material node editor, and no editing by several people at once.
