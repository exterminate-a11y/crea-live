// Living room furniture.
// Every size is a share of w, d and h, or small enough to fit any of them. Backs are at -z, fronts at +z.
import { glowAt, star } from './shapes.js';

export const MODELS = {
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

  armchair(m, w, d, h) {
    const arm = w * 0.2, back = d * 0.26, inside = w - arm * 2, main = '#2fae8f', soft = '#54cfae';
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.leg([x * (w / 2 - 0.2), 0, z * (d / 2 - 0.2)], [x * (w / 2 - 0.2), h * 0.14, z * (d / 2 - 0.2)], 0.04, 0.07, '#8a5a34', 8);
    m.block(0, h * 0.25, 0, w - 0.16, h * 0.26, d - 0.12, '#23937a', 0.05);
    m.block(0, h * 0.54, -d / 2 + back / 2, inside + arm, h * 0.92, back, main, 0.12);
    // Rolled arms with a round end.
    for (const x of [-1, 1]) {
      const ax = x * (w / 2 - arm / 2);
      m.crate(ax, h * 0.32, 0.02, arm * 0.8, h * 0.34, d - 0.1, main);
      m.rod([ax, h * 0.52, -d / 2 + 0.06], [ax, h * 0.52, d / 2 - 0.02], arm / 2, arm / 2, main, 12);
      m.rod([ax, h * 0.52, d / 2 - 0.03], [ax, h * 0.52, d / 2], arm * 0.32, arm * 0.28, '#ffd84d', 10);
    }
    m.block(0, h * 0.45, back / 2 + 0.02, inside + 0.02, h * 0.18, d - back - 0.06, soft, 0.08);
    for (const x of [-1, 0, 1]) m.blob(x * inside * 0.36, h * 0.8, -d / 2 + back, 0.035, 0.035, 0.02, '#ffd84d', { detail: [5, 3] });
    m.block(0, h * 0.65, -d / 2 + back + 0.11, inside * 0.5, inside * 0.36, 0.14, '#ffd84d', 0.06);
  },

  tv(m, w, d, h) {
    const desk = h * 0.3;
    m.block(0, desk * 0.55, 0, w, desk * 0.9, d - 0.02, '#f4b15e', 0.04);
    for (const x of [-1, 1]) {
      m.crate(x * w * 0.4, desk * 0.1, 0, 0.1, desk * 0.2, d - 0.1, '#8a5a34');
      m.panel(x * w * 0.31, desk * 0.55, d / 2 - 0.02, w * 0.28, desk * 0.62, 0.016, '#ff8f5a');
      m.blob(x * w * 0.21, desk * 0.55, d / 2 - 0.015, 0.02, 0.02, 0.014, '#fff8e8', { detail: [5, 3] });
    }
    m.panel(0, desk * 0.55, d / 2 - 0.02, w * 0.26, desk * 0.46, 0.012, '#7a5cff');
    // The set stands on a foot near the front, so its picture is easy to see.
    const z = 0.04, y0 = desk + 0.07, y1 = h * 0.93, mid = (y0 + y1) / 2, tall = y1 - y0, wide = w * 0.94;
    m.post(0, desk, 0.02, 0.2, 0.16, 0.04, '#3b3a5c', 0.7, 12);
    m.crate(0, desk + 0.07, 0.02, 0.12, 0.1, 0.08, '#3b3a5c');
    m.block(0, mid, z, wide, tall, 0.12, '#3b3a5c', 0.04);
    m.crate(0, mid, -0.06, wide * 0.6, tall * 0.6, 0.14, '#2c2b47', 0.05);
    // A sunny hill on the screen.
    const sx = wide / 2 - 0.06, s0 = y0 + 0.06, s1 = y1 - 0.06, at = z + 0.066, s = (v) => s0 + (s1 - s0) * v;
    m.sticker([[-sx, s0], [sx, s0], [sx, s1], [-sx, s1]], at, '#7fe0ff');
    m.sticker([[-sx, s0], [sx, s0], [sx, s(0.3)], [sx * 0.6, s(0.48)], [sx * 0.2, s(0.38)], [-sx * 0.3, s(0.2)], [-sx, s(0.34)]], at + 0.008, '#5fdc6e');
    m.sticker(star(-sx * 0.55, s(0.7), 0.15, 0.1, 8), at + 0.008, '#ffe14d');
    for (const [x, v, r] of [[0.3, 0.8, 0.075], [0.45, 0.83, 0.09], [0.6, 0.8, 0.07]]) m.sticker(star(sx * x, s(v), r, r, 5), at + 0.008 + x * 0.01, '#ffffff');
    m.sticker([[sx * 0.48, s(0.4)], [sx * 0.76, s(0.4)], [sx * 0.76, s(0.58)], [sx * 0.48, s(0.58)]], at + 0.016, '#ff6f61');
    m.sticker([[sx * 0.42, s(0.57)], [sx * 0.82, s(0.57)], [sx * 0.62, s(0.72)]], at + 0.022, '#ffcf3f');
    for (const x of [-1, 1]) {
      m.pipe([0, y1 - 0.02, 0], [x * w * 0.1, h * 0.985, 0], 0.012, 0.012, '#3b3a5c', 5);
      m.blob(x * w * 0.1, h * 0.98, 0, 0.022, 0.022, 0.022, '#ff6fa8', { detail: [5, 3] });
    }
  },

  bookshelf(m, w, d, h) {
    const top = h * 0.86, wall = 0.07, hexes = ['#f25f5c', '#ffd84d', '#4ec3e0', '#6cc04a', '#a98bff', '#ff9f45', '#ff7bb0', '#3d7be0'];
    m.block(0, top / 2, -d / 2 + 0.03, w - 0.04, top - 0.04, 0.05, '#3558a8', 0);
    for (const x of [-1, 1]) m.crate(x * (w / 2 - wall / 2), top / 2 + 0.005, 0, wall, top + 0.01, d, '#4a7fe0', 0.02);
    const levels = [0.08, 0.36, 0.67, 0.98].map((v) => v * top);
    levels.forEach((y) => m.block(0, y, 0, w - wall, 0.06, d - 0.03, '#8db8ff', 0));
    const row = (y, room, widths, skip) => {
      let x = -w / 2 + wall + 0.03;
      const scale = (w - wall * 2 - 0.06) / widths.reduce((sum, n) => sum + n, 0);
      widths.forEach((n, i) => {
        const wide = n * scale, deep = d - 0.14 - (i % 3) * 0.02, hex = hexes[(i * 3 + skip) % hexes.length];
        const tall = room * [0.84, 0.7, 0.92, 0.78, 0.64][(i + skip) % 5], mark = y + 0.03 + tall * 0.7;
        m.crate(x + wide / 2, y + 0.03 + tall / 2, 0.02, wide - 0.012, tall, deep, hex);
        if (i % 2) m.sticker([[x + 0.006, mark], [x + wide - 0.006, mark], [x + wide - 0.006, mark + 0.05], [x + 0.006, mark + 0.05]], 0.026 + deep / 2, '#fff3d0');
        x += wide;
      });
    };
    const space = (i) => levels[i + 1] - levels[i] - 0.06;
    row(levels[0], space(0), [1.2, 1, 1.4, 1, 1.3, 1.1, 1.2], 0);
    row(levels[1], space(1), [1, 1.3, 1, 1.2, 1, 1.4, 1], 1);
    row(levels[2], space(2), [1.3, 1, 1.1, 1.4, 1, 1.2, 1], 3);
    // A pile of books and a globe on top.
    ['#4ec3e0', '#ffd84d', '#f25f5c'].forEach((hex, i) => m.crate(-w * 0.22 + i * 0.015, levels[3] + 0.06 + i * 0.065, 0, w * 0.34 - i * 0.05, 0.066, d * 0.64 - i * 0.03, hex, 0.012));
    const r = (h - levels[3] - 0.08) / 2;
    m.post(w * 0.24, levels[3] + 0.03, 0, 0.1, 0.05, 0.05, '#ffc83d', 1, 8);
    m.blob(w * 0.24, h - r, 0, r, r, r, '#3fa9f5', { detail: [10, 7] });
    for (const [a, b, s] of [[0.5, 0.5, 0.62], [-0.55, 0.25, 0.55], [-0.1, 0.75, 0.5]]) m.blob(w * 0.24 + a * r * 0.66, h - r + b * r * 0.6, r * 0.45, r * s, r * s * 0.7, r * s * 0.8, '#6cc04a', { detail: [6, 3] });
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

  rug(m, w, d, h) {
    const a = w / 2 - 0.1, b = d / 2, y = h * 0.62, c = 0.12;
    m.shell(0, 0, [[a - 0.01, b, 0], [a - 0.01, b, y * 0.6], [a - 0.03, b - 0.02, y], [a - 0.14, b - 0.13, y], [a - 0.2, b - 0.19, y], [a - 0.27, b - 0.26, y]],
      ['#2557b8', '#2f6fe0', '#2f6fe0', '#ffffff', '#ffd84d'], { corner: c, sides: 16, cap: '#6db6ff' });
    // Diamonds in a row, each with a smaller one on it.
    const diamond = (x, r) => [[x - r * 0.8, 0], [x, -r], [x + r * 0.8, 0], [x, r]];
    [['#ff6f61', '#ffe9a8'], ['#ffffff', '#ff6f61'], ['#ff6f61', '#ffe9a8']].forEach(([outer, inner], i) => {
      m.decal(diamond((i - 1) * w * 0.25, d * 0.24), h * 0.82, outer);
      m.decal(diamond((i - 1) * w * 0.25, d * 0.12), h, inner);
    });
    for (const x of [-1, 1]) for (let i = 0; i < 10; i++) {
      m.block(x * (w / 2 - 0.06), y * 0.4, (i - 4.5) * d * 0.094, 0.12, y * 0.8, d * 0.05, '#fff3d0', 0);
    }
  },

  roundrug(m, w, d, h) {
    const a = w / 2, b = d / 2, y = h * 0.62, ring = (s, up = y) => [a * s, b * s, up];
    m.shell(0, 0, [ring(1, 0), ring(1, y * 0.6), ring(0.97), ring(0.8), ring(0.64), ring(0.48)],
      ['#c93a4b', '#f25f5c', '#f25f5c', '#fff3d0', '#ff9f45'], { sides: 28, cap: '#fff3d0' });
    // A flower in the middle.
    m.decal(star(0, 0, a * 0.42, a * 0.2, 7), h * 0.82, '#ff7bb0');
    m.disc(0, h, 0, a * 0.15, b * 0.15, '#ffd84d', 12);
  },

  plant(m, w, d, h) {
    const r = Math.min(w, d) / 2, pot = h * 0.28, green = ['#3fae5a', '#3fae5a', '#6fd07a', '#6fd07a'];
    m.shell(0, 0, [[r * 0.62, r * 0.62, 0], [r * 0.84, r * 0.84, pot * 0.74], [r, r, pot * 0.74], [r, r, pot], [r * 0.82, r * 0.82, pot], [r * 0.8, r * 0.8, pot * 0.86]],
      ['#ff8f5a', '#e0693a', '#ffab7a', '#ffab7a', '#b5561f'], { sides: 12, cap: '#7a4a2a' });
    // A round cactus with two arms.
    m.shell(0, 0, [[r * 0.4, r * 0.4, pot * 0.8], [r * 0.5, r * 0.5, h * 0.45], [r * 0.5, r * 0.5, h * 0.7], [r * 0.4, r * 0.4, h * 0.83], [r * 0.2, r * 0.2, h * 0.89], [0, 0, h * 0.9]],
      [green, green, green, green, green], { sides: 16, smooth: true });
    for (const [x, y, top] of [[-1, 0.42, 0.68], [1, 0.5, 0.78]]) {
      m.rod([x * r * 0.3, h * y, 0], [x * r * 0.74, h * (y + 0.06), 0], r * 0.2, r * 0.2, '#4fbb66', 8);
      m.blob(x * r * 0.76, h * (y + top) / 2 + 0.01, 0, r * 0.23, h * (top - y) * 0.56, r * 0.23, '#4fbb66', { detail: [8, 5] });
      m.blob(x * r * 0.76, h * (top + 0.015), 0, r * 0.13, h * 0.025, r * 0.13, '#ffd84d', { detail: [5, 3] });
    }
    for (let i = 0; i < 5; i++) m.blob(Math.cos(i * 1.257) * r * 0.2, h * 0.92, Math.sin(i * 1.257) * r * 0.2, r * 0.17, h * 0.03, r * 0.17, '#ff6fa8', { detail: [5, 3] });
    m.blob(0, h * 0.95, 0, r * 0.13, h * 0.04, r * 0.13, '#ffe14d', { detail: [5, 3] });
  },

  fireplace(m, w, d, h) {
    const back = -d / 2, deep = d * 0.8, z = back + deep / 2, front = back + deep, shelf = h * 0.7, hole = w * 0.28;
    const brick = '#d9694f', pale = '#f29a7a', stone = '#fff1d6';
    m.crate(0, 0.04, 0.005, w, 0.08, d - 0.01, '#b9a6a0', 0.02);
    for (const x of [-1, 1]) m.crate(x * (w / 2 - 0.04 - (w * 0.46 - hole) / 2), shelf / 2, z, w * 0.46 - hole, shelf, deep, brick);
    m.block(0, shelf - h * 0.09, z, hole * 2 + 0.04, h * 0.18, deep - 0.01, brick, 0);
    m.block(0, shelf * 0.45, back + 0.05, hole * 2 + 0.04, shelf * 0.8, 0.08, '#4a2c3a', 0);
    // Some lighter bricks, and a keystone above the fire.
    for (const x of [-1, 1]) for (const [i, y] of [0.13, 0.28, 0.43, 0.58].entries()) m.panel(x * w * (i % 2 ? 0.42 : 0.35), h * y, front - 0.01, w * 0.1, h * 0.08, 0.03, pale, 0.01);
    for (const x of [-0.16, 0.16]) m.panel(x * w, shelf - h * 0.08, front - 0.02, w * 0.13, h * 0.08, 0.04, pale, 0.01);
    m.plate([[-0.05, shelf - h * 0.17], [0.05, shelf - h * 0.17], [0.08, shelf - h * 0.02], [-0.08, shelf - h * 0.02]], front, front + 0.03, stone);
    m.block(0, shelf + h * 0.03, 0, w, h * 0.07, d, stone, 0.03);
    m.crate(0, shelf + h * 0.15, back + d * 0.28, w * 0.56, h * 0.2, d * 0.54, brick);
    m.block(0, h * 0.965, back + d * 0.28, w * 0.64, h * 0.07, d * 0.56, pale, 0.02);
    // Logs and flames, close to the front so they show from above as well.
    const fire = front - 0.09;
    m.rod([-hole * 0.75, 0.13, fire - 0.08], [hole * 0.75, 0.13, fire], 0.06, 0.06, '#8a5a34', 7);
    m.rod([-hole * 0.75, 0.13, fire + 0.06], [hole * 0.75, 0.13, fire - 0.06], 0.06, 0.06, '#a8703f', 7);
    const flame = (size, zAt, hex) => m.plate([[-0.85, 0], [0.85, 0], [0.95, 0.35], [0.72, 0.68], [0.5, 0.42], [0.12, 1], [-0.22, 0.5], [-0.52, 0.8], [-0.95, 0.38]]
      .map(([u, v]) => [u * hole * size, 0.14 + v * shelf * 0.62 * size]), zAt - 0.03, zAt + 0.03, hex);
    flame(1, fire - 0.06, '#ff6a2b');
    flame(0.74, fire, '#ffab2e');
    flame(0.46, fire + 0.06, '#fff0a0');
    for (const [x, tall] of [[-0.4, 0.13], [0.4, 0.1]]) {
      m.post(x * w, shelf + h * 0.06, 0.06, 0.055, 0.055, h * tall, x < 0 ? '#a98bff' : '#7cc8ff', 1, 8);
      m.blob(x * w, shelf + h * (0.085 + tall), 0.06, 0.025, 0.05, 0.025, '#ffd84d', { detail: [5, 3] });
    }
  },

  fishtank(m, w, d, h) {
    const stand = h * 0.36, y0 = stand + 0.05, y1 = h * 0.93, back = -d / 2 + 0.03, front = d / 2 - 0.03, side = w / 2 - 0.04;
    m.crate(0, stand / 2, 0, w - 0.04, stand, d - 0.04, '#ffcf6b');
    for (const x of [-1, 1]) {
      m.panel(x * w * 0.24, stand * 0.46, d / 2 - 0.02, w * 0.42, stand * 0.7, 0.014, '#ffe3a0');
      m.blob(x * w * 0.07, stand * 0.5, d / 2 - 0.016, 0.02, 0.04, 0.015, '#ff7bb0', { detail: [5, 3] });
    }
    m.crate(0, stand + 0.02, 0, w, 0.07, d, '#3d4f9e', 0.02);
    // Water: a bright back and sides, open at the front so the fish stand out.
    m.block(0, (y0 + y1) / 2, back + 0.015, side * 2, y1 - y0, 0.04, '#39b8f0', 0);
    for (const x of [-1, 1]) m.crate(x * side, (y0 + y1) / 2, 0, 0.03, y1 - y0, front - back, '#5cc9f5');
    m.crate(0, y0 + 0.045, 0.01, side * 2 - 0.02, 0.07, front - back - 0.03, '#ffe09a');
    for (const x of [-1, 1]) m.block(x * (w / 2 - 0.025), (y0 + y1) / 2, front, 0.05, y1 - y0, 0.05, '#3d4f9e', 0);
    // A rim around the water at the top.
    m.shell(0, 0, [[w / 2, d / 2, y1 - 0.05], [w / 2, d / 2, h * 0.98], [w / 2 - 0.02, d / 2 - 0.02, h], [w / 2 - 0.07, d / 2 - 0.07, h], [w / 2 - 0.07, d / 2 - 0.07, h * 0.96]],
      ['#3d4f9e', '#5468c4', '#5468c4', '#3d4f9e'], { corner: 0.05, sides: 8, cap: '#8fe6ff' });
    // Two fish swim near the top, for when the tank is seen from above.
    for (const [x, z, look, hex] of [[-0.2, 0.05, 1, '#ff8a3d'], [0.2, -0.05, -1, '#ff5fa2']]) {
      m.disc(x * w, h * 0.96 + 0.008, z, 0.13, 0.065, hex, 8);
      m.decal([[0.09, 0], [0.22, 0.07], [0.22, -0.07]].map(([u, v]) => [x * w - look * u, z + v]), h * 0.96 + 0.016, hex);
    }
    m.slab([[-side, back], [side, back], [side, front], [-side, front]], y1 - 0.06, y1 - 0.04, '#39b8f0');
    const fish = (x, y, z, s, look, body, fin) => {
      m.blob(x, y, z, 0.13 * s, 0.085 * s, 0.05 * s, body, { detail: [8, 5] });
      m.plate([[0.1, 0], [0.22, 0.09], [0.22, -0.09]].map(([u, v]) => [x - look * u * s, y + v * s]), z - 0.015, z + 0.015, fin);
      m.plate([[-0.04, 0.06], [0.06, 0.06], [-0.04, 0.13]].map(([u, v]) => [x + look * u * s, y + v * s]), z - 0.01, z + 0.01, fin);
      m.blob(x + look * 0.07 * s, y + 0.02 * s, z + 0.037 * s, 0.018 * s, 0.018 * s, 0.015 * s, '#22203a', { detail: [4, 3] });
    };
    const mid = (v) => y0 + (y1 - y0) * v;
    fish(-w * 0.2, mid(0.62), 0.12, 1.25, 1, '#ff8a3d', '#ffd84d');
    fish(w * 0.22, mid(0.42), 0.12, 1.1, -1, '#ff5fa2', '#ffc2dd');
    fish(w * 0.26, mid(0.76), 0.04, 0.8, 1, '#ffe14d', '#ff9f45');
    for (const [x, tall, hex] of [[-0.42, 0.5, '#4fd07a'], [-0.36, 0.34, '#2fae5f'], [0.4, 0.3, '#4fd07a']]) m.blob(x * w, mid(tall / 2 + 0.08), 0.04, 0.03, (y1 - y0) * tall / 2, 0.05, hex, { detail: [5, 3] });
  },

  piano(m, w, d, h) {
    const top = h * 0.66, under = top - h * 0.24, left = -w / 2 + 0.02, right = w / 2, back = -d / 2, keys = d * 0.16, body = '#7b4fe0';
    // Seen from above: straight on the left, curved on the right.
    const shape = (n) => [[left + n, keys], [right - n, keys], [right - n, -d * 0.08], [right - n - w * 0.05, -d * 0.2], [right - n - w * 0.2, -d * 0.29], [right - n - w * 0.31, -d * 0.4], [right - n - w * 0.42, back + n + 0.04], [right - n - w * 0.56, back + n], [left + n + 0.06, back + n], [left + n, back + n + 0.06]];
    m.slab(shape(0), under, top, '#9a73f5', body);
    m.decal(shape(0.07).map(([x, z], i) => [x, i < 2 ? z - 0.14 : z]), top + 0.012, '#ffcf6b');
    for (let i = 0; i < 6; i++) m.tile(left + 0.2 + i * w * 0.12, top + 0.013, -d * 0.02 - (5 - i) * d * 0.035, 0.02, d * (0.2 + (5 - i) * 0.06), 0.008, '#fff6d8', 0.004);
    // The open lid leans up on the left.
    const lid = (t) => [left + 0.02 + t * w * 0.16, top + 0.02 + t * (h - top - 0.03)];
    const [x1, y1] = lid(1), [x0, y0] = lid(0);
    m.plate([[x0, y0], [x0 + 0.05, y0], [x1 + 0.05, y1], [x1, y1 + 0.01]], back + 0.06, keys - 0.2, '#9a73f5', body);
    m.rod([right - w * 0.42, top, -d * 0.12], [x1 + 0.05, y1 - 0.05, -d * 0.12], 0.012, 0.012, '#fff6d8', 5);
    // Keyboard.
    const deep = d * 0.15, ky = under + h * 0.1;
    m.block(0, under + h * 0.05, keys + deep / 2, w - 0.04, h * 0.1, deep, body, 0);
    for (const x of [-1, 1]) m.block(x * (w / 2 - 0.06), under + h * 0.11, keys + deep / 2, 0.1, h * 0.2, deep, body, 0.03);
    const wide = (w - 0.24) / 10;
    for (let i = 0; i < 10; i++) m.crate((i - 4.5) * wide, ky + 0.015, keys + deep / 2, wide - 0.012, 0.05, deep - 0.01, '#ffffff');
    for (const i of [0, 1, 3, 4, 5, 7, 8]) m.crate((i - 4) * wide, ky + 0.05, keys + deep * 0.32, wide * 0.5, 0.04, deep * 0.55, '#2c2446');
    // Music on its stand.
    m.block(w * 0.06, top + 0.12, keys - 0.1, w * 0.3, 0.2, 0.02, '#ffffff', 0);
    m.sticker(star(w * 0.06, top + 0.13, 0.06, 0.03), keys - 0.08, '#ff6fa8');
    for (const [x, z] of [[left + 0.12, keys - 0.06], [right - 0.12, keys - 0.06], [left + 0.28, back + 0.16]]) m.leg([x, 0, z], [x, under + 0.02, z], 0.04, 0.07, '#5b35b5', 8);
    // Stool.
    const sz = d / 2 - 0.15;
    for (const x of [-1, 1]) for (const s of [-1, 1]) m.leg([x * w * 0.15, 0, sz + s * 0.1], [x * w * 0.13, h * 0.32, sz + s * 0.08], 0.025, 0.025, '#5b35b5', 5);
    m.block(0, h * 0.36, sz, w * 0.4, h * 0.1, 0.3, '#ff6fa8', 0.04);
  },
};

export const GLOW = {
  tv: glowAt('tv', 0, 0.64, 0.3, '#9fe4ff'),
  lamp: glowAt('lamp', 0, 0.8, 0, '#ffdf9a'),
  fireplace: glowAt('fireplace', 0, 0.3, 0.25, '#ff9a3d'),
  fishtank: glowAt('fishtank', 0, 0.66, 0.1, '#6fd8ff'),
};
