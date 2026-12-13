// Kitchen furniture.
// Every size is a share of w, d and h, or small enough to fit any of them. Backs are at -z, fronts at +z.
import { arch, glowAt, star } from './shapes.js';

// The cupboard under a worktop; returns where its front and its worktop are.
function cupboard(m, w, d, top, body, door, knob, slab) {
  const front = d / 2 - 0.05;
  m.crate(0, 0.04, -0.02, w - 0.08, 0.08, d - 0.14, '#5a4a66');
  m.block(0, (top + 0.02) / 2, -0.02, w - 0.02, top - 0.1, d - 0.06, body, 0);
  if (slab) m.block(0, top - 0.035, 0, w, 0.07, d, slab, 0.025);
  for (const x of door ? [-1, 1] : []) {
    m.panel(x * w * 0.24, top * 0.48, front - 0.005, w * 0.43, top * 0.68, 0.035, door, 0.02);
    m.blob(x * w * 0.08, top * 0.62, front + 0.03, 0.022, 0.05, 0.018, knob, { detail: [5, 3] });
  }
  return front;
}

export const MODELS = {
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

  chair(m, w, d, h) {
    const seat = h * 0.5, red = '#f25f5c';
    for (const x of [-1, 1]) {
      m.leg([x * (w / 2 - 0.04), 0, d / 2 - 0.04], [x * (w / 2 - 0.08), seat - 0.03, d / 2 - 0.08], 0.035, 0.04, '#e8a04f', 6);
      m.leg([x * (w / 2 - 0.04), 0, -d / 2 + 0.045], [x * (w / 2 - 0.06), h * 0.8, -d / 2 + 0.045], 0.035, 0.035, '#e8a04f', 6);
    }
    m.block(0, seat - 0.03, 0.01, w, 0.07, d - 0.02, '#f4b15e', 0.025);
    m.block(0, seat + 0.03, 0.03, w * 0.82, 0.07, d * 0.74, red, 0.03);
    // A rounded back with a star on it.
    m.plate(arch(w * 0.47, h * 0.62, h * 0.99, 8, h * 0.22), -d / 2 + 0.01, -d / 2 + 0.08, red, '#ff8f75');
    m.sticker(star(0, h * 0.8, w * 0.22, w * 0.1), -d / 2 + 0.088, '#ffe14d');
  },

  fridge(m, w, d, h) {
    const front = d / 2 - 0.05, split = h * 0.62, top = h * 0.86, body = '#59cfe0', door = '#8ce6f0';
    m.block(0, top / 2 + 0.03, -0.035, w, top - 0.06, d - 0.07, body, 0.03);
    for (const x of [-1, 1]) m.crate(x * w * 0.36, 0.04, -0.02, 0.12, 0.08, d - 0.16, '#3b5a7a');
    m.panel(0, (split + 0.1) / 2, front - 0.03, w - 0.07, split - 0.14, 0.06, door, 0.035);
    m.panel(0, (split + top) / 2, front - 0.03, w - 0.07, top - split - 0.06, 0.06, door, 0.035);
    for (const [a, b] of [[split * 0.6, split * 0.9], [split + 0.1, top - 0.1]]) m.panel(-w * 0.36, (a + b) / 2, front + 0.028, 0.06, b - a, 0.022, '#ffffff', 0.012);
    // A snowflake on the freezer.
    const sy = (split + top) / 2 - 0.01, at = front + 0.036;
    m.sticker(star(w * 0.08, sy, h * 0.1, h * 0.022, 6), at, '#ffffff');
    // A drawing and magnets on the door.
    const sheet = (x, y, a, b) => [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]];
    m.sticker(sheet(w * 0.1, split * 0.66, w * 0.21, h * 0.095), at, '#ffffff');
    m.sticker([[-0.15, -0.1], [0.15, -0.1], [0.15, -0.02], [0.05, 0.05], [-0.06, 0], [-0.15, 0.04]].map(([u, v]) => [w * 0.1 + u, split * 0.66 + v]), at + 0.007, '#6cc04a');
    m.sticker(star(w * 0.18, split * 0.66 + 0.09, 0.05, 0.03, 7), at + 0.007, '#ffb938');
    for (const [x, y, hex] of [[0.1, 0.84, '#f25f5c'], [0.33, 0.4, '#ffd84d'], [-0.08, 0.35, '#a98bff'], [0.13, 0.3, '#ff7bb0']]) m.blob(x * w, split * y, front + 0.03, 0.045, 0.045, 0.019, hex, { detail: [7, 3] });
    // A bowl of fruit on top.
    const bowl = w * 0.27;
    m.shell(w * 0.05, 0, [[bowl * 0.5, bowl * 0.42, top - 0.005], [bowl, bowl * 0.82, top + h * 0.07], [bowl * 0.88, bowl * 0.7, top + h * 0.07], [bowl * 0.8, bowl * 0.6, top + h * 0.045]], ['#ff9f45', '#ffc07a', '#e07f26'], { sides: 12, cap: '#e07f26' });
    for (const [x, z, lift, hex] of [[-0.12, 0.02, 0.075, '#f25f5c'], [0.04, -0.06, 0.085, '#8fd14f'], [0.16, 0.03, 0.075, '#ff9f45'], [0.03, 0.08, 0.085, '#f25f5c']]) m.blob(w * 0.05 + x, top + h * lift, z, 0.085, h * 0.048, 0.085, hex, { detail: [7, 4] });
    m.pipe([w * 0.07, top + h * 0.11, -0.06], [w * 0.09, h * 0.995, -0.06], 0.012, 0.012, '#7a4a2a', 4);
  },

  stove(m, w, d, h) {
    const top = h * 0.82, front = cupboard(m, w, d, top, '#f25f5c', null, null, '#fff8ee');
    // Oven door with a warm window, and knobs above it.
    m.panel(0, top * 0.4, front - 0.005, w * 0.84, top * 0.56, 0.03, '#ff8f80', 0.02);
    m.panel(0, top * 0.36, front + 0.024, w * 0.6, top * 0.32, 0.01, '#5a2f3f');
    m.sticker([[-0.28, 0.22], [0.28, 0.22], [0.28, 0.36], [-0.28, 0.36]].map(([x, y]) => [x * w, y * top]), front + 0.041, '#ffb347');
    m.rod([-w * 0.34, top * 0.6, d / 2 - 0.02], [w * 0.34, top * 0.6, d / 2 - 0.02], 0.02, 0.02, '#ffffff', 6);
    for (const x of [-0.36, -0.12, 0.12, 0.36]) m.rod([x * w, top * 0.79, front - 0.01], [x * w, top * 0.79, front + 0.04], 0.045, 0.035, '#ffe14d', 6);
    m.crate(0, (top + h) / 2, -d / 2 + 0.03, w, h - top, 0.06, '#fff8ee', 0.02);
    // Two rings: a pan with an egg on one, a pot on the other.
    for (const x of [-1, 1]) m.post(x * w * 0.25, top - 0.005, 0.02, w * 0.21, w * 0.2, 0.018, '#3b3a5c', 1, 12);
    m.shell(-w * 0.25, 0.02, [[w * 0.14, w * 0.14, top + 0.013], [w * 0.19, w * 0.19, top + 0.06], [w * 0.17, w * 0.17, top + 0.06], [w * 0.15, w * 0.15, top + 0.035]], ['#4d5a8c', '#7a89c2', '#39446e'], { sides: 12, cap: '#39446e' });
    m.rod([-w * 0.16, top + 0.05, 0.1], [-w * 0.02, top + 0.06, d / 2 - 0.03], 0.02, 0.025, '#ff9f45', 6);
    m.slab(star(-w * 0.25, 0.02, w * 0.12, w * 0.095, 6), top + 0.04, top + 0.05, '#ffffff');
    m.blob(-w * 0.24, top + 0.05, 0.02, w * 0.05, 0.025, w * 0.05, '#ffc21f', { detail: [7, 3] });
    m.post(w * 0.25, top + 0.013, 0.02, w * 0.16, w * 0.17, h * 0.1, '#4ec3e0', 1, 12);
    m.post(w * 0.25, top + 0.013 + h * 0.1, 0.02, w * 0.18, w * 0.12, h * 0.025, '#8fe3f2', 1, 12);
    m.blob(w * 0.25, h * 0.965, 0.02, 0.03, 0.025, 0.03, '#ffe14d', { detail: [5, 3] });
  },

  sink(m, w, d, h) {
    const top = h * 0.74;
    cupboard(m, w, d, top, '#3f8fe0', '#7cc0ff', '#ffffff');
    // The worktop has a real hole with water in it.
    const tub = [w * 0.27, d * 0.32], off = -w * 0.17;
    m.shell(0, 0, [[w / 2, d / 2, top - 0.07], [w / 2, d / 2, top - 0.02], [w / 2 - 0.02, d / 2 - 0.02, top], [tub[0], tub[1], top, off, 0.03], [tub[0] - 0.02, tub[1] - 0.02, top - 0.07, off, 0.03]],
      ['#f4f8fb', '#f4f8fb', '#f4f8fb', '#a9bccb'], { corner: 0.04, sides: 16, cap: '#58cdf2' });
    m.shell(off, 0.03, [[tub[0] + 0.025, tub[1] + 0.025, top], [tub[0] + 0.015, tub[1] + 0.015, top + 0.015], [tub[0] - 0.005, tub[1] - 0.005, top + 0.015], [tub[0] - 0.005, tub[1] - 0.005, top - 0.01]], ['#b7c9d6', '#c9d8e3', '#b7c9d6'], { corner: 0.06, sides: 12 });
    for (const [x, z, r] of [[-0.1, 0.06, 0.05], [0.02, 0.1, 0.06], [0.11, 0.04, 0.045]]) m.blob(off + x, top - 0.06, z, r, r, r, '#ffffff', { detail: [6, 4] });
    // A big curved tap.
    const tz = -d / 2 + 0.07, high = h * 0.96, steel = '#ffb938';
    m.post(off, top, tz, 0.05, 0.04, 0.04, steel, 1, 8);
    m.rod([off, top + 0.02, tz], [off, high - 0.05, tz], 0.028, 0.028, steel, 8);
    m.rod([off, high - 0.055, tz - 0.005], [off, high - 0.005, tz + 0.06], 0.028, 0.028, steel, 8);
    m.rod([off, high - 0.005, tz + 0.04], [off, high - 0.02, tz + 0.19], 0.028, 0.028, steel, 8);
    m.rod([off, high, tz + 0.18], [off, high - 0.08, tz + 0.2], 0.03, 0.03, steel, 8);
    for (const [x, hex] of [[-1, '#f25f5c'], [1, '#3d7be0']]) m.blob(off + x * 0.13, top + 0.035, tz, 0.035, 0.035, 0.035, hex, { detail: [5, 3] });
    // Plates drying in a rack.
    const rack = w * 0.31;
    m.crate(rack, top + 0.015, 0.02, w * 0.28, 0.03, d * 0.66, '#ff9ecb', 0.01);
    ['#ffd84d', '#ffffff', '#8fe3c0'].forEach((hex, i) => m.rod([rack - 0.08 + i * 0.08, top + 0.12, 0.02], [rack - 0.05 + i * 0.08, top + 0.13, 0.02], 0.115, 0.1, hex, 10));
  },

  counter(m, w, d, h) {
    const top = h * 0.76;
    cupboard(m, w, d, top, '#58b85c', '#9be08a', '#fff3d0', '#f7d9a6');
    // A chopping board with a carrot and tomatoes.
    const bx = -w * 0.2;
    m.crate(bx, top + 0.02, 0.04, w * 0.5, 0.04, d * 0.64, '#b8743c', 0.015);
    const y = top + 0.04;
    m.rod([bx - w * 0.2, y + 0.03, 0.12], [bx + w * 0.04, y + 0.045, 0.04], 0.012, 0.05, '#ff8a2b', 8);
    for (const a of [-0.5, 0.1, 0.6]) m.blob(bx + w * 0.09, y + 0.05, 0.02 + a * 0.05, 0.06, 0.02, 0.022, '#3fae5a', { turn: a * 0.9, detail: [5, 3] });
    for (const x of [0.1, 0.17]) m.post(bx + w * x, y, 0.14, 0.035, 0.035, 0.018, '#ffa650', 1, 8);
    for (const [x, z] of [[-0.14, -0.06], [-0.04, -0.07]]) {
      m.blob(bx + w * x, y + 0.04, z, 0.055, 0.045, 0.055, '#f2423f', { detail: [7, 4] });
      m.decal(star(bx + w * x, z, 0.035, 0.012), y + 0.087, '#3fae5a');
    }
    // A mixing bowl with batter, and a pot of spoons.
    const cx = w * 0.27, r = w * 0.185;
    m.shell(cx, 0.06, [[r * 0.5, r * 0.5, top], [r * 0.92, r * 0.92, top + h * 0.07], [r, r, top + h * 0.14], [r * 0.88, r * 0.88, top + h * 0.14], [r * 0.8, r * 0.8, top + h * 0.1]], ['#4a7fe0', '#6fa0ff', '#cfe0ff', '#4a7fe0'], { sides: 12, cap: '#fff0b8' });
    m.disc(cx, top + h * 0.1 + 0.008, 0.06, r * 0.4, r * 0.34, '#ffdb70', 8);
    m.rod([cx + 0.01, top + h * 0.09, 0.07], [cx + r * 0.7, h * 0.975, -0.04], 0.018, 0.022, '#c98f5a', 6);
    m.post(w * 0.1, top, -d / 2 + 0.09, 0.055, 0.065, h * 0.12, '#ff6fa8', 1, 8);
    for (const [x, hex] of [[-0.03, '#ffd84d'], [0.03, '#a98bff']]) {
      m.pipe([w * 0.1 + x * 0.5, top + 0.05, -d / 2 + 0.09], [w * 0.1 + x * 1.3, h * 0.94, -d / 2 + 0.08], 0.013, 0.013, hex, 5);
      m.blob(w * 0.1 + x * 1.4, h * 0.95, -d / 2 + 0.08, 0.03, h * 0.045, 0.02, hex, { detail: [5, 3] });
    }
  },

  popcorn(m, w, d, h) {
    const a = w / 2, base = h * 0.4, roof = h * 0.74, red = '#f2423f', cream = '#fff6e0';
    // A cart with stripes, wheels at the sides and a see-in box of popcorn.
    const stripes = [red, red, cream, cream];
    m.shell(0, 0, [[a * 0.74, d * 0.37, h * 0.09], [a * 0.82, d * 0.41, base]], [stripes], { corner: 0.05, sides: 16 });
    m.block(0, base, 0, w * 0.94, h * 0.04, d * 0.94, '#ffc83d', 0);
    for (const x of [-1, 1]) {
      m.rod([x * a * 0.76, h * 0.115, 0.03], [x * (a - 0.012), h * 0.115, 0.03], h * 0.115, h * 0.115, '#ffc83d', 10);
      m.rod([x * a * 0.9, h * 0.115, 0.03], [x * a, h * 0.115, 0.03], h * 0.05, h * 0.05, red, 6);
    }
    m.pipe([0, 0, d * 0.28], [0, h * 0.1, d * 0.28], 0.03, 0.03, '#5a4a66', 6);
    m.block(0, (base + roof) / 2, -d * 0.3, w * 0.6, roof - base, 0.03, '#ffe9a0', 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.crate(x * a * 0.62, (base + roof) / 2, z * d * 0.31, 0.035, roof - base, 0.035, red);
    m.blob(0, base + h * 0.05, 0, a * 0.66, h * 0.13, d * 0.33, '#ffd75e', { detail: [9, 5] });
    const puff = (x, y, z, r, hex) => m.blob(x, y, z, r, r * 0.85, r, hex, { detail: [6, 4] });
    for (const [x, y, z] of [[-0.42, 0.07, 0.24], [-0.12, 0.1, 0.28], [0.24, 0.08, 0.27], [0.48, 0.05, 0.2]]) puff(x * a, base + h * y, z * d, a * 0.2, x < 0 ? '#fff6d0' : '#ffeb9c');
    // A striped roof with a huge puff of popcorn on it.
    m.shell(0, 0, [[a * 0.9, d * 0.45, roof - 0.02], [a, d / 2, roof - 0.02], [a, d / 2, roof + h * 0.035], [a * 0.5, d * 0.25, roof + h * 0.13]], [red, [red, cream], [red, cream]], { sides: 16, cap: red });
    const t = roof + h * 0.17;
    for (const [x, y, z, r] of [[-0.22, 0, 0.1, 0.26], [0.24, 0, 0.1, 0.26], [0, 0, -0.22, 0.27], [0, 0.045, 0.02, 0.28]]) puff(x * a, t + h * y, z * a, r * a, y ? '#fff6d0' : '#ffe27a');
  },
};

export const GLOW = { popcorn: glowAt('popcorn', 0, 0.58, 0.2, '#ffd978') };
