import test from 'node:test';
import assert from 'node:assert/strict';
import { createView } from '../../src/view/view.js';
import { bigHouse } from './helpers.js';

const house = bigHouse(3, 4);

// A canvas and a renderer without a browser. `frame()` runs the animation frames asked for so far.
function open(t, { width = 375, height = 600, left = 0, top = 0, ratio = 3 } = {}) {
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: width, clientHeight: height,
    getBoundingClientRect: () => ({ left, top, width: canvas.clientWidth, height: canvas.clientHeight }),
  });
  const queue = [], log = { draws: 0, sizes: [], ratios: [], options: null };
  const saved = { raf: globalThis.requestAnimationFrame, ratio: globalThis.devicePixelRatio };
  globalThis.requestAnimationFrame = (fn) => queue.push(fn);
  globalThis.devicePixelRatio = ratio;
  t.after(() => { globalThis.requestAnimationFrame = saved.raf; globalThis.devicePixelRatio = saved.ratio; });
  const view = createView(canvas, (options) => {
    log.options = options;
    return { setPixelRatio: (r) => log.ratios.push(r), setSize: (...a) => log.sizes.push(a), render: () => log.draws++ };
  });
  return { view, canvas, log, queue, frame: () => { for (const fn of queue.splice(0)) fn(); } };
}

test('has exactly the documented methods', (t) => {
  assert.deepEqual(Object.keys(open(t).view).sort(), [
    'frameHouse', 'panBy', 'pick', 'preview', 'render', 'resize', 'setBusy', 'setHouse', 'setMode', 'setPets', 'setSelection', 'setTime', 'setWalker',
    'toScreen', 'zoomBy',
  ]);
});

test('draws by itself once per frame, and only after a change', (t) => {
  const { view, log, frame } = open(t);
  frame();
  let draws = log.draws;
  const expect = (n, what) => { frame(); assert.equal(log.draws - draws, n, what); draws = log.draws; };
  expect(0, 'nothing changed');
  view.setHouse(house); view.setSelection({ roomId: house.rooms[0].id }); view.panBy(1, 1);
  expect(1, 'several changes, one frame');
  view.setHouse(house); view.setMode('build'); view.preview(null); view.resize(); view.pick(5, 5); view.toScreen(1, 1); view.render();
  expect(0, 'calls that change nothing');
  for (const change of [
    () => view.zoomBy(1.1, 5, 5), () => view.frameHouse(), () => view.setSelection(null),
    () => view.preview({ roomId: house.rooms[0].id, x: 1, z: 1, ok: true }), () => view.preview(null),
    () => view.setMode('walk'), () => view.setWalker({ x: 1, z: 1, yaw: 0, pitch: 0 }), () => view.setTime('night'), () => view.setMode('build'),
  ]) { change(); expect(1, change.toString()); }
  view.panBy(1, 1); view.render();
  assert.equal(log.draws - draws, 1, 'render() draws right away');
  draws = log.draws;
  expect(0, 'and the frame that was asked for has nothing left to do');
});

test('pick and toScreen use page positions', (t) => {
  const { view } = open(t, { left: 40, top: 25 });
  view.setHouse(house);
  const at = view.pick(140, 225), p = view.toScreen(at.x, at.z);
  assert.ok(Math.abs(p.x - 140) < 1e-6 && Math.abs(p.y - 225) < 1e-6);
  view.zoomBy(1.3, 227, 325);
  const held = view.pick(227, 325);
  view.zoomBy(1.2, 227, 325);
  const q = view.toScreen(held.x, held.z);
  assert.ok(Math.abs(q.x - 227) < 1e-6 && Math.abs(q.y - 325) < 1e-6);
});

test('the pixel ratio is capped at 2 and a new size is drawn at once', (t) => {
  const { view, canvas, log } = open(t);
  assert.deepEqual(log.ratios, [2]);
  assert.deepEqual(log.sizes, [[375, 600, false]]);
  const before = log.draws;
  Object.assign(canvas, { clientWidth: 600, clientHeight: 375 });
  view.resize();
  assert.deepEqual(log.sizes.at(-1), [600, 375, false]);
  assert.equal(log.draws, before + 1);
});

test('a canvas without a size draws nothing until it gets one, then shows the whole house', (t) => {
  const { view, canvas, log, frame } = open(t, { width: 0, height: 0 });
  view.setHouse(house);
  frame();
  assert.equal(log.draws, 0);
  assert.ok(Number.isFinite(view.pick(10, 10).x));
  Object.assign(canvas, { clientWidth: 375, clientHeight: 600 });
  view.resize();
  assert.equal(log.draws, 1);
  for (const r of house.rooms) {
    const p = view.toScreen(r.x, r.z);
    assert.ok(p.x > 0 && p.x < 375 && p.y > 0 && p.y < 600);
  }
  Object.assign(canvas, { clientWidth: 0, clientHeight: 0 });
  view.resize();
  assert.equal(log.sizes.length, 1);
});

test('stops drawing while WebGL is lost and draws again after it returns', (t) => {
  const { view, canvas, log, frame } = open(t);
  view.setHouse(house);
  frame();
  const draws = log.draws;
  view.panBy(1, 1); // a frame is already asked for when the context goes
  const event = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(event);
  assert.ok(event.defaultPrevented, 'the browser is told to give the context back');
  view.zoomBy(1.1, 5, 5); view.render(); frame();
  assert.equal(log.draws, draws);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  frame();
  assert.equal(log.draws, draws + 1);
});

test('a device without WebGL gives an error with a code and the cause', () => {
  const cause = new Error('no context'), canvas = { getBoundingClientRect() {} };
  assert.throws(() => createView(canvas, () => { throw cause; }), { name: 'ViewError', code: 'NO_WEBGL', cause });
  for (const bad of [null, undefined, {}, 'view']) assert.throws(() => createView(bad), { code: 'BAD_INPUT' });
});

test('the real renderer reports missing WebGL the same way', (t) => {
  t.mock.method(console, 'error', () => {});
  const canvas = Object.assign(new EventTarget(), { getContext: () => null, getBoundingClientRect() {}, setAttribute() {} });
  assert.throws(() => createView(canvas), { code: 'NO_WEBGL' });
});

test('slow drawing makes the picture coarser step by step; a slow finger, hiccups and pauses do not', (t) => {
  const { view, log, frame } = open(t);
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  frame();
  view.setHouse(house);
  frame();
  // `cost` is how late the frame after a picture comes, `rest` the time until the finger moves again.
  const move = (times, cost, rest = 0) => {
    for (let i = 0; i < times; i++) {
      view.panBy(1, 0);
      frame();
      clock += typeof cost === 'function' ? cost(i) : cost;
      frame();
      clock += rest;
    }
  };
  move(100, 16, 120);
  move(100, (i) => (i % 5 ? 16 : 200));
  move(100, 33);
  move(60, 5000);
  assert.deepEqual(log.ratios, [2]);
  move(36, 90); // the first of these share a sample with the quick frames before
  assert.deepEqual(log.ratios, [2, 1.5]);
  move(100, 90);
  assert.deepEqual(log.ratios, [2, 1.5, 1]);
  assert.deepEqual(log.sizes.at(-1), [375, 600, false]);
});

test('while busy every frame is drawn, and a slow drag makes the picture coarser', (t) => {
  const { view, log, frame, queue } = open(t);
  let clock = 0, cost = 16;
  t.mock.method(performance, 'now', () => clock);
  view.setHouse(house);
  frame(); frame();
  // Twenty frames go by for each time the finger moves.
  const drag = (moves) => {
    for (let i = 0; i < moves; i++) {
      view.preview({ roomId: house.rooms[0].id, x: i, z: 0, ok: true });
      for (let k = 0; k < 20; k++) { clock += cost; frame(); }
    }
  };
  let draws = log.draws;
  view.setBusy(true);
  drag(20);
  assert.equal(log.draws - draws, 400, 'one picture a frame');
  assert.deepEqual(log.ratios, [2], 'a slow finger on a fast phone changes nothing');
  cost = 90;
  drag(3);
  assert.deepEqual(log.ratios, [2, 1.5]);
  view.preview(null);
  view.setBusy(false);
  frame(); frame();
  draws = log.draws;
  for (let i = 0; i < 5; i++) frame();
  assert.equal(log.draws, draws, 'at rest again');
  assert.equal(queue.length, 0);
});

test('busy drawing stops while WebGL is lost and goes on afterwards', (t) => {
  const { view, canvas, log, frame, queue } = open(t);
  view.setBusy(true);
  frame();
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  const draws = log.draws;
  for (let i = 0; i < 4; i++) frame();
  assert.equal(log.draws, draws);
  assert.equal(queue.length, 0);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  for (let i = 0; i < 4; i++) frame();
  assert.equal(log.draws, draws + 4);
  for (const v of [null, undefined, 0, 1, '', 'yes']) assert.throws(() => view.setBusy(v), { code: 'BAD_INPUT' });
});
