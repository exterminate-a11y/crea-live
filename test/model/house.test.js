import test from 'node:test';
import assert from 'node:assert/strict';
import * as h from '../../src/model/house.js';
import { doors, groups } from '../../src/model/layout.js';
import { GROUPS, ITEMS, PAINTS, PATTERNS, ROOM_TYPES, paint, roomType } from '../../src/model/catalog.js';
import { fromJSON, toJSON } from '../../src/model/save.js';
import { assertLegal, hit, inDoorway, doorZones, kindOf, plan, random, randomEdit, randomHouse, rectOf, sameLayer } from './helpers.js';

const room = (house, id) => house.rooms.find((r) => r.id === id);
const item = (house, id) => house.items.find((i) => i.id === id);

/** The standing kinds of the group that suits a room type. */
const suited = (type) => ITEMS.filter((i) => i.group === roomType(type).group && !i.flat).map((i) => i.kind);

const shuffled = (rng, list) => list.map((value) => [rng.next(), value]).sort(([a], [b]) => a - b).map(([, value]) => value);

/** A room of a type, at its own size when none is given, as r1 with other rooms around it. */
function newRoom(type, others = [], w = roomType(type).w, d = roomType(type).d) {
  const house = plan([[0, 0, w, d], ...others]);
  house.rooms[0].type = type;
  return house;
}

const rectFrom = ([x, z, w, d]) => ({ x0: x, z0: z, x1: x + w, z1: z + d });

/** Pairs of rooms around one of w by d, one for each two places where their doorways can be. */
function neighbourPairs(w, d) {
  const spots = new Map();
  for (const size of [5, 6]) {
    const add = (x, z) => {
      const [door] = doors(plan([[0, 0, w, d], [x, z, size, size]]));
      spots.set(`${door.axis} ${door.x} ${door.z} ${size}`, [x, z, size, size]);
    };
    for (let z = 2 - size; z <= d - 2; z++) [w, -size].forEach((x) => add(x, z));
    for (let x = 2 - size; x <= w - 2; x++) [d, -size].forEach((z) => add(x, z));
  }
  const pairs = new Map();
  const list = [...spots.values()];
  for (const [i, a] of list.entries()) {
    for (const b of list.slice(0, i)) {
      if (hit(rectFrom(a), rectFrom(b))) continue;
      const found = doors(plan([[0, 0, w, d], a, b])).filter((door) => door.a === 'r1');
      pairs.set(found.map((door) => `${door.axis} ${door.x} ${door.z}`).sort().join(), [a, b]);
    }
  }
  assert.ok(pairs.size > 400, `${pairs.size} places`);
  return [...pairs.values()];
}

/** Every place in a room where an item of a kind may stand, worked out without the model's search. */
function legalSpots(house, kind, roomId) {
  const r = room(house, roomId);
  const taken = house.items.filter((i) => i.roomId === roomId && sameLayer(i, { kind })).map((i) => rectOf(house, i));
  if (!kindOf({ kind }).flat) taken.push(...doorZones(house));
  const spots = [];
  for (const rot of [0, 1]) {
    for (let x = 0; x <= r.w; x += 0.5) {
      for (let z = 0; z <= r.d; z += 0.5) {
        const rect = rectOf(house, { kind, roomId, x, z, rot });
        const inside = rect.x0 >= r.x + 0.2 && rect.x1 <= r.x + r.w - 0.2 && rect.z0 >= r.z + 0.2 && rect.z1 <= r.z + r.d - 0.2;
        if (inside && !taken.some((other) => hit(rect, other))) spots.push({ x, z, rot });
      }
    }
  }
  return spots;
}

/** Width and depth of the whole house. */
function sizeOf({ rooms }) {
  const span = (at, size) => Math.max(...rooms.map((r) => r[at] + r[size])) - Math.min(...rooms.map((r) => r[at]));
  return [span('x', 'w'), span('z', 'd')];
}

test('the catalogue is complete and consistent', () => {
  assert.deepEqual(ROOM_TYPES.map((t) => t.id), ['bedroom', 'kitchen', 'living', 'bathroom', 'gameroom']);
  assert.equal(ITEMS.length, 40);
  for (const [list, key] of [[ITEMS, 'kind'], [PAINTS, 'id'], [PATTERNS, 'id'], [GROUPS, 'id']]) {
    assert.equal(new Set(list.map((entry) => entry[key])).size, list.length);
  }
  assert.deepEqual(new Set(ITEMS.map((i) => i.group)), new Set(GROUPS.map((g) => g.id)));
  for (const i of ITEMS) assert.equal(i.solid, !i.flat && !i.pet, i.kind);
  assert.equal(PATTERNS[0].id, 'plain');
  for (const t of ROOM_TYPES) assert.ok(paint(t.wall) && paint(t.floor));
  for (const p of PAINTS) assert.match(p.color, /^#[0-9a-f]{6}$/);
  for (const i of ITEMS) assert.ok(Number.isInteger(i.w * 2) && Number.isInteger(i.d * 2));
  assert.equal(new Set(ROOM_TYPES.map((t) => t.wall)).size, ROOM_TYPES.length);
});

test('every item kind except the pool fits in the smallest room, and the pool reports that it does not', () => {
  const smallest = plan([[0, 0, 3, 3]]);
  for (const { kind } of ITEMS) {
    const added = h.addItem(smallest, kind, 'r1');
    if (kind === 'pool') assert.deepEqual(added, { house: smallest, id: null });
    else assert.ok(added.id, kind);
  }
  assert.equal(h.addItem(plan([[0, 0, 12, 3]]), 'pool', 'r1').id, 'i1000');
  assert.equal(h.addItem(plan([[0, 0, 3, 4]]), 'pool', 'r1').house.items[0].rot, 1);
});

test('every item kind fits in a new room of every type, also beside two doorways', () => {
  for (const { id: type, w, d } of ROOM_TYPES) {
    for (const neighbours of [[], [[w, 0, 6, 6], [0, d, 6, 6]], [[w, 0, 6, 6], [-6, 0, 6, 6]], [[0, -6, 6, 6], [0, d, 6, 6]]]) {
      const house = plan([[0, 0, w, d], ...neighbours]);
      for (const { kind } of ITEMS) assert.ok(h.addItem(house, kind, 'r1').id, `${kind} in ${type}`);
    }
  }
});

test('a new room takes every standing item that suits it, in many orders, with two neighbours anywhere around it', () => {
  assert.deepEqual(new Set(ROOM_TYPES.map((t) => t.group)), new Set(GROUPS.map((g) => g.id)));
  const rng = random(21);
  for (const { id: type, w, d } of ROOM_TYPES) {
    for (const pair of neighbourPairs(w, d).flatMap((p) => [p, p, p])) {
      const kinds = shuffled(rng, suited(type));
      let house = newRoom(type, pair);
      for (const kind of kinds) {
        const added = h.addItem(house, kind, 'r1');
        assert.ok(added.id, `${kind} of ${kinds} in ${type} between ${pair.join(' and ')}`);
        house = added.house;
      }
    }
  }
});

test('three neighbours seldom keep a new room from taking every standing item that suits it', () => {
  const rng = random(24);
  for (const { id: type, w, d } of ROOM_TYPES) {
    const pairs = neighbourPairs(w, d);
    let [full, tried] = [0, 0];
    while (tried < 300) {
      const three = [...rng.pick(pairs), rng.pick(pairs)[0]];
      if (three.slice(0, 2).some((other) => hit(rectFrom(other), rectFrom(three[2])))) continue;
      let house = newRoom(type, three);
      for (const kind of shuffled(rng, suited(type))) house = h.addItem(house, kind, 'r1').house;
      if (house.items.length === suited(type).length) full++;
      tried++;
    }
    assert.ok(full >= 0.98 * tried, `${type}: ${full} of ${tried}`);
  }
});

test('a new room of any type takes the basic furniture with two neighbours anywhere around it', () => {
  const set = ['bed', 'table', 'toilet', 'arcade', 'lamp', 'sofa', 'lamp'];
  for (const { id: type, w, d } of ROOM_TYPES) {
    for (const pair of neighbourPairs(w, d)) {
      let house = newRoom(type, pair);
      for (const kind of set) {
        const added = h.addItem(house, kind, 'r1');
        assert.ok(added.id, `${kind} in ${type} between ${pair.join(' and ')}`);
        house = added.house;
      }
    }
  }
});

test('flat items share the floor with everything else, also in doorways', () => {
  let house = plan([[0, 0, 5, 5], [5, 0, 5, 5]]);
  const put = (kind, x, z) => {
    const added = h.addItem(house, kind, 'r1', x, z);
    house = added.house;
    return added.id && item(house, added.id);
  };
  assert.deepEqual([put('table', 2.5, 2.5).x, put('rug', 2.5, 2.5).x, put('cat', 1, 2.5).x], [2.5, 2.5, 1]);
  const second = put('rug', 2.5, 2.5);
  assert.notEqual(second.z, 2.5);
  assertLegal(house);
  // Into the doorway at x = 5, z = 2.5, where a table cannot go.
  const bare = plan([[0, 0, 5, 5], [5, 0, 5, 5]], [['roundrug', 1, 1, 1], ['table', 1, 1, 1]]);
  assert.deepEqual(h.snapItem(bare, 'i101', 4, 2.5), { roomId: 'r1', x: 4, z: 2.5 });
  assert.notDeepEqual(h.snapItem(bare, 'i102', 4, 2.5), { roomId: 'r1', x: 4, z: 2.5 });
  const turned = h.rotateItem(plan([[0, 0, 5, 5]], [['rug', 1, 2.5, 2.5], ['table', 1, 2.5, 2.5], ['bed', 1, 4, 2.5]]), 'i101');
  assert.deepEqual([turned.items[0].x, turned.items[0].z, turned.items[0].rot], [2.5, 2.5, 1]);
});

test('a new doorway leaves flat items where they are, and a smaller room moves them in', () => {
  const house = plan([[0, 0, 5, 5], [20, 0, 5, 5]], [['roundrug', 1, 4, 2.5], ['table', 1, 1, 1]]);
  const joined = h.moveRoom(house, 'r2', 5, 0);
  assert.equal(doors(joined).length, 1);
  assert.deepEqual(joined.items, house.items);
  const small = h.resizeRoom(house, 'r1', { w: 4, d: 4 });
  assert.equal(small.rooms[0].w, 4);
  assert.deepEqual([small.items[0].x, small.items[0].z], [3, 2.5]);
  // Two dance floors need a wide room, whatever else is there.
  const wide = plan([[0, 0, 6, 3]], [['dance', 1, 1.5, 1.5], ['dance', 1, 4.5, 1.5]]);
  assert.equal(h.resizeRoom(wide, 'r1', { w: 4 }).rooms[0].w, 6);
});

test('paintRoom changes paint and patterns one by one', () => {
  const house = plan([[0, 0, 4, 4], [4, 0, 4, 4]]);
  const starry = h.paintRoom(house, 'r1', { wallPattern: 'stars' });
  assert.deepEqual(starry.rooms, [{ ...house.rooms[0], wallPattern: 'stars' }, house.rooms[1]]);
  const all = { wall: 'red', floor: 'sky', wallPattern: 'dots', floorPattern: 'hearts' };
  assert.deepEqual(h.paintRoom(starry, 'r2', all).rooms[1], { ...house.rooms[1], ...all });
  assert.equal(h.paintRoom(starry, 'r1', { wallPattern: 'stars', floorPattern: null }), starry);
});

test('the first room goes to the origin and later rooms join the house with a doorway', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = random(seed);
    let house = h.createHouse();
    for (let n = 0; n < 15; n++) {
      const near = n > 0 && rng.next() < 0.6 ? rng.pick(house.rooms).id : undefined;
      const added = h.addRoom(house, rng.pick(ROOM_TYPES).id, near);
      house = added.house;
      if (n === 0) assert.deepEqual([house.rooms[0].x, house.rooms[0].z], [0, 0]);
      else assert.ok(doors(house).some((d) => d.a === added.id || d.b === added.id));
      assert.equal(groups(house).length, 1);
    }
    assertLegal(house);
  }
});

test('addRoom joins `near` when there is space, and another room when there is not', () => {
  const row = plan([[0, 0, 4, 4], [4, 0, 4, 4], [30, 30, 4, 4]]);
  const joined = h.addRoom(row, 'bedroom', 'r3');
  assert.ok(doors(joined.house).some((d) => d.a === 'r3' && d.b === joined.id));
  // r1 is walled in on all sides.
  const ring = plan([[0, 0, 3, 3], [-3, -3, 9, 3], [-3, 3, 9, 3], [-3, 0, 3, 3], [3, 0, 3, 3]]);
  const outside = h.addRoom(ring, 'bedroom', 'r1');
  assert.equal(groups(outside.house).length, 1);
  assertLegal(outside.house);
});

test('rooms added one beside the other make a compact house, not a strip', () => {
  const chain = (types) => {
    let house = h.createHouse();
    let last;
    for (const type of types) {
      const added = h.addRoom(house, type, last);
      if (last) assert.ok(doors(added.house).some((door) => door.a === last && door.b === added.id), `${type} beside ${last}`);
      ({ house, id: last } = added);
    }
    return house;
  };
  const orders = (list) => (list.length < 2 ? [list] : list.flatMap((t, i) => orders(list.toSpliced(i, 1)).map((rest) => [t, ...rest])));
  const types = ROOM_TYPES.map((t) => t.id);
  const lists = [...orders(types), ...types.flatMap((t) => [5, 6, 7, 8, 9].map((n) => Array(n).fill(t)))];
  assert.equal(lists.length, 145);
  for (const list of lists) {
    const [w, d] = sizeOf(chain(list));
    assert.ok(Math.max(w, d) <= 1.5 * Math.min(w, d), `${list} is ${w} by ${d}`);
    if (new Set(list).size === types.length) assert.ok(w <= d, `${list} is ${w} by ${d}`);
  }
  const [w, d] = sizeOf(chain(types));
  assert.ok(d <= 1.3 * w, `${w} by ${d}`);
});

test('a new room keeps its doorway out of furniture when there is a spot for that about as good', () => {
  for (const { w, d } of ROOM_TYPES) {
    for (const { id: type } of ROOM_TYPES) {
      const bare = h.addRoom(plan([[0, 0, w, d]]), type, 'r1').house;
      const [door] = doors(bare);
      const [x, z] = door.axis === 'x' ? [door.x, door.z === 0 ? 0.5 : d - 0.5] : [door.x === 0 ? 0.5 : w - 0.5, door.z];
      const house = plan([[0, 0, w, d]], [['lamp', 1, x, z]]);
      assert.ok(inDoorway({ ...bare, items: house.items }, house.items[0]), 'the lamp is in the way');
      const added = h.addRoom(house, type, 'r1').house;
      assert.deepEqual(added.items, house.items);
      assert.ok(!inDoorway(added, added.items[0]), `${type} beside ${w} by ${d}`);
    }
  }
});

test('a flat item in front of a new doorway does not change where a room goes', () => {
  for (const { w, d } of ROOM_TYPES) for (const { id: type } of ROOM_TYPES) {
    const bare = h.addRoom(plan([[0, 0, w, d]]), type, 'r1').house;
    const [door] = doors(bare);
    for (const { kind } of ITEMS.filter((i) => i.flat)) {
      const { house, id } = h.addItem(plan([[0, 0, w, d]]), kind, 'r1', door.x, door.z);
      assert.ok(inDoorway({ ...bare, items: house.items }, item(house, id)), `${kind} reaches the doorway`);
      const added = h.addRoom(house, type, 'r1').house;
      assert.deepEqual([added.rooms[1].x, added.rooms[1].z], [bare.rooms[1].x, bare.rooms[1].z], `${type} beside ${w} by ${d} with ${kind}`);
      assert.deepEqual(added.items, house.items);
    }
  }
});

test('rooms can still be added at the edge of the world', () => {
  for (const [x, z] of [[-200, -200], [196, 196], [-200, 196], [196, 0]]) {
    const { house } = h.addRoom(plan([[x, z, 4, 4]]), 'living');
    assert.equal(doors(house).length, 1);
    assert.deepEqual(fromJSON(toJSON(house)), house);
  }
});

test('snapRoom gives the nearest free spot, or a doorway spot at most 1.5 further away', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = random(seed);
    const house = randomHouse(rng, rng.int(1, 7), 0);
    const moving = rng.pick(house.rooms);
    const others = house.rooms.filter((r) => r !== moving);
    const [x, z] = [rng.between(-20, 20), rng.between(-20, 20)];
    let free = Infinity;
    let joined = Infinity;
    for (let px = -40; px <= 40; px++) {
      for (let pz = -40; pz <= 40; pz++) {
        const ox = others.map((o) => Math.min(px + moving.w, o.x + o.w) - Math.max(px, o.x));
        const oz = others.map((o) => Math.min(pz + moving.d, o.z + o.d) - Math.max(pz, o.z));
        if (ox.some((v, i) => v > 0 && oz[i] > 0)) continue;
        const away = Math.hypot(px - x, pz - z);
        free = Math.min(free, away);
        if (ox.some((v, i) => (v === 0 && oz[i] >= 2) || (oz[i] === 0 && v >= 2))) joined = Math.min(joined, away);
      }
    }
    const spot = h.snapRoom(house, moving.id, x, z);
    const expected = joined <= free + 1.5 ? joined : free;
    assert.ok(Math.abs(Math.hypot(spot.x - x, spot.z - z) - expected) < 1e-9, `seed ${seed}`);
    assert.deepEqual(h.snapRoom(house, moving.id, spot.x, spot.z), spot, 'snapping a snapped spot keeps it');
    const moved = h.moveRoom(house, moving.id, x, z);
    assert.deepEqual([room(moved, moving.id).x, room(moved, moving.id).z], [spot.x, spot.z]);
  }
});

test('snapItem gives the nearest legal spot in any room', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = random(seed);
    const house = randomHouse(rng, rng.int(1, 5), 12);
    const moving = rng.pick(house.items);
    const [x, z] = [rng.between(-12, 12), rng.between(-12, 12)];
    const blocked = house.items.filter((i) => i !== moving && sameLayer(i, moving)).map((i) => rectOf(house, i));
    if (!kindOf(moving).flat) blocked.push(...doorZones(house));
    let nearest = Infinity;
    for (const r of house.rooms) {
      for (let ix = 0; ix <= r.w; ix += 0.5) {
        for (let iz = 0; iz <= r.d; iz += 0.5) {
          const rect = rectOf(house, { ...moving, roomId: r.id, x: ix, z: iz });
          const inside = rect.x0 >= r.x + 0.2 && rect.x1 <= r.x + r.w - 0.2 && rect.z0 >= r.z + 0.2 && rect.z1 <= r.z + r.d - 0.2;
          if (inside && !blocked.some((b) => hit(b, rect))) nearest = Math.min(nearest, Math.hypot(r.x + ix - x, r.z + iz - z));
        }
      }
    }
    const spot = h.snapItem(house, moving.id, x, z);
    const r = room(house, spot.roomId);
    if (nearest < Infinity) assert.ok(Math.abs(Math.hypot(r.x + spot.x - x, r.z + spot.z - z) - nearest) < 1e-9, `seed ${seed}`);
    assert.deepEqual(h.snapItem(house, moving.id, r.x + spot.x, r.z + spot.z), spot, 'snapping a snapped spot keeps it');
    assertLegal(h.moveItem(house, moving.id, x, z));
  }
});

test('snapping is legal for very far and very small finite input', () => {
  const house = randomHouse(random(7), 6, 20);
  const values = [0, -0, 1e-300, 1e6, -1e6, 1e300, -1e300, Number.MAX_VALUE, -Number.MAX_VALUE, 0.5, 2.5];
  for (const x of values) {
    for (const z of values) {
      const movedRoom = h.moveRoom(house, house.rooms[2].id, x, z);
      const movedItem = h.moveItem(house, house.items[3].id, x, z);
      assertLegal(movedRoom);
      assertLegal(movedItem);
      assert.deepEqual(fromJSON(toJSON(movedRoom)), movedRoom);
      assert.equal(movedItem.items.length, house.items.length);
    }
  }
});

test('placed items keep out of doorways, and addItem reports a full room', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = random(seed);
    let house = randomHouse(rng, 4, 0);
    for (const r of house.rooms) {
      const { kind } = rng.pick(ITEMS);
      for (let n = 0; ; n++) {
        assert.ok(n < 400);
        const added = h.addItem(house, kind, r.id);
        if (added.id === null) {
          assert.equal(added.house, house);
          break;
        }
        assert.ok(kindOf({ kind }).flat || !inDoorway(added.house, item(added.house, added.id)));
        house = added.house;
      }
    }
    assertLegal(house);
    for (const i of house.items) assert.ok(kindOf(i).flat || !inDoorway(house, i));
  }
});

test('an item added without a position goes to the middle of a roomy room', () => {
  for (const { id: type } of ROOM_TYPES) {
    const house = newRoom(type, [], 12, 12);
    for (const { kind } of ITEMS) {
      const [{ x, z, rot }] = h.addItem(house, kind, 'r1').house.items;
      assert.deepEqual([x, z, rot], [6, 6, 0], `${kind} in ${type}`);
    }
  }
});

test('items added without a position gather around the middle, not in a corner', () => {
  const rng = random(22);
  for (const { id: type, w, d } of ROOM_TYPES) {
    let total = 0;
    let count = 0;
    let [left, top] = [0, 0];
    for (const pair of neighbourPairs(w, d).filter((_, i) => i % 10 === 0)) {
      let house = newRoom(type, pair);
      for (const kind of shuffled(rng, suited(type))) house = h.addItem(house, kind, 'r1').house;
      for (const { x, z } of house.items) {
        total += Math.hypot(x - w / 2, z - d / 2);
        left += x - w / 2;
        top += z - d / 2;
        count++;
      }
    }
    assert.ok(total / count < (w + d) / 7, `${type}: ${total / count} from the middle`);
    assert.ok(Math.hypot(left, top) / count < 0.5, `${type}: to one side by ${left / count}, ${top / count}`);
  }
});

test('addItem without a position finds a free spot when there is one, and moves nothing else', () => {
  let refused = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = random(seed);
    const { id: type } = rng.pick(ROOM_TYPES);
    const [w, d] = [rng.int(3, 8), rng.int(3, 8)];
    let house = newRoom(type, rng.next() < 0.5 ? [] : [[w, 0, 4, 4], [-4, 0, 4, 4]], w, d);
    for (let n = 0; n < 30; n++) {
      const { kind } = rng.pick(ITEMS);
      const added = h.addItem(house, kind, 'r1');
      assert.equal(added.id !== null, legalSpots(house, kind, 'r1').length > 0, `${kind}, seed ${seed}`);
      assert.deepEqual(added.house.items.slice(0, house.items.length), house.items);
      if (!added.id) refused++;
      house = added.house;
    }
    assertLegal(house);
  }
  assert.ok(refused > 100, `${refused} refused`);
});

test('an item added at a position goes to the nearest free spot, with the middle for an axis that is not given', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = random(seed);
    const house = randomHouse(rng, 3, 12);
    const r = rng.pick(house.rooms);
    const { kind } = rng.pick(ITEMS);
    for (const [x, z] of [[rng.between(0, r.w), rng.between(0, r.d)], [rng.between(0, r.w), null], [null, rng.between(0, r.d)], [0, 0]]) {
      const away = (spot) => Math.hypot(spot.x - (x ?? r.w / 2), spot.z - (z ?? r.d / 2));
      const spots = legalSpots(house, kind, r.id);
      const unturned = spots.filter((spot) => spot.rot === 0);
      const added = h.addItem(house, kind, r.id, x, z);
      if (!added.id) assert.equal(spots.length, 0);
      else assert.ok(Math.abs(away(item(added.house, added.id)) - Math.min(...(unturned.length ? unturned : spots).map(away))) < 1e-9, `seed ${seed}`);
    }
  }
});

test('a flat item added without a position goes to the free spot nearest to the middle, whatever stands there', () => {
  for (const { id: type, w, d } of ROOM_TYPES) for (const { kind } of ITEMS.filter((i) => i.flat)) {
    let house = newRoom(type);
    for (let n = 0; n < 3; n++) {
      const away = (spot) => Math.hypot(spot.x - w / 2, spot.z - d / 2);
      const spots = legalSpots(house, kind, 'r1');
      const unturned = spots.filter((spot) => spot.rot === 0);
      const added = h.addItem(house, kind, 'r1');
      assert.equal(added.id === null, spots.length === 0);
      if (added.id) assert.equal(away(item(added.house, added.id)), Math.min(...(unturned.length ? unturned : spots).map(away)), `${kind} ${n + 1} in ${type}`);
      house = h.addItem(added.house, 'lamp', 'r1').house;
    }
  }
});

test('a standing item added without a position may be turned although it would fit unturned, to leave more floor', () => {
  let turned = 0;
  for (const { id: type, w, d } of ROOM_TYPES) for (const pair of neighbourPairs(w, d).filter((_, i) => i % 25 === 0)) {
    let house = newRoom(type, pair);
    for (const kind of suited(type)) {
      const fits = legalSpots(house, kind, 'r1').some((spot) => spot.rot === 0);
      const added = h.addItem(house, kind, 'r1');
      if (fits && added.id && item(added.house, added.id).rot === 1) turned++;
      house = added.house;
    }
  }
  assert.ok(turned > 0);
});

test('a standing item added without a position is not turned when that leaves no more floor', () => {
  for (const [type, kind] of [['bedroom', 'pool'], ['gameroom', 'bed'], ['gameroom', 'bunk']]) {
    const room = h.addRoom(h.createHouse(), type);
    const added = h.addItem(room.house, kind, room.id);
    assert.equal(item(added.house, added.id).rot, 0, `${kind} in a ${type}`);
  }
});

test('adding to a crowded room of the largest size is quick enough for a tap', () => {
  const rng = random(23);
  for (const { id: type } of ROOM_TYPES) {
    let house = newRoom(type, [[12, 0, 6, 6]], 12, 12);
    const small = ITEMS.filter((i) => !i.flat && i.w * i.d <= 0.5).map((i) => i.kind);
    const times = [];
    for (let added; (added = h.addItem(house, rng.pick(small), 'r1', rng.between(0, 12), rng.between(0, 12))).id; ) {
      house = added.house;
      if (house.items.length % 25) continue;
      for (const kind of ['lamp', 'sofa', 'pool']) {
        const start = performance.now();
        h.addItem(house, kind, 'r1');
        times.push(performance.now() - start);
      }
    }
    assert.ok(times.length > 30);
    // The middle one, so that a busy computer does not fail it; typical times are a few ms at most.
    assert.ok(times.sort((a, b) => a - b)[times.length >> 1] < 30, type);
  }
});

test('an item where a new doorway appears is nudged out of the way', () => {
  const house = plan([[0, 0, 5, 5], [20, 0, 5, 5]], [['table', 1, 4, 2.5]]);
  const joined = h.moveRoom(house, 'r2', 5, 0);
  assert.equal(doors(joined).length, 1);
  assert.equal(joined.items.length, 1);
  assert.ok(!inDoorway(joined, joined.items[0]));
  assertLegal(joined);
});

test('when a full room gets a doorway, all its items stay', () => {
  let house = plan([[0, 0, 3, 3], [20, 0, 4, 4]]);
  for (let added; (added = h.addItem(house, 'lamp', 'r1')).id; ) house = added.house;
  assert.equal(house.items.length, 25);
  const joined = h.moveRoom(house, 'r2', 3, 0);
  assert.equal(doors(joined).length, 1);
  assert.equal(joined.items.length, 25);
  assertLegal(joined);
});

test('crowded rooms keep all furniture legal through new doorways and new sizes', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rng = random(seed);
    const [w, d] = [rng.int(3, 5), rng.int(3, 5)];
    let house = plan([[0, 0, w, d]]);
    for (let n = 0; n < 25; n++) {
      const added = h.addItem(house, rng.pick(ITEMS).kind, 'r1', rng.between(0, w), rng.between(0, d));
      house = added.id && rng.next() < 0.4 ? h.rotateItem(added.house, added.id) : added.house;
    }
    const kinds = house.items.map((i) => [i.id, i.kind]);
    for (let n = 0; n < 4; n++) {
      house = h.addRoom(house, 'bedroom', 'r1').house;
      for (const next of [house, h.resizeRoom(house, 'r1', { w: rng.int(3, 6), d: rng.int(3, 6) })]) {
        assertLegal(next);
        assert.deepEqual(next.items.map((i) => [i.id, i.kind]), kinds);
      }
    }
  }
});

test('rotating finds a near spot, and leaves the house alone when nothing fits', () => {
  const tight = plan([[0, 0, 4, 3]], [['bed', 1, 1, 1.5], ['bed', 1, 3, 1.5]]);
  const same = h.rotateItem(tight, 'i101');
  assert.deepEqual(same.items, tight.items);
  const roomy = plan([[0, 0, 5, 4]], [['bed', 1, 1, 1.5]]);
  const turned = h.rotateItem(roomy, 'i101');
  assert.deepEqual(turned.items[0], { ...roomy.items[0], x: 1.5, z: 1.5, rot: 1 });
});

test('resizing keeps furniture in place, stops at neighbours, and refuses when furniture does not fit', () => {
  const house = plan([[0, 0, 5, 5], [7, 0, 4, 5]], [['lamp', 1, 4.5, 4.5]]);
  const west = h.resizeRoom(house, 'r1', { x: -2, w: 7 });
  assert.deepEqual([west.rooms[0].x, west.rooms[0].w], [-2, 7]);
  assert.deepEqual(rectOf(west, west.items[0]), rectOf(house, house.items[0]));
  const east = h.resizeRoom(house, 'r1', { w: 10 });
  assert.equal(east.rooms[0].w, 7);
  const small = h.resizeRoom(house, 'r1', { w: 3, d: 3 });
  assert.equal(small.items.length, 1);
  assertLegal(small);
  // The west edge dragged past the east edge leaves the east edge where it is.
  const past = h.resizeRoom(plan([[0, 0, 5, 5]]), 'r1', { x: 9, w: -4 });
  assert.deepEqual([past.rooms[0].x, past.rooms[0].w], [2, 3]);

  let full = plan([[0, 0, 4, 4]]);
  for (let added; (added = h.addItem(full, 'table', 'r1')).id; ) full = added.house;
  assert.equal(full.items.length, 4);
  assert.equal(h.resizeRoom(full, 'r1', { w: 3 }), full);
});

test('edits that change nothing return the same house', () => {
  const house = randomHouse(random(3), 4, 8);
  const [r] = house.rooms;
  assert.equal(h.moveRoom(house, r.id, r.x, r.z), house);
  assert.equal(h.resizeRoom(house, r.id, {}), house);
  assert.equal(h.paintRoom(house, r.id, { wall: r.wall }), house);
  const [i] = house.items;
  const home = room(house, i.roomId);
  assert.equal(h.moveItem(house, i.id, home.x + i.x, home.z + i.z), house);
});

test('removeRoom takes its items along and leaves the others', () => {
  const house = plan([[0, 0, 4, 4], [4, 0, 4, 4]], [['lamp', 1, 0.5, 0.5], ['lamp', 2, 0.5, 0.5]]);
  const left = h.removeRoom(house, 'r1');
  assert.deepEqual(left.items.map((i) => i.id), ['i102']);
  assert.equal(h.removeRoom(left, 'r2').rooms.length, 0);
});

test('itemRect matches the rotated footprint for placed and previewed items', () => {
  const house = randomHouse(random(5), 4, 20);
  for (const i of house.items) {
    for (const rot of [0, 1, 2, 3]) {
      const shown = { ...i, rot, x: i.x + 0.5 };
      assert.deepEqual(h.itemRect(house, shown), rectOf(house, shown));
    }
  }
});

test('random edits keep houses legal, keep furniture, and survive saving', () => {
  const counts = {};
  for (let seed = 1; seed <= 150; seed++) {
    const rng = random(seed);
    let house = randomHouse(rng, rng.int(1, 8), rng.int(0, 25));
    for (let n = 0; n < 40; n++) {
      const before = JSON.stringify(house);
      const { kind, next, room: r } = randomEdit(rng, house);
      assert.equal(JSON.stringify(house), before, 'the old house is untouched');
      if (next !== house) counts[kind] = (counts[kind] ?? 0) + 1;
      assertLegal(next);
      assert.deepEqual(fromJSON(toJSON(next)), next);
      if (['addRoom', 'moveRoom', 'resizeRoom', 'paintRoom', 'moveItem', 'rotateItem'].includes(kind)) {
        assert.deepEqual(next.items.map((i) => [i.id, i.kind]), house.items.map((i) => [i.id, i.kind]), kind);
      }
      if (kind === 'removeRoom') assert.equal(next.items.length, house.items.filter((i) => i.roomId !== r.id).length);
      if (kind === 'addRoom' && next !== house && house.rooms.length) {
        const id = next.rooms.at(-1).id;
        assert.ok(doors(next).some((d) => d.a === id || d.b === id));
      }
      house = next;
    }
  }
  for (const kind of ['addRoom', 'moveRoom', 'resizeRoom', 'removeRoom', 'paintRoom', 'addItem', 'moveItem', 'rotateItem', 'removeItem']) {
    assert.ok(counts[kind] > 50, `${kind} changed the house ${counts[kind]} times`);
  }
});

test('houses cannot be changed in place', () => {
  const house = randomHouse(random(9), 3, 6);
  const walk = (value) => {
    if (value === null || typeof value !== 'object') return;
    assert.ok(Object.isFrozen(value));
    for (const key of Reflect.ownKeys(value)) walk(value[key]);
  };
  for (const value of [house, doors(house), ROOM_TYPES, ITEMS, PAINTS, PATTERNS, GROUPS]) walk(value);
});

test('dragging in a mansion fits easily in a frame', () => {
  const rng = random(11);
  let house = randomHouse(rng, 30, 100);
  while (house.items.length < 200) {
    const r = rng.pick(house.rooms);
    house = h.addItem(house, 'lamp', r.id, rng.between(0, r.w), rng.between(0, r.d)).house;
  }
  const start = performance.now();
  for (let n = 0; n < 200; n++) {
    h.snapRoom(house, rng.pick(house.rooms).id, rng.between(-25, 25), rng.between(-25, 25));
    h.snapItem(house, rng.pick(house.items).id, rng.between(-25, 25), rng.between(-25, 25));
  }
  // Generous, so that a busy computer does not fail it; typical times are well under 1 ms.
  assert.ok((performance.now() - start) / 400 < 8);
});

test('a house can be renamed, with a character counted the way it looks', () => {
  const house = plan([[0, 0, 4, 4]]);
  const same = (name, expected = name) => {
    const next = h.renameHouse(house, name);
    assert.deepEqual(next, { ...house, name: expected });
    assert.deepEqual(fromJSON(toJSON(next)), next);
    assert.equal(h.renameHouse(next, name), next, 'the same name changes nothing');
  };
  same('Villa');
  same('  Big  house \n', 'Big  house');
  // One character each: a letter, one with a separate accent, emoji, a skin tone, a flag, joined people.
  const single = ['x', 'e\u0301', '\u{1F3E0}', '\u{1F44D}\u{1F3FD}', '\u{1F1F3}\u{1F1F1}',
    '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}',
    '\u{1F469}\u{1F3FB}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F468}\u{1F3FF}'];
  for (const one of single) {
    same(one);
    same(one.repeat(24));
    assert.throws(() => h.renameHouse(house, one.repeat(25)), (err) => err.code === 'bad-argument');
  }
  // One character on the screen, but endless accents on it.
  assert.throws(() => h.renameHouse(house, `e${'\u0301'.repeat(600)}`), (err) => err.code === 'bad-argument');
  for (const name of ['', '   ', '\n', null, undefined, 0, 12, Symbol('s'), ['Villa'], new String('Villa')]) {
    assert.throws(() => h.renameHouse(house, name), (err) => err.name === 'ModelError' && err.code === 'bad-argument');
  }
});

test('a house that already has a longer name keeps opening and can be edited', () => {
  const name = 'A very long name from before there was a limit for players. '.repeat(2).slice(0, 100);
  const house = { ...plan([[0, 0, 4, 4]]), name };
  assert.equal(fromJSON(JSON.stringify(house)).name, name);
  assert.equal(h.addItem(house, 'lamp', 'r1').house.name, name);
  assert.equal(h.renameHouse(house, 'Short').name, 'Short');
});

test('a copy is the same house under an id of its own', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const house = randomHouse(random(seed), seed % 6, seed % 6 ? 8 : 0);
    const before = structuredClone(house);
    const copy = h.copyHouse(house);
    assert.deepEqual(h.copyHouse(house, 'mine'), { ...copy, id: 'mine' });
    assert.deepEqual({ ...copy, id: house.id }, before);
    assert.deepEqual(house, before);
    assert.deepEqual(fromJSON(toJSON(copy)), copy);
    seen.add(house.id).add(copy.id).add(h.copyHouse(copy).id);
  }
  assert.equal(seen.size, 61, 'every copy has an id of its own');
});

test('addRoom without `near` makes a compact house and keeps new doorways out of furniture, whatever rugs lie there', () => {
  const orders = (list) => (list.length < 2 ? [list] : list.flatMap((t, i) => orders(list.toSpliced(i, 1)).map((rest) => [t, ...rest])));
  const types = ROOM_TYPES.map((t) => t.id);
  for (const list of orders(types)) {
    const [w, d] = sizeOf(list.reduce((house, type) => h.addRoom(house, type).house, h.createHouse()));
    assert.ok(Math.max(w, d) <= 1.35 * Math.min(w, d), `${list} is ${w} by ${d}`);
  }
  const strip = plan([[0, 0, 6, 6], [6, 0, 6, 6], [12, 0, 6, 6]]);
  assert.equal(sizeOf(h.addRoom(strip, 'bedroom').house)[0], 18);
  for (const { w, d } of ROOM_TYPES) for (const { id: type } of ROOM_TYPES) {
    const bare = h.addRoom(plan([[0, 0, w, d]]), type).house;
    const [door] = doors(bare);
    const [x, z] = door.axis === 'x' ? [door.x, door.z === 0 ? 0.5 : d - 0.5] : [door.x === 0 ? 0.5 : w - 0.5, door.z];
    const added = h.addRoom(plan([[0, 0, w, d]], [['lamp', 1, x, z]]), type).house;
    assert.ok(!inDoorway(added, { id: 'i101', kind: 'lamp', roomId: 'r1', x, z, rot: 0 }), `${type} beside ${w} by ${d}`);
    for (const flat of ['rug', 'roundrug', 'dance']) {
      const rug = h.addItem(plan([[0, 0, w, d]]), flat, 'r1', door.x, door.z).house;
      const withRug = h.addRoom(rug, type).house;
      assert.deepEqual([withRug.rooms[1].x, withRug.rooms[1].z], [bare.rooms[1].x, bare.rooms[1].z]);
      assert.ok(inDoorway(withRug, withRug.items[0]), `${flat} reaches the doorway`);
      assert.deepEqual(withRug.items, rug.items, `${flat} stays`);
    }
  }
});

test('of equally compact spots addRoom takes the one closest to `near`, and stays compact when `near` is walled in', () => {
  const tall = plan([[0, 0, 6, 12], [0, 12, 6, 12], [6, 0, 6, 6]]);
  const { house } = h.addRoom(tall, 'bedroom', 'r2');
  assert.deepEqual([house.rooms.at(-1).x, house.rooms.at(-1).z], [6, 15]);
  const wide = plan([[0, 0, 12, 6], [12, 0, 12, 6], [0, 6, 6, 6]]);
  const below = h.addRoom(wide, 'bedroom', 'r2').house.rooms.at(-1);
  assert.deepEqual([below.x, below.z], [15, 6]);
  const ring = plan([[0, 0, 3, 3], [-3, -3, 9, 3], [-3, 3, 9, 3], [-3, 0, 3, 3], [3, 0, 3, 3], [6, -3, 12, 9]]);
  assert.equal(sizeOf(h.addRoom(ring, 'bedroom', 'r1').house)[0], 21);
});

test('turning a rug that lies in a doorway leaves it there', () => {
  for (const kind of ['roundrug', 'dance']) {
    const house = plan([[0, 0, 6, 6], [6, 0, 6, 6]], [[kind, 1, 4.5, 3]]);
    const [rug] = house.items;
    assert.ok(inDoorway(house, rug));
    assert.deepEqual(h.rotateItem(house, rug.id).items, [{ ...rug, rot: 1 }]);
  }
});

test('a resize that makes a doorway leaves a rug in the resized room there, and moves a lamp out of it', () => {
  const rooms = [[0, 0, 5, 3], [5, 2, 5, 5]];
  const rug = plan(rooms, [['roundrug', 1, 4, 2]]);
  const withRug = h.resizeRoom(rug, 'r1', { d: 4 });
  assert.equal(doors(rug).length, 0);
  assert.equal(doors(withRug).length, 1);
  assert.ok(inDoorway(withRug, withRug.items[0]));
  assert.deepEqual(withRug.items, rug.items);
  // A lamp on each side of the wall, where the doorway comes.
  const lamps = plan(rooms, [['lamp', 1, 4.5, 2.5], ['lamp', 2, 0.5, 1]]);
  const withLamps = h.resizeRoom(lamps, 'r1', { d: 4 });
  assert.equal(doors(withLamps).length, 1);
  for (const [i, lamp] of withLamps.items.entries()) {
    assert.ok(inDoorway(withLamps, { ...lamp, x: lamps.items[i].x, z: lamps.items[i].z }), 'it was in the way');
    assert.ok(!inDoorway(withLamps, lamp), 'and is not any more');
  }
});

test('resizing a room up to another one leaves rugs in the new doorway', () => {
  const house = plan([[0, 0, 5, 5], [7, 0, 5, 5]], [['roundrug', 2, 1, 2.5]]);
  const joined = h.resizeRoom(house, 'r1', { w: 7 });
  assert.equal(doors(joined).length, 1);
  assert.deepEqual(joined.items, house.items);
});
