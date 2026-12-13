// Turns one room into one geometry: floor, walls with door gaps, and in walk mode the pieces
// above the doors and a ceiling.
//
// A room's walls lie inside its own cells, from the room edge inwards. Two joined rooms each have
// their own wall to paint, and faces that meet on the shared edge point in opposite directions, so
// at most one of them is drawn.
import { WALL_T, WALL_H, DOOR_H } from '../model/layout.js';
import { color, createMesher } from './mesh.js';

export const BUILD_WALL_H = 0.7;
const OUTLINE = 0.08; // dark rim on top of the low walls, so rooms stay apart on a small screen
const SKIRT = 0.14;
const INK = '#43386b';
const TRIM = '#fff8ec';
const CEILING = '#fffdf6';
const SINK = 0.05; // walls reach below the floor and above the ceiling, so no light shows at the seams

// `at(u, v, y)`: u runs along the wall, v from the room edge inwards.
const SIDES = {
  n: { length: (w) => w, at: () => (u, v, y) => [u, y, v], along: [1, 0, 0], inward: [0, 0, 1] },
  s: { length: (w) => w, at: (w, d) => (u, v, y) => [u, y, d - v], along: [1, 0, 0], inward: [0, 0, -1] },
  w: { length: (w, d) => d, at: () => (u, v, y) => [v, y, u], along: [0, 0, 1], inward: [1, 0, 0] },
  e: { length: (w, d) => d, at: (w) => (u, v, y) => [w - v, y, u], along: [0, 0, 1], inward: [-1, 0, 0] },
};

// Takes out floating-point noise, so a room that only moved gives the same numbers and is not rebuilt.
const round = (v) => Math.round(v * 1e4) / 1e4;

// The solid stretches of each wall, measured from the room corner and sorted. West and east
// walls come in shortened to fit between the others; they are stretched back to the full side here,
// because the faces below are cut to fit at the corners anyway.
export function solidsOf(room, segments) {
  const solids = { n: [], s: [], w: [], e: [] };
  for (const s of segments) {
    if (s.roomId !== room.id) continue;
    const sideways = s.side === 'n' || s.side === 's';
    const length = sideways ? room.w : room.d, origin = sideways ? room.x : room.z;
    const ends = (sideways ? [s.x0, s.x1] : [s.z0, s.z1]).map((v) => round(v - origin)).sort((a, b) => a - b);
    const near = WALL_T + 1e-6;
    solids[s.side].push([ends[0] <= near ? 0 : ends[0], ends[1] >= length - near ? length : ends[1]]);
  }
  for (const side in solids) solids[side].sort((a, b) => a[0] - b[0]);
  return solids;
}

// `room` only needs w, d; colours are #rrggbb. Coordinates are relative to the room corner.
export function roomGeometry({ w, d }, solids, wallHex, floorHex, mode) {
  const m = createMesher();
  const walk = mode === 'walk';
  const t = WALL_T;
  const top = walk ? WALL_H + SINK : BUILD_WALL_H;

  // Floor: a soft checker gives a sense of size; darker edges stand in for real shading.
  for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
    const tone = (x + z) % 2 ? 1 : 0.9;
    const shade = (px, pz) => color(floorHex, tone * (px === 0 || pz === 0 || px === w || pz === d ? 0.8 : 1));
    const corners = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]];
    m.face(corners.map(([px, pz]) => [px, 0, pz]), [0, 1, 0], corners.map(([px, pz]) => shade(px, pz)));
  }

  const low = color(wallHex, 0.86), high = color(wallHex), trim = color(TRIM), ink = color(INK), outside = color(wallHex, 0.8);
  for (const [name, side] of Object.entries(SIDES)) {
    const length = side.length(w, d), at = side.at(w, d), outward = side.inward.map((v) => -v), back = side.along.map((v) => -v);
    // A flat piece at depth v; its ends stop at the neighbouring walls.
    const sheet = (a, b, v, y0, y1, facing, c0, c1 = c0) => {
      const ua = Math.max(a, v), ub = Math.min(b, length - v);
      m.face([at(ua, v, y0), at(ub, v, y0), at(ub, v, y1), at(ua, v, y1)], facing, [c0, c0, c1, c1]);
    };
    const strip = (a, b, v0, v1, y, facing, paint) => m.face(
      [at(Math.max(a, v0), v0, y), at(Math.min(b, length - v0), v0, y), at(Math.min(b, length - v1), v1, y), at(Math.max(a, v1), v1, y)], facing, paint);
    const post = (u, y0, y1, facing) => m.face([at(u, 0, y0), at(u, t, y0), at(u, t, y1), at(u, 0, y1)], facing, trim);

    solids[name].forEach(([a, b], i) => {
      sheet(a, b, 0, -SINK, top, outward, outside);
      if (walk) {
        sheet(a, b, t, -SINK, SKIRT, side.inward, trim);
        sheet(a, b, t, SKIRT, top, side.inward, low, high);
      } else {
        sheet(a, b, t, -SINK, top, side.inward, low, high);
        strip(a, b, 0, OUTLINE, top, [0, 1, 0], ink);
        strip(a, b, OUTLINE, t, top, [0, 1, 0], high);
      }
      if (a > 0) post(a, -SINK, top, back);
      if (b < length) post(b, -SINK, top, side.along);
      const next = solids[name][i + 1];
      if (walk && next) {
        sheet(b, next[0], 0, DOOR_H, top, outward, outside);
        sheet(b, next[0], t, DOOR_H, top, side.inward, high);
        strip(b, next[0], 0, t, DOOR_H, [0, -1, 0], trim);
      }
    });
  }
  if (walk) m.face([[0, WALL_H, 0], [w, WALL_H, 0], [w, WALL_H, d], [0, WALL_H, d]], [0, -1, 0], color(CEILING));
  return m.build();
}
