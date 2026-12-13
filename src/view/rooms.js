// Turns one room into one geometry: floor, walls with door gaps, and in walk mode the pieces
// above the doors, door frames and a ceiling.
//
// A room's walls lie inside its own cells, from the room edge inwards, so two joined rooms each
// have their own wall to paint.
//
// Walls are cut into a grid of columns and rows. All pieces of a wall use the same cuts, also around
// its doors, because pieces that share only part of an edge can let a thin line of background through.
import { WALL_T, WALL_H, DOOR_H } from '../model/layout.js';
import { color, createMesher } from './mesh.js';
import { createPaint } from './paint.js';
import { patternStyle, patternTexture, PLAIN_UV } from './patterns.js';

export const BUILD_WALL_H = 0.7;
const OUTLINE = 0.08; // dark rim on top of the low walls, so rooms stay apart on a small screen
const SKIRT = 0.14;
const INK = '#43386b';
const TRIM = '#fff8ec';
const CEILING = '#fffdf6';
const SINK = 0.05; // walls reach below the floor and above the ceiling, so no light shows at the seams
const REPEAT = WALL_H / 4; // one row of wall pattern; a low wall shows one whole row
export const FRAME_W = 0.07; // door frames lie over the edge of the wall around them ...
export const FRAME_T = 0.02; // ... and stand out this far from it
// In walk mode walls end halfway under the frame. Ending right at the opening, their edge would lie in
// the surface of the frame's inside, and rounding would let the wall's colour through in a thin line.
const TUCK = FRAME_W / 2;

const plain = createPaint();
let patterned = null;
// Two materials for all rooms. Reading a texture takes time for every pixel of a room, so only
// rooms with a pattern do. The texture is made on first use.
export function roomMaterial({ wallPattern, floorPattern }) {
  if (wallPattern === 'plain' && floorPattern === 'plain') return plain;
  patterned ??= createPaint({ map: patternTexture() });
  return patterned;
}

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

const cuts = (values) => [...new Set(values.map(round))].sort((a, b) => a - b);
const pairs = (list) => list.slice(1).map((v, i) => [list[i], v]);

/**
 * `room` only needs w, d; coordinates are relative to the room corner.
 * `look`: wall and floor as #rrggbb, wallPattern and floorPattern.
 * `light(x, y, z, normal)` gives how much brighter than usual a point is, per colour; null for none.
 */
export function roomGeometry({ w, d }, solids, look, mode, light = null) {
  const m = createMesher();
  const walk = mode === 'walk';
  const t = WALL_T;

  // Every face goes through here: its colour, its light and its place in the pattern texture.
  function face(points, facing, paint, places) {
    let paints = Array.isArray(paint) ? paint : points.map(() => paint);
    if (light) {
      paints = paints.map((c, i) => {
        const l = light(...points[i], facing);
        return { r: c.r * l[0], g: c.g * l[1], b: c.b * l[2] };
      });
    }
    m.face(points, facing, paints, places ?? points.map(() => PLAIN_UV));
  }

  // Floor. Plain paint gets a soft checker for a sense of size; darker edges stand in for shading.
  const ground = patternStyle(look.floorPattern, look.floor), step = light ? 0.5 : 1;
  for (let x = 0; x < w; x += step) for (let z = 0; z < d; z += step) {
    const cx = Math.floor(x), cz = Math.floor(z);
    const tone = ground.gain * (ground.plain && (cx + cz) % 2 === 0 ? 0.9 : 1);
    const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
    face(
      corners.map(([px, pz]) => [px, 0, pz]), [0, 1, 0],
      corners.map(([px, pz]) => color(look.floor, tone * (px === 0 || pz === 0 || px === w || pz === d ? 0.8 : 1))),
      corners.map(([px, pz]) => ground.uv(px - cx, 1 - (pz - cz))),
    );
  }

  const paper = patternStyle(look.wallPattern, look.wall);
  const trim = color(TRIM), ink = color(INK), cap = color(look.wall), outside = color(look.wall, 0.8);
  const top = walk ? WALL_H + SINK : BUILD_WALL_H;
  // Darker towards the floor.
  const shade = (y) => color(look.wall, paper.gain * (y >= top ? 1 : round(0.86 + (0.14 * Math.max(y, 0)) / top)));
  // Plain paper in daylight has nothing to show between its ends.
  const whole = paper.plain && !light;
  const rows = cuts(walk ? [SKIRT, ...(whole ? [] : [REPEAT, REPEAT * 2, REPEAT * 3]), DOOR_H + TUCK, WALL_H, top] : [-SINK, top]);

  for (const [name, side] of Object.entries(SIDES)) {
    const length = side.length(w, d), at = side.at(w, d), outward = side.inward.map((v) => -v), back = side.along.map((v) => -v);
    const flat = (a, b, v, y0, y1, facing, paint) => face([at(a, v, y0), at(b, v, y0), at(b, v, y1), at(a, v, y1)], facing, paint);
    const strip = (a, b, v0, v1, y, facing, paint) => face(
      [at(Math.max(a, v0), v0, y), at(Math.min(b, length - v0), v0, y), at(Math.min(b, length - v1), v1, y), at(Math.max(a, v1), v1, y)], facing, paint);
    // The side of a door opening, from depth v0 to v1.
    const post = (u, v0, v1, y0, y1, facing) => face([at(u, v0, y0), at(u, v1, y0), at(u, v1, y1), at(u, v0, y1)], facing, trim);
    const solid = solids[name], gaps = pairs(solid).map(([p, q]) => [p[1], q[0]]);
    const holes = walk ? gaps.map(([p, q]) => [p - TUCK, q + TUCK]) : gaps;

    // The painted side. The pattern is stretched a little so a whole number of repeats fits the wall.
    const inner = length - t * 2, repeats = Math.round(inner / REPEAT), wide = inner / repeats;
    const columns = cuts([t, length - t, ...holes.flat(), ...(whole ? [] : Array.from({ length: repeats }, (_, i) => t + i * wide))]);
    for (const [a, b] of pairs(columns)) {
      const middle = (a + b) / 2, inDoor = holes.some(([p, q]) => middle > p && middle < q);
      if (inDoor && !walk) continue;
      const repeat = Math.floor((middle - t) / wide);
      for (const [y0, y1] of pairs(rows)) {
        if (inDoor && y1 <= round(DOOR_H + TUCK)) continue;
        const row = Math.min(3, Math.max(0, Math.floor((y0 + y1) / 2 / REPEAT)));
        const place = (u, y) => paper.uv((u - t) / wide - repeat, y / REPEAT - row);
        face([at(a, t, y0), at(b, t, y0), at(b, t, y1), at(a, t, y1)], side.inward,
          [shade(y0), shade(y0), shade(y1), shade(y1)], [place(a, y0), place(b, y0), place(b, y1), place(a, y1)]);
      }
      if (walk && !inDoor) flat(a, b, t, -SINK, SKIRT, side.inward, trim);
    }

    if (!walk) {
      for (const [a, b] of solid) {
        flat(a, b, 0, -SINK, top, outward, outside);
        strip(a, b, 0, OUTLINE, top, [0, 1, 0], ink);
        strip(a, b, OUTLINE, t, top, [0, 1, 0], cap);
        if (a > 0) post(a, 0, t, -SINK, top, back);
        if (b < length) post(b, 0, t, -SINK, top, side.along);
      }
    } else if (name === 'n' || name === 'w') {
      // A doorway's frame goes through both rooms' walls in one piece, so there is no seam halfway.
      // Of the two rooms, the one with the doorway in its north or west wall draws it. The outsides
      // of the walls are left out: there is no way to get there on foot, and seen edge-on in a
      // doorway they showed as a thin line.
      const near = t + FRAME_T, far = -near;
      for (const [p, q] of gaps) {
        const head = DOOR_H + FRAME_W;
        for (const [y0, y1] of [[-SINK, DOOR_H / 2], [DOOR_H / 2, DOOR_H]]) {
          post(p, far, near, y0, y1, side.along);
          post(q, far, near, y0, y1, back);
        }
        face([at(p, far, DOOR_H), at(q, far, DOOR_H), at(q, near, DOOR_H), at(p, near, DOOR_H)], [0, -1, 0], trim);
        for (const [v, wall, facing] of [[near, t, side.inward], [far, -t, outward]]) {
          for (const [a, b] of [[p - FRAME_W, p], [q, q + FRAME_W]]) {
            flat(a, b, v, -SINK, DOOR_H / 2, facing, trim);
            flat(a, b, v, DOOR_H / 2, DOOR_H, facing, trim);
          }
          for (const [a, b] of [[p - FRAME_W, p], [p, q], [q, q + FRAME_W]]) {
            flat(a, b, v, DOOR_H, head, facing, trim);
            face([at(a, wall, head), at(b, wall, head), at(b, v, head), at(a, v, head)], [0, 1, 0], trim);
          }
          for (const [u, out] of [[p - FRAME_W, back], [q + FRAME_W, side.along]]) {
            for (const [y0, y1] of [[-SINK, DOOR_H / 2], [DOOR_H / 2, DOOR_H], [DOOR_H, head]]) post(u, wall, v, y0, y1, out);
          }
        }
      }
    }
  }

  if (walk) {
    // In the evening the ceiling needs corners in between to show the glow of a lamp.
    const tile = light ? 1 : Math.max(w, d);
    for (let x = 0; x < w; x += tile) for (let z = 0; z < d; z += tile) {
      const x1 = Math.min(w, x + tile), z1 = Math.min(d, z + tile);
      face([[x, WALL_H, z], [x1, WALL_H, z], [x1, WALL_H, z1], [x, WALL_H, z1]], [0, -1, 0], color(CEILING));
    }
  }
  return m.build();
}
