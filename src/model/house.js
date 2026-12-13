// Building and changing a house. Houses are frozen; an edit returns a new one,
// or the same one when nothing changes.
import { fail, guard, checkInteger, checkNumber, checkText, readOptions } from './errors.js';
import { ITEMS, itemKind, paint, pattern, roomType } from './catalog.js';
import {
  asHouse, clearZone, doorBetween, doorsOf, findDoors, halfSize, insideRoom, localRect, localZones, overlaps, roomRect, sameLayer,
  seal, worldRect, DOOR_SHARE, LIMIT, MAX_ID, MAX_NAME, MAX_SIZE, MIN_SIZE, VERSION, WALL_T,
} from './core.js';

/** A room is pulled to a doorway spot up to this much further away than the nearest free spot. */
const PULL = 1.5;
/** When adding a room, moving one item out of a new doorway counts as much as a house this many cells deeper. */
const DISTURB_COST = 8;
/** A cell of house width counts as this many cells of depth, because a phone is taller than it is wide. */
const WIDTH_COST = 1.1;
/** A cell further from the room it should be beside counts little: it decides between equally compact spots. */
const AWAY_COST = 0.05;
/** Space for one more of these is kept too, when the furniture that suits the room leaves any. */
const SPARE = 'sofa';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
// The "+ 0" turns -0 into 0, which survives a trip through JSON.
const toGrid = (value, min, max) => Math.round(clamp(value, min, max)) + 0;
const spread = (list) => [...new Set(list)];

/** An empty house. `id` is made up and `name` is "My house" when not given. */
export function createHouse(options) {
  const { id = newHouseId(), name = 'My house' } = readOptions(options, ['id', 'name'], 'The house options');
  checkText(id, 'The house id', MAX_ID);
  checkText(name, 'The house name', MAX_NAME);
  return seal({ version: VERSION, id, name, nextId: 1, rooms: [], items: [] });
}

const newHouseId = () => `house-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** The same house under another id, so that both can be kept. `id` is made up when not given. */
export function copyHouse(house, id) {
  const base = asHouse(house);
  return seal({ ...base, id: checkText(id ?? newHouseId(), 'The house id', MAX_ID) });
}

/** Longest name a player can give, in characters as they look on the screen. */
const NAME_LENGTH = 24;

/** Gives the house another name, without the spaces around it. */
export function renameHouse(house, name) {
  const base = asHouse(house);
  const trimmed = typeof name === 'string' ? name.trim() : '';
  const length = [...new Intl.Segmenter().segment(trimmed)].length;
  if (length < 1 || length > NAME_LENGTH || trimmed.length > MAX_NAME) {
    fail('bad-argument', `The house name must be text of 1 to ${NAME_LENGTH} characters`);
  }
  return trimmed === base.name ? base : seal({ ...base, name: trimmed });
}

// ---- Rooms ----

/**
 * Adds a room of a type, joined by a doorway to `near`, or to any room when that one has no space around it.
 * It goes where the house as a whole stays compact.
 */
export function addRoom(house, type, near) {
  const base = asHouse(house);
  const { w, d, wall, floor } = roomType(type);
  const beside = near == null ? null : findRoom(base, near);
  const spot = base.rooms.length === 0 ? { x: 0, z: 0 } : joinedSpot(base, w, d, beside);
  if (!spot) fail('no-space', 'There is no space left around the house');
  const id = takeId(base, 'r');
  const room = { id, type, x: spot.x, z: spot.z, w, d, wall, floor, wallPattern: 'plain', floorPattern: 'plain' };
  const rooms = [...base.rooms, room];
  const next = { ...base, nextId: base.nextId + 1, rooms, items: settle(rooms, base.items) };
  return { house: seal(next), id };
}

/**
 * The doorway spot that keeps the longer side of the house short and little furniture in the way;
 * of about equal spots, the one closest to the room `beside`, or to the middle of the house.
 */
function joinedSpot(house, w, d, beside) {
  const { rooms } = house;
  const rects = rooms.map(roomRect);
  const byId = new Map(rooms.map((room) => [room.id, room]));
  const itemRects = house.items.filter((item) => !itemKind(item.kind).flat).map((item) => worldRect(byId.get(item.roomId), item));
  const whole = around(rects);
  const centre = beside ? roomRect(beside) : whole;
  const middleX = (centre.x0 + centre.x1) / 2;
  const middleZ = (centre.z0 + centre.z1) / 2;

  const search = (joined) => {
    let best = null;
    for (const { x, z } of joined.flatMap((room) => spotsAround(room, w, d))) {
      const after = around([whole, { x0: x, z0: z, x1: x + w, z1: z + d }]);
      const side = Math.max((after.x1 - after.x0) * WIDTH_COST, after.z1 - after.z0);
      const base = side + Math.hypot(x + w / 2 - middleX, z + d / 2 - middleZ) * AWAY_COST;
      if ((best && base >= best.cost) || !isFree(x, z, w, d, rects)) continue;
      const zones = rooms.map((room) => doorBetween(room, { x, z, w, d })).filter(Boolean).map(clearZone);
      const disturbed = itemRects.filter((rect) => zones.some((zone) => overlaps(rect, zone))).length;
      const cost = base + disturbed * DISTURB_COST;
      if (!best || cost < best.cost) best = { x, z, cost };
    }
    return best;
  };
  return (beside && search([beside])) ?? search(rooms);
}

/** The smallest rectangle around a list of them. */
const around = (rects) => ({
  x0: Math.min(...rects.map((r) => r.x0)),
  z0: Math.min(...rects.map((r) => r.z0)),
  x1: Math.max(...rects.map((r) => r.x1)),
  z1: Math.max(...rects.map((r) => r.z1)),
});

/** Every position where a w by d room would share a doorway with `room`. */
function spotsAround(room, w, d) {
  const spots = [];
  for (let z = room.z - d + DOOR_SHARE; z <= room.z + room.d - DOOR_SHARE; z++) {
    spots.push({ x: room.x + room.w, z }, { x: room.x - w, z });
  }
  for (let x = room.x - w + DOOR_SHARE; x <= room.x + room.w - DOOR_SHARE; x++) {
    spots.push({ x, z: room.z + room.d }, { x, z: room.z - d });
  }
  return spots;
}

function isFree(x, z, w, d, rects) {
  if (x < -LIMIT || z < -LIMIT || x + w > LIMIT || z + d > LIMIT) return false;
  for (const rect of rects) {
    if (x < rect.x1 && rect.x0 < x + w && z < rect.z1 && rect.z0 < z + d) return false;
  }
  return true;
}

/**
 * Where a room dragged to x, z (its corner) lands: the nearest free spot,
 * or a spot with a doorway to another room when one is about as near.
 */
export function snapRoom(house, id, x, z) {
  const base = asHouse(house);
  const room = findRoom(base, id);
  checkNumber(x, 'x');
  checkNumber(z, 'z');
  const { w, d } = room;
  const tx = clamp(x, -LIMIT, LIMIT - w);
  const tz = clamp(z, -LIMIT, LIMIT - d);
  const rects = base.rooms.filter((other) => other !== room).map(roomRect);

  // The nearest free spot has, on each axis, either the wanted cell or a cell flush with another room:
  // otherwise it could move one cell closer. So only those columns and rows need checking.
  const nearX = Math.round(tx) + 0;
  const nearZ = Math.round(tz) + 0;
  const columns = spread([nearX, ...rects.flatMap((r) => [r.x0 - w, r.x1])]);
  const rows = spread([nearZ, ...rects.flatMap((r) => [r.z0 - d, r.z1])]);

  let free = null;
  let joined = null;
  const closer = (best, px, pz) => {
    const away = Math.hypot(px - tx, pz - tz);
    return (!best || away < best.away) && isFree(px, pz, w, d, rects) ? { x: px, z: pz, away } : best;
  };
  for (const px of columns) for (const pz of rows) free = closer(free, px, pz);
  for (const r of rects) {
    const minZ = r.z0 - d + DOOR_SHARE;
    const maxZ = r.z1 - DOOR_SHARE;
    const minX = r.x0 - w + DOOR_SHARE;
    const maxX = r.x1 - DOOR_SHARE;
    for (const pz of [clamp(nearZ, minZ, maxZ), ...rows.filter((row) => row >= minZ && row <= maxZ)]) {
      joined = closer(closer(joined, r.x0 - w, pz), r.x1, pz);
    }
    for (const px of [clamp(nearX, minX, maxX), ...columns.filter((col) => col >= minX && col <= maxX)]) {
      joined = closer(closer(joined, px, r.z0 - d), px, r.z1);
    }
  }
  // The room's own spot is free, but it may be on none of the columns and rows above.
  const best = joined && (!free || joined.away <= free.away + PULL) ? joined : free;
  return best ? { x: best.x, z: best.z } : { x: room.x, z: room.z };
}

/** Moves a room, with its furniture, to the spot `snapRoom` gives. */
export function moveRoom(house, id, x, z) {
  const base = asHouse(house);
  const room = findRoom(base, id);
  const spot = snapRoom(base, id, x, z);
  if (spot.x === room.x && spot.z === room.z) return base;
  return withRoom(base, { ...room, ...spot }, base.items);
}

/**
 * Gives a room new edges; values that are not given stay. Edges are rounded to cells, sizes are kept
 * from 3 to 12, and an edge dragged into another room stops at it. Furniture stays where it stands
 * when there is space (see settle for crowded rooms), and the house is returned unchanged when no way
 * to fit the furniture is found.
 */
export function resizeRoom(house, id, size) {
  const base = asHouse(house);
  const room = findRoom(base, id);
  if (size == null) fail('bad-argument', 'The new size is missing');
  const wanted = readOptions(size, ['x', 'z', 'w', 'd'], 'The new size');
  for (const [key, value] of Object.entries(wanted)) checkNumber(value, key);
  const { x, z, w, d } = { x: room.x, z: room.z, w: room.w, d: room.d, ...wanted };

  const rects = base.rooms.filter((other) => other !== room).map(roomRect);
  const acrossOptions = edgeSteps(room.x, room.w, x, w);
  const downOptions = edgeSteps(room.z, room.d, z, d);
  let best = null;
  for (const [i, across] of acrossOptions.entries()) {
    for (const [j, down] of downOptions.entries()) {
      const cost = i + j + Math.max(i, j) / 100;
      if ((best && cost >= best.cost) || !isFree(across.at, down.at, across.size, down.size, rects)) continue;
      best = { cost, x: across.at, z: down.at, w: across.size, d: down.size };
    }
  }
  if (!best || ['x', 'z', 'w', 'd'].every((key) => best[key] === room[key])) return base;

  const next = { ...room, x: best.x, z: best.z, w: best.w, d: best.d };
  // A new west or north edge moves the corner that items are measured from.
  const shiftX = next.w === room.w ? 0 : room.x - next.x;
  const shiftZ = next.d === room.d ? 0 : room.z - next.z;
  const items = base.items.map((item) => (item.roomId === id ? { ...item, x: item.x + shiftX, z: item.z + shiftZ } : item));
  return withRoom(base, next, items);
}

/** One axis of a resize: the wanted position and size first, then step by step back to the old ones. */
function edgeSteps(oldAt, oldSize, at, size) {
  const oldEnd = oldAt + oldSize;
  let start = toGrid(at, -LIMIT, LIMIT);
  let end = toGrid(clamp(at, -LIMIT, LIMIT) + clamp(size, -2 * LIMIT, 2 * LIMIT), -2 * LIMIT, 2 * LIMIT);
  const fitted = clamp(end - start, MIN_SIZE, MAX_SIZE);
  // Keep the edge that is not being dragged where it is.
  if (end === oldEnd) start = end - fitted;
  else end = start + fitted;

  const far = Math.max(Math.abs(start - oldAt), Math.abs(end - oldEnd));
  const reaches = far > MAX_SIZE ? [far, 0] : Array.from({ length: far + 1 }, (_, k) => far - k);
  return reaches
    .map((reach) => {
      const from = oldAt + clamp(start - oldAt, -reach, reach);
      return { at: from, size: oldEnd + clamp(end - oldEnd, -reach, reach) - from };
    })
    .filter((step) => step.size >= MIN_SIZE && step.size <= MAX_SIZE);
}

/** Takes away a room and the items in it. */
export function removeRoom(house, id) {
  const base = asHouse(house);
  const room = findRoom(base, id);
  return seal({
    ...base,
    rooms: base.rooms.filter((other) => other !== room),
    items: base.items.filter((item) => item.roomId !== id),
  });
}

/** Changes the paint or pattern of the walls, the floor or both. */
export function paintRoom(house, id, colors) {
  const base = asHouse(house);
  const room = findRoom(base, id);
  if (colors == null) fail('bad-argument', 'The paint is missing');
  const lookups = { wall: paint, floor: paint, wallPattern: pattern, floorPattern: pattern };
  const wanted = Object.entries(readOptions(colors, Object.keys(lookups), 'The paint'));
  for (const [key, value] of wanted) lookups[key](value);
  if (wanted.every(([key, value]) => room[key] === value)) return base;
  const rooms = base.rooms.map((other) => (other === room ? { ...room, ...Object.fromEntries(wanted) } : other));
  return seal({ ...base, rooms });
}

/** The house with one room replaced and its furniture settled, or the same house when that cannot be done. */
function withRoom(base, room, items) {
  const rooms = base.rooms.map((other) => (other.id === room.id ? room : other));
  const settled = settle(rooms, items);
  return settled ? seal({ ...base, rooms, items: settled }) : base;
}

// ---- Items ----

/**
 * Adds an item at the free spot nearest to x, z, measured from the room's top-left corner; one that is
 * not given is the middle. A standing item without both goes near the middle too, but leaves floor free
 * for more furniture, see `roomySpot`; it may be turned for that. Other items are turned only when there is
 * no free spot for them unturned.
 * `id` is null when the room is full or too small.
 */
export function addItem(house, kind, roomId, x, z) {
  const base = asHouse(house);
  const { flat } = itemKind(kind);
  const room = findRoom(base, roomId);
  const target = {
    x: x == null ? room.w / 2 : checkNumber(x, 'x'),
    z: z == null ? room.d / 2 : checkNumber(z, 'z'),
  };
  const blocked = blockedIn(base, room, kind);
  const spot = x == null && z == null && !flat ? roomySpot(base, room, kind, blocked) : firstSpot(room, kind, target, blocked);
  if (!spot) return { house: base, id: null };
  const id = takeId(base, 'i');
  const item = { id, kind, roomId, x: spot.x, z: spot.z, rot: spot.rot };
  return { house: seal({ ...base, nextId: base.nextId + 1, items: [...base.items, item] }), id };
}

/** The free spot nearest to `target`, turned when there is none otherwise, or null. */
function firstSpot(room, kind, target, blocked) {
  for (const rot of [0, 1]) {
    const spot = nearestSpot(room, kind, rot, target, blocked);
    if (spot) return { x: spot.x, z: spot.z, rot };
  }
  return null;
}

/**
 * The free spot nearest to the middle that still leaves space for the furniture that suits the room and is
 * not in it yet, as far as there was space before. When there is no such spot, the one that leaves the most.
 * An item that was part of a packing has its place in it, so adding in another order does not spoil a set.
 */
function roomySpot(house, room, kind, blocked) {
  const here = new Set(house.items.filter((item) => item.roomId === room.id).map((item) => item.kind));
  const orders = new Map();
  const ordersFor = ({ kind: other, w, d }) => {
    const size = `${w} by ${d}`;
    if (!orders.has(size)) orders.set(size, packOrders(freeSpots(room, other, blocked)));
    return orders.get(size);
  };
  const { group } = roomType(room.type);
  const missing = ITEMS.filter((item) => item.group === group && !item.flat && item.kind !== kind && !here.has(item.kind))
    .sort((a, b) => b.w * b.d - a.w * a.d)
    .map((item) => ({ value: item.w * item.d, orders: ordersFor(item) }));
  // Last, and worth less than any item, so that it does not take the place of one.
  missing.push({ value: 0.1, orders: ordersFor(itemKind(SPARE)) });

  const before = spaceLeft(missing, null, Infinity);
  const away = (spot) => Math.hypot(spot.x - room.w / 2, spot.z - room.d / 2);
  let best = null;
  for (const spot of freeSpots(room, kind, blocked).sort((a, b) => a.rot - b.rot || away(a) - away(b))) {
    const left = spaceLeft(missing, spot.rect, before);
    if (!best || left > best.left) best = { ...spot, left };
    if (left >= before) break;
  }
  return best;
}

/** Four ways to fill a room: from one corner or the opposite one, with unturned or turned spots first. */
function packOrders(spots) {
  const turned = spots.toSorted((a, b) => b.rot - a.rot);
  return [spots, turned, spots.toReversed(), turned.toReversed()];
}

/**
 * The total value of the items that can be packed beside `rect`, one by one, each in its first free spot.
 * Gives the best of the four ways, or the first that reaches `enough`.
 */
function spaceLeft(items, rect, enough) {
  let most = 0;
  for (let way = 0; way < 4 && most < enough; way++) {
    const taken = rect ? [rect] : [];
    let total = 0;
    for (const { value, orders } of items) {
      const spot = orders[way].find((free) => !taken.some((other) => overlaps(free.rect, other)));
      if (!spot) continue;
      taken.push(spot.rect);
      total += value;
    }
    most = Math.max(most, total);
  }
  return most;
}

/** Every spot, unturned ones first, where an item is inside the room and clear of `blocked`. */
function freeSpots(room, kind, blocked) {
  const spots = [];
  for (const rot of [0, 1]) {
    const { hw, hd } = halfSize(kind, rot);
    if (rot === 1 && hw === hd) break;
    for (let x = firstCentre(hw); x <= room.w - WALL_T - hw; x += 0.5) {
      for (let z = firstCentre(hd); z <= room.d - WALL_T - hd; z += 0.5) {
        const rect = { x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd };
        if (!blocked.some((other) => overlaps(rect, other))) spots.push({ x, z, rot, rect });
      }
    }
  }
  return spots;
}

/** Where an item dragged to a world position lands. It stays where it is when there is no free spot at all. */
export function snapItem(house, id, worldX, worldZ) {
  const base = asHouse(house);
  const item = findItem(base, id);
  checkNumber(worldX, 'worldX');
  checkNumber(worldZ, 'worldZ');
  const tx = clamp(worldX, -1e6, 1e6);
  const tz = clamp(worldZ, -1e6, 1e6);
  // Nearest rooms first, so that most of the others can be skipped. The item's own room wins a tie.
  const order = base.rooms
    .map((room) => {
      const gapX = Math.max(room.x - tx, 0, tx - room.x - room.w);
      const gapZ = Math.max(room.z - tz, 0, tz - room.z - room.d);
      return { room, gap: Math.hypot(gapX, gapZ) };
    })
    .sort((a, b) => a.gap - b.gap || (b.room.id === item.roomId) - (a.room.id === item.roomId));
  let best = null;
  for (const { room, gap } of order) {
    if (best && gap >= best.away) break;
    const target = { x: tx - room.x, z: tz - room.z };
    const spot = nearestSpot(room, item.kind, item.rot, target, blockedIn(base, room, item.kind, id), best?.away);
    if (spot) best = { roomId: room.id, ...spot };
  }
  return best ? { roomId: best.roomId, x: best.x, z: best.z } : { roomId: item.roomId, x: item.x, z: item.z };
}

/** Moves an item to the spot `snapItem` gives. */
export function moveItem(house, id, worldX, worldZ) {
  const base = asHouse(house);
  return withItem(base, { ...findItem(base, id), ...snapItem(base, id, worldX, worldZ) });
}

/** Turns an item a quarter, shifting it to the nearest spot in its room where it fits. */
export function rotateItem(house, id) {
  const base = asHouse(house);
  const item = findItem(base, id);
  const room = findRoom(base, item.roomId);
  const rot = (item.rot + 1) % 4;
  const spot = nearestSpot(room, item.kind, rot, item, blockedIn(base, room, item.kind, id));
  return spot ? withItem(base, { ...item, x: spot.x, z: spot.z, rot }) : base;
}

export function removeItem(house, id) {
  const base = asHouse(house);
  const item = findItem(base, id);
  return seal({ ...base, items: base.items.filter((other) => other !== item) });
}

/**
 * Footprint in world cells of an item, or of an item-like object for a preview.
 * Reads and checks `kind`, `roomId`, `x`, `z` and `rot`; it does not have to be in the house yet.
 */
export function itemRect(house, item) {
  const base = asHouse(house);
  return guard('bad-argument', 'The item', () => {
    const { kind, roomId, x, z, rot } = item ?? fail('bad-argument', 'The item is missing');
    itemKind(kind);
    const room = findRoom(base, roomId);
    checkNumber(x, 'Item x');
    checkNumber(z, 'Item z');
    checkInteger(rot, 'Item rot', 0, 3);
    return worldRect(room, { kind, x, z, rot });
  });
}

function withItem(base, next) {
  const old = findItem(base, next.id);
  if (['roomId', 'x', 'z', 'rot'].every((key) => old[key] === next[key])) return base;
  return seal({ ...base, items: base.items.map((item) => (item === old ? next : item)) });
}

/** Everything an item of this kind has to keep clear of in a room, leaving out the item `exceptId`. */
function blockedIn(house, room, kind, exceptId) {
  const rects = house.items
    .filter((item) => item.roomId === room.id && item.id !== exceptId && sameLayer(item.kind, kind))
    .map(localRect);
  return itemKind(kind).flat ? rects : [...rects, ...localZones(room, doorsOf(house))];
}

/** The first half cell where the middle of something this far across can be beside a wall. */
const firstCentre = (half) => Math.ceil((WALL_T + half) * 2) / 2;

/** The half-cell spot nearest to `target` where the item is inside the room and clear of `blocked`, or null. */
function nearestSpot(room, kind, rot, target, blocked, within = Infinity) {
  const { hw, hd } = halfSize(kind, rot);
  const tx = clamp(target.x, -1e7, 1e7);
  const tz = clamp(target.z, -1e7, 1e7);
  const maxX = room.w - WALL_T - hw;
  const maxZ = room.d - WALL_T - hd;
  let best = null;
  let away = within;
  for (let x = firstCentre(hw); x <= maxX; x += 0.5) {
    if (Math.abs(x - tx) >= away) continue;
    for (let z = firstCentre(hd); z <= maxZ; z += 0.5) {
      const distance = Math.hypot(x - tx, z - tz);
      if (distance >= away) continue;
      const rect = { x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd };
      if (blocked.some((other) => overlaps(rect, other))) continue;
      away = distance;
      best = { x, z, away };
    }
  }
  return best;
}

/**
 * Makes items legal again after rooms changed. Items that are fine stay; the others go to the nearest
 * free spot in their room, one by one. When the only space left is in front of a doorway an item stands
 * there (walkers pass through it). When the others do not fit that way, all items of the layer are put
 * down again, and when that fails too, they stay where they are if they are inside the walls. Not every
 * arrangement is tried, so in a crowded room an item can move, or stay in a doorway, without need.
 * Returns null when no way to fit the items of some room in it is found.
 */
function settle(rooms, items) {
  const doors = findDoors(rooms);
  const moved = new Map();
  for (const room of rooms) {
    const inside = (item) => insideRoom(localRect(item), room);
    for (const flat of [true, false]) {
      const mine = items.filter((item) => item.roomId === room.id && itemKind(item.kind).flat === flat);
      const zones = flat ? [] : localZones(room, doors);
      const fine = mine.filter((item) => inside(item) && !zones.some((zone) => overlaps(localRect(item), zone)));
      if (fine.length === mine.length) continue;
      const others = mine.filter((item) => !fine.includes(item));
      const spots = pack(room, zones, fine, others) ?? pack(room, zones, [], mine) ?? (mine.every(inside) ? [] : null);
      if (!spots) return null;
      for (const item of spots) moved.set(item.id, item);
    }
  }
  return items.map((item) => moved.get(item.id) ?? item);
}

/** Places items one by one, big ones first, around those that stay. Returns them, or null when one does not fit. */
function pack(room, zones, staying, items) {
  const area = ({ kind }) => itemKind(kind).w * itemKind(kind).d;
  const taken = staying.map(localRect);
  const placed = [];
  for (const item of items.toSorted((a, b) => area(b) - area(a))) {
    const spot = nearestSpot(room, item.kind, item.rot, item, [...taken, ...zones]) ?? nearestSpot(room, item.kind, item.rot, item, taken);
    if (!spot) return null;
    const next = { ...item, x: spot.x, z: spot.z };
    placed.push(next);
    taken.push(localRect(next));
  }
  return placed;
}

// ---- Lookups ----

const findRoom = (house, id) => find(house.rooms, id, 'room');
const findItem = (house, id) => find(house.items, id, 'item');

function find(list, id, what) {
  return list.find((entry) => entry.id === id) ?? fail(`unknown-${what}`, `There is no ${what} with that id`);
}

function takeId(house, letter) {
  if (house.nextId >= Number.MAX_SAFE_INTEGER) fail('no-space', 'The house has run out of ids');
  return `${letter}${house.nextId}`;
}
