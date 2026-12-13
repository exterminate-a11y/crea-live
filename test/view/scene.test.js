import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../../vendor/three/three.module.js';
import { ITEMS } from '../../src/model/catalog.js';
import { addItem, addRoom, itemRect, moveItem, paintRoom, removeItem, removeRoom, resizeRoom, rotateItem } from '../../src/model/house.js';
import { createHouseScene } from '../../src/view/scene.js';
import { bigHouse, emptyHouse, triangles, visibleMeshes } from './helpers.js';

const SIZES = [[375, 667], [390, 844], [844, 390], [320, 480], [1024, 768], [1, 1]];
const close = (a, b, e, what) => assert.ok(Math.abs(a - b) < e, `${what}: ${a} and ${b}`);
const house = bigHouse(6, 12);

function open(h = house, [w, d] = [375, 667]) {
  const view = createHouseScene();
  view.setSize(w, d);
  view.setHouse(h);
  return view;
}

test('pick and toScreen undo each other for every screen size and zoom', () => {
  for (const [w, h] of SIZES) for (const factor of [0.01, 0.3, 1, 2, 5, 100]) for (const [dx, dy] of [[0, 0], [83, -41], [-5000, 5000]]) {
    const view = open(house, [w, h]);
    view.zoomBy(factor, w / 3, h / 4);
    view.panBy(dx, dy);
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const px = (w * i) / 8, py = (h * j) / 8, at = view.pick(px, py), back = view.toScreen(at.x, at.z);
      close(back.x, px, 1e-6, 'x');
      close(back.y, py, 1e-6, 'y');
    }
    for (const r of house.rooms) {
      const p = view.toScreen(r.x, r.z), at = view.pick(p.x, p.y);
      close(at.x, r.x, 1e-9, 'ground x');
      close(at.z, r.z, 1e-9, 'ground z');
    }
  }
});

test('toScreen agrees with the camera that draws', () => {
  for (const [w, h] of SIZES) for (const factor of [0.5, 1, 3]) {
    const view = open(house, [w, h]);
    view.zoomBy(factor, w / 3, h / 4);
    const camera = view.prepare();
    for (const [x, z] of [[0, 0], [3, -7], [-12, 5.5]]) {
      const p = new Vector3(x, 0, z).project(camera), s = view.toScreen(x, z);
      close((p.x * 0.5 + 0.5) * w, s.x, 1e-3, 'x');
      close((0.5 - p.y * 0.5) * h, s.y, 1e-3, 'y');
      assert.ok(Math.abs(p.z) < 1, 'between the near and far planes');
    }
  }
});

test('pick gives finite ground positions without a house or a canvas size', () => {
  for (const view of [createHouseScene(), open(emptyHouse()), (() => { const v = createHouseScene(); v.setHouse(house); v.setSize(0, 0); return v; })()]) {
    for (const [x, y] of [[0, 0], [-50, 9000], [187, 300]]) {
      const at = view.pick(x, y);
      assert.ok(Number.isFinite(at.x) && Number.isFinite(at.z));
      const p = view.toScreen(at.x, at.z);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    }
  }
});

test('a tap finds every kind of item in every rotation, also a little beside it', () => {
  for (const { kind, h } of ITEMS) for (let rot = 0; rot < 4; rot++) {
    let one = addRoom(emptyHouse(), 'living').house;
    const added = addItem(one, kind, one.rooms[0].id);
    one = added.house;
    for (let i = 0; i < rot; i++) one = rotateItem(one, added.id);
    const view = open(one), r = itemRect(one, one.items[0]), roomId = one.rooms[0].id;
    const a = view.toScreen(r.x0, r.z0), b = view.toScreen(r.x1, r.z1);
    for (const [x, y] of [[(a.x + b.x) / 2, (a.y + b.y) / 2], [a.x - 8, b.y - 2], [b.x + 8, b.y - 2], [(a.x + b.x) / 2, b.y + 8]]) {
      const hit = view.pick(x, y);
      assert.equal(hit.itemId, added.id, `${kind} turned ${rot}`);
      assert.equal(hit.roomId, roomId);
    }
    // The top of the item, as drawn by the real camera.
    const top = new Vector3((r.x0 + r.x1) / 2, h, (r.z0 + r.z1) / 2).project(view.prepare());
    assert.equal(view.pick((top.x * 0.5 + 0.5) * 375, (0.5 - top.y * 0.5) * 667).itemId, added.id, `top of ${kind}`);
  }
});

test('a tap on free floor finds the room, and on grass nothing', () => {
  const bare = bigHouse(6, 0), view = open(bare);
  for (const r of bare.rooms) {
    for (const [x, z] of [[0.01, 0.01], [r.w / 2, r.d / 2], [r.w - 0.01, r.d - 0.01]]) {
      const p = view.toScreen(r.x + x, r.z + z), hit = view.pick(p.x, p.y);
      assert.equal(hit.roomId, r.id);
      assert.equal(hit.itemId, undefined);
    }
  }
  const p = view.toScreen(500, 500), hit = view.pick(p.x, p.y);
  assert.deepEqual(Object.keys(hit).sort(), ['x', 'z']);
});

test('panning moves the ground with the finger and zooming holds the point under it', () => {
  for (const size of SIZES.slice(0, 5)) {
    const view = open(house, size);
    const start = view.pick(100, 120);
    view.panBy(13, -17);
    const moved = view.toScreen(start.x, start.z);
    close(moved.x, 113, 1e-6, 'x');
    close(moved.y, 103, 1e-6, 'y');
    const held = view.pick(size[0] / 2, size[1] / 2);
    for (const factor of [1.1, 1.5, 0.8, 50]) {
      view.zoomBy(factor, size[0] / 2, size[1] / 2);
      const now = view.toScreen(held.x, held.z);
      close(now.x, size[0] / 2, 1e-6, 'x');
      close(now.y, size[1] / 2, 1e-6, 'y');
    }
  }
});

const inSight = (view, h, w, d) => h.rooms.some((r) => {
  const a = view.toScreen(r.x, r.z), b = view.toScreen(r.x + r.w, r.z + r.d);
  return Math.min(b.x, w) - Math.max(a.x, 0) > w * 0.05 && Math.min(b.y, d) - Math.max(a.y, 0) > d * 0.05;
});

test('no amount of panning and zooming loses the house', () => {
  for (const [w, d] of SIZES.slice(0, 5)) for (const factor of [1e-6, 1, 1e6]) for (const dx of [-1e6, 0, 1e6]) for (const dy of [-1e6, 0, 1e6]) {
    const view = open(house, [w, d]);
    view.zoomBy(factor, 10, 10);
    view.panBy(dx, dy);
    assert.ok(inSight(view, house, w, d), `${w}x${d} zoom ${factor} pan ${dx},${dy}`);
    const p = view.toScreen(0, 0), q = view.toScreen(1, 0);
    assert.ok(q.x - p.x > 1 && q.x - p.x <= 120.001, 'scale stays useful');
  }
});

test('frameHouse shows the whole house in portrait and landscape', () => {
  for (const h of [house, bigHouse(1, 0), bigHouse(20, 0)]) for (const [w, d] of SIZES.slice(0, 5)) {
    const view = open(h, [w, d]);
    view.zoomBy(3, 0, 0);
    view.panBy(200, 100);
    view.frameHouse();
    for (const r of h.rooms) for (const [x, z] of [[r.x, r.z], [r.x + r.w, r.z + r.d]]) {
      const p = view.toScreen(x, z);
      assert.ok(p.x > 0 && p.x < w && p.y > 0 && p.y < d, `${w}x${d}`);
    }
  }
  const empty = open(emptyHouse());
  empty.frameHouse();
  assert.ok(Number.isFinite(empty.toScreen(0, 0).x));
});

test('turning the phone frames again, unless the player moved the camera', () => {
  const view = open(house, [390, 844]);
  view.setSize(844, 390);
  for (const r of house.rooms) assert.ok(view.toScreen(r.x, r.z).y > 0 && view.toScreen(r.x, r.z + r.d).y < 390);
  view.zoomBy(2, 400, 200);
  const before = view.pick(422, 195);
  view.setSize(390, 844);
  const after = view.pick(195, 422);
  close(after.x, before.x, 1e-9, 'middle x');
  close(after.z, before.z, 1e-9, 'middle z');
});

test('frameRoom shows a room the way frameHouse shows a house of just that room', () => {
  for (const size of SIZES.slice(0, 5)) for (const room of house.rooms) {
    const view = open(house, size), alone = open({ ...house, rooms: [room], items: [] }, size);
    view.zoomBy(3, 0, 0);
    view.panBy(200, 100);
    view.frameRoom(room.id);
    assert.equal(view.buildScale(), alone.buildScale());
    for (const [x, z] of [[room.x, room.z], [room.x + room.w, room.z + room.d]]) {
      const p = view.toScreen(x, z);
      assert.deepEqual(p, alone.toScreen(x, z));
      assert.ok(p.x > 0 && p.x < size[0] && p.y > 0 && p.y < size[1], size.join());
    }
  }
});

test('a new screen size frames the room again until the player moves the camera', () => {
  const [room] = house.rooms, at = (view) => [view.buildScale(), view.toScreen(0, 0)];
  const framed = (size, id, h = house) => { const view = open(h, size); if (id) view.frameRoom(id); else view.frameHouse(); return at(view); };
  const view = open(house, [390, 844]);
  view.panBy(50, 50); // moves made before do not matter
  view.frameRoom(room.id);
  for (const size of [[844, 390], [320, 480]]) {
    view.setSize(...size);
    assert.deepEqual(at(view), framed(size, room.id));
  }
  for (const move of [(v) => v.panBy(5, 5), (v) => v.zoomBy(1.1, 100, 100)]) {
    const moved = open(house, [390, 844]);
    moved.frameRoom(room.id);
    move(moved);
    const scale = moved.buildScale();
    moved.setSize(844, 390);
    assert.equal(moved.buildScale(), scale);
    assert.notDeepEqual(at(moved), framed([844, 390], room.id));
  }
  view.frameHouse();
  view.setSize(844, 390);
  assert.deepEqual(at(view), framed([844, 390]), 'the house was framed last');
  view.frameRoom(room.id);
  const without = removeRoom(house, room.id);
  view.setHouse(without);
  view.setSize(320, 480);
  assert.deepEqual(at(view), framed([320, 480], null, without), 'the room is gone');
});

test('buildScale is the width of a cell on the screen', () => {
  const view = open();
  for (const factor of [1, 2, 0.3, 100]) {
    view.zoomBy(factor, 50, 60);
    close(view.toScreen(1, 0).x - view.toScreen(0, 0).x, view.buildScale(), 1e-9, 'pixels');
  }
});

// Remembers every geometry and instanced mesh seen in the scene and which of them were disposed.
function watch(scene) {
  const seen = new Set(), gone = new Set();
  return {
    look() {
      scene.traverse((o) => {
        for (const thing of [o.geometry, o.isInstancedMesh ? o : null]) {
          if (!thing || seen.has(thing)) continue;
          seen.add(thing);
          thing.addEventListener('dispose', () => gone.add(thing));
        }
      });
    },
    live() {
      const used = new Set();
      scene.traverse((o) => { if (o.geometry) used.add(o.geometry); if (o.isInstancedMesh) used.add(o); });
      for (const thing of seen) assert.equal(gone.has(thing), !used.has(thing), 'disposed exactly when no longer used');
      return used.size;
    },
  };
}

test('many edits do not pile up geometry', () => {
  const view = open(house), w = watch(view.scene), big = bigHouse(10, 60);
  let h = house;
  const step = (next) => { h = next; view.setHouse(h); w.look(); w.live(); };
  w.look();
  step(big); // every kind has been used once, and the pools grow past their first size
  step(house);
  const start = w.live();
  for (let i = 0; i < 40; i++) {
    const room = h.rooms[i % 6], item = h.items[i % h.items.length];
    step(paintRoom(h, room.id, { wall: i % 2 ? 'red' : 'mint', floor: i % 3 ? 'sky' : 'wood' }));
    step(moveItem(h, item.id, room.x + 2, room.z + 2));
    step(rotateItem(h, item.id));
    const added = addRoom(h, 'bathroom');
    step(added.house);
    step(removeRoom(h, added.id));
    view.setTime(i % 2 ? 'day' : 'night');
    view.setMode('walk'); w.look(); w.live();
    view.setMode('build'); w.look(); w.live();
  }
  assert.equal(w.live(), start);
  for (const item of h.items) step(removeItem(h, item.id));
  step(big);
  step(house);
  assert.equal(w.live(), start);
});

test('an edit rebuilds only the rooms it changes', () => {
  const view = open(house);
  const shapes = () => new Set(visibleMeshes(view.scene).map((m) => m.geometry));
  const changed = (next) => { const old = shapes(); view.setHouse(next); return [...shapes()].filter((g) => !old.has(g)).length; };
  const item = house.items[0], room = house.rooms[0];
  assert.equal(changed({ ...house }), 0, 'an equal copy');
  assert.equal(changed(moveItem(house, item.id, room.x + 2.5, room.z + 2.5)), 0, 'moving an item');
  assert.equal(changed(paintRoom(house, room.id, { wall: 'night' })), 1, 'painting');
  view.setHouse(house);
  const shifted = { ...house, rooms: house.rooms.map((r) => ({ ...r, x: r.x + 3 })) };
  assert.equal(changed(shifted), 0, 'moving the whole house');
});

test('10 rooms and 60 items stay under 100 draw calls', (t) => {
  const big = bigHouse(10, 60), view = open(big);
  assert.deepEqual([big.rooms.length, big.items.length, new Set(big.items.map((i) => i.kind)).size], [10, 60, ITEMS.length]);
  for (const [mode, time] of [['build', 'day'], ['walk', 'day'], ['walk', 'night']]) {
    view.setMode(mode);
    view.setTime(time);
    view.setSelection({ roomId: big.rooms[0].id });
    view.prepare();
    const meshes = visibleMeshes(view.scene);
    t.diagnostic(`${mode} ${time}: ${meshes.length} draw calls, ${triangles(meshes)} triangles`);
    assert.ok(meshes.length <= 10 + ITEMS.length + 5, `${meshes.length} draw calls`);
    assert.ok(triangles(meshes) < 50000, `${triangles(meshes)} triangles`);
  }
});

test('items are drawn where the model says', () => {
  const view = open(house);
  const places = [];
  for (const m of visibleMeshes(view.scene)) {
    if (!m.name.startsWith('item ')) continue;
    for (let i = 0; i < m.count; i++) {
      const e = m.instanceMatrix.array.slice(i * 16, i * 16 + 16);
      places.push(`${m.name.slice(5)} ${e[12].toFixed(2)},${e[14].toFixed(2)}`);
    }
  }
  const expected = house.items.map((it) => {
    const r = itemRect(house, it);
    return `${it.kind} ${((r.x0 + r.x1) / 2).toFixed(2)},${((r.z0 + r.z1) / 2).toFixed(2)}`;
  });
  assert.deepEqual(places.sort(), expected.sort());
});

const markers = (view) => {
  view.prepare();
  const m = visibleMeshes(view.scene).find((o) => o.name === 'marker');
  return m ? { count: m.count, colour: [...m.instanceColor.array.slice((m.count - 1) * 3, m.count * 3)].join() } : null;
};

test('selection and preview are marked, and a bad spot differs by shape as well as colour', () => {
  const view = open(house), roomId = house.rooms[0].id, itemId = house.items[0].id;
  assert.equal(markers(view), null);
  for (const target of [{ roomId }, { itemId }]) {
    view.setSelection(target);
    const selected = markers(view);
    view.preview({ ...target, x: 1, z: 2, ok: true });
    const good = markers(view);
    view.preview({ ...target, x: 1, z: 2, ok: false });
    const bad = markers(view);
    assert.ok(bad.count > good.count);
    assert.equal(new Set([selected.colour, good.colour, bad.colour]).size, 3);
    view.preview(null);
    assert.deepEqual(markers(view), selected);
    view.setMode('walk');
    assert.equal(markers(view), null);
    view.setMode('build');
  }
  view.setSelection(null);
  assert.equal(markers(view), null);
  view.setSelection({ itemId: 'gone' });
  view.preview({ roomId: 'gone', x: 0, z: 0, ok: true });
  assert.equal(markers(view), null);
});

test('a dragged room shows up on the screen exactly at the previewed spot', () => {
  const view = open(house), room = house.rooms[1];
  const mesh = visibleMeshes(view.scene).find((m) => m.name === `room ${room.id}`);
  view.preview({ roomId: room.id, x: 4.5, z: -3, ok: true });
  const p = mesh.position.clone().project(view.prepare()), s = view.toScreen(4.5, -3);
  close((p.x * 0.5 + 0.5) * 375, s.x, 1e-3, 'x');
  close((0.5 - p.y * 0.5) * 667, s.y, 1e-3, 'y');
  view.preview(null);
  assert.deepEqual([mesh.position.x, mesh.position.y, mesh.position.z], [room.x, 0, room.z]);
});

test('the walker looks the right way from eye height', () => {
  const view = open(house, [390, 844]);
  view.setMode('walk');
  const look = (walker) => { view.setWalker(walker); return view.prepare().getWorldDirection(new Vector3()); };
  let way = look({ x: 1, z: 2, yaw: 0, pitch: 0 });
  close(way.z, -1, 1e-9, 'yaw 0 faces -z');
  assert.deepEqual(view.prepare().position.toArray(), [1, 1.5, 2]);
  way = look({ x: 1, z: 2, yaw: Math.PI / 2 });
  close(way.x, -1, 1e-9, 'positive yaw turns left');
  assert.ok(look({ x: 1, z: 2, yaw: 0, pitch: 0.5 }).y > 0.4, 'positive pitch looks up');
});

test('bad input is an error with a code and leaves the view as it was', () => {
  const view = open(house), before = view.toScreen(1, 1);
  const bad = { code: 'BAD_INPUT' };
  for (const v of [NaN, Infinity, '1', undefined, null]) {
    assert.throws(() => view.panBy(v, 0), bad);
    assert.throws(() => view.panBy(0, v), bad);
    assert.throws(() => view.zoomBy(v, 0, 0), bad);
    assert.throws(() => view.zoomBy(1, v, 0), bad);
    assert.throws(() => view.zoomBy(1, 0, v), bad);
    assert.throws(() => view.pick(v, 0), bad);
    assert.throws(() => view.pick(0, v), bad);
    assert.throws(() => view.toScreen(v, 0), bad);
    assert.throws(() => view.setWalker({ x: v, z: 0, yaw: 0 }), bad);
    assert.throws(() => view.setWalker({ x: 0, z: 0, yaw: v }), bad);
    assert.throws(() => view.preview({ roomId: 'r', x: v, z: 0, ok: true }), bad);
  }
  for (const v of [0, -1]) assert.throws(() => view.zoomBy(v, 0, 0), bad);
  for (const v of [null, undefined, 0, '', {}, { rooms: [] }]) assert.throws(() => view.setHouse(v), bad);
  for (const v of ['', 'fly', null, undefined, 0]) assert.throws(() => view.setMode(v), bad);
  for (const v of ['', 0, false, 'room']) { assert.throws(() => view.setSelection(v), bad); assert.throws(() => view.preview(v), bad); }
  for (const v of [{ x: 0, z: 0, ok: true }, { roomId: 'a', itemId: 'b', x: 0, z: 0, ok: true }, { roomId: 'a', x: 0, z: 0 }]) assert.throws(() => view.preview(v), bad);
  for (const v of ['', 'gone', null, undefined, 0, NaN, {}, Symbol('r'), house.rooms[0]]) assert.throws(() => view.frameRoom(v), { name: 'ViewError', ...bad });
  assert.deepEqual(view.toScreen(1, 1), before);
  // Nor does it count as a camera move: a new screen size still frames the whole house.
  view.setSize(667, 375);
  assert.deepEqual(view.toScreen(1, 1), open(house, [667, 375]).toScreen(1, 1));
});

test('a resized room gets a new shape', () => {
  const one = addRoom(emptyHouse(), 'bedroom').house, r = one.rooms[0];
  const view = open(one);
  view.setHouse(resizeRoom(one, r.id, { x: r.x, z: r.z, w: 7, d: 6 }));
  const mesh = visibleMeshes(view.scene).find((m) => m.name === `room ${r.id}`);
  assert.deepEqual([mesh.geometry.boundingBox.max.x, mesh.geometry.boundingBox.max.z], [7, 6]);
});

test('a small thing between big ones can be picked, and the chosen thing comes first', () => {
  const s = createHouseScene();
  s.setSize(375, 595);
  // A lamp with a bed behind it and a toilet that hides its foot.
  const house = {
    version: 2, id: 'h', name: 'H', nextId: 10,
    rooms: [{ id: 'r1', type: 'living', x: 0, z: 0, w: 7, d: 6, wall: 'mint', floor: 'wood', wallPattern: 'plain', floorPattern: 'plain' }],
    items: [
      { id: 'i2', kind: 'bed', roomId: 'r1', x: 1, z: 1.5, rot: 0 },
      { id: 'i3', kind: 'lamp', roomId: 'r1', x: 0.5, z: 3, rot: 0 },
      { id: 'i4', kind: 'toilet', roomId: 'r1', x: 1, z: 4, rot: 0 },
    ],
  };
  s.setHouse(house);
  const at = (x, z) => { const p = s.toScreen(x, z); return s.pick(p.x, p.y).itemId; };
  assert.equal(at(0.5, 3), 'i3');
  assert.equal(at(1.3, 4), 'i4');
  assert.equal(at(1.2, 1.5), 'i2');
  s.setSelection({ itemId: 'i4' });
  assert.equal(at(0.5, 3.1), 'i4');
});
