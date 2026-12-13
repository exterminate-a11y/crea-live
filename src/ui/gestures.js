// Turns raw pointer events into build-mode gestures. No DOM: callers pass pointer ids and positions.
//
// One finger: tap, drag a thing, or pan. Two fingers: pinch-zoom and pan together.
// A drag starts only when `canDrag(target)` agrees, or after a short hold that `canHold(target)` allows.

/** How far a finger may wander, in CSS px, and still count as a tap. */
export const TAP_SLOP = 12;
/** How long a still finger must rest before it picks a thing up. People often rest about 300 ms before a swipe. */
export const HOLD_MS = 450;

const noop = () => {};

/**
 * @param {object} o
 * @param {(x:number,y:number)=>any} o.hitTest what is under a finger when it lands
 * @param {(target:any)=>boolean} [o.canDrag] may one finger drag this straight away?
 * @param {(target:any)=>boolean} [o.canHold] may a hold pick this up?
 * @param {object} o.on callbacks: tap, hold, dragStart, dragMove, dragEnd, dragCancel, pan, pinch
 */
export function createGestures({
  hitTest,
  canDrag = () => false,
  canHold = () => false,
  on = {},
  slop = TAP_SLOP,
  holdMs = HOLD_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
}) {
  const cb = {
    tap: noop, hold: noop, dragStart: noop, dragMove: noop, dragEnd: noop,
    dragCancel: noop, pan: noop, pinch: noop, ...on,
  };
  const pointers = new Map(); // id -> { x, y }, in landing order
  let state = 'idle'; // idle | pending | drag | pan | pinch
  let start = null; // { id, x, y, target, held }
  let timer = null;

  function stopTimer() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function pair() {
    const [a, b] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function abandon() {
    stopTimer();
    const was = state;
    state = 'idle';
    start = null;
    if (was === 'drag') cb.dragCancel();
  }

  function down(id, x, y, target) {
    // The same pointer landing twice means its "up" was lost.
    if (pointers.has(id)) cancelAll();
    pointers.set(id, { x, y });
    if (pointers.size === 1) {
      const hit = target ?? hitTest(x, y);
      state = 'pending';
      start = { id, x, y, target: hit, held: false };
      if (canHold(hit)) {
        timer = setTimer(() => {
          timer = null;
          if (state !== 'pending') return;
          start.held = true;
          cb.hold(start.target);
        }, holdMs);
      }
    } else if (pointers.size === 2) {
      abandon();
      state = 'pinch';
    }
    // More fingers are tracked but steer nothing until one of the first two lifts.
  }

  function move(id, x, y) {
    const p = pointers.get(id);
    if (!p) return;
    if (state === 'pinch') {
      const before = pair();
      p.x = x;
      p.y = y;
      const after = pair();
      const factor = before.d > 1 && after.d > 1 ? after.d / before.d : 1;
      if (factor !== 1 || after.x !== before.x || after.y !== before.y) {
        cb.pinch({ factor, x: after.x, y: after.y, dx: after.x - before.x, dy: after.y - before.y });
      }
      return;
    }
    const dx = x - p.x;
    const dy = y - p.y;
    p.x = x;
    p.y = y;
    if (state === 'pending') {
      if (Math.hypot(x - start.x, y - start.y) <= slop) return;
      stopTimer();
      if (start.held || canDrag(start.target)) {
        state = 'drag';
        cb.dragStart({ target: start.target, x: start.x, y: start.y });
        // The callback may have cancelled the gesture.
        if (state === 'drag') cb.dragMove({ x, y });
      } else {
        state = 'pan';
        // Includes the way travelled while it could still be a tap, so the ground stays under the finger.
        cb.pan({ dx: x - start.x, dy: y - start.y, target: start.target, first: true });
      }
    } else if (state === 'drag') {
      cb.dragMove({ x, y });
    } else if (state === 'pan') {
      cb.pan({ dx, dy, target: start?.target, first: false });
    }
  }

  function up(id, x, y) {
    if (!pointers.has(id)) return;
    if (state === 'drag' || state === 'pending') move(id, x, y);
    pointers.delete(id);
    stopTimer();
    if (state === 'pinch') {
      afterPinch();
      return;
    }
    const was = state;
    const s = start;
    state = 'idle';
    start = null;
    if (was === 'pending') cb.tap({ target: s.target, x: s.x, y: s.y, held: s.held });
    else if (was === 'drag') cb.dragEnd();
  }

  // Lifting one finger of a pinch leaves the other one panning, so it does not tap or drag.
  function afterPinch() {
    if (pointers.size >= 2) return;
    if (pointers.size === 1) {
      state = 'pan';
      start = null;
    } else {
      state = 'idle';
    }
  }

  function cancel(id) {
    if (!pointers.delete(id)) return;
    if (state === 'pinch') afterPinch();
    else if (pointers.size === 0) abandon();
  }

  function cancelAll() {
    pointers.clear();
    abandon();
  }

  return {
    down, move, up, cancel, cancelAll,
    get state() { return state; },
    get fingers() { return pointers.size; },
  };
}
