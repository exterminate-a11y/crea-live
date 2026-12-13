// The rules for where things and rooms go, checked for every function that puts them somewhere.
// Each rule is written here in its simplest form, by looking at every half cell, without the model's
// own search. A row of a table is one function, used in one way. Each row also counts how often a
// rule decided the outcome, because a row in which it never did would not have tested that rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as h from '../../src/model/house.js';
import { ITEMS, ROOM_TYPES, roomType } from '../../src/model/catalog.js';
import { fromJSON } from '../../src/model/save.js';
import { assertLegal, doorZones, hit, kindOf, plan, random, rectOf, sameLayer } from './helpers.js';

const STANDING = ITEMS.filter((i) => !i.flat).map((i) => i.kind);
const RUGS = ITEMS.filter((i) => i.flat).map((i) => i.kind);
/** With more rugs than the catalogue has, so that they often meet furniture. */
const MIXED = [...STANDING, ...RUGS, ...RUGS, ...RUGS, ...RUGS];
const roomOf = (house, thing) => house.rooms.find((r) => r.id === thing.roomId);
const itemOf = (house, id) => house.items.find((i) => i.id === id);

// ---- The rules ----

const zones = new WeakMap(); // the doorways only depend on the rooms
function doorways(house) {
  if (!zones.has(house.rooms)) zones.set(house.rooms, doorZones({ ...house, items: [] }));
  return zones.get(house.rooms);
}
const inDoorway = (house, thing) => doorways(house).some((zone) => hit(zone, rectOf(house, thing)));

/** Walls are 0.2 thick. */
const inWalls = (room, r) => r.x0 >= room.x + 0.2 && r.x1 <= room.x + room.w - 0.2 && r.z0 >= room.z + 0.2 && r.z1 <= room.z + room.d - 0.2;
const inside = (house, thing) => inWalls(roomOf(house, thing), rectOf(house, thing));

/**
 * Every spot in its room where a thing may be, turned as it is: inside the walls, clear of things of
 * the same layer and, when it stands, clear of doorways. A `mistake` turns one of these rules around:
 * 'same layer' and 'other layer' swap what is in the way, 'doorways' swaps who keeps out of them.
 */
function freeSpots(house, thing, mistake) {
  const room = roomOf(house, thing);
  const inTheWay = (other) => (sameLayer(other, thing) ? mistake !== 'same layer' : mistake === 'other layer');
  const taken = house.items.filter((o) => o.id !== thing.id && o.roomId === thing.roomId && inTheWay(o)).map((o) => rectOf(house, o));
  if (kindOf(thing).flat === (mistake === 'doorways')) taken.push(...doorways(house));
  const corner = rectOf(house, { ...thing, x: 0, z: 0 });
  const spots = [];
  for (let x = 0; x <= room.w; x += 0.5) {
    for (let z = 0; z <= room.d; z += 0.5) {
      const rect = { x0: corner.x0 + x, z0: corner.z0 + z, x1: corner.x1 + x, z1: corner.z1 + z };
      if (inWalls(room, rect) && !taken.some((other) => hit(rect, other))) spots.push({ ...thing, x, z });
    }
  }
  return spots;
}

/** The spots for a thing that has to stay in its room: in front of a doorway only when there is no other. */
function spotsToKeep(house, thing, mistake) {
  const spots = freeSpots(house, thing, mistake);
  return spots.length || kindOf(thing).flat ? spots : freeSpots(house, thing, 'doorways');
}

/** Those of the spots that are nearest to x, z in world cells. */
function nearest(house, spots, x, z) {
  const away = spots.map((s) => Math.hypot(roomOf(house, s).x + s.x - x, roomOf(house, s).z + s.z - z));
  const least = Math.min(...away);
  return spots.filter((_, i) => away[i] < least + 1e-9);
}

const place = ({ roomId, x, z, rot }) => [roomId, x, z, rot].join();
const places = (spots) => spots.slice(0, 3).map(place).join(' or ');
const among = (spots, thing) => spots.some((s) => place(s) === place(thing));
/** Whether nothing that is right by one list of spots is right by the other. */
const disagree = (a, b) => (a.length && b.length ? !a.some((s) => among(b, s)) : a.length !== b.length);

// ---- Houses ----

const asRoom = ([x, z, w, d]) => ({ x, z, w, d });
const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.z + a.d <= b.z || b.z + b.d <= a.z;

/** Rooms of up to `size` cells beside each other, sharing at least `share` cells of wall, or up to `gap` cells apart. */
function randomRooms(rng, count, { size = 7, share = 2, gap = 0 } = {}) {
  const rooms = [[0, 0, rng.int(3, size), rng.int(3, size)]];
  for (let n = 0; n < 40 && rooms.length < count; n++) {
    const [x, z, w, d] = rng.pick(rooms);
    const [nw, nd, off] = [rng.int(3, size), rng.int(3, size), rng.int(0, gap)];
    const spot = rng.next() < 0.5
      ? [rng.pick([x - nw - off, x + w + off]), rng.int(z - nd + share, z + d - share), nw, nd]
      : [rng.int(x - nw + share, x + w - share), rng.pick([z - nd - off, z + d + off]), nw, nd];
    if (rooms.every((room) => apart(asRoom(room), asRoom(spot)))) rooms.push(spot);
  }
  return rooms;
}

/** Puts things in the rooms one by one, at any spot the rules allow, and opens the house as a save. */
function furnish(rng, house, count, kinds) {
  const items = [...house.items];
  const now = { ...house, items };
  for (let n = 0; n < count; n++) {
    const thing = { id: `i${n + 1}`, kind: rng.pick(kinds), roomId: rng.pick(house.rooms).id, rot: rng.int(0, 3) };
    const spots = freeSpots(now, thing);
    if (spots.length) items.push(rng.pick(spots));
  }
  return fromJSON(JSON.stringify(now));
}

/** Counts what happened in a row, and checks that what the row is about happened often enough. */
function tally(t, atLeast) {
  const counts = Object.fromEntries(Object.keys(atLeast).map((key) => [key, 0]));
  return {
    count: (key, when = true) => { if (when && key in counts) counts[key]++; },
    check(cases) {
      t.diagnostic(`${cases} cases; ${Object.entries(counts).map(([key, n]) => `${key}: ${n}`).join(', ')}`);
      for (const [key, least] of Object.entries(atLeast)) assert.ok(counts[key] >= least, `only ${counts[key]} cases of "${key}"`);
    },
  };
}

// ---- Things ----
// A row says which thing it takes, which spots are right for it (none when it has to be refused),
// and what the model does with it: the house after it and the thing in it, or null when refused.

/** addItem: the free spot nearest to x, z, or to the middle for what is not given; turned only when it has to be. */
const adding = (...given) => ({
  thing: (rng, house, kinds) => ({ kind: rng.pick(kinds), roomId: rng.pick(house.rooms).id }),
  right(house, thing, at, mistake) {
    const room = roomOf(house, thing);
    const x = given.includes('x') ? at.x : room.x + room.w / 2;
    const z = given.includes('z') ? at.z : room.z + room.d / 2;
    const [unturned, turned] = [0, 1].map((rot) => freeSpots(house, { ...thing, rot }, mistake));
    return nearest(house, unturned.length ? unturned : turned, x, z);
  },
  act(house, { kind, roomId }, at) {
    const room = roomOf(house, { roomId });
    const { house: after, id } = h.addItem(house, kind, roomId, given.includes('x') ? at.x - room.x : undefined, given.includes('z') ? at.z - room.z : undefined);
    return { after, result: id && itemOf(after, id) };
  },
});

/** Furniture added without x and z may go to any free spot here; which one is best has tests of its own. */
const addingAnywhere = {
  ...adding(),
  right: (house, thing, at, mistake) => [0, 1].flatMap((rot) => freeSpots(house, { ...thing, rot }, mistake)),
};

const oneOf = (rng, house, kinds) => rng.pick(house.items.filter((i) => kinds.includes(i.kind)));

/** A dragged thing: the free spot of any room nearest to x, z, turned as it is. */
const dragging = (act) => ({
  thing: oneOf,
  right: (house, thing, at, mistake) =>
    nearest(house, house.rooms.flatMap((room) => freeSpots(house, { ...thing, roomId: room.id }, mistake)), at.x, at.z),
  act,
});
const snapping = dragging((house, thing, at) => ({ after: house, result: { ...thing, ...h.snapItem(house, thing.id, at.x, at.z) } }));
const moving = dragging((house, thing, at) => {
  const after = h.moveItem(house, thing.id, at.x, at.z);
  return { after, result: itemOf(after, thing.id) };
});

/** A turned thing: a quarter further, at the free spot of its room nearest to where it was. */
const turning = {
  thing: oneOf,
  right(house, thing, at, mistake) {
    const room = roomOf(house, thing);
    return nearest(house, freeSpots(house, { ...thing, rot: (thing.rot + 1) % 4 }, mistake), room.x + thing.x, room.z + thing.z);
  },
  act(house, thing) {
    const after = h.rotateItem(house, thing.id);
    return { after, result: after === house ? null : itemOf(after, thing.id) };
  },
};

// How often each rule has to decide where the thing goes. 'turned' and 'refused' count outcomes.
const ADD = { doorways: 20, 'same layer': 20, 'other layer': 20, turned: 5, refused: 20 };
const DRAG = { doorways: 20, 'same layer': 20, 'other layer': 20, 'another room': 20 };
const TURN = { doorways: 20, 'same layer': 20, 'other layer': 20, refused: 5 };

const THINGS = [
  ['addItem with x and z, furniture', STANDING, adding('x', 'z'), ADD],
  ['addItem with x and z, rugs', RUGS, adding('x', 'z'), ADD],
  ['addItem with only x, furniture', STANDING, adding('x'), ADD],
  ['addItem with only x, rugs', RUGS, adding('x'), ADD],
  ['addItem with only z, furniture', STANDING, adding('z'), ADD],
  ['addItem with only z, rugs', RUGS, adding('z'), ADD],
  ['addItem with neither, furniture', STANDING, addingAnywhere, ADD],
  ['addItem with neither, rugs', RUGS, adding(), ADD],
  ['snapItem, furniture', STANDING, snapping, { ...DRAG, 'nowhere to go': 10 }],
  ['snapItem, rugs', RUGS, snapping, DRAG],
  ['moveItem, furniture', STANDING, moving, { ...DRAG, 'nowhere to go': 10 }],
  ['moveItem, rugs', RUGS, moving, DRAG],
  ['rotateItem, furniture', STANDING, turning, TURN],
  ['rotateItem, rugs', RUGS, turning, TURN],
];

/** Two small rooms full of lamps, also one in front of the doorway, which can be so in a save. */
const packed = (rng) => furnish(rng, plan([[0, 0, 3, 3], [3, 0, 3, 3]], [['lamp', 1, 2.5, 1.5]]), 900, ['lamp']);

for (const [name, kinds, { thing: choose, right, act }, atLeast] of THINGS) test(`the right spot: ${name}`, (t) => {
  const { count, check } = tally(t, atLeast);
  let cases = 0;
  const run = (seed, rng, house, thing) => {
    if (!thing) return;
    cases++;
    const room = rng.pick(house.rooms);
    const at = { x: room.x + rng.between(-1, room.w + 1), z: room.z + rng.between(-1, room.d + 1) };
    const spots = right(house, thing, at);
    const { after, result } = act(house, thing, at);
    const what = `${name}, seed ${seed}, ${thing.kind}`;
    if (!result) assert.equal(spots.length, 0, `${what}: refused although there is a free spot`);
    else if (spots.length) assert.ok(among(spots, result), `${what}: at ${place(result)}, not at the right spot ${places(spots)}`);
    else assert.equal(place(result), place(thing), `${what}: stays, as there is no free spot`);
    const others = (list) => list.items.filter((i) => i.id !== result?.id);
    assert.deepEqual([after.rooms, others(after)], [house.rooms, others(house)], `${what}: nothing else changes`);
    for (const mistake of ['doorways', 'same layer', 'other layer']) count(mistake, disagree(spots, right(house, thing, at, mistake)));
    count('turned', result?.rot === 1);
    count('refused', !result);
    count('nowhere to go', result && !spots.length);
    count('another room', result && result.roomId !== thing.roomId);
  };
  for (let seed = 1; seed <= 500; seed++) {
    const rng = random(seed);
    const rooms = randomRooms(rng, rng.int(1, 4));
    const house = furnish(rng, plan(rooms), rng.int(1, 12) * rooms.length, MIXED);
    run(seed, rng, house, choose(rng, house, kinds));
  }
  if ('nowhere to go' in atLeast) for (let seed = 1001; seed <= 1010; seed++) {
    const rng = random(seed);
    const house = packed(rng);
    run(seed, rng, house, house.items[0]);
  }
  check(cases);
});

// ---- Rooms ----
// A row says which house it takes and changes a room of it. It gives the house after it, the id of
// the changed room, the rooms as they have to be, and where a thing would be if nothing disturbed it.

/** How many cells of wall two rooms share. 2 are enough for a doorway. */
function sharedWall(a, b) {
  const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const down = Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z);
  return Math.max(0, across === 0 ? down : down === 0 ? across : 0);
}

const span = (rooms, at, size) => Math.max(...rooms.map((r) => r[at] + r[size])) - Math.min(...rooms.map((r) => r[at]));

/**
 * Every spot where a new room would have a doorway to one of `beside`, with the number of standing things
 * in front of new doorways there, and the longer side of the house it would make. A phone is taller than it
 * is wide, so a cell of width counts as 1.1 cells of depth.
 */
function joinedSpots(house, { w, d }, beside) {
  const spots = [];
  for (const r of beside) for (let x = r.x - w; x <= r.x + r.w; x++) for (let z = r.z - d; z <= r.z + r.d; z++) {
    const room = { ...r, id: 'r998', x, z, w, d };
    if (sharedWall(r, room) < 2 || !house.rooms.every((other) => apart(other, room))) continue;
    const next = { ...house, rooms: [...house.rooms, room] };
    const longer = Math.max(span(next.rooms, 'x', 'w') * 1.1, span(next.rooms, 'z', 'd'));
    spots.push({ x, z, longer, inTheWay: house.items.filter((i) => !kindOf(i).flat && inDoorway(next, i)).length });
  }
  return spots;
}

/** Lamps one cell apart along the walls of r1, so close that every doorway has one in front of it. */
function lampsAround(w, d) {
  const lamps = [];
  for (let x = 0.5; x < w; x++) for (let z = 0.5; z < d; z++) {
    if (x === 0.5 || z === 0.5 || x === w - 0.5 || z === d - 0.5) lamps.push(['lamp', 1, x, z]);
  }
  return lamps;
}

/**
 * The new room is joined to `near`, or to any room when `near` is not given or has no space around it. Of those
 * spots it takes the one with the shortest house, where one thing in the way counts as much as 8 cells more.
 * How close by a spot is decides between about equal ones, so here the best may be up to 1.5 cells better.
 */
const addingRoom = (withNear) => ({
  house(rng, seed) {
    const [w, d] = [rng.int(4, 6), rng.int(4, 6)];
    // Every tenth house has no space around r1. In others a lamp stands at every step along the walls.
    if (seed % 10 === 0) return furnish(rng, plan([[0, 0, w, d], [-3, -3, w + 6, 3], [-3, d, w + 6, 3], [-3, 0, 3, d], [w, 0, 3, d]]), 20, MIXED);
    if (seed % 5 === 0) return furnish(rng, plan([[0, 0, w, d]], lampsAround(w, d)), 4, RUGS);
    return furnish(rng, plan(randomRooms(rng, rng.int(1, 4))), rng.int(4, 50), MIXED);
  },
  change(rng, house, { count, what }) {
    const { id: type, w, d } = rng.pick(ROOM_TYPES);
    const near = withNear ? house.rooms[0] : null;
    const { house: after, id } = h.addRoom(house, type, near?.id);
    const room = after.rooms.at(-1);
    const spotsNear = near ? joinedSpots(house, { w, d }, [near]) : [];
    const spots = spotsNear.length ? spotsNear : joinedSpots(house, { w, d }, house.rooms);
    const chosen = spots.find((s) => s.x === room.x && s.z === room.z);
    assert.ok(chosen, `${what}: the new room has a doorway to ${spotsNear.length ? near.id : 'the house'}`);
    const cost = (s) => s.longer + 8 * s.inTheWay;
    const best = spots.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    assert.ok(cost(chosen) <= cost(best) + 1.5, `${what}: ${JSON.stringify(best)} is better than ${JSON.stringify(chosen)}`);
    const shortest = Math.min(...spots.map((s) => s.longer));
    count('a longer house to spare furniture', spots.every((s) => s.longer > shortest + 1.5 || s.inTheWay > chosen.inTheWay));
    count('near is walled in', near && !spotsNear.length);
    return { after, changed: id, rooms: [...house.rooms, { ...room, w: roomType(type).w, d: roomType(type).d }], start: (i) => i };
  },
});

const movingRoom = {
  house: (rng) => furnish(rng, plan(randomRooms(rng, rng.int(2, 5))), rng.int(4, 50), MIXED),
  // To a wall of another room. Where the model lets it land is the business of snapRoom, which has its own tests.
  change(rng, house) {
    const room = rng.pick(house.rooms);
    const { x, z, w, d } = rng.pick(house.rooms.filter((r) => r !== room));
    const to = rng.next() < 0.5
      ? { x: rng.pick([x - room.w, x + w]), z: rng.int(z - room.d + 2, z + d - 2) }
      : { x: rng.int(x - room.w + 2, x + w - 2), z: rng.pick([z - room.d, z + d]) };
    const rooms = house.rooms.map((r) => (r === room ? { ...r, ...h.snapRoom(house, room.id, to.x, to.z) } : r));
    return { after: h.moveRoom(house, room.id, to.x, to.z), changed: room.id, rooms, start: (i) => i };
  },
};

/** The room dragged by one or two edges to where there is space; the other edges stay. */
function sizesOf(house, room) {
  const sizes = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const sides = (at, size) => sizes.flatMap((n) => [{ [at]: room[at], [size]: n }, { [at]: room[at] + room[size] - n, [size]: n }]);
  return sides('x', 'w').flatMap((a) => sides('z', 'd').map((b) => ({ ...room, ...a, ...b })))
    .filter((r) => (r.w !== room.w || r.d !== room.d) && house.rooms.every((other) => other === room || apart(other, r)));
}

const resizing = {
  house: (rng) => furnish(rng, plan(randomRooms(rng, rng.int(2, 4), { share: 0, gap: 1 })), rng.int(10, 60), MIXED),
  // Often to a size that makes a new doorway, and in front of furniture of the same room.
  change(rng, house) {
    const replaced = (next) => house.rooms.map((r) => (r.id === next.id ? next : r));
    // Furniture keeps its place in the house, measured from a corner that may have moved.
    const start = (next) => (i) => {
      const room = roomOf(house, i);
      return i.roomId === next.id ? { ...i, x: i.x + room.x - next.x, z: i.z + room.z - next.z } : i;
    };
    const free = house.rooms.flatMap((room) => sizesOf(house, room));
    const joining = free.filter((next) => {
      const old = house.rooms.find((r) => r.id === next.id);
      return house.rooms.some((r) => r !== old && sharedWall(r, next) >= 2 && sharedWall(r, old) < 2);
    });
    const atFurniture = joining.filter((next) => {
      const now = { ...house, rooms: replaced(next) };
      return house.items.map(start(next)).some((i) => i.roomId === next.id && !kindOf(i).flat && inside(now, i) && inDoorway(now, i));
    });
    const next = rng.pick([atFurniture, joining, free].slice(rng.pick([0, 0, 1, 2])).find((list) => list.length));
    const { id, x, z, w, d } = next;
    return { after: h.resizeRoom(house, id, { x, z, w, d }), changed: id, rooms: replaced(next), start: start(next) };
  },
};

/** Whether things can be put down somehow around those that are there already. */
function canJoin(house, things) {
  if (!things.length) return true;
  const choices = things.map((thing) => [thing, spotsToKeep(house, thing)]).sort(([, a], [, b]) => a.length - b.length);
  const [[first, spots], ...rest] = choices;
  return spots.some((spot) => canJoin({ ...house, items: [...house.items, { ...first, ...spot }] }, rest.map(([thing]) => thing)));
}

const IN_OTHERS = {
  'other room, furniture leaves a doorway': 20, 'other room, rug stays in a doorway': 20, 'other room, no other spot': 5,
  'onto a rug': 20, 'undisturbed beside it': 20,
};
const IN_CHANGED = { 'changed room, furniture leaves a doorway': 20, 'changed room, rug stays in a doorway': 20 };
const ROOMS = [
  ['moveRoom', movingRoom, { ...IN_CHANGED, 'changed room, no other spot': 5, ...IN_OTHERS }],
  ['resizeRoom', resizing, { ...IN_CHANGED, ...IN_OTHERS, 'moved by a wall': 20, refused: 5 }],
  ['addRoom with near', addingRoom(true), { ...IN_OTHERS, 'a longer house to spare furniture': 20, 'near is walled in': 20 }],
  ['addRoom without near', addingRoom(false), { ...IN_OTHERS, 'a longer house to spare furniture': 20 }],
];

/**
 * The one case below of the exception in docs/ARCHITECTURE.md for crowded rooms: not every arrangement is
 * tried. In a room made smaller, this thing moves although the others could have been put around it. One by
 * one they do not fit, so all things of the layer are put down again. Without that step the new size would
 * be refused, so the test also expects this case to happen.
 */
const CROWDED = 'resizeRoom, seed 153, i11 (bookshelf) in the changed room';

for (const [name, { house: build, change }, atLeast] of ROOMS) test(`what stays and what moves: ${name}`, (t) => {
  const { count, check } = tally(t, atLeast);
  let cases = 0;
  let crowded = false;
  for (let seed = 1; seed <= 300; seed++) {
    const rng = random(seed);
    const house = build(rng, seed);
    const what = `${name}, seed ${seed}`;
    const { after, changed, rooms, start } = change(rng, house, { count, what });
    cases++;
    // The house if everything had kept its place.
    const still = { ...after, rooms, items: house.items.map(start) };
    if (after === house && !still.items.every((i) => inside(still, i))) {
      count('refused');
      continue;
    }
    assert.deepEqual(after.rooms, rooms, `${what}: the rooms`);
    assertLegal(after);
    const named = (list) => list.items.map((i) => [i.id, i.kind, i.roomId, i.rot]);
    assert.deepEqual(named(after), named(house), `${what}: nothing is lost, turned or in another room`);
    const disturbed = (i) => !inside(still, i) || (!kindOf(i).flat && inDoorway(still, i));
    for (const [n, was] of still.items.entries()) {
      const where = was.roomId === changed ? 'changed room' : 'other room';
      const now = after.items[n];
      const said = `${what}, ${was.id} (${was.kind}) in the ${where}`;
      const room = roomOf(after, was);
      const right = (mistake) => nearest(after, spotsToKeep(after, was, mistake), room.x + was.x, room.z + was.z);
      // Everything is as near as it can be to where it was. That includes what did not have to move at all.
      const spots = right();
      assert.ok(among(spots, now), `${said}: from ${place(was)} to ${place(now)}, not to the nearest free spot ${places(spots)}`);
      const mates = still.items.filter((i) => i.roomId === was.roomId && sameLayer(i, was));
      if (disturbed(was)) {
        count('onto a rug', !kindOf(was).flat && disagree(spots, right('other layer')));
        if (!inside(still, was)) count('moved by a wall');
        else count(`${where}, ${inDoorway(after, now) ? 'no other spot' : 'furniture leaves a doorway'}`);
      } else {
        count(`${where}, rug stays in a doorway`, kindOf(was).flat && inDoorway(still, was));
        count('undisturbed beside it', mates.some(disturbed));
        if (said === CROWDED) crowded = place(now) !== place(was);
        // Only when the others cannot be put around it does it make space for them.
        if (place(now) !== place(was) && said !== CROWDED) {
          const staying = { ...still, items: mates.filter((i) => !disturbed(i)) };
          assert.ok(!canJoin(staying, mates.filter(disturbed)), `${said}: moved to ${place(now)} although it was not in the way`);
        }
      }
    }
  }
  if (name === 'resizeRoom') assert.ok(crowded, `${CROWDED}: all things of the layer are put down again, so that the new size is possible`);
  check(cases);
});
