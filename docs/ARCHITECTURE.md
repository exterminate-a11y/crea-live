# Architecture

Three layers. Imports only go downwards: `ui` -> `view` -> `model`.

- `src/model/` plain data and pure rules. No DOM, no three.js. Runs in Node.
- `src/view/` draws a house with three.js. Never changes the house.
- `src/ui/` touch controls. Changes the house only through model functions.

`src/main.js` starts the app and `src/offline.js`; neither is imported by the layers.

Plain ES modules, no build step. The only library is `vendor/three/`.

## House data (version 2)

Distances are grid cells. `x` runs right, `z` runs down the screen in build mode, `y` is up.

```
house = { version: 2, id, name, nextId, rooms: [room], items: [item] }
room  = { id, type, x, z, w, d, wall, floor, wallPattern, floorPattern }     x, z = top-left corner; integers; w, d from 3 to 12
item  = { id, kind, roomId, x, z, rot }           x, z = centre, relative to the room corner, steps of 0.5; rot 0..3 clockwise quarter turns seen from above; fronts face +z at rot 0
```

Items are stored relative to their room, so moving a room carries its furniture.
Rooms never overlap. Walls and doorways are derived, never stored.

Version 1 had no patterns; its rooms become `'plain'`. A save made by any released version keeps opening.

Houses are treated as immutable: an edit returns a new house, or the same one when nothing changes, which makes undo a list of houses.

## Model API

`catalog.js`
- `ROOM_TYPES`: `[{ id, label, icon, w, d, group, wall, floor }]` default size, the furniture group that suits it, and paint
- `ITEMS`: `[{ kind, label, icon, w, d, h, group, solid, flat, glow, pet }]` footprint at rot 0, height
- `GROUPS`: `[{ id, label, icon }]` how furniture cards are grouped; `PATTERNS`: `[{ id, label }]`
- `PAINTS`: `[{ id, label, color }]` color is a `#rrggbb` string
- `roomType(id)`, `itemKind(kind)`, `paint(id)`, `pattern(id)`: lookup; throw `ModelError` when unknown

`house.js` (edits throw `ModelError` with a `code` on invalid input)
- `createHouse({ id, name })`
- `addRoom(house, type, near?)` -> `{ house, id }`; picks a free spot joined to `near`, or to the house when there is no space around it, that keeps the whole house compact
- `snapRoom(house, id, x, z)` -> `{ x, z }`; nearest legal spot for a dragged room, pulled to touch a neighbour when close
- `moveRoom(house, id, x, z)`, `resizeRoom(house, id, { x, z, w, d })`, `removeRoom(house, id)` -> house
- `addItem(house, kind, roomId, x?, z?)` -> `{ house, id }`, or `{ house, id: null }` when the room is full. Takes the free spot nearest to `x, z`; one that is not given is the middle. A standing item without both goes near the middle but leaves floor free for the furniture that suits the room
- `snapItem(house, id, worldX, worldZ)` -> `{ roomId, x, z }`; nearest legal spot, may change room
- `moveItem(house, id, worldX, worldZ)`, `rotateItem(house, id)`, `removeItem(house, id)` -> house
- `paintRoom(house, id, { wall?, floor?, wallPattern?, floorPattern? })` -> house
- `renameHouse(house, name)` -> house; 1 to 24 characters after trimming
- `copyHouse(house, id?)` -> the same house under another id; a new one is made up when none is given
- `itemRect(house, item)` -> `{ x0, z0, x1, z1 }` in world cells, rotation applied

A resize or a moved room keeps every item legal: items are nudged to the nearest legal spot. An edit that cannot keep them all returns the house unchanged; it never drops furniture.

Flat items (rugs, the dance floor) may lie under standing items and pets, and in doorways. Flat items do not overlap each other, and neither do the rest.

`layout.js`
- `doors(house)` -> `[{ a, b, axis, x, z, width }]`; one per pair of rooms sharing at least 2 cells of wall, centred on the shared part; `axis` is the direction the wall runs, `'x'` or `'z'`
- `walls(house)` -> `[{ roomId, side, x0, z0, x1, z1 }]`; floor rectangles per room, side `n|s|w|e`, with door gaps cut out. Each is `WALL_T` thick and lies inside its own room, so a wall shared by two rooms is twice that
- `WALL_T` 0.2, `WALL_H` 2.6, `DOOR_W` 1.4, `DOOR_H` 2.1
- `groups(house)` -> arrays of room ids reachable from each other

`walk.js`
- `startWalk(house, roomId?)` -> `{ x, z, yaw }`, a free spot; other rooms are tried when this one is packed. In a completely packed house the walker starts on furniture and can walk off it
- `buildWorld(house)` -> precomputed colliders
- `step(world, pos, dx, dz)` -> `{ x, z }`; slides along walls and solid items, is guided into a doorway when pushing at its frame, sub-steps long moves, radius `WALKER_R` 0.28

The clear zone is the door's width and one cell deep on each side. Only flat items are placed there. If a new doorway appears in front of any other item, that item goes to the nearest free spot in its room. If no spot is left for it, it stands in a doorway and is not solid while walking.

After a room was moved, added or made another size, the items that have to move are put down one by one, big ones first, around those that are fine. If they do not all fit that way, all items of that layer in the room are put down again, and if that fails too, they stay where they are, or the change is refused when they would not be inside the walls. Not every arrangement is tried. So in a crowded room an item can stand in a doorway, or an item that was fine can move, although there is an arrangement that avoids it.

`pets.js`
- `createPets(house, seed?)` -> an opaque state; pets start at their item's spot
- `stepPets(pets, seconds)` -> `[{ itemId, x, z, yaw, moving }]` in world cells; pets stroll, pause, use doorways, and keep out of walls and solid items. They do not block the walker

`history.js`: `createHistory(house)` -> `{ current, push(house), undo(), redo(), canUndo, canRedo }`, capped at 100 steps

`save.js`: `toJSON(house)` -> string; `fromJSON(text)` -> house, migrating old versions; throws `ModelError` on damaged data

`store.js`: `createStore(storage)` over a localStorage-like object with `getItem`, `setItem`, `removeItem`, `key` and `length`. Each house has its own key, so saving one leaves the others as they are, except that the last removed house can be given up for space.
- `load()` -> `{ house, problem }`: the house that was open last, or the newest readable one when that is gone or cannot be read; both null when there are no houses
- `list()` -> `{ houses: [{ id, name, house, problem }], problem }`: in the order they were made; `house` is null for one that cannot be read, which stays stored as it is, and `name` too when it cannot be made out
- `older()` -> `{ copies: [{ save, name, house, problem }], problem }`: what the first public version put aside, see below. `save` is the text, the rest is as in `list()`
- `open(id)` -> `{ house, problem }`: reads a house and, when it can be read, makes it the one `load()` gives next time
- `save(house)` -> `{ ok, problem }`: stores it under its own id and makes it the one that is open. Gives up the last removed house when it needs the space. It writes over the version that this store read with `load` or `open` or wrote last itself, and over the same house, and refuses otherwise. A version is known by its text, so one that another tab has changed and changed back counts as the one this store read
- `news(house)` -> null when the store has no other version of this house than that one, else `{ house, problem, mine }`: the version that is there, or why there is none, and whether the given house could be in no other place. When storage cannot be read that is true for a house this store has read or written
- `add(house)` -> `{ ok, problem, id }`: puts a house from a file after the others and makes it the one that is open. It keeps its id when no house has it and no removed house has left something under it, and gets a new one otherwise, so it never goes over another house. `id` tells which
- `setAside(house)` -> `{ ok, problem, id }`: keeps a house that `save` refused, under a new id when its own place is taken. The same house in the list is used instead of a second copy; the same means the same name, rooms and furniture
- `rename(id, name)` -> `{ ok, problem }`: another name for a house, without opening it
- `remove(id)` -> `{ ok, problem }`: takes a house away but keeps the last one removed; `removed()` -> `{ id, name, house, place } | null`, with `name` and `house` as in `list()` and in `place` how many houses of the list come before it; `restore()` -> `{ ok, problem, id }` puts it back

`problem` is null, `'damaged'`, `'newer-save'`, `'full'`, `'unavailable'`, `'missing'`, `'removed'` or `'changed'` (another tab has stored a version this store has not read). The single house of the first releases is taken over, and again when an older app saves something new there, unless the same house is in the list already; its old key is only read.

Of a removed house that cannot come back, a short note stays under its key, so that a tab still showing it can tell that it was removed. A removal keeps the 50 newest notes and deletes older ones.

Several tabs can be open. A tab looks for news of the house it has open when it is shown again and when another tab saves, after a walk if one is going on:
- Another tab went on with the house: this tab takes that version over, with a new undo history and nothing selected.
- Both have changes: the one stored first keeps its place, and the other becomes a house of its own with the same name. From then on the tabs have different houses, so a clash adds one house at most and does not repeat.
- The house was removed in another tab: it stays on the screen with a message, and ⚠️ brings it back, or stores it as a house of its own when it can no longer come back. Changes made here go to a house of their own.
- A newer app saved it: that save stays as it is, the player is told once and again on ⚠️, and changes made here go to a house of their own.
- The stored house disappeared or is damaged: the one on the screen is stored again. A house removed more than 50 removals ago counts as disappeared.

A tab that is left stores what could be in no other place, also during a walk, and otherwise leaves the store as it is. When there is no space or a save fails, no house in the list is written over and the player is told. Storage that cannot be read is not told when a tab is shown again, but at the next save, when another house is opened, or when the tab is left.

When the storage cannot be read as the app opens, the player gets an empty house and a message that does not call the stored houses gone. The app looks again when the tab is shown, when another tab saves, when the player opens My Houses or taps ⚠️, and when something is stored:
- Nothing has been changed yet: the house that `load()` gives takes the place of the empty one.
- Something has been built or named: it stays on the screen, also during a drag or a walk, and is stored as a house of its own. A message tells where the others are, if there are any.

Browsers give a page no lock on this storage. A save reads what is there and writes right after that, without a pause, but two tabs that save in the same instant could still write over each other.

### Copies in files

The page "For grown-ups", below the list of houses, opens when its button is held for 2 seconds. Letting go earlier, or scrolling, does not open it, and a tap or a short hold shows a message that says to hold it. What is under the finger on the new page gets no click from it. This keeps a child from getting there by accident; it is no lock, because a child who reads the message can do it too.

On that page `src/ui/copies.js` gives a parent a house as a file. It is a download and nothing else: the app has no way to send a house to anybody.
- `saveCopy(house, name?)` -> null, `'too-big'` or `'failed'`: hands the browser a file with the text of `toJSON(house)`, through a link with `download`. `'too-big'` when the file would be over the limit for opening, `'failed'` when the browser reports an error. Null does not mean that there is a file
- `readCopy(file)` -> a promise of `{ text, problem }`. A file over 500 KB (512,000 bytes) is `'too-big'` and is not read; one that cannot be read is `'unreadable'`

For a file, the session's `openCopy(text)` does the rest: it checks the text with `fromJSON`, saves what is unsaved in the open house as before opening any other, and puts the new one in the store with `add`. Opening the same file twice gives two houses. When a file cannot be opened, the player is told why, no house is added, and the open house stays. As with any save, the last removed house is given up when the new one needs its space.

The same page shows "Older copies" when there are any. The first public version had one house, and put a save that was in its way under `crea-live.backup`, `crea-live.backup.2` to `.100` or `crea-live.backup.other-tab`. These keys are only read. A copy with the same name, rooms and furniture as a house in the list, or as a copy before it, is left out. Tapping one opens it with `openCopy`, as one more house; nothing is taken over by itself. One that cannot be read is named with the reason and stays where it is.

Only houses that can be read are offered for saving. The open one is saved as it is on the screen, also when the storage is full. The app cannot see whether the browser kept the file, so a message after every copy asks the parent to look for it.

### Houses with the same name

Two houses can have the same name, after a copy was opened or when two tabs changed one house. `src/ui/names.js` tells them apart on My Houses: the first in the list is shown with its own name, the next as "My house 2", and so on, past names that houses really have. The house itself keeps its name, because the store takes houses with the same name, rooms and furniture for the same one. The removed house that can come back is counted in its old place, so the others keep their numbers while it is away; one that another tab removed but that is still open here is shown last instead. The numbers are worked out from the list as it is now and are not stored, so they can change later, for example when that house is gone for good because another one is removed. "Older copies" are shown with their own names, a plan and what is in them. The box for changing a name has the name of the house itself, because what is in it is stored.

The name of a saved file is "Crea-live", a space, the name of the house and ".json". For that, the name that is shown, with its number, is changed in this order:
1. Unicode letters, marks (such as accents) and numbers stay, and so do hyphens. Each run of other characters, such as spaces, signs and most of what emoji are made of, becomes one space.
2. Spaces at the start and the end are dropped.
3. When more than 40 Unicode code points are left, only the first 30 and the last 10 stay, so the number at the end does. A letter on the screen can be several code points, as in Hindi, so such names are shortened sooner.
4. When nothing is left, it is "house".

Some emoji, such as ❤️, have an invisible mark that stays, so a file name with only that looks empty after "Crea-live". Two houses can still get the same file name, for example when their names differ only in signs, or when a long name already ends in the same number several times, such as "2 2 2 2 2".

## View API

`src/view/view.js`: `createView(canvas)` -> the functions below. A value they cannot use throws a `ViewError` with code `BAD_INPUT` and leaves the view as it was. Only null and undefined count as not given, for what is marked `?` or `| null`. An id that is not in the house is an error only for `frameRoom`.
- `setHouse(house)`; `setSelection({ roomId?, itemId? } | null)`
- `setMode('build' | 'walk')`; `setWalker({ x, z, yaw, pitch? })`
- `preview({ roomId | itemId, x, z, ok } | null)`: world position of something being dragged
- `pick(clientX, clientY)` -> `{ itemId?, roomId?, x, z }` in world cells (build mode); an item comes with its `roomId` and `stack`: the ids of all items at that point in an order that does not depend on the selection. It holds what is directly under the finger, or what is near when nothing is, and always `itemId` and the item a tap takes with nothing selected. Without an item there is no `stack`
- `panBy(dx, dy)`, `zoomBy(factor, clientX, clientY)`, `frameHouse()`; `toScreen(x, z)` -> `{ x, y }`
- `frameRoom(roomId)`: fits one room on the screen; throws `ViewError` for an unknown room. A new canvas size frames the same room or house again until the player pans or zooms; if that room is gone, the house
- `buildScale()` -> CSS pixels per cell in build mode
- `setTime('day' | 'night')`: at night `glow` items light up their surroundings; only walk mode changes
- `setPets([{ itemId, x, z, yaw, moving }] | null)`: where pets are in walk mode; null puts them at their item's spot
- `setBusy(boolean)`: while true a picture is drawn every frame, so slow drawing is noticed during a drag too. While pictures follow each other frame after frame (a drag, a walk, moving pets), steady frames of 41 to 500 ms lower the pixel ratio within 2.5 seconds, or within 4 when there were quick frames just before
- `resize()`, `render()`

Build mode looks down on the house without a ceiling. Walk mode is first person at eye height 1.5 with a ceiling.
Yaw 0 faces -z; positive yaw turns left. Frames are drawn only when something changed. Pixel ratio is capped at 2 and goes down by itself when frames are slow. No real-time shadows.
`src/view/paint.js` lights rooms and furniture at their corners instead of at every pixel. It knows one sky light and one sun; another light in the scene would have no effect on them.
`src/view/furniture/*.js`: one file per group, each exporting `MODELS`: `{ kind(mesher, w, d, h) }` and `GLOW`: `{ kind: { x, y, z, color } }`, the middle and colour of the bright part of items that glow.
`src/view/items.js`: joins them; `itemGlow(kind)` gives the glow or null; `buildItem(kind)` -> `THREE.Group`, centred on the footprint, standing on y = 0.

## When the app does not start

`index.html` itself has a short text that the app is still loading and what to do when that stays. The stylesheet shows it after 8 seconds, and `src/ui/app.js` takes it away as the last step of the start. So it also appears when a module of the app is missing, empty or broken, and it is gone when the app runs or says that there is no 3D. Nothing can show it when `index.html` does not arrive. Without the stylesheet the text shows at once, but goes away as well when the app starts, which then has no looks.

The version a person sees, at the bottom of the page for grown-ups, is `WORDS.version`; a test compares it with `package.json`. It has nothing to do with the version of the house data or the one in `sw.js`.

## Offline

`sw.js` keeps a complete copy of one version of the app on the phone, so it opens without a network. `src/offline.js` registers it and asks the browser to keep saved data. Files are checked against their hashes, so versions never mix. A new version is fetched in the background and used once every page of the old one is closed; a reload is not enough. The list of files in `sw.js` is written by `node tools/make-sw.mjs`, which has to run after the last change, with the result in the same commit; a test fails when it is out of date.

A phone that already has the app keeps working when a listed file arrives wrong, because the new copy is then refused. Nothing guards `sw.js` itself or a first visit, so the website has to send every file right.

## Publishing

`.github/workflows/publish.yml` puts `main` on GitHub Pages, which needs "GitHub Actions" as the source in the repository's Pages settings. After that `tools/check-live.mjs` compares the files of the app, `sw.js` and the address itself with the commit, as browsers ask for them, with gzip only and uncompressed. All of them have to stay right for 11 minutes, because GitHub Pages keeps answers for 10. It has sent empty files after a publish it called successful. The check sees only the servers near the machine it runs on, and does not look at content types.

Everything in the repository is published except hidden files and folders. Published but not checked, because the app does not load them: `README.md`, `package.json`, `docs/`, `test/`, `tools/` and `vendor/three/LICENSE`.

A failed check does not repair or take back anything. Publish again with "Run workflow" for `main`. "Re-run all jobs" publishes the commit of that run again: after a newer push it puts the older version back on the website, and the check passes because it compares with that same older commit. "Re-run failed jobs" after a failed check only checks again. Wait for one publish to finish before the next push: with two close together the older one can come last, and then its check passes as well. "Run workflow" for `main` puts that right.

## Storage on an iPhone

An iPhone home-screen app has its own storage, apart from Safari's. A house is moved between them as a file, saved and opened on the phone.
