import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from '../../vendor/three/three.module.js';
import { ITEMS } from '../../src/model/catalog.js';
import { SIN } from '../../src/view/camera.js';
import { buildItem } from '../../src/view/items.js';

for (const { kind, w, d, h } of ITEMS) {
  test(`${kind} fits its catalogue size and fills most of it`, () => {
    const { min, max } = new Box3().setFromObject(buildItem(kind), true);
    const e = 1e-6;
    assert.ok(min.x >= -w / 2 - e && max.x <= w / 2 + e, `x ${min.x}..${max.x} in ${w}`);
    assert.ok(min.z >= -d / 2 - e && max.z <= d / 2 + e, `z ${min.z}..${max.z} in ${d}`);
    assert.ok(Math.abs(min.y) < e && max.y <= h + e, `y ${min.y}..${max.y} in ${h}`);
    assert.ok(max.x - min.x > w * 0.85 && max.z - min.z > d * 0.85 && max.y > h * 0.9, 'not much smaller than its collision box');
  });

  test(`${kind} has clean geometry`, () => {
    const { attributes, index } = buildItem(kind).children[0].geometry;
    for (const name of ['position', 'normal', 'color']) {
      assert.equal(attributes[name].count, attributes.position.count);
      assert.ok(attributes[name].array.every(Number.isFinite), name);
    }
    assert.ok(attributes.color.array.every((v) => v >= 0 && v <= 1));
    assert.ok(index.array.every((i) => i < attributes.position.count));
    assert.ok(index.count / 3 < 1500, `${index.count / 3} triangles`);
  });
}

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
  for (const kind of ['castle', '', null, undefined, 'toString']) assert.throws(() => buildItem(kind), { code: 'unknown-kind' });
});
