import test from 'node:test';
import assert from 'node:assert/strict';
import { DOOR_H, doors, WALL_H, WALL_T } from '../../src/model/layout.js';
import { WALKER_R } from '../../src/model/walk.js';
import { addRoom, createHouse, paintRoom } from '../../src/model/house.js';
import { paint, PATTERNS } from '../../src/model/catalog.js';
import { Color, Raycaster, Vector3 } from '../../vendor/three/three.module.js';
import { createHouseScene } from '../../src/view/scene.js';
import { BUILD_WALL_H, FRAME_T, FRAME_W } from '../../src/view/rooms.js';
import { walkFov } from '../../src/view/camera.js';
import { bigHouse, cast, visibleMeshes } from './helpers.js';

const house = bigHouse(10, 0);
const EYE = 1.5;

function roomMeshes(mode, house_ = house, time = 'day') {
  const view = createHouseScene();
  view.setSize(375, 700);
  view.setHouse(house_);
  view.setTime(time);
  view.setMode(mode);
  view.prepare();
  view.scene.updateMatrixWorld();
  return visibleMeshes(view.scene).filter((m) => m.name.startsWith('room '));
}

// Every 0.1 along every wall of every room: the place, the direction out, and whether a door is there.
function* wallPoints() {
  const all = doors(house);
  assert.ok(all.length >= 9, 'the test house is joined up');
  for (const r of house.rooms) {
    for (const side of 'nswe') {
      const alongX = side === 'n' || side === 's', length = alongX ? r.w : r.d;
      const out = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[side];
      for (let u = WALL_T + 0.05; u < length - WALL_T; u += 0.1) {
        const line = { n: r.z, s: r.z + r.d, w: r.x, e: r.x + r.w }[side];
        const inner = line - (out[0] + out[1]) * WALL_T;
        const at = alongX ? [r.x + u, inner] : [inner, r.z + u];
        let off = Infinity; // distance to the middle of the closest doorway in this wall
        for (const door of all) {
          if ((door.a !== r.id && door.b !== r.id) || door.axis !== (alongX ? 'x' : 'z') || (alongX ? door.z : door.x) !== line) continue;
          off = Math.min(off, Math.abs((alongX ? at[0] - door.x : at[1] - door.z)) - door.width / 2);
        }
        if (Math.abs(off) < 0.02) continue; // exactly on the edge of an opening
        yield { at, out, door: off < 0, framed: off > 0 && off < FRAME_W };
      }
    }
  }
}

test('walk mode: doorways are open up to the door height and everything else is closed', () => {
  const meshes = roomMeshes('walk');
  assert.equal(meshes.length, 10);
  let open = 0, closed = 0;
  for (const { at, out, door, framed } of wallPoints()) {
    for (const y of [0.02, 0.1, 1, EYE, DOOR_H - 0.05, DOOR_H + 0.05, WALL_H - 0.02]) {
      const from = [at[0] - out[0] * WALKER_R, y, at[1] - out[1] * WALKER_R];
      const to = [at[0] + out[0] * (WALL_T * 2 + WALKER_R), y, at[1] + out[1] * (WALL_T * 2 + WALKER_R)];
      const hit = cast(meshes, from, to);
      if (door && y < DOOR_H) {
        assert.equal(hit, Infinity, `blocked doorway at ${at} height ${y}`);
        open++;
      } else {
        const frame = (door || framed) && y < DOOR_H + FRAME_W ? FRAME_T : 0; // door frames stand out a little
        assert.ok(Math.abs(hit - (WALKER_R - frame)) < 1e-4, `hole in the wall at ${at} height ${y}`);
        closed++;
      }
    }
  }
  assert.ok(open > 500 && closed > 5000, `${open} open, ${closed} closed`);
});

test('walk mode: floor below and ceiling above every spot, doorways included', () => {
  const meshes = roomMeshes('walk');
  for (const r of house.rooms) for (let x = 0.05; x < r.w; x += 0.45) for (let z = 0.05; z < r.d; z += 0.45) {
    const at = [r.x + x, EYE, r.z + z];
    const inWall = x < WALL_T || z < WALL_T || x > r.w - WALL_T || z > r.d - WALL_T;
    assert.ok(Math.abs(cast(meshes, at, [at[0], -9, at[2]]) - EYE) < 1e-4);
    if (!inWall) assert.ok(Math.abs(cast(meshes, at, [at[0], 9, at[2]]) - (WALL_H - EYE)) < 1e-4);
  }
});

test('build mode: low walls, open doorways, no ceiling', () => {
  const meshes = roomMeshes('build');
  assert.ok(meshes.every((m) => m.geometry.boundingBox.max.y < 1));
  for (const { at, out, door } of wallPoints()) {
    const hit = cast(meshes, [at[0] - out[0] * 0.2, 0.4, at[1] - out[1] * 0.2], [at[0] + out[0] * 0.5, 0.4, at[1] + out[1] * 0.5]);
    assert.equal(hit < Infinity, !door, `at ${at}`);
  }
});

test('build mode: the wall tops are whole, corners included', () => {
  const meshes = roomMeshes('build'), all = doors(house);
  for (const r of house.rooms) for (let x = 0.03; x < r.w; x += 0.07) for (let z = 0.03; z < r.d; z += 0.07) {
    const wall = Math.min(x, z, r.w - x, r.d - z);
    if (wall > WALL_T + 0.1 || Math.abs(wall - WALL_T) < 0.01) continue;
    const at = [r.x + x, r.z + z];
    const inDoor = all.some((door) => {
      const [along, across] = door.axis === 'x' ? [at[0] - door.x, at[1] - door.z] : [at[1] - door.z, at[0] - door.x];
      return Math.abs(along) < door.width / 2 && Math.abs(across) < WALL_T;
    });
    const onEdge = all.some((door) => Math.abs(Math.abs(door.axis === 'x' ? at[0] - door.x : at[1] - door.z) - door.width / 2) < 1e-6);
    if (onEdge) continue;
    const height = 5 - cast(meshes, [at[0], 5, at[1]], [at[0], -1, at[1]]);
    assert.ok(Math.abs(height - (wall < WALL_T && !inDoor ? BUILD_WALL_H : 0)) < 1e-4, `height ${height} at ${at}`);
  }
});

test('the two sides of a shared wall show their own paint', () => {
  let h = createHouse({ id: 't', name: 't' });
  const a = addRoom(h, 'bedroom'); h = a.house;
  const b = addRoom(h, 'bathroom'); h = b.house;
  h = paintRoom(paintRoom(h, a.id, { wall: 'red' }), b.id, { wall: 'mint' });
  const [door] = doors(h);
  const view = createHouseScene();
  view.setHouse(h);
  view.setMode('walk');
  const base = (hex) => new Color(paint(hex).color).toArray();
  for (const [id, hex] of [[a.id, 'red'], [b.id, 'mint']]) {
    const room = h.rooms.find((r) => r.id === id);
    const mesh = visibleMeshes(view.scene).find((m) => m.name === `room ${id}`);
    const { position, color, normal } = mesh.geometry.attributes;
    const axis = door.axis === 'x' ? 2 : 0, line = (door.axis === 'x' ? door.z - room.z : door.x - room.x);
    const inner = line === 0 ? WALL_T : line - WALL_T;
    let painted = 0;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.array[i * 3 + axis] - inner) > 1e-6 || Math.abs(normal.array[i * 3 + axis]) < 0.5 || position.getY(i) < WALL_H) continue;
      base(hex).forEach((v, c) => assert.ok(Math.abs(color.array[i * 3 + c] - v) < 1e-6));
      painted++;
    }
    assert.ok(painted >= 4);
  }
});

// Two visible faces in the same plane, facing the same way and overlapping, would flicker.
test('no two room surfaces that face the same way overlap in one plane', () => {
  for (const mode of ['walk', 'build']) {
    const planes = new Map();
    for (const mesh of roomMeshes(mode)) {
      const { position, normal } = mesh.geometry.attributes, { index } = mesh.geometry;
      for (let i = 0; i < index.count; i += 3) {
        const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => position.array[index.getX(i + k) * 3 + c] + mesh.position.getComponent(c)));
        const n = [0, 1, 2].map((c) => Math.round(normal.array[index.getX(i) * 3 + c]));
        const axis = n.findIndex((c) => c !== 0);
        const key = [axis, n[axis], v[0][axis].toFixed(4)].join();
        if (!planes.has(key)) planes.set(key, []);
        const flat = v.map((p) => p.filter((_, c) => c !== axis));
        const mid = [0, 1].map((c) => (flat[0][c] + flat[1][c] + flat[2][c]) / 3);
        planes.get(key).push({ flat, mid });
      }
    }
    const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (const [key, tris] of planes) for (const a of tris) for (const b of tris) {
      if (a === b) continue;
      const s = [0, 1, 2].map((k) => side(a.flat[k], a.flat[(k + 1) % 3], b.mid));
      assert.ok(!(s.every((q) => q > 1e-6) || s.every((q) => q < -1e-6)), `${mode} ${key}`);
    }
  }
});

test('the view cannot cut into a wall the walker touches, on any screen shape', () => {
  for (let aspect = 0.3; aspect < 4; aspect += 0.05) {
    const v = Math.tan((walkFov(aspect) * Math.PI) / 360);
    const corner = 0.05 * Math.hypot(1, v, v * aspect);
    assert.ok(corner < 0.1, `aspect ${aspect}: ${corner}`);
  }
});

// Pieces that share only part of an edge can let a thin line of background through.
test('no corner of a surface lies in the middle of another edge in the same plane', () => {
  for (const [mode, time] of [['walk', 'day'], ['walk', 'night'], ['build', 'day']]) {
    for (const mesh of roomMeshes(mode, bigHouse(10, 12), time)) {
      const { position, normal } = mesh.geometry.attributes, { index } = mesh.geometry, planes = new Map();
      for (let i = 0; i < index.count; i += 3) {
        const ids = [0, 1, 2].map((k) => index.getX(i + k));
        const n = [0, 1, 2].map((c) => Math.round(normal.array[ids[0] * 3 + c])), axis = n.findIndex((c) => c !== 0);
        const key = [axis, n[axis], position.array[ids[0] * 3 + axis].toFixed(4)].join();
        if (!planes.has(key)) planes.set(key, { points: new Map(), edges: new Map() });
        const p = ids.map((id) => [0, 1, 2].filter((c) => c !== axis).map((c) => position.array[id * 3 + c]));
        for (const q of p) planes.get(key).points.set(q.join(), q);
        [0, 1, 2].forEach((k) => planes.get(key).edges.set([p[k], p[(k + 1) % 3]].join(), [p[k], p[(k + 1) % 3]]));
      }
      for (const [key, { points, edges }] of planes) for (const [a, b] of edges.values()) {
        const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
        for (const p of points.values()) {
          const along = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length, off = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / length;
          assert.ok(off > 1e-4 || along < 1e-4 || along > length - 1e-4, `${mode} ${time} ${mesh.name} plane ${key} at ${p}`);
        }
      }
    }
  }
});

test('a door frame goes through both walls in one piece, and no wall ends at the seam', () => {
  const meshes = roomMeshes('walk'), near = WALL_T + FRAME_T;
  for (const door of doors(house)) {
    const spot = (along, across, y) => (door.axis === 'x' ? [door.x + along, y, door.z + across] : [door.x + across, y, door.z + along]);
    const pieces = new Set();
    for (const side of [-1, 1]) for (let v = -near + 0.005; v < near; v += 0.03) for (const y of [0.1, 1.3, 2]) {
      const hit = new Raycaster(new Vector3(...spot(0, v, y)), new Vector3(...spot(side, 0, 0)).sub(new Vector3(...spot(0, 0, 0))).normalize()).intersectObjects(meshes)[0];
      assert.ok(Math.abs(hit.distance - door.width / 2) < 1e-4);
      pieces.add(hit.object.name);
    }
    assert.equal(pieces.size, 1);
  }
  // The plane where two rooms meet is crossed by frames and floors but holds no wall of its own.
  for (const r of house.rooms) {
    const { position, normal } = meshes.find((m) => m.name === `room ${r.id}`).geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      assert.ok(!(Math.abs(normal.getX(i)) > 0.5 && [0, r.w].includes(position.getX(i))));
      assert.ok(!(Math.abs(normal.getZ(i)) > 0.5 && [0, r.d].includes(position.getZ(i))));
    }
  }
});

// A wall that ends in the surface of a door frame comes through it as a thin line.
test('no wall ends close behind the inside of a door frame, and every wall reaches under the frame', () => {
  const [W, D] = [5, 4];
  const room = (id, x, z, wallPattern) => ({ id, type: 'living', x, z, w: W, d: D, wall: 'purple', floor: 'wood', wallPattern, floorPattern: 'plain' });
  let seen = 0;
  for (const pattern of PATTERNS.map((p) => p.id)) for (const time of ['day', 'night']) {
    for (const [dx, dz] of [...[-3, -2, -1, 0, 1, 2, 3].map((s) => [s, D]), ...[-2, -1, 0, 1, 2].map((s) => [W, s])]) {
      const two = { version: 2, id: 'h', name: 'H', nextId: 3, rooms: [room('r1', 0, 0, pattern), room('r2', dx, dz, 'plain')], items: [] };
      const meshes = roomMeshes('walk', two, time), [door] = doors(two), half = door.width / 2;
      const spot = (along, across, y) => (door.axis === 'x' ? new Vector3(door.x + along, y, door.z + across) : new Vector3(door.x + across, y, door.z + along));
      const hits = (from, to) => new Raycaster(from, to.clone().sub(from).normalize()).intersectObjects(meshes);
      for (const side of [-1, 1]) for (const off of [0.005, 0.01, 0.015]) {
        // Looking in from the room, at the sides and at the top, just in front of the surface of the wall.
        const eye = spot(0, side * 2, EYE), depth = side * (WALL_T + off);
        for (const at of [...[-1, 1].flatMap((s) => [0.3, 1, 1.8].map((y) => spot(s * half, depth, y))), ...[-0.4, 0, 0.4].map((s) => spot(s, depth, DOOR_H))]) {
          const [first, second] = hits(eye, at);
          assert.ok(first.point.distanceTo(at) < 1e-4);
          assert.ok(!second || second.distance - first.distance > 0.03, `${pattern} ${time} door at ${door.x},${door.z}: a wall ${second?.distance - first.distance} behind the frame`);
          seen++;
        }
      }
      for (const side of [-1, 1]) for (const [along, y] of [[-half - FRAME_W * 0.7, 1], [half + FRAME_W * 0.7, 1], [0.1, DOOR_H + FRAME_W * 0.7]]) {
        const [first, second] = hits(spot(along, side * 2, y), spot(along, 0, y));
        assert.ok(Math.abs(first.distance - (2 - WALL_T - FRAME_T)) < 1e-4 && Math.abs(second.distance - first.distance - FRAME_T) < 1e-4, 'a wall under the frame');
      }
    }
  }
  assert.ok(seen > 5000);
});
