// Build-mode camera maths. The camera has no perspective, so a finger and the ground under it move
// together anywhere on the screen, and pick and toScreen are short exact formulas.
// Positions here are CSS pixels from the canvas' top-left corner.

const TILT = (62 * Math.PI) / 180; // angle above the ground
export const SIN = Math.sin(TILT);
export const COS = Math.cos(TILT);

export const MAX_SCALE = 120; // pixels per cell
export const EYE = 1.5; // how high the walker's eyes are
const FRAME_SCALE = 64; // a single small room should not fill the screen
const EMPTY = { x0: -6, z0: -6, x1: 6, z1: 6 };
const WALL = 0.7; // room for the low walls, which stick up past the ground they stand on

export function createBuildCamera() {
  return { x: 0, z: 0, scale: 32, width: 0, height: 0 };
}

export function boundsOf(rooms) {
  if (!rooms.length) return EMPTY;
  return {
    x0: Math.min(...rooms.map((r) => r.x)), z0: Math.min(...rooms.map((r) => r.z)),
    x1: Math.max(...rooms.map((r) => r.x + r.w)), z1: Math.max(...rooms.map((r) => r.z + r.d)),
  };
}

export function toCanvas(cam, x, z, y = 0) {
  return {
    x: cam.width / 2 + (x - cam.x) * cam.scale,
    y: cam.height / 2 + (z - cam.z) * cam.scale * SIN - y * cam.scale * COS,
  };
}

export function toGround(cam, px, py) {
  return {
    x: cam.x + (px - cam.width / 2) / cam.scale,
    z: cam.z + (py - cam.height / 2) / (cam.scale * SIN),
  };
}

function fitScale(cam, b) {
  const across = (cam.width * 0.88) / (b.x1 - b.x0);
  const down = (cam.height * 0.76) / ((b.z1 - b.z0) * SIN + WALL * COS);
  return Math.max(Math.min(across, down), 0.5);
}

export function frame(cam, rooms) {
  const b = boundsOf(rooms);
  cam.scale = Math.min(fitScale(cam, b), FRAME_SCALE);
  cam.x = (b.x0 + b.x1) / 2;
  cam.z = (b.z0 + b.z1) / 2 - (WALL * COS) / SIN / 2;
}

// Keeps part of some room on the screen: the middle of the screen stays within
// 40% of a screen of the nearest room.
export function clampCamera(cam, rooms) {
  const least = Math.min(fitScale(cam, boundsOf(rooms)) * 0.5, MAX_SCALE / 4);
  cam.scale = Math.min(Math.max(cam.scale, least), MAX_SCALE);
  const spareX = (cam.width * 0.4) / cam.scale, spareZ = (cam.height * 0.4) / (cam.scale * SIN);
  let best = null;
  for (const r of rooms.length ? rooms : [{ x: EMPTY.x0, z: EMPTY.z0, w: 12, d: 12 }]) {
    const x = Math.min(Math.max(cam.x, r.x - spareX), r.x + r.w + spareX);
    const z = Math.min(Math.max(cam.z, r.z - spareZ), r.z + r.d + spareZ);
    const distance = Math.hypot(x - cam.x, z - cam.z);
    if (!best || distance < best.distance) best = { x, z, distance };
  }
  cam.x = best.x;
  cam.z = best.z;
}

export function pan(cam, rooms, dx, dy) {
  cam.x -= dx / cam.scale;
  cam.z -= dy / (cam.scale * SIN);
  clampCamera(cam, rooms);
}

export function zoom(cam, rooms, factor, px, py) {
  const held = toGround(cam, px, py);
  cam.scale *= factor;
  clampCamera(cam, rooms); // settles the scale first, so the held point is right at the limits too
  const now = toGround(cam, px, py);
  cam.x += held.x - now.x;
  cam.z += held.z - now.z;
  clampCamera(cam, rooms);
}

// Vertical field of view in degrees. Widens the narrow direction and calms the wide one:
// about 80 x 42 on an upright phone and 48 x 88 on its side.
export function walkFov(aspect) {
  const fov = (2 * Math.atan(Math.sqrt(0.42 / aspect)) * 180) / Math.PI;
  return Math.min(Math.max(fov, 40), 80);
}
