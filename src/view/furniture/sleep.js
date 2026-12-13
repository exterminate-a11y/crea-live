// Bedroom furniture.
// Every size is a share of w, d and h, or small enough to fit any of them. Backs are at -z, fronts at +z.
import { heart, star } from './shapes.js';

export const MODELS = {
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

  bunk(m, w, d, h) {
    const front = d / 2 - 0.13, back = -d / 2, middle = (front + back) / 2, long = front - back;
    for (const x of [-1, 1]) for (const z of [back + 0.07, front - 0.07]) {
      m.post(x * (w / 2 - 0.07), 0, z, 0.07, 0.07, h * 0.95, '#ff9f45', 1, 8);
      m.blob(x * (w / 2 - 0.07), h * 0.955, z, 0.07, h * 0.045, 0.07, '#ffd84d', { detail: [5, 3] });
    }
    for (const [y, cover, fold, pillow] of [[h * 0.2, '#3fa9f5', '#bfe6ff', '#ffe06b'], [h * 0.66, '#ff6fa8', '#ffd3e5', '#8fe3c0']]) {
      m.crate(0, y, middle, w - 0.06, h * 0.08, long - 0.06, '#e07f26', 0.02);
      m.crate(0, y + h * 0.065, middle, w - 0.18, h * 0.08, long - 0.16, '#ffffff', 0.04);
      m.block(0, y + h * 0.125, back + 0.36, w * 0.6, h * 0.06, 0.34, pillow, 0.05);
      m.block(0, y + h * 0.075, middle + 0.27, w - 0.14, h * 0.09, long - 0.82, cover, 0.05);
      m.crate(0, y + h * 0.1, back + 0.72, w - 0.13, h * 0.07, 0.2, fold, 0.03);
    }
    // Rails keep the upper sleeper in; the gap at the front is for the ladder.
    for (const x of [-1, 1]) m.pipe([x * (w / 2 - 0.07), h * 0.86, back + 0.07], [x * (w / 2 - 0.07), h * 0.86, front - 0.07], 0.04, 0.04, '#ffc07a', 6);
    m.crate(0, h * 0.84, back + 0.07, w - 0.2, h * 0.14, 0.07, '#ffc07a', 0.02);
    for (const x of [-0.2, 0.2]) m.rod([x * w, 0, d / 2 - 0.04], [x * w, h * 0.9, d / 2 - 0.04], 0.04, 0.04, '#7a5cff', 6);
    for (let i = 0; i < 5; i++) m.pipe([-0.2 * w, h * (0.12 + i * 0.15), d / 2 - 0.04], [0.2 * w, h * (0.12 + i * 0.15), d / 2 - 0.04], 0.03, 0.03, '#b9a6ff', 5);
  },

  wardrobe(m, w, d, h) {
    const top = h * 0.84, wall = 0.06, front = d / 2 - 0.05, deep = front + d / 2, z = front - deep / 2;
    const side = '#35b8a6', door = '#5fd9c4';
    m.crate(0, 0.05, z, w - 0.04, 0.1, deep - 0.04, '#23897b');
    m.block(0, (top + 0.06) / 2, -d / 2 + 0.04, w - 0.02, top - 0.06, 0.06, '#1f6f66', 0);
    for (const x of [-w / 2 + wall / 2, w * 0.1, w / 2 - wall / 2]) m.block(x, top / 2 + 0.03, z, wall, top - 0.08, deep, side, 0);
    m.block(0, top - 0.04, z, w, 0.1, deep, side, 0.03);
    m.crate(-w * 0.2, 0.12, z, w * 0.6, 0.08, deep - 0.05, side);
    // The closed half: a door and two drawers.
    m.block(w * 0.3, top * 0.5, z, w * 0.36, top * 0.86, deep - 0.06, '#23897b', 0);
    m.panel(w * 0.3, top * 0.63, front - 0.03, w * 0.36, top * 0.58, 0.07, door, 0.02);
    m.sticker(heart(w * 0.31, top * 0.68, w * 0.18), front + 0.047, '#ff9ecb');
    m.blob(w * 0.17, top * 0.56, front + 0.03, 0.025, 0.05, 0.02, '#ffd84d', { detail: [5, 3] });
    for (const y of [0.12, 0.25]) {
      m.panel(w * 0.3, top * y + 0.05, front - 0.03, w * 0.36, top * 0.11, 0.07, door, 0.02);
      m.blob(w * 0.3, top * y + 0.05, front + 0.03, 0.05, 0.025, 0.02, '#ffd84d', { detail: [5, 3] });
    }
    // The open half: clothes on a rail, shoes below.
    const rail = top - 0.2;
    m.pipe([-w / 2 + 0.03, rail, 0.02], [w * 0.1, rail, 0.02], 0.02, 0.02, '#fff3c9', 6);
    const shirt = (x, s, y0, zAt, hex) => m.plate(
      [[-0.14, 0], [0.14, 0], [0.14, 0.32], [0.2, 0.24], [0.28, 0.3], [0.17, 0.46], [0.06, 0.5], [0, 0.45], [-0.06, 0.5], [-0.17, 0.46], [-0.28, 0.3], [-0.2, 0.24], [-0.14, 0.32]]
        .map(([u, v]) => [x + u * s, y0 + v * s * 1.35]), zAt, zAt + 0.05, hex);
    shirt(-w * 0.31, 0.95, rail - 0.66, 0.06, '#ff5f6d');
    shirt(-w * 0.13, 0.95, rail - 0.66, -0.04, '#ffd84d');
    m.sticker([[-0.13, 0.2], [0.13, 0.2], [0.13, 0.29], [-0.13, 0.29]].map(([u, v]) => [-w * 0.31 + u, rail - 0.66 + v]), 0.12, '#ffffff');
    for (const x of [-0.38, -0.3, -0.12, -0.04]) m.blob(x * w, 0.2, 0.08, 0.05, 0.045, 0.1, x < -0.2 ? '#7a5cff' : '#ff9f45', { detail: [5, 3] });
    // A suitcase and a hat box on top.
    m.block(-w * 0.2, top + h * 0.07, z, w * 0.4, h * 0.12, deep * 0.7, '#ff9f45', 0.04);
    for (const x of [-0.31, -0.09]) m.crate(x * w, top + h * 0.0725, z, w * 0.04, h * 0.127, deep * 0.72, '#b5561f', 0.03);
    m.post(w * 0.25, top, z, deep * 0.36, deep * 0.36, h * 0.12, '#ff9ecb', 1, 12);
    m.round(w * 0.25, top + h * 0.11, z, deep * 0.4, deep * 0.4, h * 0.05, '#f25f9c', 1, 12);
  },

  dresser(m, w, d, h) {
    const top = h * 0.8, front = d / 2 - 0.14, deep = front + d / 2, z = front - deep / 2;
    for (const x of [-1, 1]) m.crate(x * (w / 2 - 0.12), 0.05, z, 0.12, 0.1, deep - 0.06, '#8a5a34');
    m.crate(0, top / 2 + 0.03, z, w - 0.06, top - 0.08, deep, '#fff1d6');
    m.block(0, top, z + 0.01, w, 0.07, deep + 0.02, '#4fc3b0', 0.025);
    const hexes = ['#ff8f5a', '#ffd84d', '#5fd9c4', '#7cc8ff', '#b79bff', '#ff9ecb'], tall = (top - 0.18) / 3;
    for (let i = 0; i < 6; i++) {
      const x = (i % 2 ? 1 : -1) * w * 0.235, y = top - 0.07 - tall * (Math.floor(i / 2) + 0.5);
      if (i === 0) {
        // Pulled out, with socks inside.
        const out = d / 2 - 0.03;
        m.block(x, y, out - 0.02, w * 0.44, tall * 0.86, 0.05, hexes[i], 0.015);
        for (const s of [-1, 1]) m.crate(x + s * w * 0.2, y - 0.01, (front + out) / 2, 0.03, tall * 0.7, out - front, '#e8c99a');
        m.crate(x, y - 0.03, (front + out) / 2, w * 0.4, tall * 0.5, out - front, '#e8c99a');
        ['#ff5f8f', '#4ec3e0', '#7a5cff', '#6cc04a'].forEach((hex, n) => m.blob(x + (n - 1.5) * w * 0.095, y + tall * 0.34, front + 0.045, w * 0.045, 0.07, 0.04, hex, { detail: [5, 4] }));
        m.blob(x, y, out + 0.008, 0.05, 0.03, 0.02, '#fff8e8', { detail: [5, 3] });
      } else {
        m.panel(x, y, front - 0.01, w * 0.44, tall * 0.86, 0.045, hexes[i], 0.02);
        m.blob(x, y, front + 0.035, 0.05, 0.03, 0.025, '#fff8e8', { detail: [5, 3] });
      }
    }
    // A picture frame and a small plant on top.
    const up = top + 0.035;
    m.crate(w * 0.25, up + (h - up) * 0.5, z - 0.04, w * 0.2, h - up, 0.04, '#7a5cff', 0.015);
    m.sticker(heart(w * 0.25, up + (h - up) * 0.5, (h - up) * 0.7), z - 0.015, '#ffd84d');
    m.post(-w * 0.28, up, z, 0.05, 0.07, 0.07, '#ff6fa8', 1, 8);
    m.blob(-w * 0.28, up + (h - up) * 0.66, z, 0.1, (h - up) * 0.34, 0.1, '#58c46a', { detail: [7, 5] });
  },

  desk(m, w, d, h) {
    const top = h * 0.68, back = -d / 2, deep = d * 0.62, z = back + deep / 2;
    m.block(0, top - 0.04, z, w, 0.08, deep, '#ffcf6b', 0.035);
    m.crate(w * 0.32, (top - 0.08) / 2, z, w * 0.28, top - 0.08, deep - 0.1, '#4aa8ff');
    for (const y of [0.2, 0.5, 0.8]) {
      m.panel(w * 0.32, (top - 0.08) * y, z + deep / 2 - 0.055, w * 0.23, top * 0.22, 0.03, '#9bd3ff', 0.015);
      m.panel(w * 0.32, (top - 0.08) * y, z + deep / 2 - 0.03, w * 0.08, 0.035, 0.02, '#ffffff');
    }
    for (const s of [-1, 1]) m.block(-w / 2 + 0.08, (top - 0.08) / 2, z + s * (deep / 2 - 0.09), 0.09, top - 0.08, 0.09, '#4aa8ff', 0);
    // Paper with a drawing, a big pencil, a pot of pens and some books.
    const sheet = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    m.slab(sheet(-w * 0.3, w * 0.06, z - deep * 0.16, z + deep * 0.36), top, top + 0.012, '#ffffff');
    m.decal(star(-w * 0.17, z + deep * 0.08, 0.1, 0.045), top + 0.02, '#ff9f45');
    m.rod([w * 0.12, top + 0.035, z + deep * 0.34], [w * 0.2, top + 0.035, z - deep * 0.02], 0.035, 0.035, '#ff5f6d', 6);
    m.rod([w * 0.12, top + 0.035, z + deep * 0.34], [w * 0.103, top + 0.02, z + deep * 0.42], 0.035, 0.004, '#ffe3b0', 6);
    m.rod([w * 0.2, top + 0.035, z - deep * 0.02], [w * 0.209, top + 0.035, z - deep * 0.06], 0.042, 0.042, '#ff9ecb', 6);
    m.post(w * 0.38, top, z - deep * 0.2, 0.08, 0.09, h * 0.16, '#7a5cff', 1, 8);
    ['#ffd84d', '#58d66f', '#ff6fa8'].forEach((hex, i) => m.rod([w * 0.38 + (i - 1) * 0.03, top + 0.06, z - deep * 0.2], [w * 0.38 + (i - 1) * 0.07, h * 0.97, z - deep * 0.2 + (i % 2) * 0.05], 0.018, 0.018, hex, 5));
    ['#58c46a', '#ffd84d', '#f25f5c'].forEach((hex, i) => m.crate(-w * 0.34 + i * 0.02, top + 0.035 + i * 0.065, z - deep * 0.32, w * 0.22, 0.065, deep * 0.24, hex, 0.012));
    // A round stool at the front.
    const sz = d / 2 - 0.23;
    for (const [x, s] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.leg([-w * 0.1 + x * 0.16, 0, sz + s * 0.16], [-w * 0.1 + x * 0.1, h * 0.4, sz + s * 0.1], 0.03, 0.03, '#c98f5a', 5);
    m.post(-w * 0.1, h * 0.38, sz, 0.2, 0.22, h * 0.05, '#c98f5a', 1, 12);
    m.shell(-w * 0.1, sz, [[0.2, 0.2, h * 0.43], [0.22, 0.22, h * 0.47], [0.16, 0.16, h * 0.51]], ['#ff6fa8', '#ff6fa8'], { sides: 12, smooth: true, cap: '#ff6fa8' });
  },

  beanbag(m, w, d, h) {
    const a = w / 2, b = d / 2, main = '#8b5cf0', dark = '#7646dd', seat = '#cdb4ff';
    // Fat at the floor, with a dip to sit in at the front and a back that ends in a tip.
    const plain = Array.from({ length: 18 }, (_, i) => (i % 6 < 3 ? main : dark)), front = plain.map((hex, i) => (i > 1 && i < 7 ? seat : hex));
    m.shell(0, 0, [
      [a * 0.84, b * 0.84, 0], [a * 0.98, b * 0.98, h * 0.14], [a, b, h * 0.28], [a * 0.92, b * 0.78, h * 0.44, 0, -b * 0.2],
      [a * 0.8, b * 0.54, h * 0.56, 0, -b * 0.42], [a * 0.6, b * 0.36, h * 0.76, 0, -b * 0.54], [a * 0.18, b * 0.14, h * 0.89, 0, -b * 0.64],
    ], [plain, plain, front, front, front, plain], { sides: 18, smooth: true, cap: main });
    m.blob(0, h * 0.91, -b * 0.64, a * 0.17, h * 0.09, b * 0.15, '#ffd84d', { detail: [8, 5] });
  },

  teddy(m, w, d, h) {
    const fur = '#f6bd74', light = '#fff3d6', dark = '#4a2c1c';
    m.blob(0, h * 0.27, -d * 0.12, w * 0.3, h * 0.27, d * 0.3, fur, { detail: [9, 6] });
    m.blob(0, h * 0.25, d * 0.03, w * 0.2, h * 0.19, d * 0.2, light, { detail: [8, 5] });
    m.blob(0, h * 0.69, -d * 0.06, w * 0.33, h * 0.25, d * 0.29, fur, { detail: [10, 7] });
    for (const x of [-1, 1]) {
      m.blob(x * w * 0.27, h * 0.89, -d * 0.1, w * 0.13, h * 0.11, d * 0.09, fur, { detail: [6, 4] });
      m.blob(x * w * 0.27, h * 0.885, -d * 0.04, w * 0.08, h * 0.07, d * 0.06, light, { detail: [5, 3] });
      m.blob(x * w * 0.13, h * 0.74, d * 0.2, w * 0.04, h * 0.04, d * 0.03, dark, { detail: [7, 5] });
      m.blob(x * w * 0.35, h * 0.36, d * 0.06, w * 0.11, h * 0.1, d * 0.22, fur, { tilt: 0.5, detail: [6, 5] });
      m.blob(x * w * 0.26, h * 0.12, d * 0.24, w * 0.13, h * 0.12, d * 0.2, fur, { detail: [7, 5] });
      m.blob(x * w * 0.26, h * 0.13, d * 0.42, w * 0.085, h * 0.08, d * 0.06, '#ffc98f', { detail: [6, 3] });
      m.blob(x * w * 0.11, h * 0.46, d * 0.17, w * 0.11, h * 0.065, d * 0.06, '#ff4f6d', { roll: x * 0.35, detail: [6, 3] });
    }
    m.blob(0, h * 0.63, d * 0.2, w * 0.15, h * 0.1, d * 0.12, light, { detail: [7, 5] });
    m.blob(0, h * 0.68, d * 0.3, w * 0.055, h * 0.035, d * 0.04, dark, { detail: [6, 4] });
    m.blob(0, h * 0.46, d * 0.21, w * 0.045, h * 0.045, d * 0.05, '#ffd84d', { detail: [6, 4] });
  },
};

// Nothing in this group glows.
export const GLOW = {};
