// Things to play with, and pets.
// Every size is a share of w, d and h, or small enough to fit any of them. Backs are at -z, fronts at +z.
import { arch, glowAt, star } from './shapes.js';

export const MODELS = {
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

  pool(m, w, d, h) {
    const a = w / 2, b = d / 2, rim = h * 0.74, water = h * 0.56, c = 0.55;
    const wall = ['#ff8a3d', '#ff8a3d', '#ffffff', '#ffffff'];
    m.shell(0, 0, [[a - 0.06, b - 0.06, 0], [a - 0.06, b - 0.06, rim - 0.08], [a, b, rim - 0.05], [a - 0.05, b - 0.05, rim + 0.02], [a - 0.17, b - 0.17, rim + 0.02], [a - 0.21, b - 0.21, rim - 0.02], [a - 0.22, b - 0.22, water]],
      [wall, '#ffffff', '#fff3d0', '#fff3d0', '#fff3d0', '#2b9fd9'], { corner: c, sides: 24, cap: '#35bdf2' });
    // Light ripples on the water.
    const wave = (x, z, long) => m.decal([[-1, 0], [-0.5, -0.07], [0, -0.02], [0.5, -0.07], [1, 0], [0.5, -0.01], [0, 0.04], [-0.5, -0.01]].map(([u, v]) => [x + u * long, z + v]), water + 0.01, '#a5ecff');
    for (const [x, z, long] of [[-0.45, -0.5, 0.3], [0.1, -0.2, 0.26], [-0.1, 0.55, 0.3], [0.6, 0.4, 0.22], [-0.65, 0.15, 0.18]]) wave(x * a, z * b, long);
    // A swim ring and a beach ball.
    const tyre = [[0.39, -0.01], [0.385, 0.05], [0.34, 0.1], [0.28, 0.115], [0.22, 0.1], [0.175, 0.05], [0.17, -0.01]];
    m.shell(-a * 0.34, b * 0.12, tyre.map(([r, y]) => [r, r, water + y]), tyre.slice(1).map(() => ['#ff5fa2', '#ff5fa2', '#ff5fa2', '#ffffff', '#ffffff']), { sides: 20, smooth: true });
    const ball = h - 0.17 - 0.005;
    m.shell(a * 0.4, -b * 0.28, [[0.12, 0.12, ball - 0.12], [0.17, 0.17, ball], [0.12, 0.12, ball + 0.12], [0.05, 0.05, ball + 0.16]], Array.from({ length: 3 }, () => ['#f2423f', '#f2423f', '#ffffff', '#ffffff', '#ffd84d', '#ffd84d', '#3d7be0', '#3d7be0']), { sides: 16, smooth: true, cap: '#ffffff' });
    // A ladder over the rim on the right.
    for (const z of [-0.15, 0.15]) {
      m.rod([a - 0.28, water - 0.05, z], [a - 0.26, h * 0.97, z], 0.025, 0.025, '#f4f8fb', 6);
      m.rod([a - 0.27, h * 0.95, z], [a - 0.04, h * 0.95, z], 0.025, 0.025, '#f4f8fb', 6);
      m.rod([a - 0.04, h * 0.97, z], [a - 0.04, rim, z], 0.025, 0.025, '#f4f8fb', 6);
    }
    m.crate(a - 0.26, rim + 0.025, 0, 0.06, 0.03, 0.3, '#f4f8fb');
  },

  hottub(m, w, d, h) {
    const a = w / 2 - 0.02, b = d / 2 - 0.02, rim = h * 0.82, water = h * 0.68, wood = ['#b8743c', '#d08d50'];
    m.shell(0, 0, [[a * 0.95, b * 0.95, 0], [a * 0.95, b * 0.95, rim - 0.07], [a, b, rim - 0.05], [a - 0.04, b - 0.04, rim + 0.02], [a - 0.26, b - 0.26, rim + 0.02], [a - 0.29, b - 0.29, rim - 0.02], [a - 0.3, b - 0.3, water]],
      [wood, '#8a5a34', '#f2c490', '#f2c490', '#e8b27a', '#25b5b0'], { sides: 24, cap: '#3fe0d8' });
    m.shell(0, 0, [[a * 0.965, b * 0.965, h * 0.2], [a * 0.965, b * 0.965, h * 0.28]], ['#ffc83d'], { sides: 24 });
    // Foam around the jets and lots of bubbles.
    for (let i = 0; i < 4; i++) m.disc(Math.cos(i * 1.571 + 0.78) * a * 0.42, water + 0.01, Math.sin(i * 1.571 + 0.78) * b * 0.42, 0.22, 0.2, '#b5fff5', 10);
    for (let i = 0; i < 10; i++) {
      const t = i * 2.4, r = 0.12 + (i % 4) * 0.17, size = 0.06 + (i % 3) * 0.028;
      m.blob(Math.cos(t) * r * a, water + size * 0.35, Math.sin(t) * r * b, size, size, size, i % 2 ? '#ffffff' : '#d8fffa', { detail: [7, 4] });
    }
    // A step at the front, a folded towel and a rubber duck on the rim.
    m.crate(0, h * 0.14, d / 2 - 0.12, w * 0.34, h * 0.28, 0.24, '#f2c490', 0.03);
    m.crate(a * 0.62, rim + 0.06, -b * 0.62, 0.26, 0.09, 0.2, '#ff7bb0', 0.03);
    m.crate(a * 0.62, rim + 0.065, -b * 0.62, 0.07, 0.092, 0.205, '#ffffff', 0.03);
    m.blob(-a * 0.62, rim + 0.06, b * 0.62, 0.1, 0.055, 0.08, '#ffd92e', { detail: [7, 4] });
    m.blob(-a * 0.62 + 0.05, h - 0.047, b * 0.62, 0.05, 0.047, 0.05, '#ffd92e', { detail: [6, 4] });
    m.blob(-a * 0.62 + 0.1, h - 0.055, b * 0.62, 0.03, 0.012, 0.025, '#ff7a2b', { detail: [5, 3] });
  },

  pooltable(m, w, d, h) {
    const a = w / 2, b = d / 2, felt = h * 0.86, edge = 0.15, wood = '#a35a2c';
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      m.pipe([x * (a - 0.2), 0, z * (b - 0.2)], [x * (a - 0.2), h * 0.62, z * (b - 0.2)], 0.07, 0.11, '#8a4520', 10);
      m.blob(x * (a - 0.2), h * 0.3, z * (b - 0.2), 0.12, 0.05, 0.12, '#ffc83d', { detail: [8, 3] });
    }
    m.block(0, h * 0.67, 0, w - 0.14, h * 0.18, d - 0.14, '#8a4520', 0.03);
    m.shell(0, 0, [[a, b, h * 0.74], [a, b, h * 0.93], [a - 0.02, b - 0.02, h * 0.95], [a - edge, b - edge, h * 0.95], [a - edge - 0.03, b - edge - 0.03, felt]], [wood, '#c9773f', '#c9773f', '#1f8f52'], { corner: 0.13, sides: 16, cap: '#2fb86a' });
    for (const x of [-1, 0, 1]) for (const z of [-1, 1]) {
      const px = x * (a - edge - 0.01), pz = z * (b - edge - (x ? 0.01 : -0.01));
      m.post(px, h * 0.93, pz, 0.105, 0.1, h * 0.028, '#ffc83d', 1, 10);
      m.disc(px, h * 0.958 + 0.006, pz, 0.078, 0.078, '#241b33', 10);
    }
    // Balls in a triangle, the white ball and a cue.
    const r = 0.052, hexes = ['#ffd84d', '#f2423f', '#3d7be0', '#ff8a3d', '#241b4b', '#a98bff'];
    let n = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) m.blob(a * 0.3 + i * r * 1.8, felt + r, (j - i / 2) * r * 2.1, r, r, r, hexes[n++], { detail: [7, 4] });
    m.blob(-a * 0.2, felt + r, 0.03, r, r, r, '#ffffff', { detail: [7, 4] });
    m.rod([-a * 0.28, felt + r, 0.06], [-a * 0.9, h * 0.965, b * 0.45], 0.012, 0.018, '#ffe0a8', 6);
    m.rod([-a * 0.68, h * 0.94, b * 0.33], [-a * 0.94, h * 0.968, b * 0.475], 0.019, 0.022, '#7a5cff', 6);
  },

  drums(m, w, d, h) {
    const a = w / 2, b = d / 2, red = '#f2423f', skin = '#fff8e8', gold = '#ffc83d';
    // The big drum lies on its side and shows a star to the front.
    const r = h * 0.3, kz = b - 0.06;
    m.rod([0, r, kz - 0.44], [0, r, kz - 0.04], r * 0.96, r * 0.96, red, 16);
    m.rod([0, r, kz - 0.06], [0, r, kz], r, r * 0.98, gold, 16);
    m.sticker(Array.from({ length: 16 }, (_, i) => [Math.cos(i * 0.3927) * r * 0.86, r + Math.sin(i * 0.3927) * r * 0.86]), kz + 0.01, skin);
    m.sticker(star(0, r, r * 0.6, r * 0.27), kz + 0.02, '#4ec3e0');
    const drum = (x, z, y, size, tall, hex, legs) => {
      m.pipe([x, y, z], [x, y + tall, z], size, size, hex, 14);
      m.post(x, y + tall - 0.02, z, size * 1.06, size * 1.06, 0.045, gold, 1, 14);
      m.disc(x, y + tall + 0.034, z, size * 0.92, size * 0.92, skin, 14);
      if (legs) for (const t of [0.5, 2.6, 4.7]) m.leg([x + Math.cos(t) * size * 0.85, 0, z + Math.sin(t) * size * 0.85], [x + Math.cos(t) * size * 0.8, y + 0.04, z + Math.sin(t) * size * 0.8], 0.02, 0.02, '#8d93b5', 4);
    };
    drum(-0.19, b * 0.46, r * 2 - 0.01, 0.155, h * 0.17, '#3d9be0');
    drum(0.19, b * 0.46, r * 2 - 0.01, 0.155, h * 0.17, '#6cc04a');
    drum(-a * 0.62, -b * 0.06, h * 0.36, 0.2, h * 0.16, '#a98bff', true);
    drum(a * 0.62, -b * 0.02, h * 0.2, 0.23, h * 0.34, '#ff8a3d', true);
    // Cymbals on tall stands.
    for (const [x, z, y, lean] of [[-a + 0.23, b * 0.46, 0.9, 0.16], [a - 0.23, b * 0.5, 0.97, -0.16]]) {
      m.pipe([x, 0, z], [x, h * y, z], 0.018, 0.018, '#8d93b5', 5);
      m.rod([x - Math.sin(lean) * 0.02, h * y - 0.035, z], [x + Math.sin(lean) * 0.02, h * y, z], 0.225, 0.05, '#ffd65c', 14);
      m.blob(x, h * y, z, 0.035, 0.025, 0.035, '#e09a1c', { detail: [6, 3] });
    }
    // Stool for the drummer at the back, sticks on the small drum.
    m.post(0, 0, -b + 0.23, 0.15, 0.05, 0.05, '#8d93b5', 1, 8);
    m.post(0, 0.04, -b + 0.23, 0.035, 0.035, h * 0.36, '#8d93b5', 1, 6);
    m.post(0, h * 0.38, -b + 0.23, 0.2, 0.22, h * 0.07, '#5b3fd1', 1, 12);
    for (const s of [0, 0.08]) m.rod([-a * 0.62 - 0.12, h * 0.52 + 0.06, -b * 0.06 + s], [-a * 0.62 + 0.2, h * 0.52 + 0.06, -b * 0.16 + s * 1.5], 0.014, 0.014, '#c98f5a', 5);
  },

  jukebox(m, w, d, h) {
    const a = w / 2, back = -d / 2, at = d / 2 - 0.1;
    m.crate(0, 0.05, back + d * 0.45 + 0.005, w, 0.1, d * 0.9 - 0.01, '#7a2f1c', 0.02);
    m.plate(arch(a - 0.01, 0.06, h, 12), back, at, '#c24a2a', '#e0693a');
    // Bands of light, one inside the other.
    const bands = [['#ff5fa2', 0.04], ['#ffb02e', 0.1], ['#fff08a', 0.16], ['#5fe3ff', 0.21]];
    bands.forEach(([hex, n], i) => m.plate(arch(a - n, 0.14 + i * 0.01, h - n, 10), at - 0.02, at + 0.015 + i * 0.014, hex, hex, false));
    const z = at + 0.058;
    m.plate(arch(a - 0.26, h * 0.5, h - 0.26, 10), z - 0.02, z + 0.01, '#4a2a7a', '#4a2a7a', false);
    // A record in the window, buttons, and a speaker below.
    const ry = h * 0.66, circle = (y, r, n = 14) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r]);
    m.sticker(circle(ry, a * 0.36), z + 0.018, '#1f1833');
    m.sticker(circle(ry, a * 0.16, 10), z + 0.026, '#ffe14d');
    m.sticker(circle(ry, a * 0.04, 6), z + 0.034, '#1f1833');
    m.block(0, h * 0.45, at + 0.055, w * 0.72, h * 0.07, 0.06, '#fff3d0', 0.015);
    ['#ff5f6d', '#ffb02e', '#58d66f', '#4ec3e0', '#a98bff'].forEach((hex, i) => m.panel((i - 2) * w * 0.13, h * 0.45, at + 0.084, w * 0.09, h * 0.045, 0.015, hex, 0.01));
    m.panel(0, h * 0.25, z - 0.015, w * 0.6, h * 0.26, 0.03, '#7a2f1c', 0.01);
    for (let i = 0; i < 5; i++) m.panel((i - 2) * w * 0.11, h * 0.25, z + 0.014, w * 0.06, h * 0.22, 0.02, '#ffc83d', 0.008);
    m.plate(star(0, h - 0.12, 0.1, 0.05), z - 0.04, z + 0.015, '#ffffff', '#ffffff', false);
  },

  dance(m, w, d, h) {
    const n = 5, edge = 0.12, step = (w - edge * 2) / n, deep = (d - edge * 2) / n, hexes = ['#ff4fa0', '#ffd21f', '#33d6ff', '#62e05a', '#a866ff', '#ff8a2b'];
    const low = h * 0.5;
    m.shell(0, 0, [[w / 2, d / 2, 0], [w / 2, d / 2, h * 0.7], [w / 2 - 0.02, d / 2 - 0.02, h * 0.9], [w / 2 - edge + 0.02, d / 2 - edge + 0.02, h * 0.9], [w / 2 - edge + 0.02, d / 2 - edge + 0.02, low]], ['#2a2352', '#4a3f8c', '#4a3f8c', '#2a2352'], { corner: 0.1, sides: 16, cap: '#2a2352' });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = (i - (n - 1) / 2) * step, z = (j - (n - 1) / 2) * deep, hex = hexes[(i + j * 2) % hexes.length];
      m.tile(x, low, z, step - 0.03, deep - 0.03, h - low, hex, 0.025);
    }
  },

  dog(m, w, d, h) {
    const fur = '#d99a5b', cream = '#fff0d8', dark = '#8a5230', ink = '#2c2030';
    for (const x of [-1, 1]) for (const z of [-0.33, 0.1]) {
      m.pipe([x * w * 0.17, h * 0.03, d * z], [x * w * 0.12, h * 0.38, d * z * 0.78], w * 0.085, w * 0.08, fur, 8);
      m.blob(x * w * 0.17, h * 0.06, d * (z + 0.03), w * 0.1, h * 0.06, d * 0.12, cream, { detail: [7, 4] });
    }
    m.blob(0, h * 0.4, -d * 0.12, w * 0.28, h * 0.19, d * 0.34, fur, { detail: [10, 6] });
    m.blob(0, h * 0.36, d * 0.07, w * 0.19, h * 0.15, d * 0.17, cream, { detail: [7, 5] });
    m.blob(w * 0.08, h * 0.49, -d * 0.22, w * 0.18, h * 0.11, d * 0.17, dark, { detail: [8, 4] });
    m.pipe([0, h * 0.46, -d * 0.39], [0, h * 0.72, -d * 0.45], w * 0.06, w * 0.04, fur, 7);
    m.blob(0, h * 0.73, -d * 0.45, w * 0.05, h * 0.05, d * 0.05, cream, { detail: [6, 4] });
    m.post(0, h * 0.47, d * 0.1, w * 0.23, w * 0.21, h * 0.08, '#f2423f', 1, 12);
    m.blob(0, h * 0.47, d * 0.3, w * 0.05, h * 0.045, d * 0.03, '#ffd84d', { detail: [5, 3] });
    m.blob(0, h * 0.74, d * 0.12, w * 0.31, h * 0.235, d * 0.25, fur, { detail: [11, 7] });
    m.blob(0, h * 0.66, d * 0.33, w * 0.17, h * 0.11, d * 0.15, cream, { detail: [8, 5] });
    m.blob(0, h * 0.73, d * 0.45, w * 0.07, h * 0.045, d * 0.045, ink, { detail: [6, 4] });
    m.blob(0, h * 0.56, d * 0.4, w * 0.05, h * 0.05, d * 0.035, '#ff7b95', { detail: [5, 3] });
    for (const x of [-1, 1]) {
      m.blob(x * w * 0.36, h * 0.72, d * 0.08, w * 0.09, h * 0.2, d * 0.14, dark, { roll: x * 0.18, detail: [8, 5] });
      m.blob(x * w * 0.14, h * 0.8, d * 0.33, w * 0.045, h * 0.05, d * 0.035, ink, { detail: [6, 4] });
    }
  },

  cat(m, w, d, h) {
    const fur = '#8f9bb8', light = '#f4f6ff', stripe = '#5c6688', ink = '#2c2030';
    for (const x of [-1, 1]) for (const z of [-0.3, 0.1]) {
      m.pipe([x * w * 0.14, h * 0.03, d * z], [x * w * 0.09, h * 0.4, d * z * 0.78], w * 0.065, w * 0.065, fur, 8);
      m.blob(x * w * 0.14, h * 0.055, d * (z + 0.025), w * 0.08, h * 0.055, d * 0.1, light, { detail: [7, 4] });
    }
    m.blob(0, h * 0.4, -d * 0.1, w * 0.22, h * 0.18, d * 0.32, fur, { detail: [10, 6] });
    // Stripes over the back, and a long tail that curls up.
    for (const [z, s] of [[-0.28, 0.82], [-0.14, 0.98], [0, 0.94]]) m.blob(0, h * 0.42, d * z, w * 0.228 * s, h * 0.185 * s, d * 0.035, stripe, { detail: [10, 3] });
    const tail = [[0, 0.46, -0.38], [0.04, 0.6, -0.44], [0.14, 0.76, -0.44], [0.26, 0.86, -0.4], [0.4, 0.82, -0.34]];
    for (let i = 0; i + 1 < tail.length; i++) {
      const [p, q] = [tail[i], tail[i + 1]].map(([x, y, z]) => [x * w, y * h, z * d]);
      m.rod(p, q, w * 0.052, w * 0.05, i % 2 ? stripe : fur, 7);
    }
    m.blob(w * 0.42, h * 0.81, -d * 0.33, w * 0.06, h * 0.06, d * 0.06, light, { detail: [6, 4] });
    m.blob(0, h * 0.68, d * 0.18, w * 0.38, h * 0.23, d * 0.23, fur, { detail: [11, 7] });
    for (const x of [-1, 1]) {
      m.plate([[0.1, 0.8], [0.36, 0.74], [0.33, 0.995]].map(([u, v]) => [x * u * w, v * h]), d * 0.1, d * 0.2, fur);
      m.sticker([[0.17, 0.83], [0.32, 0.79], [0.305, 0.94]].map(([u, v]) => [x * u * w, v * h]), d * 0.2 + 0.006, '#ff9ec0');
      m.blob(x * w * 0.17, h * 0.71, d * 0.375, w * 0.06, h * 0.07, d * 0.035, '#ffe14d', { detail: [7, 4] });
      m.blob(x * w * 0.17, h * 0.71, d * 0.4, w * 0.026, h * 0.055, d * 0.022, ink, { detail: [5, 3] });
      m.blob(x * w * 0.05, h * 0.575, d * 0.39, w * 0.07, h * 0.05, d * 0.05, light, { detail: [6, 4] });
    }
    m.blob(0, h * 0.61, d * 0.43, w * 0.035, h * 0.028, d * 0.03, '#ff6f95', { detail: [5, 3] });
    m.blob(0, h * 0.86, d * 0.24, w * 0.05, h * 0.05, d * 0.12, stripe, { tilt: 0.45, detail: [6, 3] });
    m.post(0, h * 0.44, d * 0.13, w * 0.15, w * 0.17, h * 0.08, '#2fc4c9', 1, 12);
  },
};

export const GLOW = {
  arcade: glowAt('arcade', 0, 0.71, 0.2, '#7fe6ff'),
  hottub: glowAt('hottub', 0, 0.78, 0, '#6ffff0'),
  jukebox: glowAt('jukebox', 0, 0.66, 0.42, '#ffc46b'),
  dance: glowAt('dance', 0, 1, 0, '#ff8ae0'),
};
