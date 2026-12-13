// Bathroom furniture.
// Every size is a share of w, d and h, or small enough to fit any of them. Backs are at -z, fronts at +z.

export const MODELS = {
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

  bathtub(m, w, d, h) {
    const a = w / 2, b = d / 2, rim = h * 0.82, c = b * 0.8;
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.blob(x * a * 0.62, h * 0.09, z * b * 0.56, 0.1, h * 0.09, 0.1, '#ffb938', { detail: [6, 3] });
    m.shell(0, 0, [[a * 0.76, b * 0.68, h * 0.1], [a * 0.88, b * 0.84, h * 0.3], [a * 0.93, b * 0.91, rim - 0.06], [a, b, rim - 0.04], [a - 0.04, b - 0.04, rim + 0.02], [a - 0.13, b - 0.13, rim + 0.02], [a - 0.17, b - 0.17, rim - 0.02], [a - 0.2, b - 0.2, rim - 0.1]],
      ['#ff8fc0', '#ff9ecb', '#ffffff', '#ffffff', '#ffffff', '#dfeaf2', '#c5dbe8'], { corner: c, sides: 16, cap: '#4ccbf0' });
    const y = rim - 0.1;
    for (const [x, z, r] of [[0.25, 0.2, 0.16], [0.02, -0.3, 0.12]]) m.disc(x * a, y + 0.008, z * b, r, r * 0.6, '#a5ecff', 10);
    // Bubbles at one end, a little boat at the other, taps at the side.
    for (const [x, z, r, hex] of [[-0.58, -0.25, 0.17, '#ffffff'], [-0.42, 0.2, 0.19, '#ffffff'], [-0.66, 0.22, 0.13, '#e3f6ff'], [-0.18, 0.14, 0.1, '#ffffff'], [-0.48, -0.02, 0.2, '#ffffff']]) m.blob(x * a, y + r * 0.3, z * b, r, r * 0.8, r, hex, { detail: [7, 4] });
    m.blob(a * 0.36, y + 0.02, b * 0.1, 0.16, 0.06, 0.09, '#ff6f61', { detail: [7, 4] });
    m.rod([a * 0.36, y + 0.05, b * 0.1], [a * 0.36, y + 0.21, b * 0.1], 0.012, 0.012, '#c98f5a', 5);
    m.plate([[0.02, 0.08], [0.14, 0.08], [0.02, 0.2]].map(([u, v]) => [a * 0.36 + u, y + v]), b * 0.1 - 0.01, b * 0.1 + 0.01, '#ffe14d');
    const tx = a - 0.085;
    m.rod([tx, rim, 0], [tx, h * 0.92, 0], 0.04, 0.035, '#ffb938', 8);
    m.rod([tx + 0.02, h * 0.92, 0], [tx - 0.2, h * 0.91, 0], 0.035, 0.035, '#ffb938', 8);
    for (const [z, hex] of [[-0.2, '#3d7be0'], [0.2, '#f25f5c']]) {
      m.post(tx, rim + 0.01, z, 0.025, 0.025, h * 0.07, '#ffb938', 1, 6);
      m.blob(tx, rim + h * 0.1, z, 0.05, 0.035, 0.05, hex, { detail: [6, 3] });
    }
  },

  shower(m, w, d, h) {
    const a = w / 2, b = d / 2, floor = h * 0.07;
    m.shell(0, 0, [[a, b, 0], [a, b, floor], [a - 0.03, b - 0.03, floor + 0.03], [a - 0.1, b - 0.1, floor + 0.03], [a - 0.13, b - 0.13, floor - 0.02]], ['#e3edf5', '#ffffff', '#ffffff', '#cfdfea'], { corner: 0.12, sides: 16, cap: '#a5e6fa' });
    m.disc(0, floor - 0.012, 0.05, 0.32, 0.3, '#d8f6ff', 14);
    m.disc(0, floor - 0.004, 0.05, 0.08, 0.08, '#6b87a3', 8);
    // A tiled wall at the back.
    const wall = -b + 0.05, high = h * 0.98, cols = 5, rows = 6, tile = (w - 0.1) / cols, tall = (high - floor - 0.05) / rows;
    m.block(0, (floor + high) / 2, wall, w - 0.04, high - floor, 0.08, '#2f9fc4', 0);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = (i - (cols - 1) / 2) * tile, y = floor + 0.03 + tall * (j + 0.5), s = tile / 2 - 0.012, t = tall / 2 - 0.012;
      m.sticker([[x - s, y - t], [x + s, y - t], [x + s, y + t], [x - s, y + t]], wall + 0.05, (i + j) % 2 ? '#8fe0f5' : '#ffffff');
    }
    // Pipe, big shower head and falling drops.
    const hz = b * 0.02, steel = '#ffb938';
    m.pipe([0, h * 0.42, wall + 0.09], [0, h * 0.95, wall + 0.09], 0.03, 0.03, steel, 6);
    m.rod([0, h * 0.94, wall + 0.07], [0, h * 0.94, hz], 0.03, 0.03, steel, 6);
    m.round(0, h * 0.87, hz, 0.21, 0.08, h * 0.07, steel, 1, 12);
    m.disc(0, h * 0.945, hz, 0.07, 0.07, '#ffd98a', 8);
    for (const [x, hex] of [[-0.16, '#f25f5c'], [0.16, '#3d7be0']]) m.rod([x, h * 0.45, wall + 0.04], [x, h * 0.45, wall + 0.14], 0.06, 0.05, hex, 8);
    m.pipe([-0.18, h * 0.45, wall + 0.08], [0.18, h * 0.45, wall + 0.08], 0.025, 0.025, steel, 6);
    [[-0.12, 0.06, 0.74], [0.1, 0.1, 0.68], [0, -0.1, 0.6], [-0.1, -0.04, 0.46], [0.12, -0.02, 0.4], [0, 0.12, 0.5], [-0.06, 0.1, 0.28], [0.08, 0.04, 0.22]].forEach(([x, z, y]) => m.blob(x, h * y, hz + z, 0.028, 0.075, 0.028, '#5cc9f5', { detail: [5, 3] }));
    // A curtain on a rail, pushed to the left.
    const rail = h - 0.02, cx = -a + 0.06;
    m.rod([cx, rail - 0.01, wall], [cx, rail - 0.01, b - 0.05], 0.02, 0.02, steel, 6);
    m.rod([cx, floor, b - 0.06], [cx, rail, b - 0.06], 0.025, 0.025, steel, 6);
    for (let i = 0; i < 6; i++) m.shell(cx + (i % 2 ? 0.015 : -0.005), -b + 0.2 + i * 0.12, [[0.05, 0.075, floor + 0.06], [0.045, 0.07, rail - 0.03]], [i % 2 ? '#ffffff' : '#ff7bb0'], { sides: 6, cap: i % 2 ? '#ffffff' : '#ff7bb0' });
  },

  basin(m, w, d, h) {
    const top = h * 0.8, a = w / 2, b = d / 2;
    // A round bowl on a foot, unlike the kitchen sink.
    m.shell(0, -0.02, [[a * 0.42, b * 0.66, 0], [a * 0.4, b * 0.62, h * 0.05], [a * 0.22, b * 0.4, h * 0.14], [a * 0.2, b * 0.38, h * 0.45], [a * 0.3, b * 0.5, h * 0.56]], ['#ff9ecb', '#ffb9da', '#ffb9da', '#ff9ecb'], { sides: 12 });
    m.shell(0, 0, [[a * 0.3, b * 0.5, h * 0.52], [a * 0.8, b * 0.86, h * 0.64], [a, b, top - 0.03], [a * 0.97, b * 0.95, top + 0.01], [a * 0.8, b * 0.66, top + 0.01, 0, b * 0.14], [a * 0.72, b * 0.58, top - 0.06, 0, b * 0.14]],
      ['#ffb9da', '#ffc9e2', '#ffffff', '#ffffff', '#d5e6f2'], { sides: 16, cap: '#5fd2f2' });
    m.disc(-a * 0.2, top - 0.052, b * 0.2, 0.12, 0.05, '#b5f0ff', 8);
    const tz = -b * 0.64, steel = '#ffb938';
    m.rod([0, top, tz], [0, h * 0.95, tz], 0.04, 0.035, steel, 8);
    m.rod([0, h * 0.96, tz - 0.02], [0, h * 0.93, tz + 0.17], 0.035, 0.03, steel, 8);
    for (const [x, hex] of [[-1, '#f25f5c'], [1, '#3d7be0']]) m.blob(x * 0.12, top + 0.035, tz + 0.01, 0.04, 0.035, 0.04, hex, { detail: [6, 3] });
    // Soap with bubbles on the left, a cup of toothbrushes on the right.
    m.blob(-a * 0.62, top + 0.03, -b * 0.46, 0.085, 0.035, 0.05, '#8fe36a', { detail: [7, 3] });
    for (const [x, y, z, r] of [[-0.5, 0.05, -0.3, 0.035], [-0.72, 0.06, -0.3, 0.03], [-0.58, 0.09, -0.5, 0.032], [-0.4, 0.03, 0.02, 0.05]]) m.blob(a * x, top + y - 0.01, b * z, r, r, r, '#f2fbff', { detail: [6, 3] });
    m.post(a * 0.6, top, -b * 0.46, 0.045, 0.055, h * 0.1, '#7a5cff', 1, 8);
    for (const [x, hex] of [[-0.02, '#ffd84d'], [0.03, '#ff5f8f']]) {
      m.pipe([a * 0.6 + x, top + 0.03, -b * 0.46], [a * 0.6 + x * 2.4, h * 0.96, -b * 0.46], 0.011, 0.011, hex, 5);
      m.crate(a * 0.6 + x * 2.4, h * 0.97, -b * 0.46, 0.035, h * 0.045, 0.03, '#ffffff');
    }
  },

  towels(m, w, d, h) {
    const a = w / 2, back = -d / 2 + 0.11, wood = '#e8a04f';
    // A wooden frame with two towels over the bar.
    for (const x of [-1, 1]) {
      m.pipe([x * (a - 0.04), 0, back], [x * (a - 0.04), h * 0.95, back], 0.035, 0.035, wood, 8);
      m.blob(x * (a - 0.04), h * 0.96, back, 0.04, 0.04, 0.04, '#ffd84d', { detail: [6, 4] });
      m.crate(x * (a - 0.04), 0.03, back, 0.07, 0.06, 0.2, wood);
    }
    for (const y of [0.14, 0.88]) m.pipe([-a + 0.04, h * y, back], [a - 0.04, h * y, back], 0.025, 0.025, wood, 6);
    for (const [x, low, hex, band] of [[-0.23, 0.36, '#4ec3e0', '#ffffff'], [0.23, 0.46, '#ff7bb0', '#fff0a0']]) {
      m.block(x * w, h * (0.93 + low) / 2, back, w * 0.4, h * (0.93 - low), 0.13, hex, 0.04);
      for (const y of [0.05, 0.12]) m.block(x * w, h * (low + y), back, w * 0.405, h * 0.035, 0.14, band, 0);
    }
    // A basket of rolled towels.
    const bz = d / 2 - 0.15, weave = ['#c98f5a', '#e0ab74'];
    m.shell(0, bz, [[a * 0.68, 0.11, 0], [a * 0.84, 0.145, h * 0.2], [a * 0.86, 0.15, h * 0.24], [a * 0.76, 0.115, h * 0.24], [a * 0.74, 0.11, h * 0.18]], [weave, '#a8703f', '#c98f5a', '#8a5a34'], { corner: 0.09, sides: 16, cap: '#8a5a34' });
    ['#ffd84d', '#8fe3c0', '#a98bff', '#ff8f75'].forEach((hex, i) => {
      const x = (i - 1.5) * a * 0.36;
      m.post(x, h * 0.16, bz, a * 0.165, a * 0.165, h * 0.2, hex, 1, 10);
      m.disc(x, h * 0.36 + 0.007, bz, a * 0.1, a * 0.1, '#ffffff', 8);
      m.disc(x, h * 0.36 + 0.014, bz, a * 0.05, a * 0.05, hex, 6);
    });
  },

  duck(m, w, d, h) {
    const body = '#ffd92e', wing = '#ffb81f', beak = '#ff7a2b';
    m.blob(0, h * 0.28, -d * 0.04, w * 0.42, h * 0.28, d * 0.43, body, { detail: [11, 6] });
    m.blob(0, h * 0.45, -d * 0.36, w * 0.14, h * 0.17, d * 0.1, body, { tilt: -0.6, detail: [6, 4] });
    for (const x of [-1, 1]) {
      m.blob(x * w * 0.38, h * 0.33, -d * 0.08, w * 0.1, h * 0.15, d * 0.25, wing, { tilt: 0.25, detail: [7, 4] });
      m.blob(x * w * 0.14, h * 0.8, d * 0.29, w * 0.05, h * 0.065, d * 0.04, '#2c2446', { detail: [6, 4] });
      m.blob(x * w * 0.15, h * 0.825, d * 0.325, w * 0.016, h * 0.02, d * 0.015, '#ffffff', { detail: [4, 3] });
    }
    m.blob(0, h * 0.73, d * 0.1, w * 0.28, h * 0.25, d * 0.24, body, { detail: [10, 6] });
    m.blob(0, h * 0.67, d * 0.36, w * 0.16, h * 0.05, d * 0.135, beak, { detail: [8, 4] });
    m.blob(0, h * 0.62, d * 0.33, w * 0.12, h * 0.04, d * 0.1, '#e85f1c', { detail: [7, 3] });
    m.blob(0, h * 0.94, d * 0.06, w * 0.05, h * 0.04, d * 0.09, wing, { tilt: 0.5, detail: [5, 3] });
  },
};

// Nothing in this group glows.
export const GLOW = {};
