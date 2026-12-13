import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from '../../vendor/three/three.module.js';
import { ITEMS } from '../../src/model/catalog.js';
import { COS, SIN } from '../../src/view/camera.js';
import * as cook from '../../src/view/furniture/cook.js';
import * as fun from '../../src/view/furniture/fun.js';
import * as live from '../../src/view/furniture/live.js';
import { withShapes } from '../../src/view/furniture/shapes.js';
import * as sleep from '../../src/view/furniture/sleep.js';
import * as wash from '../../src/view/furniture/wash.js';
import { buildItem, itemGeometry, itemGlow } from '../../src/view/items.js';
import { createMesher } from '../../src/view/mesh.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((v) => v / Math.hypot(...a));

// Each triangle with its corners, the colour of its first corner and the direction its winding faces.
function triangles(kind, { attributes: { position, normal, color }, index } = itemGeometry(kind)) {
  const read = (attribute, i) => [attribute.getX(i), attribute.getY(i), attribute.getZ(i)];
  const list = [];
  for (let i = 0; i < index.count; i += 3) {
    const ids = [0, 1, 2].map((k) => index.getX(i + k)), [a, b, c] = ids.map((id) => read(position, id));
    const ab = sub(b, a), ac = sub(c, a), facing = cross(ab, ac);
    list.push({ a, ab, ac, facing, normals: ids.map((id) => read(normal, id)), paint: read(color, ids[0]) });
  }
  return list;
}

// What a line of sight goes through, nearest first. Triangles seen edge-on are left out.
function hits(list, from, look) {
  const found = [];
  for (const { a, ab, ac, facing, paint } of list) {
    const p = cross(look, ac), det = dot(ab, p);
    if (Math.abs(det) < 1e-9) continue;
    const s = sub(from, a), u = dot(s, p) / det, q = cross(s, ab), v = dot(look, q) / det, far = dot(ac, q) / det;
    if (u >= 0 && v >= 0 && u + v <= 1 && far > 0) found.push({ far, front: dot(facing, look) < 0, paint, facing: unit(facing) });
  }
  return found.sort((m, n) => m.far - n.far);
}

// Lines of sight from where players look: down at the house from all four sides, and at eye height.
function sights({ w, d, h }) {
  const list = [];
  const even = (i, step) => ((i * step) % 1) - 0.5; // spreads points evenly without any luck involved
  for (let i = 0; i < 480; i++) {
    const aim = [even(i, 0.7548777) * w, (even(i, 0.5698403) + 0.5) * h, even(i, 0.3247179) * d];
    const turn = i % 2 ? ((i >> 1) % 4) * (Math.PI / 2) : i * 2.399963;
    const from = i % 2
      ? [aim[0] + Math.sin(turn) * COS * 9, aim[1] + SIN * 9, aim[2] + Math.cos(turn) * COS * 9]
      : [Math.sin(turn) * (w / 2 + d / 2 + 0.8), 1.5, Math.cos(turn) * (w / 2 + d / 2 + 0.8)];
    list.push([from, unit(sub(aim, from))]);
  }
  return list;
}

const MODELS = Object.assign({}, ...[sleep, live, cook, wash, fun].map((file) => file.MODELS));
const lighter = [], same = [];

for (const item of ITEMS) {
  const { kind, w, d, h } = item;

  test(`${kind} fits its catalogue size and fills most of it`, () => {
    const { min, max } = new Box3().setFromObject(buildItem(kind), true);
    const e = 1e-6;
    assert.ok(min.x >= -w / 2 - e && max.x <= w / 2 + e, `x ${min.x}..${max.x} in ${w}`);
    assert.ok(min.z >= -d / 2 - e && max.z <= d / 2 + e, `z ${min.z}..${max.z} in ${d}`);
    assert.ok(Math.abs(min.y) < e && max.y <= h + e, `y ${min.y}..${max.y} in ${h}`);
    assert.ok(max.x - min.x > w * 0.85 && max.z - min.z > d * 0.85 && max.y > h * 0.9, 'not much smaller than its collision box');
  });

  test(`${kind} has clean geometry within the triangle budget`, () => {
    const { attributes, index } = buildItem(kind).children[0].geometry;
    for (const name of ['position', 'normal', 'color']) {
      assert.equal(attributes[name].count, attributes.position.count);
      assert.ok(attributes[name].array.every(Number.isFinite), name);
    }
    assert.ok(attributes.color.array.every((v) => v >= 0 && v <= 1));
    assert.ok(index.array.every((i) => i < attributes.position.count));
    assert.ok(index.count / 3 <= 850, `${index.count / 3} triangles`);
  });

  test(`${kind} has every face turned outwards`, () => {
    const list = triangles(kind);
    for (const { facing, normals } of list) {
      if (Math.hypot(...facing) < 1e-9) continue;
      for (const n of normals) {
        assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-3, `a normal of length ${Math.hypot(...n)}`);
        assert.ok(dot(unit(facing), n) > 0, 'winding and normal disagree');
      }
    }
    // A face seen from behind is not drawn, which would leave a hole in the model.
    let seen = 0;
    for (const [from, look] of sights(item)) {
      const [first] = hits(list, from, look);
      if (!first) continue;
      seen++;
      if (first.front) continue;
      // Pictures stuck onto a surface have no back of their own: the surface has to be right behind them.
      const at = from.map((v, i) => v + look[i] * first.far), [behind] = hits(list, at, first.facing.map((v) => -v)).filter((hit) => hit.far > 1e-6);
      assert.ok(behind?.front && behind.far < 0.03, `a hole near ${at.map((v) => v.toFixed(3))}`);
    }
    assert.ok(seen > 100, `${seen} lines of sight met the model`);
  });

  test(`${kind} looks the same as with the faces that were left out`, () => {
    const m = withShapes(createMesher());
    MODELS[kind](m, w, d, h);
    const whole = triangles(kind, createMesher().build(m.lists)), list = triangles(kind);
    assert.ok(list.length <= whole.length);
    (list.length < whole.length ? lighter : same).push(kind);
    for (const [from, look] of sights(item)) {
      const [a, b] = [whole, list].map((all) => hits(all, from, look).find((hit) => hit.front));
      assert.equal(!a, !b);
      if (a) assert.ok(Math.abs(a.far - b.far) < 1e-4 && a.paint.every((v, i) => Math.abs(v - b.paint[i]) < 1e-4));
    }
  });

  test(`${kind} has no faces that flicker against each other`, () => {
    const list = triangles(kind);
    for (const [from, look] of sights(item)) {
      const front = hits(list, from, look).filter((hit) => hit.front);
      const [first] = front;
      for (const hit of front.slice(1)) {
        const gap = (hit.far - first.far) * Math.abs(dot(first.facing, look));
        const same = hit.paint.every((v, i) => Math.abs(v - first.paint[i]) < 1e-6);
        const parallel = dot(first.facing, hit.facing) > 0.9999;
        assert.ok(same || !parallel || gap > 0.002, `${gap} apart near ${from.map((v, i) => (v + look[i] * first.far).toFixed(3))}`);
      }
    }
  });

  test(`${kind} ${item.glow ? 'says where its light is' : 'has no light'}`, () => {
    const glow = itemGlow(kind);
    if (!item.glow) return assert.equal(glow, null);
    assert.deepEqual(Object.keys(glow).sort(), ['color', 'x', 'y', 'z']);
    assert.ok(Math.abs(glow.x) <= w / 2 && Math.abs(glow.z) <= d / 2 && glow.y > 0 && glow.y <= h, 'inside the model');
    assert.match(glow.color, /^#[0-9a-f]{6}$/);
    assert.ok(Math.max(...glow.color.match(/[0-9a-f]{2}/g).map((v) => parseInt(v, 16))) > 220, 'bright');
    // Something bright is close to the light.
    const near = triangles(kind).filter(({ a, ab, ac, paint }) => {
      const middle = a.map((v, i) => v + (ab[i] + ac[i]) / 3);
      return Math.max(...paint) > 0.8 && Math.hypot(...sub(middle, [glow.x, glow.y, glow.z])) < 0.45;
    });
    assert.ok(near.length > 0, 'a bright part at the light');
  });
}

test('most furniture has faces to leave out', () => {
  assert.equal(lighter.length + same.length, ITEMS.length);
  assert.ok(lighter.length > ITEMS.length * 0.8, `not ${same.join()}`);
});

test('most furniture is light enough to draw many pieces at once', () => {
  const light = ITEMS.filter(({ kind }) => itemGeometry(kind).index.count / 3 <= 600);
  assert.ok(light.length > ITEMS.length * 0.6, `${light.length} of ${ITEMS.length} within 600 triangles`);
});

test('no two kinds share a shape', () => {
  const shapes = new Map();
  for (const { kind } of ITEMS) {
    const key = itemGeometry(kind).attributes.position.array.join();
    assert.equal(shapes.get(key), undefined, `${kind} looks like ${shapes.get(key)}`);
    shapes.set(key, kind);
  }
  assert.equal(new Set(ITEMS.map(({ kind }) => itemGeometry(kind))).size, ITEMS.length);
});

test('flat furniture can be walked over and shows its colours on top', () => {
  for (const { kind } of ITEMS.filter((item) => item.flat)) {
    assert.ok(itemGeometry(kind).boundingBox.max.y <= 0.04 + 1e-6, kind);
    const up = triangles(kind).filter(({ facing }) => Math.hypot(...facing) > 1e-9 && unit(facing)[1] > 0.99);
    assert.ok(new Set(up.map(({ paint }) => paint.join())).size >= 3, kind);
  }
});

test('furniture is low enough for the layers that stack things in build mode', () => {
  for (const { kind, h } of ITEMS) assert.ok(h / SIN < 2.4, kind);
});

test('copies share geometry and material', () => {
  const [a, b] = [buildItem('bed'), buildItem('bed')];
  assert.notEqual(a, b);
  assert.equal(a.children[0].geometry, b.children[0].geometry);
  assert.equal(a.children[0].material, b.children[0].material);
});

test('an unknown kind is an error', () => {
  for (const kind of ['castle', '', null, undefined, 'toString']) {
    assert.throws(() => buildItem(kind), { code: 'unknown-kind' });
    assert.throws(() => itemGlow(kind), { code: 'unknown-kind' });
  }
});
