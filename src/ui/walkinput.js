// Walk-mode controls: a thumb joystick and a look-around finger, each owned by one pointer. No DOM.

export const STICK_RADIUS = 52; // CSS px from the centre to full speed
export const DEAD_ZONE = 0.14; // part of the radius that counts as standing still
export const WALK_SPEED = 2.6; // cells per second
export const LOOK_SPEED = 0.0065; // radians per CSS px
export const MAX_PITCH = 1.1;
export const MAX_FRAME = 0.1; // seconds; longer gaps are treated as this long

/** Finger offset from the stick centre -> { x: right, y: forward }, length 0..1. */
export function stickVector(dx, dy, radius = STICK_RADIUS, dead = DEAD_ZONE) {
  const len = Math.hypot(dx, dy);
  const t = Math.min(1, len / radius);
  if (t <= dead) return { x: 0, y: 0 };
  const speed = (t - dead) / (1 - dead);
  return { x: (dx / len) * speed, y: (-dy / len) * speed };
}

/** The part of a frame's time that counts, so a pause does not turn into a leap. */
export const capped = (seconds) => Math.min(Math.max(seconds, 0), MAX_FRAME);

/** Movement in world cells for one frame. Yaw 0 faces -z and positive yaw turns left. */
export function walkDelta(vec, yaw, seconds, speed = WALK_SPEED) {
  const t = capped(seconds) * speed;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return { dx: (vec.x * cos - vec.y * sin) * t, dz: (-vec.x * sin - vec.y * cos) * t };
}

/** Dragging right turns right; dragging up looks up. */
export function turn({ yaw, pitch }, dx, dy) {
  let y = (yaw - dx * LOOK_SPEED) % (Math.PI * 2);
  if (y > Math.PI) y -= Math.PI * 2;
  if (y < -Math.PI) y += Math.PI * 2;
  return { yaw: y, pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch - dy * LOOK_SPEED)) };
}

/**
 * @param {object} o
 * @param {(x:number,y:number)=>boolean} o.inStickZone is this spot part of the thumb area?
 * @param {(dx:number,dy:number)=>void} [o.onLook]
 * @param {(stick: null | {x:number,y:number,dx:number,dy:number})=>void} [o.onStick] for drawing the stick
 */
export function createWalkInput({ inStickZone, onLook = () => {}, onStick = () => {}, radius = STICK_RADIUS }) {
  let stick = null; // { id, cx, cy, dx, dy }
  let look = null; // { id, x, y }

  function show() {
    if (!stick) {
      onStick(null);
      return;
    }
    const len = Math.hypot(stick.dx, stick.dy);
    const k = len > radius ? radius / len : 1;
    onStick({ x: stick.cx, y: stick.cy, dx: stick.dx * k, dy: stick.dy * k });
  }

  function cancel(id) {
    if (stick?.id === id) {
      stick = null;
      show();
    }
    if (look?.id === id) look = null;
  }

  function cancelAll() {
    if (stick) cancel(stick.id);
    look = null;
  }

  return {
    down(id, x, y) {
      cancel(id);
      if (!stick && inStickZone(x, y)) {
        stick = { id, cx: x, cy: y, dx: 0, dy: 0 };
        show();
      } else if (!look) {
        look = { id, x, y };
      }
    },
    move(id, x, y) {
      if (stick?.id === id) {
        stick.dx = x - stick.cx;
        stick.dy = y - stick.cy;
        show();
      } else if (look?.id === id) {
        const dx = x - look.x;
        const dy = y - look.y;
        look.x = x;
        look.y = y;
        if (dx || dy) onLook(dx, dy);
      }
    },
    up: cancel,
    cancel,
    cancelAll,
    get vector() { return stick ? stickVector(stick.dx, stick.dy, radius) : { x: 0, y: 0 }; },
    get moving() {
      const v = this.vector;
      return v.x !== 0 || v.y !== 0;
    },
  };
}
