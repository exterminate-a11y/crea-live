// Shared by the model tests: a seeded random generator, random houses and an
// independent check of the house rules that does not reuse the model's own geometry.
import assert from 'node:assert/strict';
import * as edit from '../../src/model/house.js';
import { doors } from '../../src/model/layout.js';
import { ITEMS, PAINTS, PATTERNS, ROOM_TYPES } from '../../src/model/catalog.js';

export function random(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    between: (min, max) => min + next() * (max - min),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

export const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

export const kindOf = (item) => ITEMS.find((i) => i.kind === item.kind);
/** Flat items share the floor with the others, so only two of a sort get in each other's way. */
export const sameLayer = (a, b) => kindOf(a).flat === kindOf(b).flat;

export function rectOf(house, item) {
  const room = house.rooms.find((r) => r.id === item.roomId);
  const { w, d } = kindOf(item);
  const [sx, sz] = item.rot % 2 ? [d, w] : [w, d];
  const x = room.x + item.x;
  const z = room.z + item.z;
  return { x0: x - sx / 2, z0: z - sz / 2, x1: x + sx / 2, z1: z + sz / 2 };
}

/** Floor in front of every doorway: 1.4 wide and 1 deep on both sides. */
export const doorZones = (house) =>
  doors(house).map(({ axis, x, z }) =>
    axis === 'x' ? { x0: x - 0.7, x1: x + 0.7, z0: z - 1, z1: z + 1 } : { x0: x - 1, x1: x + 1, z0: z - 0.7, z1: z + 0.7 },
  );

export const inDoorway = (house, item) => doorZones(house).some((zone) => hit(zone, rectOf(house, item)));

export function assertLegal(house) {
  const ids = [...house.rooms, ...house.items].map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const [i, room] of house.rooms.entries()) {
    for (const key of ['x', 'z', 'w', 'd']) assert.ok(Number.isInteger(room[key]));
    assert.ok(room.w >= 3 && room.w <= 12 && room.d >= 3 && room.d <= 12);
    for (const other of house.rooms.slice(i + 1)) {
      const apart = room.x + room.w <= other.x || other.x + other.w <= room.x || room.z + room.d <= other.z || other.z + other.d <= room.z;
      assert.ok(apart, `${room.id} and ${other.id} overlap`);
    }
  }
  const rects = house.items.map((item) => rectOf(house, item));
  for (const [i, item] of house.items.entries()) {
    const room = house.rooms.find((r) => r.id === item.roomId);
    const r = rects[i];
    assert.ok(Number.isInteger(item.x * 2) && Number.isInteger(item.z * 2));
    assert.ok(r.x0 >= room.x + 0.2 && r.x1 <= room.x + room.w - 0.2 && r.z0 >= room.z + 0.2 && r.z1 <= room.z + room.d - 0.2, `${item.id} is inside`);
    for (let j = i + 1; j < rects.length; j++) assert.ok(!sameLayer(item, house.items[j]) || !hit(r, rects[j]), `${item.id} and ${house.items[j].id} overlap`);
  }
}

export function randomHouse(rng, roomCount, itemCount, kinds = ITEMS.map((i) => i.kind)) {
  let house = edit.createHouse({ id: 'test', name: 'Test' });
  for (let i = 0; i < roomCount; i++) {
    const near = house.rooms.length && rng.next() < 0.5 ? rng.pick(house.rooms).id : undefined;
    house = edit.addRoom(house, rng.pick(ROOM_TYPES).id, near).house;
  }
  for (let i = 0; i < itemCount; i++) {
    const room = rng.pick(house.rooms);
    const added = edit.addItem(house, rng.pick(kinds), room.id, rng.between(0, room.w), rng.between(0, room.d));
    house = added.house;
    if (added.id && rng.next() < 0.4) house = edit.rotateItem(house, added.id);
  }
  return house;
}

/** One random edit. `kind` says what it was, so tests can tell what may change. */
export function randomEdit(rng, house) {
  const kinds = ['addRoom', 'moveRoom', 'moveRoom', 'resizeRoom', 'resizeRoom', 'addItem', 'addItem', 'moveItem', 'rotateItem', 'paintRoom'];
  if (house.rooms.length > 1) kinds.push('removeRoom');
  if (house.items.length) kinds.push('removeItem');
  let kind = rng.pick(kinds);
  if (!house.rooms.length) kind = 'addRoom';
  if (!house.items.length && kind.endsWith('Item')) kind = 'addItem';
  const room = house.rooms.length ? rng.pick(house.rooms) : null;
  const item = house.items.length ? rng.pick(house.items) : null;
  const far = () => rng.between(-30, 30);
  const next = {
    addRoom: () => (house.rooms.length > 12 ? house : edit.addRoom(house, rng.pick(ROOM_TYPES).id, room?.id).house),
    moveRoom: () => edit.moveRoom(house, room.id, room.x + far() / 3, room.z + far() / 3),
    resizeRoom: () =>
      edit.resizeRoom(house, room.id, {
        x: room.x + rng.int(-3, 3),
        z: room.z + rng.int(-3, 3),
        w: room.w + rng.int(-4, 4),
        d: room.d + rng.int(-4, 4),
      }),
    removeRoom: () => edit.removeRoom(house, room.id),
    paintRoom: () =>
      edit.paintRoom(house, room.id, {
        wall: rng.pick(PAINTS).id,
        floor: rng.pick(PAINTS).id,
        wallPattern: rng.pick(PATTERNS).id,
        floorPattern: rng.pick(PATTERNS).id,
      }),
    addItem: () => edit.addItem(house, rng.pick(ITEMS).kind, room.id, rng.between(0, room.w), rng.between(0, room.d)).house,
    moveItem: () => edit.moveItem(house, item.id, far(), far()),
    rotateItem: () => edit.rotateItem(house, item.id),
    removeItem: () => edit.removeItem(house, item.id),
  }[kind]();
  return { kind, next, room, item };
}

/** Builds a checked house from plain rooms and items. */
export function plan(rooms, items = []) {
  return {
    version: 2,
    id: 'plan',
    name: 'Plan',
    nextId: 1000,
    rooms: rooms.map(([x, z, w, d], i) => ({
      id: `r${i + 1}`, type: 'bedroom', x, z, w, d, wall: 'snow', floor: 'wood', wallPattern: 'plain', floorPattern: 'plain',
    })),
    items: items.map(([kind, room, x, z, rot = 0], i) => ({ id: `i${i + 101}`, kind, roomId: `r${room}`, x, z, rot })),
  };
}

/** Stands in for localStorage. `data` holds the texts; at most `quota` UTF-16 units of keys and texts fit. */
export function memory(entries = {}, quota = Infinity) {
  const data = new Map(Object.entries(entries));
  const used = () => [...data].reduce((sum, [key, text]) => sum + key.length + text.length, 0);
  return {
    data,
    used,
    setQuota: (units) => void (quota = units),
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      const text = String(value);
      const now = data.has(key) ? key.length + data.get(key).length : 0;
      if (used() - now + key.length + text.length > quota) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      data.set(key, text);
    },
    removeItem: (key) => void data.delete(key),
    key: (n) => [...data.keys()][n] ?? null,
    get length() {
      return data.size;
    },
  };
}
