// Leaves out what nobody can see of a piece of furniture: faces inside another part of it, and
// undersides below eye height. Corners that are the same are stored once.

const EDGE = 1e-5; // closer than this counts as touching

// The flat sides of a convex part, from its triangles: [nx, ny, nz, distance], looking outwards.
// Its box closes sides that were left open, such as the underside of a crate.
function solidOf({ position, index }, [from, to]) {
  const sides = [], low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = from; i < to; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => position.slice(index[i + k] * 3, index[i + k] * 3 + 3));
    for (const p of [a, b, c]) p.forEach((v, k) => { low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
    const n = across(a, b, c);
    if (n) sides.push([...n, n[0] * a[0] + n[1] * a[1] + n[2] * a[2]]);
  }
  for (let k = 0; k < 3; k++) {
    sides.push([0, 1, 2].map((i) => (i === k ? -1 : 0)).concat(-low[k]), [0, 1, 2].map((i) => (i === k ? 1 : 0)).concat(high[k]));
  }
  return { from, to, sides, low, high };
}

// The direction a triangle faces, or null when it has no size.
function across(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n);
  return size > 1e-12 ? n.map((x) => x / size) : null;
}

// A triangle that lies in a side of the part is covered by it only when the two face each other.
function covers({ sides, low, high }, points, n) {
  if (points.some((p) => p.some((v, k) => v < low[k] - EDGE || v > high[k] + EDGE))) return false;
  return sides.every((s) => {
    const off = points.map((p) => p[0] * s[0] + p[1] * s[1] + p[2] * s[2] - s[3]);
    if (off.some((v) => v > EDGE)) return false;
    return off.some((v) => v < -EDGE) || n[0] * s[0] + n[1] * s[1] + n[2] * s[2] < 0;
  });
}

// `parts` are [from, to] ranges of `index`, each a convex part.
export function trim(lists, parts, eye) {
  const { position, normal, shade, index } = lists, solids = parts.map((range) => solidOf(lists, range));
  const points = [], normals = [], shades = [], corners = [], known = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const ids = index.slice(i, i + 3), at = ids.map((id) => position.slice(id * 3, id * 3 + 3)), n = across(...at);
    if (!n || (n[1] < -0.9999 && at[0][1] <= eye)) continue;
    if (solids.some((s) => (i < s.from || i >= s.to) && covers(s, at, n))) continue;
    for (const id of ids) {
      const [p, q, c] = [position, normal, shade].map((list) => list.slice(id * 3, id * 3 + 3)), key = [...p, ...q, ...c].map((v) => Math.round(v * 1e5)).join();
      if (!known.has(key)) {
        known.set(key, points.length / 3);
        points.push(...p); normals.push(...q); shades.push(...c);
      }
      corners.push(known.get(key));
    }
  }
  return { position: points, normal: normals, shade: shades, index: corners };
}
