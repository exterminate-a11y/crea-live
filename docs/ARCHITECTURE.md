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

Houses are treated as immutable: every edit returns a new house, which makes undo a list of houses.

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
- `copyHouse(house)` -> the same house under a new id, for opening a copy from a file next to the house it was made from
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

The clear zone is the door's width and one cell deep on each side. Items are not placed there. If a new doorway appears in front of an item that has nowhere else to go, the item stays and is not solid while walking.

`pets.js`
- `createPets(house, seed?)` -> an opaque state; pets start at their item's spot
- `stepPets(pets, seconds)` -> `[{ itemId, x, z, yaw, moving }]` in world cells; pets stroll, pause, use doorways, and keep out of walls and solid items. They do not block the walker

`history.js`: `createHistory(house)` -> `{ current, push(house), undo(), redo(), canUndo, canRedo }`, capped at 100 steps

`save.js`: `toJSON(house)` -> string; `fromJSON(text)` -> house, migrating old versions; throws `ModelError` on damaged data

`store.js`: `createStore(storage)` over a localStorage-like object with `getItem`, `setItem`, `removeItem`, `key` and `length`. Each house has its own key, so saving one never touches another.
- `load()` -> `{ house, problem }`: the house that was open last, or the newest readable one when that is gone; both null when there are no houses
- `list()` -> `{ houses: [{ id, name, house, problem }], problem }`: in the order they were made; `house` is null for one that cannot be read, and `name` too when it cannot be made out, which stays stored as it is
- `open(id)` -> `{ house, problem }`: reads a house and, when it can be read, makes it the one `load()` gives next time
- `save(house)` -> `{ ok, problem }`: stores it under its own id and makes it the one that is open. Gives up the last removed house when it needs the space. Refuses with `'damaged'` or `'newer-save'` when what is stored under that id cannot be read
- `remove(id)` -> `{ ok, problem }`: takes a house away but keeps the last one removed; `removed()` -> `{ id, name, house } | null`, with `name` and `house` as in `list()`; `restore()` -> `{ ok, problem, id }` puts it back

`problem` is null, `'damaged'`, `'newer-save'`, `'full'`, `'unavailable'` or `'missing'`. The single house of the first releases is taken over, and again when an older app saves something new there; its old key is only read.

## View API

`src/view/view.js`: `createView(canvas)` ->
- `setHouse(house)`; `setSelection({ roomId?, itemId? } | null)`
- `setMode('build' | 'walk')`; `setWalker({ x, z, yaw, pitch })`
- `preview({ roomId | itemId, x, z, ok } | null)`: world position of something being dragged
- `pick(clientX, clientY)` -> `{ itemId?, roomId?, x, z }` in world cells (build mode); an item comes with its `roomId` and `stack`: the ids of all items at that point in an order that does not depend on the selection. It holds what is directly under the finger, or what is near when nothing is, and always `itemId` and the item a tap takes with nothing selected. Without an item there is no `stack`
- `panBy(dx, dy)`, `zoomBy(factor, clientX, clientY)`, `frameHouse()`; `toScreen(x, z)` -> `{ x, y }`
- `frameRoom(roomId)`: fits one room on the screen; throws `ViewError` for an unknown room. A new canvas size frames the same room or house again until the player pans or zooms; if that room is gone, the house
- `buildScale()` -> CSS pixels per cell in build mode
- `setTime('day' | 'night')`: at night `glow` items light up their surroundings; only walk mode changes
- `setPets([{ itemId, x, z, yaw, moving }] | null)`: where pets are in walk mode; null puts them at their item's spot
- `setBusy(boolean)`: while true a picture is drawn every frame, so slow drawing is noticed during a drag too. While pictures follow each other frame after frame (a drag, a walk, moving pets), steady frames of 41 to 500 ms lower the pixel ratio within three seconds
- `resize()`, `render()`

Build mode looks down on the house without a ceiling. Walk mode is first person at eye height 1.5 with a ceiling.
Yaw 0 faces -z; positive yaw turns left. Frames are drawn only when something changed. Pixel ratio is capped at 2 and goes down by itself when frames are slow. No real-time shadows.
`src/view/paint.js` lights rooms and furniture at their corners instead of at every pixel. It knows one sky light and one sun; another light in the scene would have no effect on them.
`src/view/furniture/*.js`: one file per group, each exporting `MODELS`: `{ kind(mesher, w, d, h) }` and `GLOW`: `{ kind: { x, y, z, color } }`, the middle and colour of the bright part of items that glow.
`src/view/items.js`: joins them; `itemGlow(kind)` gives the glow or null; `buildItem(kind)` -> `THREE.Group`, centred on the footprint, standing on y = 0.

## Offline

`sw.js` keeps a complete copy of one version of the app on the phone, so it opens without a network. `src/offline.js` registers it and asks the browser to keep saved data. Files are checked against their hashes, so versions never mix. A new version is fetched in the background and used once every page of the old one is closed; a reload is not enough. The list of files in `sw.js` is written by `node tools/make-sw.mjs`, which has to run after the last change, with the result in the same commit; a test fails when it is out of date.

An iPhone home-screen app has its own storage, apart from Safari's. A house is moved between them as a file, saved and opened on the phone.
