// Geometry and house checking shared by the model files. Internal: use house.js and layout.js.
import { fail, guard, checkInteger, checkNumber, checkText } from './errors.js';
import { roomType, itemKind, paint, pattern } from './catalog.js';

export const VERSION = 2;
export const MIN_SIZE = 3;
export const MAX_SIZE = 12;
/** In UTF-16 units. A character on the screen can take many of them, so this is far above the limit for players. */
export const MAX_NAME = 500;
export const MAX_ID = 100;
/** Rooms stay within this many cells of the origin. */
export const LIMIT = 200;

export const WALL_T = 0.2;
export const DOOR_W = 1.4;
/** Two rooms need this much shared wall for a doorway. */
export const DOOR_SHARE = 2;
/** How far the clear zone reaches into the rooms on both sides of a doorway. */
const CLEAR_DEPTH = 1;

export const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

export const roomRect = (room) => ({ x0: room.x, z0: room.z, x1: room.x + room.w, z1: room.z + room.d });

/** Half width and half depth of an item kind after `rot` quarter turns. */
export function halfSize(kind, rot) {
  const { w, d } = itemKind(kind);
  return rot % 2 === 0 ? { hw: w / 2, hd: d / 2 } : { hw: d / 2, hd: w / 2 };
}

/** Footprint of an item relative to its room's corner. */
export function localRect(item) {
  const { hw, hd } = halfSize(item.kind, item.rot);
  return { x0: item.x - hw, z0: item.z - hd, x1: item.x + hw, z1: item.z + hd };
}

/** Footprint of an item in world cells. */
export function worldRect(room, item) {
  const rect = localRect(item);
  return { x0: rect.x0 + room.x, z0: rect.z0 + room.z, x1: rect.x1 + room.x, z1: rect.z1 + room.z };
}

/** Flat things only get in the way of each other, and so do all the rest: the floor has two layers. */
export const sameLayer = (kind, other) => itemKind(kind).flat === itemKind(other).flat;

/** Rooms only touch along one side, so a pair has at most one doorway. */
export function doorBetween(a, b) {
  const x0 = Math.max(a.x, b.x);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const z0 = Math.max(a.z, b.z);
  const z1 = Math.min(a.z + a.d, b.z + b.d);
  if (z0 === z1 && x1 - x0 >= DOOR_SHARE) return { a: a.id, b: b.id, axis: 'x', x: (x0 + x1) / 2, z: z0, width: DOOR_W };
  if (x0 === x1 && z1 - z0 >= DOOR_SHARE) return { a: a.id, b: b.id, axis: 'z', x: x0, z: (z0 + z1) / 2, width: DOOR_W };
  return null;
}

export function findDoors(rooms) {
  const found = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const door = doorBetween(rooms[i], rooms[j]);
      if (door) found.push(Object.freeze(door));
    }
  }
  return Object.freeze(found);
}

const doorCache = new WeakMap();

/** Doorways of a checked house, remembered because dragging asks for them on every move. */
export function doorsOf(house) {
  let found = doorCache.get(house);
  if (!found) doorCache.set(house, (found = findDoors(house.rooms)));
  return found;
}

/** The floor around a doorway that has to stay free, in world cells. */
export function clearZone(door) {
  const along = door.width / 2;
  const [rx, rz] = door.axis === 'x' ? [along, CLEAR_DEPTH] : [CLEAR_DEPTH, along];
  return { x0: door.x - rx, z0: door.z - rz, x1: door.x + rx, z1: door.z + rz };
}

/** Clear zones that reach into a room, relative to its corner. */
export function localZones(room, doors) {
  return doors
    .filter((door) => door.a === room.id || door.b === room.id)
    .map((door) => {
      const zone = clearZone(door);
      return { x0: zone.x0 - room.x, z0: zone.z0 - room.z, x1: zone.x1 - room.x, z1: zone.z1 - room.z };
    });
}

/**
 * World footprints of the items that stop whoever walks around. Furniture that had to stay
 * in front of a doorway is left out, so that the doorway can be used.
 */
export function solidRects(house) {
  const zones = doorsOf(house).map(clearZone);
  const rooms = new Map(house.rooms.map((room) => [room.id, room]));
  return house.items
    .filter((item) => itemKind(item.kind).solid)
    .map((item) => worldRect(rooms.get(item.roomId), item))
    .filter((rect) => !zones.some((zone) => overlaps(rect, zone)));
}

export const insideRoom = (rect, room) =>
  rect.x0 >= WALL_T && rect.z0 >= WALL_T && rect.x1 <= room.w - WALL_T && rect.z1 <= room.d - WALL_T;

// Houses this module has checked and frozen. They cannot change, so they are not checked again.
const checked = new WeakSet();

/** Freezes a house built from legal parts and marks it as checked. */
export function seal(house) {
  house.rooms.forEach(Object.freeze);
  house.items.forEach(Object.freeze);
  Object.freeze(house.rooms);
  Object.freeze(house.items);
  Object.freeze(house);
  checked.add(house);
  return house;
}

/** The argument check for houses: returns a checked, frozen house or throws. */
export function asHouse(house) {
  return checked.has(house) ? house : readHouse(house, 'bad-house');
}

/**
 * Copies a house out of untrusted data, checking every field. Fields it does not know are left out.
 * An item in a doorway's clear zone is accepted, because a crowded room can end up with one.
 */
export function readHouse(data, code) {
  return guard(code, 'The house', () => {
    const { version, id, name, nextId, rooms, items } = object(data, 'The house', code);
    if (version !== VERSION) fail(code, `The house must have version ${VERSION}`);
    checkText(id, 'The house id', MAX_ID, code);
    checkText(name, 'The house name', MAX_NAME, code);
    checkInteger(nextId, 'nextId', 1, Number.MAX_SAFE_INTEGER, code);
    if (!Array.isArray(rooms) || !Array.isArray(items)) fail(code, 'rooms and items must be lists');

    const byId = new Map();
    const cells = new Map();
    const cleanRooms = Array.from(rooms, (entry) => {
      const room = readRoom(entry, nextId, code);
      if (byId.has(room.id)) fail(code, `Room ${room.id} appears twice`);
      claimCells(room, cells, code);
      byId.set(room.id, room);
      return room;
    });

    const itemIds = new Set();
    const placed = new Map(cleanRooms.map((room) => [room.id, []]));
    const cleanItems = Array.from(items, (entry) => {
      const item = readItem(entry, nextId, code);
      const room = byId.get(item.roomId) ?? fail(code, `Item ${item.id} is in an unknown room`);
      if (itemIds.has(item.id)) fail(code, `Item ${item.id} appears twice`);
      itemIds.add(item.id);
      const rect = localRect(item);
      if (!insideRoom(rect, room)) fail(code, `Item ${item.id} is not inside its room`);
      const others = placed.get(room.id);
      if (others.some((other) => sameLayer(item.kind, other.kind) && overlaps(rect, other.rect))) {
        fail(code, `Item ${item.id} overlaps another item`);
      }
      others.push({ kind: item.kind, rect });
      return item;
    });
    return seal({ version, id, name, nextId, rooms: cleanRooms, items: cleanItems });
  });
}

/**
 * Notes which room each cell belongs to; two rooms on one cell overlap. Comparing all rooms with
 * each other would take seconds for a made-up file with thousands of them.
 */
function claimCells(room, cells, code) {
  for (let x = room.x; x < room.x + room.w; x++) {
    for (let z = room.z; z < room.z + room.d; z++) {
      const cell = x * 2 * LIMIT + z;
      if (cells.has(cell)) fail(code, `Rooms ${cells.get(cell)} and ${room.id} overlap`);
      cells.set(cell, room.id);
    }
  }
}

function object(value, what, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(code, `${what} must be an object`);
  return value;
}

/** Ids are a letter and a number below nextId, so a new id is not already taken. */
function readId(id, letter, nextId, code) {
  const number = typeof id === 'string' && id[0] === letter ? Number(id.slice(1)) : NaN;
  if (`${letter}${number}` !== id) fail(code, `Ids must look like ${letter}12`);
  checkInteger(number, `The number in ${id}`, 1, nextId - 1, code);
  return id;
}

function known(lookup, key, code) {
  try {
    return lookup(key) && key;
  } catch (err) {
    return fail(code, err.message);
  }
}

function readRoom(entry, nextId, code) {
  const { id, type, x, z, w, d, wall, floor, wallPattern, floorPattern } = object(entry, 'A room', code);
  readId(id, 'r', nextId, code);
  known(roomType, type, code);
  known(paint, wall, code);
  known(paint, floor, code);
  known(pattern, wallPattern, code);
  known(pattern, floorPattern, code);
  checkInteger(w, 'Room width', MIN_SIZE, MAX_SIZE, code);
  checkInteger(d, 'Room depth', MIN_SIZE, MAX_SIZE, code);
  checkInteger(x, 'Room x', -LIMIT, LIMIT - w, code);
  checkInteger(z, 'Room z', -LIMIT, LIMIT - d, code);
  return { id, type, x: x + 0, z: z + 0, w, d, wall, floor, wallPattern, floorPattern };
}

function readItem(entry, nextId, code) {
  const { id, kind, roomId, x, z, rot } = object(entry, 'An item', code);
  readId(id, 'i', nextId, code);
  known(itemKind, kind, code);
  checkInteger(rot, 'Item rot', 0, 3, code);
  for (const value of [x, z]) {
    if (!Number.isInteger(checkNumber(value, 'Item position', code) * 2)) fail(code, 'Items stand on half cells');
  }
  return { id, kind, roomId, x, z, rot: rot + 0 };
}
