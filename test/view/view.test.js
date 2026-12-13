import test from 'node:test';
import assert from 'node:assert/strict';
import { addItem } from '../../src/model/house.js';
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
    'buildScale', 'frameHouse', 'frameRoom', 'panBy', 'pick', 'preview', 'render', 'resize', 'setBusy', 'setHouse', 'setMode', 'setPets', 'setSelection', 'setTime', 'setWalker',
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
  view.setHouse(house); view.setMode('build'); view.preview(null); view.resize(); view.pick(5, 5); view.toScreen(1, 1); view.buildScale(); view.render();
  expect(0, 'calls that change nothing');
  for (const change of [
    () => view.zoomBy(1.1, 5, 5), () => view.frameHouse(), () => view.frameRoom(house.rooms[1].id), () => view.setSelection(null),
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

// Plays frames while busy: each number is how long a frame takes, in ms. The finger moves now and then.
function play(t, { ratio = 3, document } = {}) {
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  if (document) {
    globalThis.document = document;
    t.after(() => { delete globalThis.document; });
  }
  const it = open(t, { ratio });
  it.view.setHouse(house);
  it.frame(); it.frame();
  const run = (took) => {
    clock += took;
    if (++run.count % 10 === 0) it.view.preview({ roomId: house.rooms[0].id, x: run.count, z: 0, ok: true });
    it.frame();
  };
  run.count = 0;
  return {
    ...it, frames: (list) => list.forEach(run), away: (ms) => { clock += ms; },
    // How long steady frames take to make the picture coarser, in ms; Infinity after a minute.
    wait(took) {
      const start = clock, before = it.log.ratios.length;
      while (clock - start < 60000) { run(took); if (it.log.ratios.length > before) return clock - start; }
      return Infinity;
    },
  };
}
const steady = (took, ms) => Array.from({ length: Math.ceil(ms / took) }, () => took);

test('while busy every frame is drawn, and none once it ends', (t) => {
  const { view, log, frame, frames, queue } = play(t);
  let draws = log.draws;
  view.setBusy(true);
  frames(steady(16, 6400));
  assert.equal(log.draws - draws, 400, 'one picture a frame');
  view.preview(null);
  view.setBusy(false);
  frame(); frame();
  draws = log.draws;
  for (let i = 0; i < 5; i++) frame();
  assert.equal(log.draws, draws, 'at rest again');
  assert.equal(queue.length, 0);
});

test('while busy, steady frames of 41 to 500 ms make the picture coarser within 2.5 seconds, one step at a time', (t) => {
  for (let took = 41; took <= 500; took++) {
    const { view, log, frames, wait } = play(t);
    view.setBusy(true);
    assert.ok(wait(took) <= 2500, `${took} ms`); // the first frame only starts the clock
    assert.deepEqual(log.ratios, [2, 1.5]);
    assert.ok(wait(took) <= 2000, `${took} ms, second step`);
    assert.deepEqual(log.ratios, [2, 1.5, 1]);
    frames(steady(took, 10000));
    assert.deepEqual(log.ratios, [2, 1.5, 1], 'no further');
  }
});

test('while busy, frames of a second and more count too, after four of them', (t) => {
  for (const took of [700, 1001, 1500, 4000]) {
    const { view, wait } = play(t);
    view.setBusy(true);
    assert.equal(wait(took), took * 4);
  }
});

test('while busy, frames of 41 to 500 ms that come after quick ones are noticed within four seconds', (t) => {
  let longest = 0;
  // Among all lengths and numbers of quick frames, four very short ones make the wait longest.
  for (const took of [...Array.from({ length: 66 }, (_, i) => 41 + i * 7), 487, 493]) for (const quick of [4, 8, 16, 33]) for (const ms of [1, 4 * quick, 500, 990, 1500]) {
    const { view, log, frames, wait } = play(t);
    view.setBusy(true);
    frames(steady(quick, ms));
    assert.deepEqual(log.ratios, [2]);
    const waited = wait(took);
    assert.ok(waited <= 4000, `${took} ms after ${ms} ms of ${quick}`);
    longest = Math.max(longest, waited);
  }
  assert.equal(longest, 8 * 493, 'the slowest case is among these');
});

test('while busy, quick frames, 30 a second and hiccups leave the picture alone', (t) => {
  const between = (took, hiccup, every) => Array.from({ length: 600 }, (_, i) => (i % every === every - 1 ? hiccup : took));
  for (const list of [
    steady(8, 20000), steady(16, 20000), steady(1000 / 30, 20000), steady(40, 20000),
    Array.from({ length: 600 }, (_, i) => [26, 41, 33, 33][i % 4]), // 30 a second, unevenly
    ...[100, 700, 1500, 30000].flatMap((hiccup) => [between(16, hiccup, 7), between(33, hiccup, 7), [hiccup, ...steady(16, 5000)], [hiccup, ...steady(33, 5000)]]),
    [16, 16, 2000, 2000, ...steady(16, 5000)], [2000, 16, 2000, ...steady(16, 5000)],
  ]) {
    const { view, log, frames } = play(t);
    view.setBusy(true);
    frames(list);
    assert.deepEqual(log.ratios, [2], list.slice(0, 8).join());
  }
});

test('a visit to another app during a drag starts the measuring again', (t) => {
  for (const hidden of [300, 1200, 60000]) {
    const document = Object.assign(new EventTarget(), { hidden: false });
    const { view, log, frames, away } = play(t, { document });
    const show = (on) => { document.hidden = !on; document.dispatchEvent(new Event('visibilitychange')); };
    view.setBusy(true);
    // A few slow frames on the way out and on the way back, again and again.
    for (let i = 0; i < 6; i++) {
      frames([16, 16, 200, 200]);
      show(false);
      away(hidden);
      show(true);
      frames([200, 200, 16, 16]);
      frames(steady(16, 1500));
    }
    assert.deepEqual(log.ratios, [2], `${hidden} ms away`);
    for (let i = 0; i < 10; i++) { frames([200, 200, 200]); show(false); away(hidden); show(true); }
    assert.deepEqual(log.ratios, [2], 'never a whole second in one go');
  }
});

test('short slow drags add up, and the time between them does not count', (t) => {
  const { view, log, frames, frame, away } = play(t);
  const drag = (list) => { view.setBusy(true); frames(list); view.setBusy(false); frame(); frame(); };
  for (let i = 0; i < 20; i++) { drag(steady(16, 200)); away(5000); }
  assert.deepEqual(log.ratios, [2]);
  for (let i = 0; i < 6; i++) { drag([90, 90, 90, 90, 90]); away(5000); }
  assert.deepEqual(log.ratios, [2, 1.5]);
});

test('a screen that is as coarse as it gets is left alone', (t) => {
  const { view, log, wait } = play(t, { ratio: 1 });
  view.setBusy(true);
  assert.equal(wait(200), Infinity);
  assert.deepEqual(log.ratios, [1]);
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

// Walks the way the touch controls do: their own loop asks for a frame after moving the walker, and
// runs while the stick is held. Each number is how long a frame takes, in ms.
function walking(t, options) {
  const it = play(t, options);
  it.view.setMode('walk');
  it.frame(); it.frame();
  let held = false, steps = 0, move = () => it.view.setWalker({ x: steps * 0.01, z: 1, yaw: 0, pitch: 0 });
  const tick = () => { if (!held) return; steps++; move(); requestAnimationFrame(tick); };
  const hold = () => { if (held) return; held = true; requestAnimationFrame(tick); };
  return {
    ...it, hold,
    release() { held = false; },
    moves(how) { move = () => how(steps); },
    // One move with the stick: frames with it held, then a rest with only the frames still due.
    push(list, rest = 0) { hold(); it.frames(list); held = false; it.frames([16, 16]); it.away(rest); },
  };
}

test('steady slow frames while walking make the picture coarser within two seconds, one step at a time', (t) => {
  for (const took of [41, 45, 60, 90, 150, 250, 400, 500]) {
    const { view, log, frames, wait, hold } = walking(t);
    hold();
    assert.ok(wait(took) <= 2000 + took * 2, `${took} ms: ${log.ratios}`); // the first two frames only start the walk
    assert.ok(wait(took) <= 2000, `${took} ms, second step`);
    assert.deepEqual(log.ratios, [2, 1.5, 1]);
    frames(steady(took, 10000));
    assert.deepEqual(log.ratios, [2, 1.5, 1], 'no further');
    view.setMode('build');
  }
});

test('while walking, frames of a second and more count too', (t) => {
  for (const took of [700, 1001, 1500, 4000]) {
    const { wait, hold } = walking(t);
    hold();
    assert.equal(wait(took), took * 5);
  }
});

test('walking frames that turn slow are noticed within four seconds', (t) => {
  let longest = 0;
  for (const took of [41, 50, 100, 300, 487, 493, 500]) for (const fast of [4, 16, 33]) for (const quick of [...Array.from({ length: 8 }, (_, i) => (i + 1) * fast), 500, 900, 990, 5000]) {
    const { log, frames, wait, hold } = walking(t);
    hold();
    frames(steady(fast, quick));
    assert.deepEqual(log.ratios, [2]);
    const waited = wait(took);
    assert.ok(waited <= 4000, `${took} ms after ${quick} ms of ${fast}`);
    longest = Math.max(longest, waited);
  }
  assert.equal(longest, 8 * 493, 'the slowest case is among these');
});

test('a walk at full speed or at 30 frames a second, with hiccups, leaves the picture alone', (t) => {
  for (const took of [8, 16, 1000 / 30, 40]) for (const hiccup of [took, 100, 700, 1500, 30000]) {
    const { log, frames, hold } = walking(t);
    hold();
    frames([hiccup, ...Array.from({ length: 600 }, (_, i) => (i % 7 === 6 ? hiccup : took))]);
    assert.deepEqual(log.ratios, [2], `${took} ms with ${hiccup} ms`);
  }
});

test('rests between moves are not timed, and short slow moves add up', (t) => {
  for (const rest of [0, 60, 300, 900, 5000]) {
    const quick = walking(t);
    for (let i = 0; i < 40; i++) quick.push(steady(16, 150), rest);
    for (let i = 0; i < 40; i++) quick.push([16], rest); // a single step each
    assert.deepEqual(quick.log.ratios, [2], `rests of ${rest} ms`);
    const slow = walking(t);
    for (let i = 0; i < 8 && slow.log.ratios.length < 2; i++) slow.push([90, 90, 90, 90, 90], rest);
    assert.deepEqual(slow.log.ratios, [2, 1.5]);
  }
});

test('pictures that come one at a time do not count, however late the next frame is', (t) => {
  const { view, log, frame, away } = walking(t);
  for (const late of [16, 90, 400, 5000]) for (let i = 0; i < 60; i++) {
    view.setWalker({ x: i * 0.01, z: 1, yaw: 0, pitch: 0 });
    frame();
    away(late);
    frame();
    away(120);
  }
  assert.deepEqual(log.ratios, [2]);
});

test('moving pets and looking around count like walking', (t) => {
  const home = addItem(house, 'dog', house.rooms[0].id);
  for (const how of [
    (view) => (i) => view.setPets([{ itemId: home.id, x: 1 + i * 0.01, z: 1, yaw: 0, moving: true }]),
    (view) => (i) => view.setWalker({ x: 1, z: 1, yaw: i * 0.01, pitch: 0 }),
  ]) {
    const { view, log, wait, hold, moves } = walking(t);
    view.setHouse(home.house);
    moves(how(view));
    hold();
    assert.ok(wait(100) <= 2000);
    assert.deepEqual(log.ratios, [2, 1.5]);
  }
});

test('a visit to another app during a walk is not timed', (t) => {
  for (const hidden of [300, 1200, 60000]) {
    const document = Object.assign(new EventTarget(), { hidden: false });
    const { log, frames, away, hold } = walking(t, { document });
    const show = (on) => { document.hidden = !on; document.dispatchEvent(new Event('visibilitychange')); };
    hold();
    for (let i = 0; i < 20; i++) {
      frames([16, 16, 200, 200]);
      show(false);
      away(hidden);
      show(true);
      frames([200, 200, 16, 16]);
    }
    // The visit itself is no slow picture that adds to the slow ones after it.
    for (let i = 0; i < 5; i++) {
      frames(steady(16, 1500));
      show(false);
      away(hidden);
      show(true);
      frames([600, 600, 600, ...steady(16, 1500)]);
    }
    assert.deepEqual(log.ratios, [2], `${hidden} ms away`);
  }
});
