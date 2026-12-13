// Furniture models. Every size is a share of the catalogue's w, d, h, so a model keeps
// matching its collision box when the catalogue changes. Backs are at -z, fronts at +z.
import { Group, Mesh, MeshLambertMaterial } from '../../vendor/three/three.module.js';
import { itemKind } from '../model/catalog.js';
import { ViewError } from './errors.js';
import { createMesher } from './mesh.js';

export const paintedMaterial = new MeshLambertMaterial({ vertexColors: true });

const MODELS = {
  bed(m, w, d, h) {
    const back = -d / 2, board = 0.14;
    m.block(0, h / 2, back + board / 2, w, h, board, '#8a5cd6', 0.06);
    m.block(0, h * 0.28, d / 2 - 0.06, w, h * 0.56, 0.12, '#8a5cd6', 0.05);
    m.block(0, h * 0.21, 0, w * 0.94, h * 0.22, d - 0.2, '#6f45bd', 0.03);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      m.block(x * (w / 2 - 0.1), h * 0.06, z * (d / 2 - 0.1), 0.14, h * 0.12, 0.14, '#54339a', 0.01);
    }
    m.block(0, h * 0.42, 0, w * 0.9, h * 0.24, d - 0.28, '#ffffff', 0.06);
    const pillowD = d * 0.2, pillowZ = back + board + 0.08 + pillowD / 2, count = w > 1.5 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      m.block(((i + 0.5) / count - 0.5) * w * 0.84, h * 0.6, pillowZ, (w * 0.76) / count, h * 0.18, pillowD, '#ffe06b', 0.06);
    }
    const from = pillowZ + pillowD / 2 + 0.06, to = d / 2 - 0.13;
    m.block(0, h * 0.44, (from + to) / 2, w * 0.96, h * 0.32, to - from, '#2fb7c9', 0.06);
    m.block(0, h * 0.58, from + 0.14, w * 0.965, h * 0.1, 0.28, '#b9f0f2', 0.03);
  },

  sofa(m, w, d, h) {
    const arm = Math.min(0.26, w * 0.16), back = d * 0.28, inside = w - arm * 2;
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      m.round(x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12), 0.05, 0.07, h * 0.14, '#7a4a2a', 1, 8);
    }
    m.block(0, h * 0.28, 0, w - 0.04, h * 0.3, d - 0.02, '#e8543f', 0.05);
    m.block(0, h * 0.56, -d / 2 + back / 2, w - 0.04, h * 0.88, back, '#f2674f', 0.1);
    for (const x of [-1, 1]) m.block(x * (w / 2 - arm / 2), h * 0.42, 0, arm, h * 0.56, d, '#f2674f', 0.09);
    for (const x of [-1, 1]) {
      m.block((x * inside) / 4, h * 0.49, back / 2, inside / 2 - 0.02, h * 0.16, d - back - 0.04, '#ff8f75', 0.06);
    }
    const pad = Math.min(0.34, h * 0.38, inside * 0.3);
    m.block(-inside / 2 + pad / 2 + 0.03, h * 0.57 + pad / 2, -d / 2 + back + 0.07, pad, pad, 0.14, '#ffd54a', 0.05);
    m.block(inside / 2 - pad / 2 - 0.03, h * 0.57 + pad / 2, -d / 2 + back + 0.07, pad, pad, 0.14, '#4ec3e0', 0.05);
  },

  table(m, w, d, h) {
    const leg = Math.min(0.16, w * 0.14), top = h * 0.14;
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      m.block(x * (w / 2 - leg), (h - top) / 2, z * (d / 2 - leg), leg, h - top, leg, '#d98a3d', 0.03);
    }
    m.block(0, h - top * 1.5, 0, w - leg * 2, top, d - leg * 2, '#d98a3d', 0.02);
    m.block(0, h - 0.02 - top / 2, 0, w, top, d, '#f4b15e', 0.05);
    m.block(0, h - 0.028, 0, w * 0.34, 0.04, d * 0.9, '#57c785', 0.01);
    m.block(0, h - 0.015, 0, w * 0.2, 0.03, d * 0.8, '#e6fbe9', 0.005);
  },

  lamp(m, w, d, h) {
    const r = Math.min(w, d) / 2;
    m.round(0, 0, 0, r * 0.72, r * 0.6, h * 0.05, '#3d7be0');
    m.round(0, h * 0.05, 0, r * 0.14, r * 0.14, h * 0.66, '#3d7be0', 1, 8);
    m.ball(0, h * 0.36, 0, r * 0.3, '#ff7bb0');
    m.round(0, h * 0.66, 0, r, r * 0.62, h * 0.29, '#ffe98a');
    m.round(0, h * 0.655, 0, r * 0.99, r * 0.99, h * 0.03, '#ffb938');
    m.ball(0, h * 0.96, 0, h * 0.04, '#ff7bb0');
  },

  toilet(m, w, d, h) {
    const tankD = d * 0.26, seat = h * 0.5, front = d - tankD, r = Math.min(w * 0.46, front * 0.5);
    const z = d / 2 - front / 2, squash = front / 2 / r;
    m.round(0, 0, z - front * 0.04, r * 0.62, r * 0.5, seat * 0.5, '#e9f1f7', squash * 0.9);
    m.round(0, seat * 0.42, z, r * 0.52, r * 0.95, seat * 0.46, '#ffffff', squash);
    m.round(0, seat * 0.88, z, r, r, seat * 0.12, '#4ec3e0', squash);
    m.round(0, seat, z, r * 0.66, r * 0.66, h * 0.012, '#2c7fb0', squash);
    m.block(0, seat * 0.5, -d / 2 + tankD / 2 + 0.02, w * 0.5, seat, tankD, '#e9f1f7', 0.03);
    m.block(0, h * 0.68, -d / 2 + tankD / 2, w * 0.94, h * 0.5, tankD, '#ffffff', 0.05);
    m.block(0, h * 0.945, -d / 2 + tankD / 2, w, h * 0.07, tankD, '#d5e6f2', 0.02);
    m.round(0, h * 0.975, -d / 2 + tankD / 2, w * 0.1, w * 0.1, h * 0.025, '#ff7bb0', 1, 10);
  },

  arcade(m, w, d, h) {
    const back = -d / 2, front = d / 2, panel = w * 0.07, inner = w / 2 - panel;
    const side = '#5b3fd1', dark = '#241b4b';
    // Two chunky side panels with a stepped outline hold the body between them.
    const outline = [[back, 0], [front * 0.8, 0], [front * 0.8, h * 0.4], [front, h * 0.46], [front, h * 0.54], [front * 0.3, h * 0.6], [front * 0.05, h * 0.82], [front * 0.75, h * 0.85], [front * 0.75, h], [back, h]];
    for (const [a, b] of [[-w / 2, -inner], [inner, w / 2]]) m.profile(outline, a, b, side, outline.map(() => '#ffcf3f'));
    const n = 0.025;
    m.profile(
      [[back + n, 0], [front * 0.8 - n * 2, 0], [front * 0.8 - n * 2, h * 0.42], [front - n, h * 0.47], [front - n, h * 0.515], [front * 0.3 - n, h * 0.58], [front * 0.05 - n, h * 0.83], [front * 0.75 - n, h * 0.865], [front * 0.75 - n, h - n], [back + n, h - n]],
      -inner, inner, dark, [dark, '#e8437f', '#3a2c78', '#3a2c78', '#2fc4c9', dark, dark, '#ffe77a', side, side],
    );
    // The screen leans back with the body; the picture is a few bright blocks.
    const lean = (t, off) => [front * 0.3 - n + (front * 0.05 - front * 0.3) * t + off, h * (0.58 + 0.25 * t) + off * 0.2];
    const tile = (x0, x1, t0, t1, off, hex) => {
      const [za, ya] = lean(t0, off), [zb, yb] = lean(t1, off);
      m.profile([[za - off, ya], [za, ya], [zb, yb], [zb - off, yb]], x0, x1, hex, []);
    };
    tile(-inner * 0.88, inner * 0.88, 0.14, 0.9, 0.012, '#69e0ff');
    tile(-inner * 0.88, inner * 0.88, 0.14, 0.32, 0.02, '#58d66f');
    tile(-inner * 0.5, -inner * 0.2, 0.32, 0.52, 0.02, '#ff8a3d');
    tile(inner * 0.25, inner * 0.6, 0.6, 0.74, 0.02, '#ffffff');
    tile(inner * 0.2, inner * 0.36, 0.32, 0.46, 0.02, '#ff5fa2');
    // Controls: one stick and three buttons.
    const deck = h * 0.545, deckZ = front * 0.68;
    m.round(-inner * 0.5, deck - h * 0.01, deckZ, w * 0.02, w * 0.02, h * 0.05, '#f2f2f2', 1, 6);
    m.ball(-inner * 0.5, deck + h * 0.05, deckZ, w * 0.05, '#ff3d4f');
    ['#ffcf3f', '#58d66f', '#ff5fa2'].forEach((hex, i) => m.round(inner * (0.08 + i * 0.32), deck - h * 0.012, deckZ, w * 0.05, w * 0.045, h * 0.02, hex, 1, 8));
    // Coin door.
    m.block(0, h * 0.2, front * 0.8 - n * 2 + 0.008, inner * 0.9, h * 0.2, 0.02, dark, 0.005);
    for (const x of [-1, 1]) m.block(x * inner * 0.2, h * 0.22, front * 0.8 - n * 2 + 0.02, inner * 0.12, h * 0.08, 0.02, '#ffcf3f', 0.005);
  },
};

const geometries = new Map();

// One geometry per kind, made on first use and kept for the life of the page. Do not dispose it.
export function itemGeometry(kind) {
  if (!geometries.has(kind)) {
    const { w, d, h } = itemKind(kind);
    if (!Object.hasOwn(MODELS, kind)) throw new ViewError('NO_MODEL', `No 3D model for "${kind}"`);
    const mesher = createMesher();
    MODELS[kind](mesher, w, d, h);
    geometries.set(kind, mesher.build());
  }
  return geometries.get(kind);
}

// Centred on the footprint, standing on y = 0. Geometry and material are shared between calls.
export function buildItem(kind) {
  const group = new Group();
  group.name = kind;
  group.add(new Mesh(itemGeometry(kind), paintedMaterial));
  return group;
}
