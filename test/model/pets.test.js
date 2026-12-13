import test from 'node:test';
import assert from 'node:assert/strict';
import { createPets, stepPets } from '../../src/model/pets.js';
import { doors, walls } from '../../src/model/layout.js';
import { addItem, moveRoom } from '../../src/model/house.js';
import { ITEMS } from '../../src/model/catalog.js';
import { inDoorway, kindOf, plan, random, randomHouse, rectOf } from './helpers.js';

/** Pets are half a cell wide. */
const HALF = 0.25;
const PETS = ITEMS.filter((i) => i.pet).map((i) => i.kind);
const roomAt = (house, { x, z }) => house.rooms.find((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d);

/** Checks a pet against the drawn walls and the solid furniture, with the pet as a square. */
function checker(house) {
  const solid = house.items.filter((i) => kindOf(i).solid && !inDoorway(house, i)).map((i) => rectOf(house, i));
  const obstacles = [...walls(house), ...solid];
  return ({ x, z, yaw }) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(yaw));
    assert.ok(roomAt(house, { x, z }), `left the house at ${x}, ${z}`);
    for (const r of obstacles) {
      const apart = Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1);
      assert.ok(apart >= HALF - 1e-6, `in an obstacle at ${x}, ${z}`);
    }
  };
}

function withPets(rng, roomCount, itemCount, petCount) {
  let house = randomHouse(rng, roomCount, itemCount);
  for (let n = 0; n < petCount; n++) {
    const room = rng.pick(house.rooms);
    house = addItem(house, rng.pick(PETS), room.id, rng.between(0, room.w), rng.between(0, room.d)).house;
  }
  return house;
}

test('pets start at their spot, facing the way the item does', () => {
  const house = plan([[2, 3, 6, 6]], [['dog', 1, 1, 1, 0], ['cat', 1, 2, 1, 1], ['dog', 1, 3, 1, 2], ['cat', 1, 4, 1, 3], ['lamp', 1, 5, 5]]);
  const start = stepPets(createPets(house, 5), 0);
  assert.deepEqual(start.map((p) => [p.itemId, p.x, p.z, p.moving]), [
    ['i101', 3, 4, false], ['i102', 4, 4, false], ['i103', 5, 4, false], ['i104', 6, 4, false],
  ]);
  // Towards +z, then a quarter turn clockwise each, seen from above with z pointing down.
  const front = start.map(({ yaw }) => [Math.round(-Math.sin(yaw)) + 0, Math.round(-Math.cos(yaw)) + 0]);
  assert.deepEqual(front, [[0, 1], [-1, 0], [0, -1], [1, 0]]);
  assert.deepEqual(stepPets(createPets(plan([[0, 0, 4, 4]]), 1), 1), []);
  assert.deepEqual(stepPets(createPets(plan([]), 1), 1), []);
});

test('pets keep out of walls and furniture, use doorways and move smoothly at any frame time', () => {
  let crossings = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const rng = random(seed);
    const house = withPets(rng, rng.int(1, 8), rng.int(0, 30), 4);
    const check = checker(house);
    const pets = createPets(house, seed);
    let before = stepPets(pets, 0);
    before.forEach(check);
    for (let n = 0; n < 2500; n++) {
      const seconds = rng.pick([0, 1e-9, 1 / 240, 1 / 60, 1 / 60, 1 / 30, 0.1, 0.5, 1, n % 50 ? 0.1 : rng.pick([60, 86400, 1e300])]);
      const now = stepPets(pets, seconds);
      for (const [i, pet] of now.entries()) {
        check(pet);
        const walked = Math.hypot(pet.x - before[i].x, pet.z - before[i].z);
        assert.ok(walked <= Math.min(seconds, 1) * 1 + 1e-9, `${walked} cells in ${seconds} s`);
        assert.ok(Math.abs(pet.yaw - before[i].yaw) <= Math.min(seconds, 1) * 2.7 + 1e-9);
        const [a, b] = [roomAt(house, before[i]), roomAt(house, pet)];
        if (a !== b && seconds <= 0.1) {
          const door = doors(house).find((d) => [d.a, d.b].includes(a.id) && [d.a, d.b].includes(b.id));
          assert.ok(door && Math.abs(door.axis === 'x' ? pet.x - door.x : pet.z - door.z) <= 0.5);
          crossings++;
        }
      }
      before = now;
    }
  }
  assert.ok(crossings > 300, `${crossings} crossings`);
});

test('pets walk forwards, at a stroll, and rest in between', () => {
  const house = withPets(random(3), 4, 10, 6);
  const pets = createPets(house, 8);
  let before = stepPets(pets, 0);
  let [moving, ahead, frames, distance] = [0, 0, 0, 0];
  for (let n = 0; n < 60 * 120; n++) {
    const now = stepPets(pets, 1 / 60);
    for (const [i, pet] of now.entries()) {
      const [dx, dz] = [pet.x - before[i].x, pet.z - before[i].z];
      const walked = Math.hypot(dx, dz);
      frames++;
      distance += walked;
      if (walked > 1e-4) {
        moving++;
        if ((-Math.sin(pet.yaw) * dx - Math.cos(pet.yaw) * dz) / walked > 0.8) ahead++;
      }
    }
    before = now;
  }
  assert.ok(moving / frames > 0.15 && moving / frames < 0.75, `moving ${moving / frames} of the time`);
  assert.ok(ahead / moving > 0.95, `facing ahead ${ahead / moving} of the time`);
  const pace = distance / (moving / 60);
  assert.ok(pace > 0.3 && pace < 0.9, `${pace} cells per second`);
});

test('the same seed gives the same strolls at any frame rate', () => {
  const house = withPets(random(6), 5, 15, 5);
  const run = (seed, rate, seconds = 40) => {
    const pets = createPets(house, seed);
    let last;
    for (let n = 0; n < rate * seconds; n++) last = stepPets(pets, 1 / rate);
    return last;
  };
  assert.deepEqual(run(1, 60), run(1, 60));
  assert.notDeepEqual(run(1, 60), run(2, 60));
  assert.notDeepEqual(run(0.1, 60), run(0.2, 60));
  const [slow, fast] = [run(1, 8), run(1, 144)];
  slow.forEach((pet, i) => assert.ok(Math.hypot(pet.x - fast[i].x, pet.z - fast[i].z) < 1e-6));
});

test('every pet that has space keeps going for walks, in every room it can reach', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const house = withPets(random(seed), 3, 6, 3);
    const pets = createPets(house, seed);
    const rested = new Map();
    const visited = new Map(stepPets(pets, 0).map((pet) => [pet.itemId, new Set()]));
    for (let n = 0; n < 15 * 60 * 10; n++) {
      for (const pet of stepPets(pets, 0.1)) {
        rested.set(pet.itemId, pet.moving ? 0 : (rested.get(pet.itemId) ?? 0) + 0.1);
        assert.ok(rested.get(pet.itemId) < 15, `${pet.itemId} in house ${seed} stands still`);
        visited.get(pet.itemId).add(roomAt(house, pet).id);
      }
    }
    for (const [id, rooms] of visited) assert.equal(rooms.size, 3, `${id} in house ${seed}`);
  }
});

test('a pet boxed in by furniture stays in its place and looks around', () => {
  const around = [];
  for (const x of [1, 1.5, 2]) for (const z of [1, 1.5, 2]) if (x !== 1.5 || z !== 1.5) around.push(['lamp', 1, x, z]);
  const pets = createPets(plan([[0, 0, 4, 4]], [['cat', 1, 1.5, 1.5], ...around]), 4);
  const looks = new Set();
  for (let n = 0; n < 3000; n++) {
    const [cat] = stepPets(pets, 0.1);
    assert.deepEqual([cat.x, cat.z, cat.moving], [1.5, 1.5, false]);
    looks.add(cat.yaw.toFixed(1));
  }
  assert.ok(looks.size > 5);
});

test('two pets in a tiny corner still move about', () => {
  const around = [];
  for (const x of [1, 1.5, 2, 2.5]) for (const z of [1, 2]) around.push(['lamp', 1, x, z]);
  around.push(['lamp', 1, 1, 1.5], ['lamp', 1, 2.5, 1.5]);
  const pets = createPets(plan([[0, 0, 4, 4]], [['cat', 1, 1.5, 1.5], ['dog', 1, 2, 1.5], ...around]), 6);
  const walked = new Set();
  for (let n = 0; n < 3000; n++) for (const pet of stepPets(pets, 0.1)) if (pet.moving) walked.add(pet.itemId);
  assert.equal(walked.size, 2);
});

test('a pet gets through a gap of half a cell and around furniture left in a doorway', () => {
  const row = [];
  for (let z = 0.5; z < 5; z += 0.5) if (z !== 2.5) row.push(['lamp', 1, 2.5, z]);
  const gap = createPets(plan([[0, 0, 5, 5]], [['dog', 1, 1, 1], ...row]), 2);
  const sides = new Set();
  for (let n = 0; n < 6000; n++) sides.add(Math.sign(stepPets(gap, 0.1)[0].x - 2.5));
  assert.ok(sides.has(1) && sides.has(-1));

  const packed = [];
  for (let x = 0.5; x < 3; x += 0.5) for (let z = 0.5; z < 3; z += 0.5) packed.push(['lamp', 1, x, z]);
  const blocked = moveRoom(plan([[0, 0, 3, 3], [9, 0, 4, 4]], [...packed, ['dog', 2, 1, 1]]), 'r2', 3, 0);
  const check = checker(blocked);
  const pets = createPets(blocked, 3);
  const rooms = new Set();
  for (let n = 0; n < 6000; n++) {
    const [dog] = stepPets(pets, 0.1);
    check(dog);
    rooms.add(roomAt(blocked, dog).id);
  }
  assert.equal(rooms.size, 2);
});

test('ten pets in a mansion take a small part of a frame', () => {
  const house = withPets(random(11), 30, 150, 10);
  const pets = createPets(house, 1);
  assert.ok(stepPets(pets, 0).length >= 10);
  const start = performance.now();
  for (let n = 0; n < 60 * 60; n++) stepPets(pets, 1 / 60);
  // Generous, so that a busy computer does not fail it; the typical time is far lower.
  assert.ok((performance.now() - start) / 3600 < 1);
});
