import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, startWalk, step, WALKER_R } from '../../src/model/walk.js';
import { doors, groups, walls } from '../../src/model/layout.js';
import { addItem, addRoom, createHouse } from '../../src/model/house.js';
import { ITEMS } from '../../src/model/catalog.js';
import { inDoorway, kindOf, plan, random, randomHouse, rectOf } from './helpers.js';

const distance = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const roomAt = (house, { x, z }) => house.rooms.find((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d);

/** Checks a position against the drawn walls and the furniture, with the walker as a circle. */
function checker(house) {
  const obstacles = [...walls(house), ...house.items.filter((i) => kindOf(i).solid && !inDoorway(house, i)).map((i) => rectOf(house, i))];
  return (pos) => {
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.z));
    assert.ok(roomAt(house, pos), `left the house at ${pos.x}, ${pos.z}`);
    for (const r of obstacles) assert.ok(distance(r, pos.x, pos.z) >= WALKER_R - 1e-5, `in an obstacle at ${pos.x}, ${pos.z}`);
  };
}

/** Where a short move crosses from one room to another there must be a doorway at that point. */
function assertCrossing(house, from, to) {
  const a = roomAt(house, from);
  const b = roomAt(house, to);
  if (a === b) return 0;
  const door = doors(house).find((d) => (d.a === a.id && d.b === b.id) || (d.a === b.id && d.b === a.id));
  assert.ok(door, `walked from ${a.id} to ${b.id} without a doorway`);
  assert.ok(Math.abs(door.axis === 'x' ? to.x - door.x : to.z - door.z) <= 0.7);
  return 1;
}

/** The direction from here to one of the doorways of this room. */
function towardsDoor(rng, house, pos) {
  const { id } = roomAt(house, pos);
  const mine = doors(house).filter((d) => d.a === id || d.b === id);
  if (!mine.length) return 0;
  const door = rng.pick(mine);
  return Math.atan2(door.z - pos.z, door.x - pos.x);
}

test('random walks with tiny, normal and huge steps stay inside and use doorways', () => {
  let crossings = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = random(seed);
    const roomCount = rng.int(1, 9);
    const house = randomHouse(rng, roomCount, rng.int(0, roomCount * 3));
    const check = checker(house);
    const world = buildWorld(house);
    let pos = startWalk(house, rng.pick(house.rooms).id);
    check(pos);
    const group = groups(house).find((ids) => ids.includes(roomAt(house, pos).id));
    let heading = 0;
    for (let n = 0; n < 2500; n++) {
      if (n % 25 === 0) heading = rng.pick([rng.between(0, 7), rng.int(0, 3) * (Math.PI / 2), towardsDoor(rng, house, pos)]);
      const size = rng.pick([1e-9, 1e-4, 0.05, 0.1, 0.1, 0.15, n % 10 ? 0.1 : rng.pick([3, 50, 1e4, 1e300])]);
      const next = step(world, pos, Math.cos(heading) * size, Math.sin(heading) * size);
      check(next);
      if (size < 0.2) crossings += assertCrossing(house, pos, next);
      else assert.ok(group.includes(roomAt(house, next).id));
      pos = next;
    }
  }
  assert.ok(crossings > 300, `${crossings} crossings`);
});

test('every doorway can be walked through both ways in small and large steps', () => {
  let passed = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = random(seed);
    const house = randomHouse(rng, 8, 60);
    const world = buildWorld(house);
    for (const door of doors(house)) {
      for (const way of [1, -1]) {
        for (const off of [-0.4, 0, 0.4]) {
          for (const size of [0.03, 0.2, 1.2]) {
            let pos = door.axis === 'x' ? { x: door.x + off, z: door.z - way * 0.6 } : { x: door.x - way * 0.6, z: door.z + off };
            for (let done = 0; done < 1.2 - 1e-9; done += size) {
              pos = door.axis === 'x' ? step(world, pos, 0, way * size) : step(world, pos, way * size, 0);
            }
            assert.ok(way * (door.axis === 'x' ? pos.z - door.z : pos.x - door.x) >= 0.59);
            passed++;
          }
        }
      }
    }
  }
  assert.ok(passed > 5000);
});

test('a doorway stays passable when furniture had to be left in front of it', () => {
  let items = [];
  for (let x = 0.5; x < 3; x += 0.5) for (let z = 0.5; z < 3; z += 0.5) items.push(['lamp', 1, x, z]);
  const house = plan([[0, 0, 3, 3], [3, 0, 3, 3]], items);
  const world = buildWorld(house);
  const inside = step(world, { x: 4, z: 1.5 }, -2, 0);
  assert.ok(inside.x < 2.8);
  assert.ok(step(world, inside, 2, 0).x > 3.5);
  checker(house)(startWalk(house, 'r1'));
});

test('diagonal walking slides along a wall and into a doorway', () => {
  const world = buildWorld(plan([[0, 0, 4, 4], [4, 0, 4, 4]]));
  let pos = { x: 3, z: 0.6 };
  for (let n = 0; n < 60; n++) pos = step(world, pos, 0.1, 0.03);
  assert.ok(pos.x > 4.5);
});

test('rooms that touch without a doorway stay apart, also where corners meet', () => {
  const corners = plan([[0, 0, 4, 4], [4, 3, 4, 4], [-4, 4, 4, 4], [1, 7, 3, 3]]);
  assert.equal(doors(corners).length, 0);
  const world = buildWorld(corners);
  const check = checker(corners);
  const four = plan([[0, 0, 4, 4], [4, 0, 4, 4], [0, 4, 4, 4], [4, 4, 4, 4]]);
  const fourWorld = buildWorld(four);
  const checkFour = checker(four);
  for (let turn = 0; turn < 720; turn++) {
    const [dx, dz] = [Math.cos(turn / 100), Math.sin(turn / 100)];
    for (const size of [0.07, 1, 30, 1e9]) {
      const end = step(world, { x: 3.3, z: 3.3 }, dx * size, dz * size);
      check(end);
      assert.equal(roomAt(corners, end).id, 'r1');
      let pos = { x: 3.5, z: 3.5 };
      for (let n = 0; n < 5; n++) {
        pos = step(fourWorld, pos, dx * size, dz * size);
        checkFour(pos);
      }
    }
  }
});

test('startWalk gives a free spot in crowded rooms that have a doorway', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rng = random(seed);
    let house = randomHouse(rng, rng.int(1, 5), 0);
    for (const room of house.rooms) {
      for (let misses = 0; misses < 6; ) {
        const added = addItem(house, rng.pick(ITEMS).kind, room.id, rng.between(0, room.w), rng.between(0, room.d));
        if (!added.id) misses++;
        house = added.house;
      }
    }
    const check = checker(house);
    for (const room of house.rooms) {
      const start = startWalk(house, room.id);
      if (house.rooms.length > 1) {
        check(start);
        assert.equal(roomAt(house, start).id, room.id);
      }
      assert.ok([0, Math.PI / 2, Math.PI, -Math.PI / 2].includes(start.yaw));
    }
  }
});

test('startWalk looks at the far end of the room', () => {
  // A long room with the lamp just beside the middle: the free directions are known.
  const looking = (rooms, items) => startWalk(plan(rooms, items)).yaw;
  assert.equal(looking([[0, 0, 4, 10]], [['sofa', 1, 2, 6.5]]), 0);
  assert.equal(looking([[0, 0, 4, 10]], [['sofa', 1, 2, 3.5]]), Math.PI);
  assert.equal(looking([[0, 0, 10, 4]], [['sofa', 1, 6.5, 2, 1]]), Math.PI / 2);
  assert.equal(looking([[0, 0, 10, 4]], [['sofa', 1, 3.5, 2, 1]]), -Math.PI / 2);
});

test('a full room without a doorway sends the walker to another room, or on top of the furniture', () => {
  let house = plan([[0, 0, 4, 4]]);
  for (let added; (added = addItem(house, 'lamp', 'r1')).id; ) house = added.house;
  const start = startWalk(house);
  assert.deepEqual([start.x, start.z], [2, 2]);
  const moved = step(buildWorld(house), start, 0.5, 0);
  assert.ok(Math.abs(moved.x - 2.5) < 1e-9);
  const items = house.items.map((i) => [i.kind, 1, i.x, i.z]);
  const two = plan([[0, 0, 4, 4], [10, 0, 4, 4]], items);
  assert.equal(roomAt(two, startWalk(two, 'r1')).id, 'r2');
});

test('a walker that starts in a wall, outside or in furniture gets out', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const rng = random(seed);
    const house = randomHouse(rng, 4, 25);
    const world = buildWorld(house);
    const check = checker(house);
    const isFree = (pos) => {
      try {
        check(pos);
        return true;
      } catch {
        return false;
      }
    };
    for (let n = 0; n < 80; n++) {
      const start = { x: rng.between(-15, 15), z: rng.between(-15, 15) };
      const still = step(world, start, 0, 0);
      assert.ok(roomAt(house, still));
      // Walk towards a place that is known to be free.
      const goal = startWalk(house, roomAt(house, still).id);
      let pos = still;
      for (let k = 0; k < 120 && !isFree(pos); k++) {
        const far = Math.hypot(goal.x - pos.x, goal.z - pos.z);
        const pace = Math.min(0.1, far) / far;
        pos = step(world, pos, (goal.x - pos.x) * pace, (goal.z - pos.z) * pace);
      }
      assert.ok(isFree(pos), `seed ${seed}: stuck at ${start.x}, ${start.z}`);
    }
  }
  assert.deepEqual(step(buildWorld(createHouse()), { x: 3, z: 4 }, 1, 1), { x: 3, z: 4 });
});

test('pushing straight at a door frame leads through the doorway, from every side', () => {
  const rng = random(77);
  let tried = 0;
  for (let n = 0; n < 40; n++) {
    const house = randomHouse(rng, 6, 0);
    const world = buildWorld(house);
    for (const door of doors(house)) {
      for (const way of [-1, 1]) {
        for (const beside of [-0.85, -0.6, 0.6, 0.85]) {
          const along = door.axis === 'x';
          const put = (side, across) => (along ? { x: door.x + side, z: door.z + across } : { x: door.x + across, z: door.z + side });
          const start = put(beside, -way * 0.7);
          // Only places where the walker can stand: a doorway near a corner has less room beside it.
          const rested = step(world, start, 0, 0);
          if (Math.hypot(rested.x - start.x, rested.z - start.z) > 1e-6) continue;
          const from = roomAt(house, start).id;
          let pos = start;
          for (let i = 0; i < 60; i++) pos = step(world, pos, along ? 0 : way * 0.05, along ? way * 0.05 : 0);
          assert.notEqual(roomAt(house, pos).id, from, `${JSON.stringify(door)} from ${beside}`);
          tried++;
        }
      }
    }
  }
  assert.ok(tried > 200, `only ${tried} starts`);
});

test('a wall away from the doorway does not pull the walker sideways, and steering away wins', () => {
  let { house, id } = addRoom(createHouse(), 'living');
  ({ house } = addRoom(house, 'living', id));
  const door = doors(house)[0];
  const along = door.axis === 'x';
  const world = buildWorld(house);
  const push = (side, steer) => {
    const start = along ? { x: door.x + side, z: door.z - 0.5 } : { x: door.x - 0.5, z: door.z + side };
    const end = step(world, start, along ? steer : 0.05, along ? 0.05 : steer);
    return along ? end.x - start.x : end.z - start.z;
  };
  assert.equal(push(1.1, 0), 0);
  assert.ok(push(0.8, 0) < 0);
  assert.ok(push(0.8, 0.03) > 0);
});
