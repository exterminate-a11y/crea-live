# Architecture

Three layers. Imports only go downwards: `ui` -> `view` -> `model`.

- `src/model/` plain data and pure rules. No DOM, no three.js. Runs in Node.
- `src/view/` draws a house with three.js. Never changes the house.
- `src/ui/` touch controls. Changes the house only through model functions.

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

`store.js`: `createStore(storage)` over a localStorage-like object: `load()` -> `{ house, problem }`, `save(house)` -> `{ ok, problem }`. A damaged save is copied to a backup key before anything is written over it.
- `news()` -> what another tab has stored since this store last read or wrote, in the form `load()` gives it, or null. It only looks; `load()` takes it over
- `setAside(house)` -> `{ ok, problem }`: copies a house to a backup key
- Saving over a version of the same house that this store has not loaded first copies that version to a key of its own. There is one such key, so only the last version written over this way is kept, and the 100 backup keys are not used up. When the copy does not fit, nothing is saved

The app has one house. With two tabs open, the version stored last counts: a tab takes it over when it is shown again and when another tab saves, after a walk if one is going on. That starts a new undo history and drops the selection and a drag. If it is a house with another id, the one on the screen is set aside first. A tab with changes it could not save, or with no room to set its house aside, keeps its own house and says how to save it, unless it has told about a save from a newer app. When the stored house is gone or damaged, the tab keeps its house and stores it again at the next edit or when it is left. If storage cannot be read when a tab without unsaved changes is left, the tab does not notice this: unless it had found it out before, while building or on being left, nothing is stored or said, and the house can be lost. A tab that is left does not write over a house it finds another tab has stored since, or a save from a newer app. It first sets its own house aside when that has changes it could not save, or when it had found its stored copy gone or damaged, while building or on being left before; this needs room for the copy. Otherwise its house is not set aside. So when storage is cleared, another tab stores a different house and this tab is left before it has looked, or before a walk ends, the house on its screen can be lost.

A tab that finds a save from a newer app when it opens, when it is shown or when another tab saves says so once, and again whenever the player taps ⚠️. From then on, until it takes over a later house, which it only does without unsaved changes of its own, it stores nothing and sets nothing aside when it is left. If storage could not be read when the tab looked, a later edit can still write over such a save, after copying it to a backup key.

## View API

`src/view/view.js`: `createView(canvas)` -> the functions below. A value they cannot use throws a `ViewError` with code `BAD_INPUT` and leaves the view as it was. Only null and undefined count as not given, for what is marked `?` or `| null`. An id that is not in the house is an error only for `frameRoom`.
- `setHouse(house)`; `setSelection({ roomId?, itemId? } | null)`
- `setMode('build' | 'walk')`; `setWalker({ x, z, yaw, pitch? })`
- `preview({ roomId | itemId, x, z, ok } | null)`: world position of something being dragged
- `pick(clientX, clientY)` -> `{ itemId?, roomId?, x, z }` in world cells (build mode); an item comes with its `roomId`
- `panBy(dx, dy)`, `zoomBy(factor, clientX, clientY)`, `frameHouse()`; `toScreen(x, z)` -> `{ x, y }`
- `frameRoom(roomId)`: fits one room on the screen; throws `ViewError` for an unknown room. A new canvas size frames the same room or house again until the player pans or zooms; if that room is gone, the house
- `buildScale()` -> CSS pixels per cell in build mode
- `setTime('day' | 'night')`: at night `glow` items light up their surroundings; only walk mode changes
- `setPets([{ itemId, x, z, yaw, moving }] | null)`: where pets are in walk mode; null puts them at their item's spot
- `setBusy(boolean)`: while true a picture is drawn every frame, so slow drawing is noticed during a drag too. Steady frames of 41 to 500 ms lower the pixel ratio within 2.5 seconds, or within 4 when there were quick frames just before
- `resize()`, `render()`

Build mode looks down on the house without a ceiling. Walk mode is first person at eye height 1.5 with a ceiling.
Yaw 0 faces -z; positive yaw turns left. Frames are drawn only when something changed. Pixel ratio is capped at 2 and goes down by itself when frames are slow. No real-time shadows.
`src/view/paint.js` lights rooms and furniture at their corners instead of at every pixel. It knows one sky light and one sun; another light in the scene would have no effect on them.
`src/view/furniture/*.js`: one file per group, each exporting `MODELS`: `{ kind(mesher, w, d, h) }` and `GLOW`: `{ kind: { x, y, z, color } }`, the middle and colour of the bright part of items that glow.
`src/view/items.js`: joins them; `itemGlow(kind)` gives the glow or null; `buildItem(kind)` -> `THREE.Group`, centred on the footprint, standing on y = 0.
