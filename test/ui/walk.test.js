import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWalkInput, stickVector, walkDelta, turn, STICK_RADIUS, DEAD_ZONE, WALK_SPEED, MAX_FRAME, MAX_PITCH,
} from '../../src/ui/walkinput.js';
import { createLoop } from '../../src/ui/loop.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

function rig() {
  const looks = [];
  const sticks = [];
  const input = createWalkInput({
    inStickZone: (x) => x < 100,
    onLook: (dx, dy) => looks.push([dx, dy]),
    onStick: (s) => sticks.push(s),
  });
  return { input, looks, sticks };
}

test('the stick has a dead zone, reaches full speed at its rim and no more beyond it', () => {
  assert.deepEqual(stickVector(0, 0), { x: 0, y: 0 });
  assert.deepEqual(stickVector(STICK_RADIUS * DEAD_ZONE * 0.9, 0), { x: 0, y: 0 });
  near(stickVector(0, -STICK_RADIUS).y, 1);
  near(stickVector(300, 0).x, 1);
  const v = stickVector(200, 200);
  near(Math.hypot(v.x, v.y), 1);
});

test('forward follows the yaw: 0 is -z, a quarter turn left is -x', () => {
  const ahead = { x: 0, y: 1 };
  const straight = walkDelta(ahead, 0, 0.1);
  near(straight.dx, 0);
  near(straight.dz, -0.1 * WALK_SPEED);
  const left = walkDelta(ahead, Math.PI / 2, 0.1);
  near(left.dx, -0.1 * WALK_SPEED);
  near(left.dz, 0);
  near(walkDelta({ x: 1, y: 0 }, 0, 0.1).dx, 0.1 * WALK_SPEED);
});

test('a long gap between frames moves no further than the frame cap', () => {
  const long = walkDelta({ x: 0, y: 1 }, 0, 30);
  near(long.dz, -MAX_FRAME * WALK_SPEED);
  near(walkDelta({ x: 0, y: 1 }, 0, -1).dz, 0);
});

test('looking: right turns right, up looks up, and pitch has limits', () => {
  assert.ok(turn({ yaw: 0, pitch: 0 }, 10, 0).yaw < 0);
  assert.ok(turn({ yaw: 0, pitch: 0 }, 0, -10).pitch > 0);
  assert.equal(turn({ yaw: 0, pitch: 0 }, 0, -9999).pitch, MAX_PITCH);
  assert.ok(Math.abs(turn({ yaw: 3, pitch: 0 }, -9999, 0).yaw) <= Math.PI);
});

test('the thumb walks while another finger looks', () => {
  const { input, looks } = rig();
  input.down(1, 50, 400);
  input.down(2, 250, 300);
  input.move(1, 50, 400 - STICK_RADIUS);
  input.move(2, 260, 295);
  near(input.vector.y, 1);
  assert.deepEqual(looks, [[10, 5 * -1]]);
  input.up(2);
  near(input.vector.y, 1);
  input.move(2, 400, 400);
  assert.equal(looks.length, 1);
});

for (const how of ['up', 'cancel', 'cancelAll']) {
  test(`the joystick springs back on ${how}`, () => {
    const { input, sticks } = rig();
    input.down(1, 50, 400);
    input.move(1, 50, 300);
    assert.ok(input.moving);
    input[how](1);
    assert.equal(input.moving, false);
    assert.equal(sticks.at(-1), null);
    input.move(1, 50, 200);
    assert.equal(input.moving, false);
  });
}

test('lifting the look finger first or last does not move the stick to it', () => {
  const { input } = rig();
  input.down(1, 250, 300);
  input.down(2, 50, 400);
  input.up(1);
  input.move(2, 50, 300);
  assert.ok(input.moving);
});

test('the loop runs only while asked to, and rest time is not replayed', () => {
  const queue = [];
  const frames = [];
  let more = true;
  const loop = createLoop((s) => { frames.push(s); return more; }, {
    request: (fn) => queue.push(fn), cancel: () => { queue.length = 0; },
  });
  const run = (now) => queue.shift()(now);
  loop.wake();
  loop.wake();
  assert.equal(queue.length, 1);
  run(1000);
  run(1016);
  more = false;
  run(1032);
  assert.equal(queue.length, 0);
  assert.equal(loop.running, false);
  more = true;
  loop.wake();
  run(99000);
  loop.stop();
  assert.equal(queue.length, 0);
  loop.wake();
  run(200000);
  assert.deepEqual(frames, [0, 0.016, 0.016, 0, 0]);
});
