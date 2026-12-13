// Walking through the house. The walker is treated as a square with half-size WALKER_R, so the places its
// centre can be are plain rectangles: each room shrunk by its walls, joined by a strip through each doorway.
import { fail, guard, checkNumber } from './errors.js';
import { asHouse, clearZone, doorsOf, localRect, overlaps, WALL_T } from './core.js';
import { itemKind } from './catalog.js';
import { groups } from './layout.js';

export const WALKER_R = 0.28;

/** Differences smaller than this are rounding noise, not overlap. */
const EPS = 1e-6;
/** Long moves are cut into pieces of this length so that diagonal moves slide into doorways. */
const SUB_STEP = 0.1;
const MAX_SUB_STEPS = 400;
/** How far beside a doorway a walker pushing at the wall is still guided into it. */
const GUIDE = 0.45;
/** Guiding stops when the walker steers this much (as a share of the push) away from the doorway. */
const STEER = 0.3;
/** Further than any house is wide. */
const MAX_MOVE = 1000;
/** Fine enough to find every gap a walker fits in, as items stand on half cells. */
const SEARCH_STEP = 0.125;

const worlds = new WeakMap();

/** Prepares a house for `step`. The result is only meant to be handed to `step`. */
export function buildWorld(house) {
  const world = Object.freeze({});
  worlds.set(world, colliders(asHouse(house)));
  return world;
}

function colliders(house) {
  const doors = doorsOf(house);
  const inset = WALL_T + WALKER_R;
  const open = house.rooms.map((room) => grow({ x0: room.x, z0: room.z, x1: room.x + room.w, z1: room.z + room.d }, -inset));
  for (const door of doors) {
    const along = door.width / 2 - WALKER_R;
    // Reaches a little into both rooms so that the rectangles overlap.
    const across = inset + 0.02;
    const [rx, rz] = door.axis === 'x' ? [along, across] : [across, along];
    open.push({ x0: door.x - rx, z0: door.z - rz, x1: door.x + rx, z1: door.z + rz });
  }
  const strips = open.slice(house.rooms.length).map((rect, i) => ({ rect, alongX: doors[i].axis === 'x' }));
  const zones = doors.map(clearZone);
  const rooms = new Map(house.rooms.map((room) => [room.id, room]));
  const solid = [];
  for (const item of house.items) {
    const room = rooms.get(item.roomId);
    const rect = localRect(item);
    const placed = { x0: rect.x0 + room.x, z0: rect.z0 + room.z, x1: rect.x1 + room.x, z1: rect.z1 + room.z };
    if (itemKind(item.kind).solid && !zones.some((zone) => overlaps(placed, zone))) solid.push(grow(placed, WALKER_R));
  }
  return { open, solid, strips };
}

const grow = (r, by) => ({ x0: r.x0 - by, z0: r.z0 - by, x1: r.x1 + by, z1: r.z1 + by });
const contains = (r, x, z, margin) => x > r.x0 - margin && x < r.x1 + margin && z > r.z0 - margin && z < r.z1 + margin;
const insideAny = (rects, x, z) => rects.some((rect) => contains(rect, x, z, -EPS));

/**
 * Moves a walker by dx, dz and returns `{ x, z }`. It slides along walls and solid items,
 * and one that pushes against the frame of a doorway is guided into the opening.
 * A walker that is in a wall or outside first goes to the nearest place inside the house; one that is
 * in an item can walk freely until it is out. In a house without rooms the walker stays put.
 * Numbers that are not finite are an error.
 */
export function step(world, pos, dx, dz) {
  const data = worlds.get(world) ?? fail('bad-argument', 'The world must come from buildWorld');
  let { x, z } = guard('bad-argument', 'The position', () => ({
    x: checkNumber(pos?.x, 'Position x'),
    z: checkNumber(pos?.z, 'Position z'),
  }));
  checkNumber(dx, 'dx');
  checkNumber(dz, 'dz');
  if (data.open.length === 0) return { x, z };
  if (!data.open.some((rect) => contains(rect, x, z, EPS))) ({ x, z } = nearestOpen(data.open, x, z));

  const shrink = Math.max(1, Math.abs(dx) / MAX_MOVE, Math.abs(dz) / MAX_MOVE);
  const moveX = dx / shrink;
  const moveZ = dz / shrink;
  const count = Math.min(Math.ceil(Math.hypot(moveX, moveZ) / SUB_STEP), MAX_SUB_STEPS);
  for (let i = 0; i < count; i++) {
    const solid = insideAny(data.solid, x, z) ? [] : data.solid;
    const toX = x + moveX / count;
    const toZ = z + moveZ / count;
    x = slideX(data.open, solid, x, z, toX);
    z = slideZ(data.open, solid, x, z, toZ);
    if (Math.abs(moveZ) >= Math.abs(moveX)) {
      const to = guide(data.strips, true, x, z, moveX, moveZ, Math.abs(toZ - z));
      x = slideX(data.open, solid, x, z, to);
    } else {
      const to = guide(data.strips, false, z, x, moveZ, moveX, Math.abs(toX - x));
      z = slideZ(data.open, solid, x, z, to);
    }
  }
  return { x, z };
}

/**
 * Where a walker stopped by a door frame should go sideways to get into the doorway.
 * `side` is the position along the wall, `at` the position across it, `lost` the distance not walked.
 */
function guide(strips, alongX, side, at, steer, push, lost) {
  if (lost < EPS) return side;
  const [lo, hi, sideLo, sideHi] = alongX ? ['z0', 'z1', 'x0', 'x1'] : ['x0', 'x1', 'z0', 'z1'];
  for (const { rect, alongX: along } of strips) {
    if (along !== alongX || at < rect[lo] - EPS || at > rect[hi] + EPS) continue;
    if (Math.sign((rect[lo] + rect[hi]) / 2 - at) !== Math.sign(push)) continue;
    const off = Math.min(Math.max(side, rect[sideLo]), rect[sideHi]) - side;
    if (off === 0 || Math.abs(off) > GUIDE) continue;
    if (Math.sign(steer) === -Math.sign(off) && Math.abs(steer) > STEER * Math.abs(push)) continue;
    return side + Math.sign(off) * Math.min(lost, Math.abs(off));
  }
  return side;
}

function nearestOpen(open, x, z) {
  let best = null;
  for (const rect of open) {
    const px = Math.min(Math.max(x, rect.x0), rect.x1);
    const pz = Math.min(Math.max(z, rect.z0), rect.z1);
    const away = Math.hypot(px - x, pz - z);
    if (!best || away < best.away) best = { x: px, z: pz, away };
  }
  return best;
}

const slideX = (open, solid, x, z, target) => slide(open, solid, x, z, target, 'x0', 'x1', 'z0', 'z1');
const slideZ = (open, solid, x, z, target) => slide(open, solid, z, x, target, 'z0', 'z1', 'x0', 'x1');

/** Moves from `at` towards `target` along one axis, with `side` fixed on the other, as far as it is free. */
function slide(open, solid, at, side, target, lo, hi, sideLo, sideHi) {
  if (target === at) return at;
  const forward = target > at;
  // Follow the open rectangles that this line runs through, each starting where the last one ends.
  const lanes = open.filter((r) => side > r[sideLo] - EPS && side < r[sideHi] + EPS);
  let end = at;
  for (let grew = true; grew && (forward ? end < target : end > target); ) {
    grew = false;
    for (const r of lanes) {
      if (end < r[lo] - EPS || end > r[hi] + EPS) continue;
      const reach = forward ? r[hi] : r[lo];
      if (forward ? reach > end : reach < end) {
        end = reach;
        grew = true;
      }
    }
  }
  end = forward ? Math.min(end, target) : Math.max(end, target);
  for (const r of solid) {
    if (side <= r[sideLo] + EPS || side >= r[sideHi] - EPS) continue;
    if (forward && at <= r[lo] + EPS) end = Math.min(end, r[lo]);
    if (!forward && at >= r[hi] - EPS) end = Math.max(end, r[hi]);
  }
  return end;
}

/**
 * A place to start walking, `{ x, z, yaw }`, looking where there is the most space. It is as near to the
 * middle of the room as possible, in the part of the room that leads to a doorway if there is one.
 * A room without free floor sends the walker to another room; when the whole house is full,
 * the walker starts in the middle of the room, on top of the furniture.
 */
export function startWalk(house, roomId) {
  const base = asHouse(house);
  if (base.rooms.length === 0) fail('no-rooms', 'A house needs a room to walk in');
  const room = roomId == null ? base.rooms[0] : base.rooms.find(({ id }) => id === roomId);
  if (!room) fail('unknown-room', 'There is no room with that id');

  const data = colliders(base);
  const group = groups(base).find((ids) => ids.includes(room.id));
  const others = base.rooms.filter((other) => other !== room);
  const order = [room, ...others.filter(({ id }) => group.includes(id)), ...others.filter(({ id }) => !group.includes(id))];
  let spot = null;
  for (const candidate of order) {
    spot = freeSpot(base, data, candidate);
    if (spot) break;
  }
  const { x, z } = spot ?? { x: room.x + room.w / 2, z: room.z + room.d / 2 };
  return { x, z, yaw: widestView(data, x, z) };
}

/** The free spot nearest to the middle of the room, from the best connected part of its floor. */
function freeSpot(house, { open, solid }, room) {
  const own = grow({ x0: room.x, z0: room.z, x1: room.x + room.w, z1: room.z + room.d }, -(WALL_T + WALKER_R));
  const lanes = open.filter((rect) => overlaps(rect, own));
  const blocks = solid.filter((rect) => overlaps(rect, own));
  const zones = doorsOf(house).filter((door) => door.a === room.id || door.b === room.id).map(clearZone);
  const columns = (room.w - 1) / SEARCH_STEP + 1;
  const rows = (room.d - 1) / SEARCH_STEP + 1;
  const place = (index) => ({
    x: room.x + 0.5 + (index % columns) * SEARCH_STEP,
    z: room.z + 0.5 + Math.floor(index / columns) * SEARCH_STEP,
  });
  const left = new Set();
  for (let index = 0; index < columns * rows; index++) {
    const { x, z } = place(index);
    if (!insideAny(blocks, x, z)) left.add(index);
  }

  let best = null;
  for (const first of left) {
    left.delete(first);
    const part = [first];
    for (const index of part) {
      const { x, z } = place(index);
      const column = index % columns;
      const visit = (next, along) => {
        if (!left.has(next)) return;
        const to = place(next);
        const reached = along ? slideX(lanes, blocks, x, z, to.x) === to.x : slideZ(lanes, blocks, x, z, to.z) === to.z;
        if (reached) {
          left.delete(next);
          part.push(next);
        }
      };
      if (column > 0) visit(index - 1, true);
      if (column < columns - 1) visit(index + 1, true);
      visit(index - columns, false);
      visit(index + columns, false);
    }
    const atDoor = part.some((index) => zones.some((zone) => contains(zone, place(index).x, place(index).z, 0)));
    if (!best || atDoor > best.atDoor || (atDoor === best.atDoor && part.length > best.part.length)) best = { atDoor, part };
  }
  if (!best) return null;
  const away = ({ x, z }) => Math.hypot(x - room.x - room.w / 2, z - room.z - room.d / 2);
  return best.part.map(place).reduce((near, spot) => (away(spot) < away(near) ? spot : near));
}

/** Yaw 0 faces -z and positive yaw turns left, so a quarter turn faces -x. */
function widestView({ open, solid }, x, z) {
  const views = [
    { yaw: 0, space: z - slideZ(open, solid, x, z, z - MAX_MOVE) },
    { yaw: Math.PI / 2, space: x - slideX(open, solid, x, z, x - MAX_MOVE) },
    { yaw: Math.PI, space: slideZ(open, solid, x, z, z + MAX_MOVE) - z },
    { yaw: -Math.PI / 2, space: slideX(open, solid, x, z, x + MAX_MOVE) - x },
  ];
  return views.reduce((best, view) => (view.space > best.space + EPS ? view : best)).yaw;
}
