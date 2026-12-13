// Works out where the floating buttons around a selected room or item go. Pure geometry, CSS px.

export const BUTTON = 56;
export const GAP = 6;
const R = BUTTON / 2;
const OFF = R + 8; // from the thing's edge to a button centre
const STEP = BUTTON + GAP; // closest two button centres may be, on at least one axis

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Smallest screen rectangle around world points, using the view's projection. */
export function screenRect(toScreen, { x0, z0, x1, z1 }) {
  const pts = [toScreen(x0, z0), toScreen(x1, z0), toScreen(x0, z1), toScreen(x1, z1)];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Area shared by two screen rectangles. */
export function overlapArea(a, b) {
  return Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0))
    * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
}

/** The room with the most pixels inside `bounds`, or null when none is in sight. */
export function mostVisible(rooms, toScreen, bounds) {
  let best = null;
  let most = 0;
  for (const r of rooms) {
    const rect = screenRect(toScreen, { x0: r.x, z0: r.z, x1: r.x + r.w, z1: r.z + r.d });
    const area = overlapArea(rect, bounds);
    if (area > most) {
      most = area;
      best = r;
    }
  }
  return best;
}

function place(wanted, bounds) {
  const inner = { x0: bounds.x0 + R, y0: bounds.y0 + R, x1: bounds.x1 - R, y1: bounds.y1 - R };
  const placed = {};
  for (const [name, x, y] of wanted) {
    const p = { x: clamp(x, inner.x0, inner.x1), y: clamp(y, inner.y0, inner.y1) };
    const clear = Object.values(placed).every(
      (q) => Math.abs(p.x - q.x) >= STEP - 0.01 || Math.abs(p.y - q.y) >= STEP - 0.01,
    );
    if (clear) placed[name] = p;
  }
  return placed;
}

/** The span lo..hi, made at least `least` long and moved inside min..max. */
function widen(lo, hi, least, min, max) {
  const extra = Math.max(0, least - (hi - lo)) / 2;
  const from = clamp(lo - extra, min, Math.max(min, max - least));
  return [from, clamp(hi + extra, Math.min(max, from + least), max)];
}

/**
 * Centres for a room's bin button and its side handles n, s, w, e. They sit on a frame around the part of
 * the room that is in sight. The frame is kept inside the bounds and big enough for all five, so a room
 * larger than the screen can still be changed on every side.
 */
export function roomButtons(rect, bounds) {
  if (overlapArea(rect, bounds) <= 0) return {};
  const [left, right] = widen(Math.max(rect.x0, bounds.x0) - OFF, Math.min(rect.x1, bounds.x1) + OFF, 2 * STEP, bounds.x0 + R, bounds.x1 - R);
  const [upper, lower] = widen(Math.max(rect.y0, bounds.y0) - OFF, Math.min(rect.y1, bounds.y1) + OFF, 2 * STEP, bounds.y0 + R, bounds.y1 - R);
  const mx = (left + right) / 2;
  const my = (upper + lower) / 2;
  return place([['bin', right, upper], ['e', right, my], ['s', mx, lower], ['w', left, my], ['n', mx, upper]], bounds);
}

/**
 * Centres for an item's turn and bin buttons: above it, or below when there is no space above.
 * `sight` is where an item can be seen. It may be larger than `bounds`, where the buttons have to stay.
 */
export function itemButtons(rect, bounds, sight = bounds) {
  if (overlapArea(rect, sight) <= 0) return {};
  const half = R + 6;
  const mx = clamp((rect.x0 + rect.x1) / 2, bounds.x0 + half + R, bounds.x1 - half - R);
  const above = rect.y0 - OFF;
  const y = above - R >= bounds.y0 ? above : rect.y1 + OFF;
  return place([['turn', mx - half, y], ['bin', mx + half, y]], bounds);
}

const TOAST = 84; // height a message may take up, with some air around it

/** Should a passing message go to the bottom of the clear area, because buttons are in its way at the top? */
export function toastGoesLow(spots, bounds) {
  const high = spots.some((p) => p.y - R < bounds.y0 + TOAST);
  const low = spots.some((p) => p.y + R > bounds.y1 - TOAST);
  return high && !low;
}
