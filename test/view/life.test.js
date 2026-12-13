// Evening light, pets, rugs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Quaternion, Vector3 } from '../../vendor/three/three.module.js';
import { ITEMS } from '../../src/model/catalog.js';
import { addItem, addRoom, itemRect, paintRoom } from '../../src/model/house.js';
import { doors, WALL_T } from '../../src/model/layout.js';
import { DUSK } from '../../src/view/night.js';
import { createHouseScene } from '../../src/view/scene.js';
import { bigHouse, emptyHouse, triangles, visibleMeshes } from './helpers.js';

const bare = bigHouse(6, 0);
const put = (house, kind, room = house.rooms[0], x, z) => {
  const added = addItem(house, kind, room.id, x, z);
  assert.ok(added.id, `${kind} fits`);
  return { house: added.house, id: added.id };
};
function open(house, mode = 'walk', time = 'day') {
  const view = createHouseScene();
  view.setSize(375, 667);
  view.setHouse(house);
  view.setMode(mode);
  view.setTime(time);
  view.prepare();
  return view;
}
const named = (view, name) => visibleMeshes(view.scene).find((m) => m.name === name);

// Brightness of the floor at each corner point of a room, as "x,z" in world cells -> summed colour.
function floorLight(view, room) {
  const { position, normal, color } = named(view, `room ${room.id}`).geometry.attributes, out = new Map();
  for (let i = 0; i < position.count; i++) {
    if (normal.getY(i) < 0.5 || position.getY(i) !== 0) continue;
    const key = `${room.x + position.getX(i)},${room.z + position.getZ(i)}`;
    out.set(key, Math.max(out.get(key) ?? 0, color.getX(i) * DUSK.r + color.getY(i) * DUSK.g + color.getZ(i) * DUSK.b));
  }
  return out;
}

test('at night every glowing kind lights the floor and walls near it, and no room gets darker than dusk', () => {
  const dark = floorLight(open(bare, 'walk', 'night'), bare.rooms[0]);
  for (const { kind } of ITEMS.filter((i) => i.glow)) {
    const { house } = put(bare, kind), room = house.rooms[0], item = house.items[0];
    const view = open(house, 'walk', 'night'), lit = floorLight(view, room);
    let near = 0;
    for (const [key, value] of lit) {
      assert.ok(value >= dark.get(key) - 1e-6);
      const [x, z] = key.split(',').map(Number);
      if (Math.hypot(x - room.x - item.x, z - room.z - item.z) < 1.5) near = Math.max(near, value / dark.get(key));
    }
    assert.ok(near > 1.3, `${kind}: ${near}`);
    assert.ok(named(view, `item ${kind}`).instanceColor.array[0] > 2, `${kind} shines itself`);
  }
});

const luma = (r, g, b) => r * 0.2126 + g * 0.7152 + b * 0.0722;

test('a room without a lamp is a little over half as bright as by day: enough to see by, and a lamp stands out', () => {
  const sky = (time) => {
    const { color, groundColor } = open(bare, 'walk', time).scene.children.find((o) => o.isHemisphereLight);
    return [color, groundColor].map((c) => luma(c.r, c.g, c.b));
  };
  const day = sky('day');
  sky('night').forEach((light, i) => {
    const share = (light / day[i]) ** (1 / 2.2); // as it looks on a screen
    assert.ok(share > 0.52 && share < 0.58, `${share} of the day`);
  });
  // The brightest spot around a lamp, next to the same floor without one.
  for (const room of bare.rooms) {
    const dark = floorLight(open(bare, 'walk', 'night'), room), lit = floorLight(open(put(bare, 'lamp', room).house, 'walk', 'night'), room);
    const gain = Math.max(...[...lit].map(([key, v]) => v / dark.get(key))) ** (1 / 2.2);
    assert.ok(gain > 1.4, `${gain} times as bright`);
  }
});

test('lamps cost nothing to draw: no extra lights, meshes or triangles', () => {
  const one = put(bare, 'lamp').house;
  let many = one;
  for (const room of many.rooms) for (let i = 0; i < 6; i++) many = addItem(many, 'lamp', room.id).house;
  assert.ok(many.items.length > 30);
  const count = (house) => {
    const view = open(house, 'walk', 'night'), meshes = visibleMeshes(view.scene);
    return { lights: view.scene.children.filter((o) => o.isLight).length, meshes: meshes.length, rooms: triangles(meshes.filter((m) => m.name.startsWith('room '))) };
  };
  assert.deepEqual(count(many), count(one));
  assert.equal(count(many).lights, open(bare).scene.children.filter((o) => o.isLight).length);
});

test('light passes a doorway without a step, and does not pass walls', () => {
  let spilled = 0;
  const snow = bare.rooms.reduce((h, r) => paintRoom(h, r.id, { floor: 'snow' }), bare), dusk = open(snow, 'walk', 'night');
  for (const door of doors(snow)) {
    const a = snow.rooms.find((r) => r.id === door.a), b = snow.rooms.find((r) => r.id === door.b);
    for (const from of [a, b]) {
      const { house } = put(snow, 'lamp', from, Math.min(from.w - 1, Math.max(1, Math.round(door.x - from.x))), Math.min(from.d - 1, Math.max(1, Math.round(door.z - from.z))));
      const view = open(house, 'walk', 'night');
      // How much brighter the lamp makes each point, as seen from either room.
      const gain = [a, b].map((room) => { const plain = floorLight(dusk, room); return new Map([...floorLight(view, room)].map(([key, v]) => [key, v / plain.get(key)])); });
      for (const [key, value] of gain[0]) {
        const [x, z] = key.split(',').map(Number);
        const [along, across] = door.axis === 'x' ? [x - door.x, z - door.z] : [z - door.z, x - door.x];
        if (across !== 0 || Math.abs(along) > door.width / 2) continue;
        assert.ok(value > 1.02, `light reaches the doorway at ${key}`);
        assert.ok(Math.abs(gain[1].get(key) - value) < 1e-3, `step in the doorway at ${key}`);
        spilled++;
      }
    }
  }
  assert.ok(spilled > 10);
  // Next door, light falls only where the doorway lets it.
  let shaded = 0;
  for (const door of doors(snow)) for (const [from, to] of [[door.a, door.b], [door.b, door.a]].map((ids) => ids.map((id) => snow.rooms.find((r) => r.id === id)))) {
    const { house, id } = put(snow, 'lamp', from), item = house.items.find((i) => i.id === id), lamp = [from.x + item.x, from.z + item.z];
    const view = open(house, 'walk', 'night'), lit = floorLight(view, to), plain = floorLight(dusk, to), k = door.axis === 'x' ? 0 : 1;
    for (const [key, value] of lit) {
      const at = key.split(',').map(Number), line = k ? door.x : door.z, middle = k ? door.z : door.x;
      if (at[1 - k] === line) continue;
      const crossing = lamp[k] + ((at[k] - lamp[k]) * (line - lamp[1 - k])) / (at[1 - k] - lamp[1 - k]);
      if (Math.abs(crossing - middle) < 1.01) continue;
      assert.equal(value, plain.get(key), `light through the wall at ${key}`);
      shaded++;
    }
    // The wall with the doorway in it has its back to the lamp.
    const walls = (v) => { const { normal, position, color } = named(v, `room ${to.id}`).geometry.attributes, out = [];
      const way = Math.sign((k ? to.x + to.w / 2 : to.z + to.d / 2) - (k ? door.x : door.z)), inner = (k ? door.x - to.x : door.z - to.z) + way * WALL_T;
      for (let i = 0; i < position.count; i++) if (normal.getComponent(i, k ? 0 : 2) === way && Math.abs(position.getComponent(i, k ? 0 : 2) - inner) < 1e-5) out.push(color.getX(i));
      return out; };
    assert.ok(walls(view).length > 20);
    assert.deepEqual(walls(view), walls(dusk));
  }
  assert.ok(shaded > 100);
  // A room that is not next door stays as it was.
  const { house } = put(bare, 'lamp');
  const joined = new Set(doors(bare).filter((d) => [d.a, d.b].includes(bare.rooms[0].id)).flatMap((d) => [d.a, d.b]));
  const far = bare.rooms.find((r) => !joined.has(r.id));
  assert.ok(far);
  assert.deepEqual(floorLight(open(house, 'walk', 'night'), far), floorLight(open(bare, 'walk', 'night'), far));
});

test('only walk mode changes at night, and morning brings everything back', () => {
  const house = bigHouse(4, 12);
  const colours = (view) => {
    view.prepare();
    const sun = view.scene.children.filter((o) => o.isLight).map((l) => [l.intensity, l.color.getHex()]);
    return JSON.stringify([sun, view.scene.background.getHex(), visibleMeshes(view.scene).map((m) => [m.name, m.material.color.getHex(), [...(m.geometry.attributes.color?.array ?? [])].length, [...(m.instanceColor?.array.slice(0, m.count * 3) ?? [])]])]);
  };
  const view = open(house, 'build');
  const build = colours(view);
  assert.equal(view.setTime('night'), false, 'nothing to draw again');
  assert.equal(colours(view), build);
  view.setTime('day');
  view.setMode('walk');
  const day = colours(view);
  assert.equal(view.setTime('night'), true);
  assert.notEqual(colours(view), day);
  view.setTime('day');
  assert.equal(colours(view), day);
  view.setTime('night');
  view.setMode('build');
  assert.equal(colours(view), build);
  for (const v of ['', 'noon', null, undefined, 0, true]) assert.throws(() => view.setTime(v), { code: 'BAD_INPUT' });
});

function pose(view, kind, i = 0) {
  const m = new Matrix4(), at = new Vector3(), q = new Quaternion(), s = new Vector3();
  named(view, `item ${kind}`).getMatrixAt(i, m);
  m.decompose(at, q, s);
  return { at, facing: new Vector3(0, 0, 1).applyQuaternion(q) };
}

test('pets are drawn where the list says in walk mode, facing the way they go', () => {
  for (const { kind } of ITEMS.filter((i) => i.pet)) {
    const { house, id } = put(bare, kind), room = house.rooms[0], home = [room.x + house.items[0].x, room.z + house.items[0].z];
    const view = open(house);
    const where = () => { const { at } = pose(view, kind); return [at.x, at.z]; };
    assert.deepEqual(where(), home, 'at its spot without a list');
    assert.equal(view.setPets([{ itemId: id, x: 1.25, z: 2.5, yaw: 0, moving: false }]), true);
    assert.deepEqual(where(), [1.25, 2.5]);
    assert.equal(pose(view, kind).at.y, 0);
    assert.ok(pose(view, kind).facing.z < -0.999, 'yaw 0 faces -z');
    view.setPets([{ itemId: id, x: 1.25, z: 2.5, yaw: Math.PI / 2, moving: false }]);
    assert.ok(pose(view, kind).facing.x < -0.999, 'positive yaw turns left');
    const shadow = new Matrix4();
    named(view, 'pet shadows').getMatrixAt(0, shadow);
    assert.deepEqual([shadow.elements[12], shadow.elements[14]], [1.25, 2.5]);
    view.setMode('build');
    const spot = pose(view, kind).at;
    assert.deepEqual([spot.x, spot.z], home, 'build mode ignores the list');
    assert.ok(named(view, 'shadows').count === 1 && !named(view, 'pet shadows'));
    view.setMode('walk');
    assert.deepEqual(where(), [1.25, 2.5]);
    view.setPets(null);
    assert.deepEqual(where(), home);
  }
});

test('in walk mode each pet is drawn once, with one shadow, and not at its home as well', () => {
  for (const { kind } of ITEMS.filter((i) => i.pet)) {
    const { house, id } = put(bare, kind);
    for (const list of [null, [{ itemId: id, x: 3, z: 3, yaw: 1, moving: true }]]) {
      const view = open(house);
      view.setPets(list);
      view.prepare();
      assert.equal(named(view, `item ${kind}`).count, 1, kind);
      assert.equal(named(view, 'pet shadows').count, 1, kind);
      assert.equal(named(view, 'shadows')?.count ?? 0, 0, `${kind}: nothing is left at its home`);
    }
  }
});

test('a walking pet hops a little, a resting one costs no drawing', () => {
  const { house, id } = put(bare, 'dog'), view = open(house);
  let top = 0;
  for (let i = 0; i < 30; i++) {
    assert.equal(view.setPets([{ itemId: id, x: i * 0.03, z: 0, yaw: 0, moving: true }]), true);
    const { y } = pose(view, 'dog').at;
    assert.ok(y >= 0 && y < 0.08);
    top = Math.max(top, y);
  }
  assert.ok(top > 0.02);
  const rest = [{ itemId: id, x: 0.87, z: 0, yaw: 0, moving: false }];
  assert.equal(view.setPets(rest), true);
  assert.equal(pose(view, 'dog').at.y, 0);
  assert.equal(view.setPets(rest.map((p) => ({ ...p }))), false);
  assert.equal(view.setPets([...rest, { itemId: 'gone', x: 0, z: 0, yaw: 0, moving: false }]) && named(view, 'item dog').count, 1);
});

test('moving pets touch nothing else in the scene', () => {
  const house = bigHouse(6, 45), view = open(house, 'walk', 'night');
  const ids = house.items.filter((i) => ['dog', 'cat'].includes(i.kind)).map((i) => i.id);
  const versions = () => new Map(visibleMeshes(view.scene).map((m) => [m.name, [m.geometry.uuid, m.instanceMatrix?.version]]));
  const before = versions();
  view.setPets(ids.map((itemId, i) => ({ itemId, x: i, z: 1, yaw: 1, moving: true })));
  for (const [name, was] of versions()) if (!/dog|cat|pet/.test(name)) assert.deepEqual(was, before.get(name), name);
});

test('bad pet lists are errors and change nothing', () => {
  const { house, id } = put(bare, 'cat'), view = open(house);
  view.setPets([{ itemId: id, x: 1, z: 1, yaw: 0, moving: false }]);
  const good = { itemId: id, x: 2, z: 2, yaw: 0, moving: false };
  for (const v of ['', 0, false, {}, 'cat', [null], [undefined], [3], [{}], ...['x', 'z', 'yaw'].flatMap((k) => [NaN, '1', null, undefined].map((b) => [{ ...good, [k]: b }])), [{ ...good, itemId: 7 }], [{ ...good, moving: 1 }]]) {
    assert.throws(() => view.setPets(v), { code: 'BAD_INPUT' });
  }
  assert.equal(pose(view, 'cat').at.x, 1);
});

const flats = ITEMS.filter((i) => i.flat);

test('rugs lie clear of the floor, under the shadows, and have no shadow themselves', () => {
  assert.ok(flats.length > 0);
  for (const { kind, h } of flats) for (const mode of ['build', 'walk']) {
    const rug = put(bare, kind, bare.rooms[0], 3, 3).house;
    assert.equal(named(open(rug, mode), 'shadows'), undefined);
    const both = addItem(rug, 'lamp', bare.rooms[0].id, 3, 3).house;
    assert.equal(both.items.length, 2);
    const view = open(both, mode), shadow = new Matrix4();
    named(view, 'shadows').getMatrixAt(0, shadow);
    const top = named(view, `item ${kind}`).geometry.boundingBox.max.y;
    assert.ok(top >= 0.02 && top <= h + 1e-6, 'well above the floor');
    assert.ok(shadow.elements[13] - h > 0.005, 'the shadow shows on the rug');
  }
});

test('a chosen or dragged rug stays under the furniture on it', () => {
  const depth = new Vector3(0, Math.sin((62 * Math.PI) / 180), Math.cos((62 * Math.PI) / 180));
  for (const { kind } of flats) {
    const rug = put(bare, kind, bare.rooms[0], 3, 3), house = addItem(rug.house, 'lamp', bare.rooms[0].id, 3, 3).house;
    const view = open(house, 'build'), room = house.rooms[0];
    const height = (k) => { const { at } = pose(view, k); return at.sub(new Vector3(room.x + 3, 0, room.z + 3)).dot(depth); };
    view.setSelection({ itemId: rug.id });
    assert.equal(height(kind), 0);
    assert.equal(height('lamp'), 0);
    view.preview({ itemId: rug.id, x: room.x + 3, z: room.z + 3, ok: true });
    assert.equal(height(kind), 0);
  }
});

test('a tap takes the thing that stands on a rug, the rug beside it, and the chosen one first', () => {
  for (const { kind } of flats) for (const { kind: other } of ITEMS.filter((i) => !i.flat && i.w <= 1.5 && i.d <= 1.5)) {
    const rug = put(bare, kind, bare.rooms[0], 3, 3), top = put(rug.house, other, bare.rooms[0], 3, 3);
    const { house } = top, view = open(house, 'build');
    const r = itemRect(house, house.items.find((i) => i.id === top.id)), flat = itemRect(house, house.items.find((i) => i.id === rug.id));
    const at = (x, z) => { const p = view.toScreen(x, z); return view.pick(p.x, p.y).itemId; };
    const middle = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
    assert.equal(at(...middle), top.id, `${other} on ${kind}`);
    assert.equal(at(r.x0 + 0.01, r.z1 - 0.01), top.id);
    if (flat.z1 - r.z1 > 0.4) assert.equal(at(flat.x1 - 0.05, flat.z1 - 0.05), rug.id);
    view.setSelection({ itemId: rug.id });
    assert.equal(at(...middle), rug.id, 'the chosen rug');
  }
});

test('patterns add no meshes', () => {
  let house = bare;
  const before = visibleMeshes(open(house).scene).length;
  for (const r of house.rooms) house = paintRoom(house, r.id, { wallPattern: 'stars', floorPattern: 'dots' });
  assert.equal(visibleMeshes(open(house).scene).length, before);
});

test('a finger just beside a thing on a rug means that thing, and further away the rug', () => {
  for (const kind of ['armchair', 'lamp', 'cat']) {
    const rug = put(bare, 'dance', bare.rooms[0], 3, 3), top = put(rug.house, kind, bare.rooms[0], 3, 3);
    const view = open(top.house, 'build');
    const r = itemRect(top.house, top.house.items.find((i) => i.id === top.id));
    const slack = Math.min(14 / view.buildScale(), 0.45);
    const at = (x, z) => { const p = view.toScreen(x, z); return view.pick(p.x, p.y).itemId; };
    const [x, z] = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
    for (const [part, id] of [[0.4, top.id], [0.6, rug.id]]) {
      assert.equal(at(r.x1 + slack * part, z), id, `${kind}, right`);
      assert.equal(at(r.x0 - slack * part, z), id, `${kind}, left`);
      assert.equal(at(x, r.z1 + slack * part), id, `${kind}, in front`);
    }
  }
});

test('where a tall thing hides part of another one, a tap takes the one in front', () => {
  for (const order of [['shower', 'table'], ['table', 'shower']]) {
    let house = bare;
    const ids = {};
    for (const kind of order) ({ house, id: ids[kind] } = put(house, kind, bare.rooms[0], 3, kind === 'shower' ? 4 : 2));
    const view = open(house, 'build');
    const [front, behind] = ['shower', 'table'].map((kind) => itemRect(house, house.items.find((i) => i.id === ids[kind])));
    assert.ok(behind.z1 <= front.z0);
    const p = view.toScreen((front.x0 + front.x1) / 2, behind.z1 - 0.1);
    assert.equal(view.pick(p.x, p.y).itemId, ids.shower, `${order[0]} first`);
  }
});
