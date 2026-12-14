import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { doors, groups, walls, WALL_T, WALL_H, DOOR_W, DOOR_H } from '../../src/model/layout.js';
import { plan, random, randomHouse, hit } from './helpers.js';

test('walls and doors have the sizes in docs/ARCHITECTURE.md', () => {
  const docs = readFileSync(new URL('../../docs/ARCHITECTURE.md', import.meta.url), 'utf8');
  assert.deepEqual([WALL_T, WALL_H, DOOR_W, DOOR_H], [0.2, 2.6, 1.4, 2.1]);
  assert.ok(docs.includes(`\`WALL_T\` ${WALL_T}, \`WALL_H\` ${WALL_H}, \`DOOR_W\` ${DOOR_W}, \`DOOR_H\` ${DOOR_H}`));
});

test('rooms get a doorway from 2 shared cells, in the middle of the shared part', () => {
  const at = (z) => doors(plan([[0, 0, 4, 4], [4, z, 4, 4]]));
  assert.deepEqual(at(0), [{ a: 'r1', b: 'r2', axis: 'z', x: 4, z: 2, width: DOOR_W }]);
  assert.deepEqual(at(2), [{ a: 'r1', b: 'r2', axis: 'z', x: 4, z: 3, width: DOOR_W }]);
  assert.deepEqual(at(3), []);
  assert.deepEqual(at(4), []);
  assert.deepEqual(doors(plan([[0, 0, 4, 4], [1, 4, 4, 4]])), [{ a: 'r1', b: 'r2', axis: 'x', x: 2.5, z: 4, width: DOOR_W }]);
});

test('walls leave the doorway open on both sides and nothing else', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const house = randomHouse(random(seed), 8, 0);
    const pieces = walls(house);
    const gaps = doors(house).map(({ axis, x, z }) =>
      axis === 'x' ? { x0: x - 0.7, x1: x + 0.7, z0: z - 0.2, z1: z + 0.2 } : { x0: x - 0.2, x1: x + 0.2, z0: z - 0.7, z1: z + 0.7 },
    );
    const shrunk = (r) => ({ x0: r.x0 + 1e-6, z0: r.z0 + 1e-6, x1: r.x1 - 1e-6, z1: r.z1 - 1e-6 });
    for (const [i, piece] of pieces.entries()) {
      assert.ok(!gaps.some((gap) => hit(gap, shrunk(piece))));
      assert.ok(!pieces.slice(i + 1).some((other) => hit(other, shrunk(piece))));
      assert.ok(Math.abs(Math.min(piece.x1 - piece.x0, piece.z1 - piece.z0) - Math.min(WALL_T, piece.x1 - piece.x0, piece.z1 - piece.z0)) < 1e-9);
    }
    const area = (r) => (r.x1 - r.x0) * (r.z1 - r.z0);
    const ring = house.rooms.reduce((sum, r) => sum + r.w * r.d - (r.w - 0.4) * (r.d - 0.4), 0);
    const total = [...pieces, ...gaps].reduce((sum, r) => sum + area(r), 0);
    assert.ok(Math.abs(total - ring) < 1e-6, 'wall pieces and openings fill the ring around each room');
  }
});

test('groups follow doorways, not touching corners', () => {
  const house = plan([[0, 0, 4, 4], [10, 0, 4, 4], [4, 0, 4, 4], [8, 4, 4, 4], [4, 4, 3, 3]]);
  assert.deepEqual(groups(house).map((ids) => ids.toSorted()), [['r1', 'r3', 'r5'], ['r2', 'r4']]);
  assert.deepEqual(groups(plan([])), []);
});
