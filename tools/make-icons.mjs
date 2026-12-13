// Draws the app icons: node tools/make-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const SKY = [0x7c, 0xc6, 0xf2], GRASS = [0x2f, 0x9e, 0x5b], WALL = [0xff, 0xfd, 0xf7], ROOF = [0xe8, 0x50, 0x5b];
const BRICK = [0xb9, 0x3a, 0x48], DOOR = [0x21, 0x76, 0xc7], SUN = [0xff, 0xc9, 0x3c];
const FINE = 4; // samples per pixel in each direction

// Shapes are distances to an edge, negative inside, on a canvas of 100 by 100.

const circle = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r;

const box = (x0, y0, x1, y1, r = 0) => (x, y) => {
  const dx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r;
  const dy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
};

/** A polygon made `r` fatter all around, which rounds its corners. */
const polygon = (points, r = 0) => (x, y) => {
  let near = Infinity;
  let inside = false;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points.at(i - 1);
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
  });
  return (inside ? -near : near) - r;
};

const either = (a, b) => (x, y) => Math.min(a(x, y), b(x, y));

/** From back to front. */
const SCENE = [
  [GRASS, circle(50, 178, 100)],
  [BRICK, box(65, 20, 75, 44, 1.5)],
  [WALL, box(25, 42, 75, 83, 3)],
  [ROOF, polygon([[50, 20], [82, 46], [18, 46]], 4.5)],
  [SUN, circle(50, 37, 5)],
  [SUN, box(30.5, 56, 40.5, 67, 2)],
  [SUN, box(59.5, 56, 69.5, 67, 2)],
  [DOOR, either(circle(50, 64, 6.5), box(43.5, 64, 56.5, 83))],
  [WALL, circle(53.4, 73, 1.3)],
];

/** `{ size, zoom, round }`: zoom shrinks the house, round cuts the corners off; without it the picture fills the square. */
function draw({ size, zoom = 1, round = 0 }) {
  const rgba = Buffer.alloc(size * size * 4);
  const card = box(0, 0, 100, 100, round);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      let seen = 0;
      for (let s = 0; s < FINE * FINE; s++) {
        const x = ((px + ((s % FINE) + 0.5) / FINE) / size) * 100;
        const y = ((py + (Math.floor(s / FINE) + 0.5) / FINE) / size) * 100;
        if (card(x, y) > 0) continue;
        const hx = 50 + (x - 50) / zoom;
        const hy = 50 + (y - 50) / zoom;
        const color = SCENE.findLast(([, shape]) => shape(hx, hy) <= 0)?.[0] ?? SKY;
        color.forEach((c, i) => { sum[i] += c; });
        seen++;
      }
      const at = (py * size + px) * 4;
      for (let i = 0; i < 3; i++) rgba[at + i] = seen ? Math.round(sum[i] / seen) : 0;
      rgba[at + 3] = Math.round((seen / (FINE * FINE)) * 255);
    }
  }
  return rgba;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(size, rgba) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8); // 8 bits each for red, green, blue and alpha
  const lines = Buffer.alloc(size * (size * 4 + 1)); // each line starts with its filter, 0 for none
  for (let y = 0; y < size; y++) rgba.copy(lines, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(lines, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const folder = new URL('../icons/', import.meta.url);
mkdirSync(folder, { recursive: true });
for (const [name, look] of Object.entries({
  'icon-180.png': { size: 180 }, // iOS rounds the corners itself and shows see-through parts as black
  'icon-192.png': { size: 192, round: 22 },
  'icon-512.png': { size: 512, round: 22 },
  'icon-maskable-512.png': { size: 512, zoom: 0.9 }, // Android may cut off all but a circle 80% as wide
})) writeFileSync(new URL(name, folder), png(look.size, draw(look)));
