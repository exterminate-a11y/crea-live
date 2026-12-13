// Walls and doorways, worked out from where the rooms are.
import { asHouse, doorsOf, WALL_T, DOOR_W } from './core.js';

export { WALL_T, DOOR_W };
export const WALL_H = 2.6;
export const DOOR_H = 2.1;

/** Doorways: `{ a, b, axis, x, z, width }`, where x, z is the middle of the opening on the line between the rooms. */
export const doors = (house) => doorsOf(asHouse(house));

/**
 * Wall pieces as floor rectangles `{ roomId, side, x0, z0, x1, z1 }`. A room's walls are WALL_T thick
 * and lie inside its own cells, so two joined rooms each have their own wall to paint.
 * North and south walls run the full width; west and east walls fit between them.
 */
export function walls(house) {
  const checked = asHouse(house);
  const all = doorsOf(checked);
  return checked.rooms.flatMap((room) => {
    const x1 = room.x + room.w;
    const z1 = room.z + room.d;
    const mine = all.filter((door) => door.a === room.id || door.b === room.id);
    const gaps = (axis, line) =>
      mine
        .filter((door) => door.axis === axis && (axis === 'x' ? door.z : door.x) === line)
        .map((door) => (axis === 'x' ? door.x : door.z))
        .sort((p, q) => p - q);
    const alongX = (side, line, from) =>
      cut(room.x, x1, gaps('x', line)).map(([p, q]) => ({ roomId: room.id, side, x0: p, z0: from, x1: q, z1: from + WALL_T }));
    const alongZ = (side, line, from) =>
      cut(room.z + WALL_T, z1 - WALL_T, gaps('z', line)).map(([p, q]) => ({ roomId: room.id, side, x0: from, z0: p, x1: from + WALL_T, z1: q }));
    return [
      ...alongX('n', room.z, room.z),
      ...alongX('s', z1, z1 - WALL_T),
      ...alongZ('w', room.x, room.x),
      ...alongZ('e', x1, x1 - WALL_T),
    ];
  });
}

/** Cuts door openings, given by their middles in rising order, out of the stretch from..to. */
function cut(from, to, middles) {
  const pieces = [];
  let start = from;
  for (const middle of middles) {
    pieces.push([start, middle - DOOR_W / 2]);
    start = middle + DOOR_W / 2;
  }
  pieces.push([start, to]);
  return pieces;
}

/** Lists of room ids that are joined by doorways, in room order. */
export function groups(house) {
  const checked = asHouse(house);
  const all = doorsOf(checked);
  const seen = new Set();
  const found = [];
  for (const room of checked.rooms) {
    if (seen.has(room.id)) continue;
    seen.add(room.id);
    const group = [room.id];
    for (const id of group) {
      for (const door of all) {
        const other = door.a === id ? door.b : door.b === id ? door.a : null;
        if (other === null || seen.has(other)) continue;
        seen.add(other);
        group.push(other);
      }
    }
    found.push(group);
  }
  return found;
}
