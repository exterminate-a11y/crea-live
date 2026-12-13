// Collects coloured shapes into one geometry, so a whole bed or a whole room is a single draw call.
import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, ShapeUtils, SphereGeometry, Vector2, Vector3 } from '../../vendor/three/three.module.js';

const colors = new Map();
// Colours are kept in linear light, which is what vertex colours need.
export function color(hex, brightness = 1) {
  const key = `${hex}|${brightness}`;
  if (!colors.has(key)) colors.set(key, new Color(hex).multiplyScalar(brightness));
  return colors.get(key);
}

export function createMesher() {
  const lists = { position: [], normal: [], shade: [], index: [] }, uv = [];
  const { position, normal, shade, index } = lists;
  const ab = new Vector3(), ac = new Vector3();

  // A flat convex polygon. `facing` is any vector on the side it should be seen from. `paint` is one
  // colour, or one per point. `places` are texture positions; a mesh uses them everywhere or nowhere.
  function face(points, facing, paint, places) {
    const base = position.length / 3;
    ab.fromArray(points[1]).sub(ac.fromArray(points[0]));
    const n = new Vector3().fromArray(points[2]).sub(ac).cross(ab).negate().normalize();
    const flip = n.x * facing[0] + n.y * facing[1] + n.z * facing[2] < 0;
    if (flip) n.negate();
    points.forEach((p, i) => {
      const c = Array.isArray(paint) ? paint[i] : paint;
      position.push(...p);
      normal.push(n.x, n.y, n.z);
      shade.push(c.r, c.g, c.b);
    });
    places?.forEach((place) => uv.push(...place));
    for (let i = 2; i < points.length; i++) {
      if (flip) index.push(base, base + i, base + i - 1);
      else index.push(base, base + i - 1, base + i);
    }
  }

  // A box given by its middle and size, with cut-off edges so it catches the light.
  function block(cx, cy, cz, sx, sy, sz, hex, bevel = 0.04) {
    const c = [cx, cy, cz], half = [sx / 2, sy / 2, sz / 2], paint = color(hex);
    const b = Math.min(bevel, half[0] * 0.8, half[1] * 0.8, half[2] * 0.8);
    // The corner point that lies on the face of axis `a`.
    const corner = (a, signs) => c.map((m, i) => m + signs[i] * (half[i] - (i === a ? 0 : b)));
    for (let a = 0; a < 3; a++) {
      const p = (a + 1) % 3, q = (a + 2) % 3;
      for (const s of [-1, 1]) {
        const sign = (u, v) => { const o = []; o[a] = s; o[p] = u; o[q] = v; return o; };
        face([sign(-1, -1), sign(1, -1), sign(1, 1), sign(-1, 1)].map((o) => corner(a, o)), sign(0, 0), paint);
        for (const t of b > 0 ? [-1, 1] : []) {
          // The sloped strip between this face and the next axis' face.
          const edge = (v) => { const o = []; o[a] = s; o[p] = t; o[q] = v; return o; };
          face([corner(a, edge(-1)), corner(a, edge(1)), corner(p, edge(1)), corner(p, edge(-1))], edge(0), paint);
        }
      }
    }
    if (b > 0) {
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        face([0, 1, 2].map((a) => corner(a, [x, y, z])), [x, y, z], paint);
      }
    }
  }

  function add(geometry, matrix, hex) {
    const base = position.length / 3, paint = color(hex);
    geometry.applyMatrix4(matrix);
    position.push(...geometry.attributes.position.array);
    normal.push(...geometry.attributes.normal.array);
    for (let i = 0; i < geometry.attributes.position.count; i++) shade.push(paint.r, paint.g, paint.b);
    for (const i of geometry.index.array) index.push(base + i);
  }

  // An upright round shape standing on height y; `squash` makes it oval along z.
  function round(cx, y, cz, bottom, top, height, hex, squash = 1, sides = 14) {
    add(new CylinderGeometry(top, bottom, height, sides), new Matrix4().makeScale(1, 1, squash).setPosition(cx, y + height / 2, cz), hex);
  }

  function ball(cx, cy, cz, r, hex) {
    add(new SphereGeometry(r, 10, 7), new Matrix4().makeTranslation(cx, cy, cz), hex);
  }

  // A side outline of [z, y] points stretched from x0 to x1. `paints` colours each edge strip.
  function profile(points, x0, x1, side, paints) {
    const flat = points.map(([z, y]) => new Vector2(z, y));
    const turn = ShapeUtils.isClockWise(flat) ? -1 : 1;
    for (const tri of ShapeUtils.triangulateShape(flat, [])) {
      for (const [x, s] of [[x0, -1], [x1, 1]]) face(tri.map((i) => [x, points[i][1], points[i][0]]), [s, 0, 0], color(side));
    }
    points.forEach(([z, y], i) => {
      const [z2, y2] = points[(i + 1) % points.length];
      face([[x0, y, z], [x1, y, z], [x1, y2, z2], [x0, y2, z2]], [0, -(z2 - z) * turn, (y2 - y) * turn], color(paints[i] ?? side));
    });
  }

  function build({ position, normal, shade, index } = lists) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(shade, 3));
    if (uv.length) geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }

  return { lists, face, add, block, round, ball, profile, build };
}
