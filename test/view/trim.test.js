import test from 'node:test';
import assert from 'node:assert/strict';
import { EYE } from '../../src/view/camera.js';
import { trim } from '../../src/view/furniture/trim.js';
import { createMesher } from '../../src/view/mesh.js';

// Boxes of [middle, size], as corner point positions of the triangles that are left, per box colour.
const HEX = ['#ff0000', '#00ff00', '#0000ff'];
function left(boxes, bevel = 0) {
  const m = createMesher(), parts = [];
  boxes.forEach(([c, s], i) => { const from = m.lists.index.length; m.block(...c, ...s, HEX[i], bevel); parts.push([from, m.lists.index.length]); });
  const { position, shade, index } = trim(m.lists, parts, EYE);
  const faces = boxes.map(() => []);
  for (let i = 0; i < index.length; i += 3) {
    const which = [0, 1, 2].findIndex((c) => shade[index[i] * 3 + c] > 0.5);
    faces[which].push([0, 1, 2].map((k) => position.slice(index[i + k] * 3, index[i + k] * 3 + 3)));
  }
  return { faces, corners: position.length / 3 };
}
const counts = (...args) => left(...args).faces.map((list) => list.length);

test('a part inside another is left out, one that sticks out is not', () => {
  assert.deepEqual(counts([[[0, 3, 0], [1, 1, 1]], [[0, 3, 0], [0.5, 0.5, 0.5]]]), [12, 0]);
  assert.deepEqual(counts([[[0, 3, 0], [1, 1, 1]], [[0, 3, 0.4], [0.5, 0.5, 0.5]]]), [12, 10], 'its back is inside');
  assert.deepEqual(counts([[[0, 3, 0], [1, 1, 1]], [[0, 3, 2], [0.5, 0.5, 0.5]]]), [12, 12]);
});

test('where two parts touch, only a face that looks into the other part is left out', () => {
  const { faces: [big, small] } = left([[[0, 3, 0], [1, 1, 1]], [[0, 3.75, 0], [0.5, 0.5, 0.5]]]);
  assert.deepEqual([big.length, small.length], [12, 10]);
  assert.ok(small.every((face) => face.some((p) => p[1] > 3.6)), 'the underside of the upper one');
  // Two fronts in one plane both stay.
  assert.deepEqual(counts([[[0, 3, 0], [1, 1, 1]], [[0, 3, 0.25], [0.5, 0.5, 0.5]]]), [12, 2]);
});

test('undersides are left out up to eye height and kept above it', () => {
  const down = (y) => left([[[0, y + 0.5, 0], [1, 1, 1]]]).faces[0].filter((face) => face.every((p) => Math.abs(p[1] - y) < 1e-9)).length;
  assert.deepEqual([0, 1, EYE, EYE + 0.01, 3].map(down), [0, 0, 0, 2, 2]);
});

test('corners that are the same are stored once', () => {
  const one = left([[[0, 3, 0], [1, 1, 1]]]);
  assert.equal(one.corners, 24);
  assert.equal(left([[[0, 3, 0], [1, 1, 1]], [[0, 3, 0], [1, 1, 1]]]).corners, 48, 'another colour is another corner');
});
