// Wall and floor patterns: one texture with a tile for each, so a room with a patterned wall and a
// different patterned floor is still one draw call. The texture only holds how bright the paint is
// at each point; the paint itself is in the vertex colours.
//
// A tile shows one repeat with a rim that continues the pattern, so filtering at a tile's edge
// reads more of the same pattern. The smaller versions used from a distance stop while that rim is
// still a pixel wide; after that, neighbouring tiles would mix.
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from '../../vendor/three/three.module.js';
import { ViewError } from './errors.js';

const REPEAT = 192, RIM = 32, TILE = REPEAT + RIM * 2, COLUMNS = 4, ROWS = 3;
const LEVELS = 6; // the rim is 32, 16, 8, 4, 2 and 1 pixels wide

// How bright the darker tone is. Very dark paint gets lighter shapes, other paint gets darker ones.
const ON_LIGHT = 0.68, ON_DARK = 0.42, DARK_PAINT = 0.15;

const { abs, hypot, min, max, cos, sin, PI } = Math;

// Signed distance to each shape, negative inside, for x and y from -0.5 to 0.5 with y up.
const SHAPES = {
  stripes: (x) => abs(x) - 0.25,
  dots: (x, y) => hypot(x, y) - 0.26,
  checks: (x, y) => (x * y > 0 ? 1 : -1) * min(abs(x), abs(y), 0.5 - abs(x), 0.5 - abs(y)),
  stars(x, y) {
    // Folds the star onto one of its ten equal slices, then measures to that slice's edge.
    const turn = PI / 5, angle = abs(((Math.atan2(x, y + 0.02) + 11 * turn) % (2 * turn)) - turn), r = hypot(x, y + 0.02);
    const outer = 0.4, inner = 0.19;
    const px = r * sin(angle), py = r * cos(angle);
    const ex = inner * sin(turn), ey = inner * cos(turn) - outer;
    return (ex * (py - outer) - ey * px) / hypot(ex, ey) - 0.015;
  },
  hearts(x, y) {
    // A square standing on its corner with a round lobe on each upper side.
    const s = 0.19, cx = abs(x), cy = y + 0.05;
    const square = (cx + abs(cy)) / Math.SQRT2 - s;
    const lobe = hypot(cx - s / Math.SQRT2, cy - s / Math.SQRT2) - s;
    return min(square, lobe);
  },
};
const NAMES = ['plain', ...Object.keys(SHAPES)];

const smooth = (t) => { const c = max(0, min(1, t)); return c * c * (3 - 2 * c); };

// How much of the shape covers each point of one repeat, from 0 to 1.
function cover(shape) {
  const out = new Float32Array(REPEAT * REPEAT), edge = 2 / REPEAT;
  for (let y = 0; y < REPEAT; y++) for (let x = 0; x < REPEAT; x++) {
    out[y * REPEAT + x] = smooth(0.5 - shape((x + 0.5) / REPEAT - 0.5, (y + 0.5) / REPEAT - 0.5) / (2 * edge));
  }
  return out;
}

function makeAtlas() {
  const width = TILE * COLUMNS, height = TILE * ROWS;
  const pixels = new Uint32Array(width * height).fill(0xffffffff), grey = (v) => (0xff000000 | (v * 0x010101)) >>> 0;
  const top = { width, height, data: new Uint8Array(pixels.buffer) };
  for (const [i, name] of NAMES.entries()) {
    if (name === 'plain') continue;
    const mask = cover(SHAPES[name]);
    for (const onDark of [false, true]) {
      const slot = i + (onDark ? NAMES.length - 1 : 0);
      const left = (slot % COLUMNS) * TILE, bottom = Math.floor(slot / COLUMNS) * TILE;
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const m = mask[((y + REPEAT - RIM) % REPEAT) * REPEAT + ((x + REPEAT - RIM) % REPEAT)];
        pixels[(bottom + y) * width + left + x] = grey(Math.round(255 * (onDark ? ON_DARK + (1 - ON_DARK) * m : 1 - (1 - ON_LIGHT) * m)));
      }
    }
  }
  const levels = [top];
  while (levels.length < LEVELS) {
    const from = levels.at(-1), w = from.width / 2, h = from.height / 2, small = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = (y * 2 * from.width + x * 2) * 4, b = a + from.width * 4;
      small[y * w + x] = grey(Math.round((from.data[a] + from.data[a + 4] + from.data[b] + from.data[b + 4]) / 4));
    }
    levels.push({ width: w, height: h, data: new Uint8Array(small.buffer) });
  }
  return levels;
}

export function patternTexture() {
  const levels = makeAtlas();
  const texture = new DataTexture(levels[0].data, levels[0].width, levels[0].height);
  texture.mipmaps = levels;
  texture.generateMipmaps = false;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.colorSpace = NoColorSpace; // brightness, not colour
  texture.needsUpdate = true;
  return texture;
}

// How to draw a paint with a pattern: `gain` goes into the vertex colours and `uv(x, y)` gives the
// texture position for a place in one repeat. Values a little outside 0..1 land in the rim.
export function patternStyle(name, hex) {
  const i = NAMES.indexOf(name);
  if (i < 0) throw new ViewError('BAD_INPUT', `No picture for the pattern "${String(name)}"`);
  if (i === 0) return { plain: true, gain: 1, uv: () => PLAIN_UV };
  const { r, g, b } = new Color(hex), onDark = r * 0.2126 + g * 0.7152 + b * 0.0722 < DARK_PAINT;
  const slot = i + (onDark ? NAMES.length - 1 : 0), column = slot % COLUMNS, row = Math.floor(slot / COLUMNS);
  return {
    plain: false,
    gain: onDark ? 1 / ON_DARK : 1,
    uv: (x, y) => [(column + (RIM + x * REPEAT) / TILE) / COLUMNS, (row + (RIM + y * REPEAT) / TILE) / ROWS],
  };
}

export const PLAIN_UV = [0.5 / COLUMNS, 0.5 / ROWS]; // the middle of the first, all white tile
