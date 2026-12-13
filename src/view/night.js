// Evening light for walk mode. Nothing here is a light in the three.js sense: the glow of a lamp is
// worked out once when the night starts and stored in the vertex colours of the room and in the
// tint of each piece of furniture. Drawing costs the same with one lamp or fifty.
import { Color } from '../../vendor/three/three.module.js';
import { doors } from '../model/layout.js';
import { itemGlow } from './items.js';

// What is left of the daylight, as the share of a paint that can still be seen: a violet dusk,
// bright enough to walk through a room without a lamp, dark enough for a lamp to stand out.
export const DUSK = { r: 0.27, g: 0.255, b: 0.37 };

const REACH = 4.6; // cells
const LOWEST = 0.3; // a shining floor still has to reach the floor around it
const DOOR_SPILL = 1; // light passing a doorway counts up to this far from its middle, for a soft edge

const tints = new Map();
function tintOf(hex) {
  if (!tints.has(hex)) tints.set(hex, new Color(hex));
  return tints.get(hex);
}

// Room id -> the lights that reach it, in cells from the room's corner: its own and, through a
// doorway, those of the rooms next door.
export function lightsByRoom(house) {
  const all = new Map(house.rooms.map((room) => [room.id, []])), corner = new Map(house.rooms.map((room) => [room.id, room]));
  const own = new Map(house.rooms.map((room) => [room.id, []]));
  for (const item of house.items) {
    const glow = itemGlow(item.kind);
    if (!glow) continue;
    const room = corner.get(item.roomId), turn = (-item.rot * Math.PI) / 2, sin = Math.sin(turn), cos = Math.cos(turn);
    own.get(room.id).push({
      x: room.x + item.x + glow.x * cos + glow.z * sin, z: room.z + item.z - glow.x * sin + glow.z * cos,
      y: Math.max(glow.y, LOWEST), color: glow.color,
    });
  }
  const reach = (from, to, door) => {
    const room = corner.get(to);
    for (const l of own.get(from)) {
      const side = door && { axis: door.axis, line: door.axis === 'x' ? door.z - room.z : door.x - room.x, middle: door.axis === 'x' ? door.x - room.x : door.z - room.z };
      all.get(to).push({ x: l.x - room.x, y: l.y, z: l.z - room.z, color: l.color, door: side });
    }
  };
  for (const room of house.rooms) reach(room.id, room.id, null);
  for (const door of doors(house)) {
    reach(door.a, door.b, door);
    reach(door.b, door.a, door);
  }
  return all;
}

function passes({ axis, line, middle }, light, x, z) {
  const [la, lc, pa, pc] = axis === 'x' ? [light.x, light.z, x, z] : [light.z, light.x, z, x]; // along, across
  if ((pc - line) * (lc - line) >= 0 && pc !== line) return true; // on the same side as the light
  return Math.abs(la + ((pa - la) * (line - lc)) / (pc - lc) - middle) <= DOOR_SPILL;
}

// How much brighter than dusk a point is, per colour. `n` is the way its surface faces, or null for
// a whole piece of furniture.
export function lightAt(lights, x, y, z, n = null) {
  let r = 0, g = 0, b = 0;
  for (const light of lights) {
    const dx = light.x - x, dy = light.y - y, dz = light.z - z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= REACH * REACH || (light.door && !passes(light.door, light, x, z))) continue;
    const far = 1 - d2 / (REACH * REACH);
    const toward = n ? (dx * n[0] + dy * n[1] + dz * n[2]) / Math.sqrt(d2 || 1) : 0;
    // In its own room a lamp also brightens what faces away a little. From next door it does not:
    // that would be light coming through the wall.
    if (light.door && toward < 0) continue;
    const facing = n ? 0.4 + 0.6 * Math.max(0, toward) : 0.75;
    const tint = tintOf(light.color), power = 0.95 * far * far * facing;
    r += tint.r * power; g += tint.g * power; b += tint.b * power;
  }
  // Many lamps together stop at full daylight.
  const full = 1 / Math.max(1, r + DUSK.r, g + DUSK.g, b + DUSK.b);
  return [(DUSK.r + r) * full, (DUSK.g + g) * full, (DUSK.b + b) * full].map((v, i) => v / [DUSK.r, DUSK.g, DUSK.b][i]);
}

// A lit thing shows its own colours, as in daylight.
export const SELF_LIT = [1 / DUSK.r, 1 / DUSK.g, 1 / DUSK.b];
