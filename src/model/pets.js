// Pets that stroll through the house. They walk between points of a grid with quarter-cell steps.
// Items stand on half cells, so every gap that is wide enough for a pet has grid points in it, and a pet's
// own spot is one too. A pet only picks places it has found a path to, so it cannot get stuck on the way.
import { fail, checkNumber } from './errors.js';
import { itemKind } from './catalog.js';
import { asHouse, doorsOf, solidRects } from './core.js';

/** Grid points per cell. */
const GRID = 4;
/** Marks grid points inside a doorway, where pets walk through but do not stop. */
const DOORWAY = 0xffff;

/** Pets move in fixed ticks, and positions in between are blended, so their route does not depend on the frame rate. */
const TICK = 0.05;
/** After a longer pause, such as a hidden page, pets go on as if this many seconds had passed. */
const MAX_SECONDS = 1;

const PACE = { dog: 0.85, cat: 0.65 };
const DEFAULT_PACE = 0.7;
/** Cells per second, per second. */
const ACCELERATION = 1.2;
/** Radians per second. */
const MAX_TURN = 2.6;
/** A pet looks at this many grid points around it when it picks a place to go: about three rooms. */
const SEARCH = 1600;
const VISIT_CHANCE = 0.4;
/** Pets leave this much space, in cells, around the place another pet is or is going to. */
const APART = 0.8;

const states = new WeakMap();

/**
 * Starts the pets of a house at their item's spot and returns a state that is only meant for `stepPets`.
 * The same house and seed give the same strolls; without a seed they differ every time.
 */
export function createPets(house, seed) {
  const base = asHouse(house);
  const rng = random(seed == null ? Math.random() : checkNumber(seed, 'The seed'));
  const rooms = new Map(base.rooms.map((room) => [room.id, room]));
  const pets = base.items
    .filter((item) => itemKind(item.kind).pet)
    .map((item) => {
      const room = rooms.get(item.roomId);
      // Fronts face +z at rot 0 and turn clockwise; yaw 0 faces -z and turns the other way.
      const here = { x: room.x + item.x, z: room.z + item.z, yaw: Math.PI - (item.rot * Math.PI) / 2 };
      return {
        itemId: item.id,
        ...here,
        before: here,
        pace: (PACE[item.kind] ?? DEFAULT_PACE) * rng.between(0.9, 1.1),
        speed: 0,
        route: [],
        rest: rng.between(0.3, 3),
        look: here.yaw,
      };
    });
  const state = Object.freeze({});
  states.set(state, { pets, rng, floor: pets.length ? floorGrid(base) : null, time: 0 });
  return state;
}

/**
 * Moves the pets on by some seconds and returns `[{ itemId, x, z, yaw, moving }]`. `yaw` is continuous:
 * it can go past a full turn. `moving` is true while a pet is walking, not while it turns on the spot.
 */
export function stepPets(pets, seconds) {
  const state = states.get(pets) ?? fail('bad-argument', 'The pets must come from createPets');
  if (checkNumber(seconds, 'The seconds') < 0) fail('bad-argument', 'The seconds must not be negative');
  state.time += Math.min(seconds, MAX_SECONDS);
  while (state.time >= TICK) {
    state.time -= TICK;
    for (const pet of state.pets) tick(pet, state);
  }
  // A pet walks in a straight line during a tick, so a blended position is on its route as well.
  const part = state.time / TICK;
  const blend = (from, to) => from + (to - from) * part;
  return state.pets.map(({ itemId, before, x, z, yaw, speed }) => ({
    itemId,
    x: blend(before.x, x),
    z: blend(before.z, z),
    yaw: blend(before.yaw, yaw),
    moving: speed > 0,
  }));
}

function tick(pet, state) {
  pet.before = { x: pet.x, z: pet.z, yaw: pet.yaw };
  if (pet.route.length === 0) {
    pet.rest -= TICK;
    if (pet.rest <= 0) decide(pet, state);
  }
  if (pet.route.length) walk(pet, state.rng);
  else turn(pet, pet.look);
}

function walk(pet, rng) {
  const [next, after] = pet.route;
  const away = Math.hypot(next.x - pet.x, next.z - pet.z);
  const off = turn(pet, facing(pet, next));
  // Slow down for a bend, and to a stop at the end.
  const bend = after ? alignment(facing(next, after) - facing(pet, next)) * pet.pace : 0;
  pet.speed = Math.min(
    pet.speed + ACCELERATION * TICK,
    alignment(off) * pet.pace,
    Math.sqrt(bend ** 2 + 2 * ACCELERATION * away) + 0.02,
  );
  const part = Math.min((pet.speed * TICK) / away, 1);
  if (part < 1) {
    pet.x += (next.x - pet.x) * part;
    pet.z += (next.z - pet.z) * part;
    return;
  }
  pet.x = next.x;
  pet.z = next.z;
  pet.route.shift();
  if (pet.route.length === 0) {
    pet.speed = 0;
    pet.look = pet.yaw;
    pet.rest = rng.between(1.5, 7);
  }
}

/** 1 when facing the way it goes, 0 when looking more than 60 degrees away from it. */
const alignment = (off) => Math.max(0, 2 * Math.cos(off) - 1);

const facing = (from, to) => Math.atan2(from.x - to.x, from.z - to.z);

/** Turns a pet towards a yaw, the short way round and slowing down at the end. Returns what is left. */
function turn(pet, yaw) {
  const off = Math.atan2(Math.sin(yaw - pet.yaw), Math.cos(yaw - pet.yaw));
  const most = Math.min(MAX_TURN, Math.abs(off) * 5 + 0.2) * TICK;
  const by = Math.min(Math.max(off, -most), most);
  pet.yaw += by;
  return off - by;
}

/** After a rest: go somewhere, or look around when there is nowhere to go. */
function decide(pet, { pets, floor, rng }) {
  const start = floor.index(pet.x, pet.z);
  const reached = search(floor, start);
  const places = reached.filter((index) => index !== start && floor.room[index] !== DOORWAY);
  const elsewhere = places.filter((index) => floor.room[index] !== floor.room[start]);
  const choice = elsewhere.length && rng.next() < VISIT_CHANCE ? elsewhere : places;
  for (let tries = 0; tries < 8 && choice.length; tries++) {
    const goal = choice[Math.floor(rng.next() * choice.length)];
    const place = floor.place(goal);
    const taken = pets.some((other) => {
      const there = other.route.at(-1) ?? other;
      return other !== pet && Math.hypot(there.x - place.x, there.z - place.z) < APART;
    });
    // On the last try a shared place is fine: a crowded corner should not keep pets still.
    if (taken && tries < 7) continue;
    const path = [];
    for (let index = goal; index !== start; index = floor.cameFrom[index]) path.push(index);
    path.push(start);
    path.reverse();
    pet.route = straighten(floor, path).map(floor.place);
    return;
  }
  pet.rest = rng.between(1.5, 5);
  pet.look = pet.yaw + rng.between(-1.2, 1.2);
}

/**
 * The floor as grid points: 0 where a pet cannot be, DOORWAY in a doorway, and otherwise the room's number.
 * A pet is half a cell wide. Its middle can be on every point half a cell from a room's edge (the wall is
 * 0.2 thick), in the middle three points of a doorway, and on the edge of the area around an item.
 */
function floorGrid(house) {
  const left = Math.min(...house.rooms.map((room) => room.x));
  const top = Math.min(...house.rooms.map((room) => room.z));
  const columns = (Math.max(...house.rooms.map((room) => room.x + room.w)) - left) * GRID + 1;
  const rows = (Math.max(...house.rooms.map((room) => room.z + room.d)) - top) * GRID + 1;
  const room = new Uint16Array(columns * rows);
  const fill = (x0, z0, x1, z1, value) => {
    for (let row = (z0 - top) * GRID; row <= (z1 - top) * GRID; row++) {
      const start = row * columns;
      room.fill(value, start + (x0 - left) * GRID, start + (x1 - left) * GRID + 1);
    }
  };
  house.rooms.forEach((r, i) => fill(r.x + 0.5, r.z + 0.5, r.x + r.w - 0.5, r.z + r.d - 0.5, i + 1));
  for (const door of doorsOf(house)) fill(door.x - 0.25, door.z - 0.25, door.x + 0.25, door.z + 0.25, DOORWAY);
  // A pet next to an item touches it, so only points closer than half a pet are blocked: those on the footprint.
  for (const { x0, z0, x1, z1 } of solidRects(house)) fill(x0, z0, x1, z1, 0);
  return {
    room,
    columns,
    cameFrom: new Int32Array(room.length),
    mark: new Uint32Array(room.length),
    searches: 0,
    index: (x, z) => Math.round((z - top) * GRID) * columns + Math.round((x - left) * GRID),
    place: (index) => ({ x: left + (index % columns) / GRID, z: top + Math.floor(index / columns) / GRID }),
  };
}

/**
 * The points a pet can get to, nearest first, until there are enough to choose from. `floor.cameFrom` then
 * leads from each of them back to the start. The outermost points of the grid lie in walls, so no step leaves it.
 */
function search(floor, start) {
  const { room, columns, cameFrom, mark } = floor;
  // Marking points with the number of the search saves clearing the whole grid each time.
  const now = ++floor.searches;
  const reached = [start];
  mark[start] = now;
  const visit = (from, to) => {
    if (room[to] === 0 || mark[to] === now) return;
    mark[to] = now;
    cameFrom[to] = from;
    reached.push(to);
  };
  for (let i = 0; i < reached.length && reached.length < SEARCH; i++) {
    const at = reached[i];
    const [left, right, up, down] = [at - 1, at + 1, at - columns, at + columns];
    visit(at, left);
    visit(at, right);
    visit(at, up);
    visit(at, down);
    // Diagonal steps must not cut the corner of an item.
    for (const row of [up, down]) {
      if (room[row] === 0) continue;
      if (room[left] !== 0) visit(at, row - 1);
      if (room[right] !== 0) visit(at, row + 1);
    }
  }
  return reached;
}

/** Leaves out the points of a path that a pet can skip by walking straight on. */
function straighten(floor, path) {
  const kept = [];
  let from = 0;
  while (from < path.length - 1) {
    let to = from + 1;
    while (to + 1 < path.length && isClear(floor, path[from], path[to + 1])) to++;
    kept.push(path[to]);
    from = to;
  }
  return kept;
}

/**
 * Whether the straight line between two grid points stays on free floor. An item covers whole grid squares,
 * and at least one corner of each is blocked, so a square with four free corners is free.
 */
function isClear({ room, columns }, from, to) {
  const [x0, z0] = [from % columns, Math.floor(from / columns)];
  const [dx, dz] = [(to % columns) - x0, Math.floor(to / columns) - z0];
  const wide = Math.abs(dx) >= Math.abs(dz);
  const count = Math.max(Math.abs(dx), Math.abs(dz));
  const free = (along, side) => room[wide ? side * columns + along : along * columns + side] !== 0;
  const [start, sideStart, forward, slope] = wide ? [x0, z0, Math.sign(dx), dz / count] : [z0, x0, Math.sign(dz), dx / count];
  for (let i = 0; i < count; i++) {
    const a = sideStart + slope * i;
    const b = sideStart + slope * (i + 1);
    // Tiny margins keep rounding noise from adding a square the line only touches.
    const low = Math.floor(Math.min(a, b) + 1e-9);
    const high = Math.ceil(Math.max(a, b) - 1e-9);
    for (let side = low; side <= high; side++) {
      if (!free(start + forward * i, side) || !free(start + forward * (i + 1), side)) return false;
    }
  }
  return true;
}

/** A small seeded generator (mulberry32). Every bit of the seed counts, so 0.1 and 0.2 differ. */
function random(seed) {
  const [low, high] = new Uint32Array(new Float64Array([seed + 0]).buffer);
  let state = (low ^ Math.imul(high, 0x9e3779b1)) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, between: (min, max) => min + next() * (max - min) };
}
