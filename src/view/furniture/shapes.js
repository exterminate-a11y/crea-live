// Rounder shapes for furniture, added to a mesher from mesh.js. Everything still ends up in one geometry.
import { BufferGeometry, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, ShapeUtils, SphereGeometry, Vector2, Vector3 } from '../../../vendor/three/three.module.js';
import { itemKind } from '../../model/catalog.js';
import { color } from '../mesh.js';

const TURN = Math.PI * 2;
const UP = new Vector3(0, 1, 0);

/** A glow entry: a point given as shares of the item's w, h and d, and the colour of its light. */
export function glowAt(kind, x, y, z, hex) {
  const { w, d, h } = itemKind(kind);
  return Object.freeze({ x: x * w, y: y * h, z: z * d, color: hex });
}

// Outlines for plate() and slab(): lists of [u, v] points.
export function star(cu, cv, big, small, tips = 5) {
  return Array.from({ length: tips * 2 }, (_, i) => {
    const r = i % 2 ? small : big, a = Math.PI / 2 + (i / (tips * 2)) * TURN;
    return [cu + Math.cos(a) * r, cv + Math.sin(a) * r];
  });
}

export function heart(cu, cv, size) {
  return [[0, -0.5], [0.36, -0.16], [0.5, 0.14], [0.42, 0.38], [0.22, 0.46], [0, 0.28], [-0.22, 0.46], [-0.42, 0.38], [-0.5, 0.14], [-0.36, -0.16]]
    .map(([u, v]) => [cu + u * size, cv + v * size]);
}

// A doorway outline: straight sides from v0 and a round top that ends at v1.
export function arch(half, v0, v1, steps = 10, rise = half) {
  const points = [[-half, v0], [half, v0]];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    points.push([Math.cos(a) * half, v1 - rise + Math.sin(a) * rise]);
  }
  return points;
}

// Directions around a ring. With a corner size the ring is a rectangle with round corners, otherwise an oval.
function outline(hx, hz, sides, corner) {
  if (corner === undefined) {
    return Array.from({ length: sides }, (_, j) => [Math.cos((j / sides) * TURN) * hx, Math.sin((j / sides) * TURN) * hz]);
  }
  const r = Math.min(corner, hx, hz), points = [], per = sides / 4;
  for (let q = 0; q < 4; q++) {
    const mx = (q === 0 || q === 3 ? 1 : -1) * (hx - r), mz = (q < 2 ? 1 : -1) * (hz - r);
    for (let k = 0; k < per; k++) {
      const a = (q + k / (per - 1)) * (Math.PI / 2);
      points.push([mx + Math.cos(a) * r, mz + Math.sin(a) * r]);
    }
  }
  return points;
}

export function withShapes(m) {
  const position = [], normal = [], shade = [], index = [];

  function add(geometry, matrix, hex) {
    const base = position.length / 3, paint = color(hex);
    geometry.applyMatrix4(matrix);
    position.push(...geometry.attributes.position.array);
    normal.push(...geometry.attributes.normal.array);
    for (let i = 0; i < geometry.attributes.position.count; i++) shade.push(paint.r, paint.g, paint.b);
    for (const i of geometry.index.array) index.push(base + i);
  }

  const turned = ({ tilt = 0, turn = 0, roll = 0 }) => new Quaternion().setFromEuler(new Euler(tilt, turn, roll, 'YXZ'));

  // An egg shape with its own half size in each direction. tilt, turn and roll rotate it around x, y and z.
  function blob(cx, cy, cz, rx, ry, rz, hex, { detail = [8, 6], ...angles } = {}) {
    add(new SphereGeometry(1, ...detail), new Matrix4().compose(new Vector3(cx, cy, cz), turned(angles), new Vector3(rx, ry, rz)), hex);
  }

  // A round bar between two points.
  function rod(from, to, r0, r1, hex, sides = 8, open = false) {
    const a = new Vector3(...from), b = new Vector3(...to), along = b.clone().sub(a), length = along.length();
    const turn = new Quaternion().setFromUnitVectors(UP, along.normalize());
    add(new CylinderGeometry(r1, r0, length, sides, 1, open), new Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new Vector3(1, 1, 1)), hex);
  }

  // The same without its ends, for bars whose ends are out of sight.
  const pipe = (from, to, r0, r1, hex, sides) => rod(from, to, r0, r1, hex, sides, true);

  // A leg that may slant but still stands flat. Open at both ends.
  function leg([x0, y0, z0], [x1, y1, z1], r0, r1, hex, sides = 6) {
    shell(x0, z0, [[r0, r0, y0], [r1, r1, y1, x1 - x0, z1 - z0]], [hex], { sides });
  }

  // Like round(), without the underside.
  function post(cx, y, cz, bottom, top, height, hex, squash = 1, sides = 12) {
    shell(cx, cz, [[bottom, bottom * squash, y], [top, top * squash, y + height]], [hex], { sides, cap: hex });
  }

  // A box without an underside. Only its upper edges are cut off, so it needs fewer triangles than block().
  function crate(cx, cy, cz, sx, sy, sz, hex, bevel = 0) {
    const y0 = cy - sy / 2, y1 = cy + sy / 2, ring = (n, y) => [[sx / 2 - n, sz / 2 - n], [n - sx / 2, sz / 2 - n], [n - sx / 2, n - sz / 2], [sx / 2 - n, n - sz / 2]].map(([x, z]) => [cx + x, y, cz + z]);
    rise([ring(0, y0), ring(0, y1 - bevel), ...(bevel ? [ring(bevel, y1)] : [])], [0, 1, 0], [cx, cy, cz], hex);
  }

  // A door, drawer or button: a raised plate with sloping edges. back is where it touches what it sits on.
  function panel(cx, cy, back, sx, sy, thick, hex, bevel = Math.min(thick, sx / 4, sy / 4)) {
    const ring = (n, z) => [[sx / 2 - n, sy / 2 - n], [n - sx / 2, sy / 2 - n], [n - sx / 2, n - sy / 2], [sx / 2 - n, n - sy / 2]].map(([x, y]) => [cx + x, cy + y, z]);
    rise([ring(0, back), ring(bevel, back + thick)], [0, 0, 1], [cx, cy, back - thick], hex);
  }

  // The same, lying down and seen from above.
  function tile(cx, y0, cz, sx, sz, thick, hex, bevel = thick) {
    const ring = (n, y) => [[sx / 2 - n, sz / 2 - n], [n - sx / 2, sz / 2 - n], [n - sx / 2, n - sz / 2], [sx / 2 - n, n - sz / 2]].map(([x, z]) => [cx + x, y, cz + z]);
    rise([ring(0, y0), ring(bevel, y0 + thick)], [0, 1, 0], [cx, y0 - thick, cz], hex);
  }

  // Joins four-cornered rings and closes the last one. middle is a point inside, so every side looks away from it.
  function rise(rings, end, middle, hex) {
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < 4; j++) {
      const n = (j + 1) % 4, side = [rings[i][j], rings[i][n], rings[i + 1][n], rings[i + 1][j]];
      m.face(side, [0, 1, 2].map((a) => (side[0][a] + side[1][a] + side[2][a] + side[3][a]) / 4 - middle[a]), color(hex));
    }
    m.face(rings.at(-1), end, color(hex));
  }

  // A skin over a stack of rings [halfX, halfZ, y, shiftX, shiftZ]. Going up the outside, inwards over
  // the top and down again makes a tub. paints has one entry per strip between rings: a colour, or a
  // list of colours that repeats around it. cap closes the last ring with a flat face.
  function shell(cx, cz, rings, paints, { sides = 16, corner, smooth = false, cap } = {}) {
    const first = rings[0];
    const at = rings.map(([hx, hz, y, sx = 0, sz = 0]) => {
      // Rings keep the same distance to each other around a corner.
      const round = corner === undefined ? undefined : Math.max(0.001, corner - Math.min(first[0] - hx, first[1] - hz));
      return outline(hx, hz, sides, round).map(([x, z]) => new Vector3(cx + sx + x, y, cz + sz + z));
    });
    const count = at[0].length, strips = rings.length - 1;
    const across = []; // the direction each piece looks in, as long as the piece is big
    for (let i = 0; i < strips; i++) {
      across.push(at[i].map((a, j) => {
        const n = (j + 1) % count;
        return at[i + 1][n].clone().sub(a).cross(at[i][n].clone().sub(at[i + 1][j]));
      }));
    }
    for (let i = 0; i < strips; i++) {
      const bend = (row, j) => {
        const sum = new Vector3(), near = smooth ? [row - 1, row] : [i];
        for (const s of near) if (across[s]) sum.add(across[s][j]).add(across[s][(j + count - 1) % count]);
        return sum.normalize();
      };
      for (let j = 0; j < count; j++) {
        const n = (j + 1) % count, paint = Array.isArray(paints[i]) ? paints[i][j % paints[i].length] : paints[i];
        const c = color(paint), base = position.length / 3;
        for (const [row, k] of [[i, j], [i + 1, j], [i + 1, n], [i, n]]) {
          position.push(...at[row][k].toArray());
          normal.push(...bend(row, k).toArray());
          shade.push(c.r, c.g, c.b);
        }
        if (at[i + 1][j].distanceTo(at[i + 1][n]) > 1e-9) index.push(base, base + 1, base + 2);
        if (at[i][j].distanceTo(at[i][n]) > 1e-9) index.push(base, base + 2, base + 3);
      }
    }
    if (cap) m.face(at.at(-1).map((p) => p.toArray()), [0, 1, 0], color(cap));
  }

  // A flat outline made thick. place turns a point of the outline and a depth into x, y, z.
  function thicken(points, place, t0, t1, ends, edge) {
    const flat = points.map(([u, v]) => new Vector2(u, v));
    const turn = ShapeUtils.isClockWise(flat) ? -1 : 1;
    for (const tri of ShapeUtils.triangulateShape(flat, [])) {
      for (const [t, look, hex] of ends) m.face(tri.map((i) => place(...points[i], t)), place(0, 0, look), color(hex));
    }
    if (!edge) return;
    points.forEach(([u, v], i) => {
      const [u2, v2] = points[(i + 1) % points.length];
      m.face([place(u, v, t0), place(u2, v2, t0), place(u2, v2, t1), place(u, v, t1)], place((v2 - v) * turn, (u - u2) * turn, 0), color(edge));
    });
  }

  // An upright shape of [x, y] points, thick from z0 to z1. back: false leaves out the side nobody sees.
  function plate(points, z0, z1, hex, edge = hex, back = true) {
    thicken(points, (x, y, z) => [x, y, z], z0, z1, [...(back ? [[z0, -1, hex]] : []), [z1, 1, hex]], edge);
  }

  // A lying shape of [x, z] points, thick from y0 to y1.
  function slab(points, y0, y1, hex, edge = hex) {
    thicken(points, (x, z, y) => [x, y, z], y0, y1, [[y0, -1, edge], [y1, 1, hex]], edge);
  }

  // A picture with no thickness, seen from above or from the front.
  const decal = (points, y, hex) => thicken(points, (x, z, t) => [x, t, z], y, y, [[y, 1, hex]]);
  const sticker = (points, z, hex) => thicken(points, (x, y, t) => [x, y, t], z, z, [[z, 1, hex]]);

  // A round picture seen from above.
  function disc(cx, y, cz, rx, rz, hex, sides = 10) {
    m.face(outline(rx, rz, sides).map(([x, z]) => [cx + x, y, cz + z]), [0, 1, 0], color(hex));
  }

  function build() {
    const plain = m.build(), base = plain.attributes.position.count;
    if (!position.length) return plain;
    const geometry = new BufferGeometry();
    for (const [name, more] of [['position', position], ['normal', normal], ['color', shade]]) {
      geometry.setAttribute(name, new Float32BufferAttribute([...plain.attributes[name].array, ...more], 3));
    }
    geometry.setIndex([...plain.index.array, ...index.map((i) => base + i)]);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }

  return { ...m, blob, rod, pipe, leg, post, crate, panel, tile, shell, plate, slab, decal, sticker, disc, build };
}
