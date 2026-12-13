import test from 'node:test';
import assert from 'node:assert/strict';
import { createGestures, TAP_SLOP, HOLD_MS } from '../../src/ui/gestures.js';

const THING = { id: 'thing' };
const GROUND = { id: null };

function rig({ target = THING, drag = true, hold = false } = {}) {
  const log = [];
  let timer = null;
  const names = ['tap', 'hold', 'dragStart', 'dragMove', 'dragEnd', 'dragCancel', 'pan', 'pinch'];
  const g = createGestures({
    hitTest: () => target,
    canDrag: () => drag,
    canHold: () => hold,
    on: Object.fromEntries(names.map((n) => [n, (arg) => log.push([n, arg])])),
    setTimer: (fn, ms) => { timer = { fn, ms }; return 1; },
    clearTimer: () => { timer = null; },
  });
  return {
    g, log, kinds: () => log.map(([n]) => n),
    get timer() { return timer; },
    fire() { const t = timer; timer = null; t.fn(); },
  };
}

test('a wobbly finger inside the slop is a tap', () => {
  const r = rig();
  r.g.down(1, 100, 100);
  r.g.move(1, 100 + TAP_SLOP - 1, 100);
  r.g.move(1, 96, 104);
  r.g.up(1, 96, 104);
  assert.deepEqual(r.kinds(), ['tap']);
  assert.deepEqual([r.log[0][1].x, r.log[0][1].y], [100, 100]);
});

test('one finger on a draggable thing drags it, measured from where it landed', () => {
  const r = rig();
  r.g.down(1, 100, 100);
  r.g.move(1, 130, 100);
  r.g.move(1, 160, 100);
  r.g.up(1, 170, 100);
  assert.deepEqual(r.kinds(), ['dragStart', 'dragMove', 'dragMove', 'dragMove', 'dragEnd']);
  assert.equal(r.log[0][1].x, 100);
  assert.equal(r.log[3][1].x, 170);
});

test('one finger anywhere else pans', () => {
  const r = rig({ target: GROUND, drag: false });
  r.g.down(1, 0, 0);
  r.g.move(1, 10, 0);
  r.g.move(1, 20, 0);
  r.g.move(1, 50, 5);
  r.g.up(1, 50, 5);
  assert.deepEqual(r.kinds(), ['pan', 'pan']);
  assert.deepEqual([r.log[1][1].dx, r.log[1][1].dy], [30, 5]);
});

test('a finger may rest for 400 ms before a swipe, and a hold still takes less than half a second', () => {
  assert.ok(HOLD_MS > 400 && HOLD_MS < 500);
});

test('a hold picks a thing up; a quick swipe does not', () => {
  const held = rig({ drag: false, hold: true });
  held.g.down(1, 0, 0);
  assert.equal(held.timer.ms, HOLD_MS);
  held.fire();
  held.g.move(1, 40, 0);
  held.g.up(1, 40, 0);
  assert.deepEqual(held.kinds(), ['hold', 'dragStart', 'dragMove', 'dragMove', 'dragEnd']);

  const swiped = rig({ drag: false, hold: true });
  swiped.g.down(1, 0, 0);
  swiped.g.move(1, 40, 0);
  assert.equal(swiped.timer, null);
  swiped.g.up(1, 40, 0);
  assert.deepEqual(swiped.kinds(), ['pan']);
});

test('a second finger cancels a drag, then pinches; nothing is dropped or tapped', () => {
  const r = rig();
  r.g.down(1, 100, 100);
  r.g.move(1, 150, 100);
  r.g.down(2, 250, 100);
  r.g.move(2, 350, 100);
  r.g.up(2, 350, 100);
  r.g.move(1, 160, 100);
  r.g.up(1, 160, 100);
  assert.deepEqual(r.kinds(), ['dragStart', 'dragMove', 'dragCancel', 'pinch', 'pan']);
  const pinch = r.log[3][1];
  assert.equal(pinch.factor, 2);
  assert.equal(pinch.dx, 50);
  assert.equal(r.g.state, 'idle');
});

test('a second finger before any movement turns a tap into a pinch', () => {
  const r = rig({ hold: true });
  r.g.down(1, 0, 0);
  r.g.down(2, 100, 0);
  assert.equal(r.timer, null);
  r.g.up(1, 0, 0);
  r.g.up(2, 100, 0);
  assert.deepEqual(r.kinds(), []);
});

test('two fingers moving together pan without zooming', () => {
  const r = rig();
  r.g.down(1, 0, 0);
  r.g.down(2, 100, 0);
  r.g.move(1, 0, 20);
  r.g.move(2, 100, 20);
  const total = r.log.reduce((t, [, p]) => ({ dy: t.dy + p.dy, factor: t.factor * p.factor }), { dy: 0, factor: 1 });
  assert.equal(total.dy, 20);
  assert.ok(Math.abs(total.factor - 1) < 1e-9);
});

test('a third finger changes nothing, and swapping fingers does not jump', () => {
  const r = rig();
  r.g.down(1, 0, 0);
  r.g.down(2, 100, 0);
  r.g.down(3, 300, 300);
  r.g.move(3, 320, 320);
  assert.deepEqual(r.kinds(), []);
  r.g.up(1, 0, 0);
  r.g.move(3, 321, 320);
  assert.ok(Math.abs(r.log[0][1].dx) <= 1);
});

for (const how of ['cancel', 'cancelAll']) {
  test(`${how} in the middle of a drag drops the drag and leaves a clean state`, () => {
    const r = rig();
    r.g.down(1, 0, 0);
    r.g.move(1, 50, 0);
    r.g[how](1);
    r.g.move(1, 90, 0);
    r.g.up(1, 90, 0);
    assert.deepEqual(r.kinds(), ['dragStart', 'dragMove', 'dragCancel']);
    assert.equal(r.g.state, 'idle');
    assert.equal(r.g.fingers, 0);
    r.g.down(2, 5, 5);
    r.g.up(2, 5, 5);
    assert.equal(r.kinds().at(-1), 'tap');
  });
}

test('lost capture after a normal release is harmless', () => {
  const r = rig();
  r.g.down(1, 0, 0);
  r.g.move(1, 50, 0);
  r.g.up(1, 50, 0);
  r.g.cancel(1);
  assert.equal(r.kinds().at(-1), 'dragEnd');
  assert.ok(!r.kinds().includes('dragCancel'));
});

test('cancelling a finger that has not moved gives no tap and no hold', () => {
  const r = rig({ hold: true });
  r.g.down(1, 0, 0);
  r.g.cancel(1);
  assert.equal(r.timer, null);
  assert.deepEqual(r.kinds(), []);
});

test('a pointer that lands again after a lost release starts afresh', () => {
  const r = rig();
  r.g.down(1, 0, 0);
  r.g.move(1, 50, 0);
  r.g.down(1, 200, 200);
  r.g.up(1, 200, 200);
  assert.deepEqual(r.kinds(), ['dragStart', 'dragMove', 'dragCancel', 'tap']);
});

test('moves from unknown pointers, like a hovering mouse, are ignored', () => {
  const r = rig();
  r.g.move(9, 10, 10);
  r.g.up(9, 10, 10);
  assert.deepEqual(r.kinds(), []);
});

test('a given target, such as a handle, wins over what lies under the finger', () => {
  const r = rig();
  r.g.down(1, 0, 0, { handle: 'n' });
  r.g.move(1, 0, 40);
  assert.deepEqual(r.log[0][1].target, { handle: 'n' });
});

test('a pan keeps the ground under the finger from the first touch', () => {
  let x = 0;
  let y = 0;
  const g = createGestures({ hitTest: () => ({}), on: { pan: ({ dx, dy }) => { x += dx; y += dy; } } });
  g.down(1, 100, 100);
  for (let i = 1; i <= 20; i++) g.move(1, 100 + i * 2, 100 - i * 3);
  assert.deepEqual([x, y], [40, -60]);
});
