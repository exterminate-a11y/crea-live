// Starts the app against a small stand-in for the page. Checks the wiring, not the looks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveObjectURL } from 'node:buffer';
import { createHouseScene } from '../../src/view/scene.js';
import { labelsFor } from '../../src/ui/names.js';
import { WORDS } from '../../src/ui/words.js';
import { createStore } from '../../src/model/store.js';
import { GROUPS, ITEMS, PAINTS, PATTERNS, ROOM_TYPES } from '../../src/model/catalog.js';
import { toJSON } from '../../src/model/save.js';
import { addRoom, createHouse, removeRoom, renameHouse } from '../../src/model/house.js';
import { hold, withFinger } from './hold.js';

const WIDTH = 320;
const HEIGHT = 568;
let clock = 1000;
const clicked = []; // what the app itself clicked, which opens a file or a download

class Node_ extends EventTarget {
  constructor(tag) {
    super();
    Object.assign(this, { tag, children: [], dataset: {}, attrs: {}, hidden: false, disabled: false, textContent: '', className: '' });
    this.style = { setProperty(k, v) { this[k] = v; } };
    const on = new Set();
    this.classes = on;
    this.classList = {
      add: (c) => on.add(c), remove: (c) => on.delete(c), toggle: (c, want) => (want ? on.add(c) : on.delete(c)),
    };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'hidden') this.hidden = true; }
  getBoundingClientRect() {
    const top = this.className === 'top';
    return top ? { left: 8, top: 8, right: 312, bottom: 64 } : { left: 0, top: 0, right: WIDTH, bottom: HEIGHT - 72 };
  }
  setPointerCapture() {}
  focus() { doc.activeElement = this; }
  blur() { doc.activeElement = null; this.dispatchEvent(new Event('blur')); }
  select() { this.selected = true; }
  click() { clicked.push(this); }
  /** Understands lists of tag and class names. */
  closest(selector) {
    return selector.split(', ').some((s) => (s[0] === '.' ? this.className.split(' ').includes(s.slice(1)) : this.tag === s)) ? this : null;
  }
  getContext() { return null; }
  *all() { yield this; for (const c of this.children) yield* c.all(); }
}

const notYet = { gone: 0, remove() { this.gone++; } };
const ids = { view: new Node_('canvas'), ui: new Node_('div'), 'not-yet': notYet };
const frames = [];
const store = new Map();
const win = new EventTarget();
const doc = new EventTarget();
Object.assign(doc, { hidden: false, body: new Node_('body'), getElementById: (id) => ids[id], createElement: (t) => new Node_(t) });
Object.assign(globalThis, {
  document: doc,
  window: win,
  Element: Node_,
  innerWidth: WIDTH,
  innerHeight: HEIGHT,
  requestAnimationFrame: (fn) => frames.push(fn),
  cancelAnimationFrame: () => { frames.length = 0; },
  ResizeObserver: class { observe() {} },
});
win.localStorage = {
  get length() { return store.size; },
  key: (n) => [...store.keys()][n] ?? null,
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => { store.set(k, v); },
  removeItem: (k) => { store.delete(k); },
};
let scrolls = 0;
win.scrollTo = () => { scrolls++; };
performance.now = () => clock;

const { error } = console;
console.error = () => {};
const { startApp } = await import('../../src/ui/app.js');
console.error = error;
const noWebGL = notYet.gone;
const broken = { mode: doc.body.dataset.mode, texts: [...ids.ui.all()].map((n) => n.textContent) };

const nodes = () => [...ids.ui.all()];
const labelled = (label) => nodes().find((n) => n.attrs['aria-label'] === label);
const classed = (name) => nodes().find((n) => n.className.split(' ').includes(name));

function fire(target, type, props = {}) {
  const e = new Event(type, { cancelable: true });
  for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v });
  target.dispatchEvent(e);
  return e;
}
const runFrames = (n = 1) => {
  for (let i = 0; i < n && frames.length; i++) {
    clock += 16;
    for (const f of frames.splice(0)) f(clock);
  }
};
function click(label) {
  clock += 1000;
  const b = labelled(label);
  assert.ok(b, `no button "${label}"`);
  assert.ok(!b.disabled, `"${label}" is disabled`);
  fire(b, 'click');
  clock += 1000;
  runFrames();
}
const press = (node) => { clock += 1000; fire(node, 'click'); clock += 1000; runFrames(); };
const dismiss = () => { for (let i = 0; i < 9 && !classed('note').hidden; i++) press(classed('note-ok')); };
const finger = (type, id, x, y, target = ids.view) => fire(target, type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', button: 0 });

// docs/ARCHITECTURE.md, "When the app does not start".
test('the words for an app that does not load are in the page itself, and go away once the app is there', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.match(html, /<p id="not-yet">Crea-live is still loading\. [^<]*close Crea-live and open it again later\.<\/p>/);
  assert.equal(noWebGL, 1, 'the message about 3D takes their place');
  assert.equal(afterStart, 1);
});

// docs/ARCHITECTURE.md, "When the app does not start".
test('when the start breaks off, the words about an app that does not load stay', (t) => {
  const { gone } = notYet;
  // This start leaves nothing behind for the one the other tests use.
  for (const target of [ids.view, win, doc]) t.mock.method(target, 'addEventListener', () => {});
  const before = [...ids.ui.children];
  assert.throws(() => startApp({ ...createHouseScene(), resize() { throw new Error('broken off'); } }), /broken off/);
  assert.equal(notYet.gone, gone);
  ids.ui.children = before;
  frames.length = 0;
  store.clear();
});

test('without WebGL there is a message instead of a blank page', () => {
  assert.equal(broken.mode, 'broken');
  assert.ok(broken.texts.includes(WORDS.no3d));
});

const scene = createHouseScene();
scene.setSize(WIDTH, HEIGHT - 72);
const walkers = [];
const times = [];
const pets = [];
const busy = [];
const closeUps = [];
const view = {
  ...scene, resize() {}, render() {},
  buildScale: () => scene.toScreen(1, 0).x - scene.toScreen(0, 0).x,
  frameRoom: (id) => closeUps.push(id),
  setTime: (t) => times.push(t), setPets: (p) => pets.push(p), setBusy: (b) => busy.push(b),
  setWalker(w) { walkers.push(w); scene.setWalker(w); },
};
ids.ui.replaceChildren();
notYet.gone = 0;
startApp(view);
const afterStart = notYet.gone;
runFrames();
const houses = createStore(win.localStorage);
const saved = () => houses.load().house;
const kept = () => JSON.stringify([...store]);
const middle = () => {
  const r = saved().rooms[0];
  return view.toScreen(r.x + r.w / 2, r.z + r.d / 2);
};

test('the page ignores browser zoom, menus, selection and scrolling', () => {
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'selectstart', 'dblclick']) {
    assert.ok(fire(doc, type).defaultPrevented, type);
  }
  const card = Object.assign(new Node_('div'), { className: 'cards scroll' });
  const ground = new Node_('div');
  assert.ok(fire(doc, 'touchmove', { target: ground, touches: [1] }).defaultPrevented);
  assert.ok(!fire(doc, 'touchmove', { target: card, touches: [1] }).defaultPrevented, 'cards scroll');
  assert.ok(fire(doc, 'touchmove', { target: card, touches: [1, 2] }).defaultPrevented, 'but do not zoom');
  assert.ok(fire(ids.view, 'touchstart').defaultPrevented);
});

test('a name that is being typed can be selected, pasted into and moved through, but not zoomed', () => {
  const input = new Node_('input');
  for (const type of ['contextmenu', 'selectstart', 'dblclick']) assert.ok(!fire(doc, type, { target: input }).defaultPrevented, type);
  assert.ok(!fire(doc, 'touchmove', { target: input, touches: [1] }).defaultPrevented);
  assert.ok(fire(doc, 'touchmove', { target: input, touches: [1, 2] }).defaultPrevented);
  assert.ok(fire(doc, 'gesturestart', { target: input }).defaultPrevented);
});

test('walking with no rooms offers the room cards', () => {
  click('Walk in my house');
  assert.equal(doc.body.dataset.mode, 'build');
  assert.equal(classed('sheet').hidden, false);
  assert.equal(classed('toast').textContent, WORDS.roomFirst);
});

test('a card adds a room, with its buttons around it, and saves it', () => {
  click('Bedroom');
  assert.equal(classed('sheet').hidden, true);
  assert.equal(saved().rooms.length, 1);
  assert.equal(classed('start').hidden, true);
  for (const b of ['Delete', 'Stretch the top side', 'Stretch the left side']) assert.equal(labelled(b).hidden, false, b);
  assert.equal(labelled('Turn').hidden, true);
});

test('a handle resizes through the same gestures as the canvas', () => {
  const { w } = saved().rooms[0];
  const cell = view.toScreen(1, 0).x - view.toScreen(0, 0).x;
  clock += 1000;
  finger('pointerdown', 5, 200, 300, labelled('Stretch the right side'));
  finger('pointermove', 5, 200 + cell * 2, 300);
  finger('pointerup', 5, 200 + cell * 2, 300);
  finger('lostpointercapture', 5, 0, 0);
  assert.equal(saved().rooms[0].w, w + 2);
  click('Undo');
  assert.equal(saved().rooms[0].w, w);
});

test('turning the phone, hiding the page or a lost finger ends a drag without an edit', async () => {
  const ends = [
    () => fire(win, 'orientationchange'),
    () => fire(win, 'blur'),
    () => fire(win, 'resize'),
    () => fire(win, 'pagehide'),
    () => { doc.hidden = true; fire(doc, 'visibilitychange'); doc.hidden = false; fire(doc, 'visibilitychange'); },
    () => { fire(win, 'touchend', { touches: [] }); return new Promise((done) => { setTimeout(done, 80); }); },
    () => finger('pointercancel', 1, 0, 0),
    () => finger('lostpointercapture', 1, 0, 0),
  ];
  for (const end of ends) {
    clock += 1000;
    const before = kept();
    const p = middle();
    finger('pointerdown', 1, p.x, p.y);
    finger('pointermove', 1, p.x + 90, p.y + 90);
    runFrames();
    assert.equal(labelled('Delete').hidden, true, 'a drag is going on');
    assert.equal(busy.at(-1), true);
    await end();
    assert.equal(busy.at(-1), false);
    finger('pointermove', 1, p.x + 120, p.y + 120);
    finger('pointerup', 1, p.x + 120, p.y + 120);
    assert.equal(kept(), before);
  }
});

test('walking: two fingers at once, then every finger lost stops the walker', () => {
  click('Walk in my house');
  assert.equal(doc.body.dataset.mode, 'walk');
  finger('pointerdown', 1, 60, 480);
  finger('pointerdown', 2, 250, 300);
  finger('pointermove', 1, 60, 420);
  finger('pointermove', 2, 240, 300);
  runFrames(10);
  assert.ok(walkers.at(-1).yaw !== walkers[0].yaw);
  assert.ok(walkers.at(-1).x !== walkers[0].x || walkers.at(-1).z !== walkers[0].z);
  assert.ok(classed('stick').classes.has('on'));
  fire(win, 'blur');
  assert.ok(!classed('stick').classes.has('on'));
  runFrames(3);
  const count = walkers.length;
  runFrames(5);
  assert.equal(walkers.length, count);
  assert.equal(frames.length, 0, 'no frames while standing still');
});

test('build buttons are gone while walking, and the joystick only shows then', () => {
  const build = ['top', 'bar', 'tray', 'bin', 'turn', 'handle'];
  const walk = ['stick', 'back', 'time'];
  const shown = (name) => nodes().some((n) => n.className.split(' ').includes(name) && !n.hidden);
  const walking = doc.body.dataset.mode === 'walk';
  if (walking) click('Back to building');
  assert.ok(shown('top') && shown('bar') && !shown('stick') && !shown('back'));
  click('Walk in my house');
  for (const name of build) assert.equal(shown(name), false, name);
  for (const name of walk) assert.ok(shown(name), name);
  win.dispatchEvent(new Event('resize'));
  runFrames(3);
  for (const name of build) assert.equal(shown(name), false, `${name} after a resize`);
  click('Back to building');
  assert.ok(shown('top') && shown('bar') && !shown('stick') && !shown('back'));
  if (walking) click('Walk in my house');
});

test('turning the phone frames the house again; other size changes do not', () => {
  let framed = 0;
  const { frameHouse } = view;
  view.frameHouse = () => { framed++; frameHouse(); };
  const size = (w, h) => {
    Object.assign(globalThis, { innerWidth: w, innerHeight: h });
    win.dispatchEvent(new Event('resize'));
  };
  size(WIDTH, HEIGHT - 60);
  assert.equal(framed, 0);
  size(HEIGHT, WIDTH);
  assert.equal(framed, 1);
  size(WIDTH, HEIGHT);
  assert.equal(framed, 2);
  view.frameHouse = frameHouse;
});

test('turning the phone after the app came close to a room frames that room again', () => {
  let framed = 0;
  const { frameHouse } = view;
  view.frameHouse = () => { framed++; frameHouse(); };
  const size = (w, h) => {
    Object.assign(globalThis, { innerWidth: w, innerHeight: h });
    win.dispatchEvent(new Event('resize'));
  };
  const walking = doc.body.dataset.mode === 'walk';
  if (walking) click('Back to building');
  click('Rooms');
  view.zoomBy(0.5, 160, 250);
  const p = middle();
  finger('pointerdown', 1, p.x, p.y);
  finger('pointerup', 1, p.x, p.y);
  closeUps.length = 0;
  framed = 0;
  click('Stuff');
  const { id } = saved().rooms[0];
  assert.deepEqual(closeUps, [id]);
  size(HEIGHT, WIDTH);
  size(WIDTH, HEIGHT);
  assert.deepEqual(closeUps, [id, id, id]);
  assert.equal(framed, 0);
  click('Rooms');
  assert.equal(framed, 1);
  size(HEIGHT, WIDTH);
  size(WIDTH, HEIGHT);
  assert.equal(closeUps.length, 3);
  assert.equal(framed, 3);
  view.frameHouse = frameHouse;
  if (walking) click('Walk in my house');
});

test('a double tap on the way out does not press what appears under the finger', () => {
  const before = kept();
  click('Back to building');
  assert.equal(doc.body.dataset.mode, 'build');
  clock -= 1000;
  fire(labelled('Undo'), 'click');
  assert.equal(kept(), before);
});

const cardLabels = () => classed('cards').children.map((n) => n.attrs['aria-label']);
const groupButton = (id) => classed('tabs').children[GROUPS.findIndex((g) => g.id === id)];
const openGroup = (id) => { clock += 1000; fire(groupButton(id), 'click'); clock += 1000; };

test('furniture cards come one group at a time, starting with the one that suits the room', () => {
  click('Stuff');
  click('Add stuff');
  assert.equal(classed('tabs').hidden, false);
  assert.equal(groupButton('sleep').attrs['aria-pressed'], 'true');
  for (const { id } of GROUPS) {
    openGroup(id);
    assert.deepEqual(cardLabels(), ITEMS.filter((it) => it.group === id).map((it) => it.label));
    assert.deepEqual(GROUPS.filter((g) => groupButton(g.id).attrs['aria-pressed'] === 'true').map((g) => g.id), [id]);
  }
  click('Close');
  click('Add stuff');
  assert.equal(groupButton(GROUPS.at(-1).id).attrs['aria-pressed'], 'true', 'the last group is still open');
  click('Close');
});

test('furniture can be added, turned and deleted from the buttons', () => {
  click('Stuff');
  click('Add stuff');
  openGroup('live');
  click('Lamp');
  assert.equal(saved().items.length, 1);
  click('Turn');
  assert.equal(saved().items[0].rot, 1);
  click('Delete');
  assert.equal(saved().items.length, 0);
});

test('furniture level with the top buttons still has its own buttons', () => {
  click('Stuff');
  click('Add stuff');
  openGroup('live');
  click('Lamp');
  const [lamp] = saved().items;
  const room = saved().rooms[0];
  const p = view.toScreen(room.x + lamp.x, room.z + lamp.z);
  view.panBy(0, 30 - p.y);
  fire(win, 'resize');
  const y = view.toScreen(room.x + lamp.x, room.z + lamp.z).y;
  assert.ok(y < 50, 'above the clear area');
  assert.equal(labelled('Turn').hidden, false);
  click('Delete');
  assert.equal(saved().items.length, 0);
  view.frameHouse();
});

test('a tap still counts when the browser reports the touch end before the pointer up', () => {
  click('Rooms');
  clock += 1000;
  finger('pointerdown', 1, 10, 70);
  finger('pointerup', 1, 10, 70);
  runFrames();
  assert.equal(labelled('Delete').hidden, true, 'nothing is selected');
  const p = middle();
  finger('pointerdown', 1, p.x, p.y);
  fire(win, 'touchend', { touches: [] });
  finger('pointerup', 1, p.x, p.y);
  runFrames();
  assert.equal(labelled('Delete').hidden, false);
});

test('a chosen color is worn by the pattern chips; a second tap puts it back, a double tap does not', () => {
  click('Paint');
  const tray = classed('tray');
  const red = PAINTS.find((p) => p.id === 'red').color;
  click('Red');
  assert.equal(tray.style['--paint'], red);
  fire(labelled('Red'), 'click');
  assert.notEqual(tray.style['--paint'], red);
  fire(labelled('Red'), 'click');
  clock += 200;
  fire(labelled('Red'), 'click');
  assert.equal(tray.style['--paint'], red);
  fire(labelled('Stars'), 'click');
  assert.equal(labelled('Stars').attrs['aria-pressed'], 'true');
  assert.equal(labelled('Red').attrs['aria-pressed'], 'true');
  clock += 1000;
  fire(labelled('Stars'), 'click');
  assert.equal(labelled('Stars').attrs['aria-pressed'], 'false');
  clock += 1000;
  fire(labelled('Red'), 'click');
  assert.equal(labelled('Red').attrs['aria-pressed'], 'false');
});

test('pattern marks are light on very dark paint only', () => {
  const light = PAINTS.filter((p) => {
    clock += 1000;
    fire(labelled(p.label), 'click');
    return classed('tray').style['--mark'].includes('255');
  });
  assert.deepEqual(light.map((p) => p.id), ['night']);
  clock += 1000;
  fire(labelled(PAINTS.at(-1).label), 'click');
});

test('each pattern chip shows its pattern without words', () => {
  const css = readFileSync(new URL('../../css/app.css', import.meta.url), 'utf8');
  for (const { id, label } of PATTERNS) {
    const chip = labelled(label);
    const drawn = chip.children[0].textContent !== '' || css.includes(`.pattern-${id} {`);
    assert.equal(drawn, id !== 'plain', id);
  }
});

test('painting: pick a colour, choose the floor, tap the room', () => {
  click('Paint');
  click('Red');
  click('Paint floor');
  const p = middle();
  finger('pointerdown', 1, p.x, p.y);
  finger('pointerup', 1, p.x, p.y);
  assert.equal(saved().rooms[0].floor, 'red');
});

test('when storage fails a message and a warning button appear, and retrying clears it', () => {
  const { setItem } = win.localStorage;
  win.localStorage.setItem = () => { throw new Error('no'); };
  click('Undo');
  assert.equal(classed('note').hidden, false);
  assert.equal(classed('note-text').textContent, WORDS.save.unavailable);
  const warn = classed('warn');
  assert.equal(warn.hidden, false);
  win.localStorage.setItem = setItem;
  clock += 1000;
  fire(win, 'pagehide');
  assert.equal(warn.hidden, true);
  assert.notEqual(saved().rooms[0].floor, 'red');
});

/** Changes the open house, or with no change given removes it, as another tab would. */
function elsewhere(change) {
  const other = createStore(win.localStorage);
  const { house } = other.load();
  assert.equal((change ? other.save(change(house)) : other.remove(house.id)).ok, true);
  fire(win, 'storage');
  return other;
}

test('the message about a house removed in another tab comes with the warning button, which brings it back', () => {
  const warn = classed('warn');
  click('Walk in my house');
  click('Back to building');
  dismiss();
  assert.equal(warn.hidden, true);
  const mine = saved();
  const other = elsewhere(null);
  assert.equal(classed('note').hidden, false);
  assert.equal(classed('note-text').textContent, WORDS.save.removed);
  assert.ok(WORDS.save.removed.includes(warn.children[0].textContent));
  assert.equal(warn.hidden, false);
  fire(win, 'pagehide');
  fire(win, 'pageshow');
  assert.equal(other.list().houses.length, 0, 'it does not come back by itself');
  click('Not saved. Tap to try again.');
  assert.deepEqual(saved(), mine);
  assert.equal(warn.hidden, true);
  dismiss();
});

test('day and night can be switched with a thumb on the joystick, once per tap', () => {
  click('Walk in my house');
  assert.deepEqual(times, []);
  clock += 1000;
  finger('pointerdown', 1, 60, 480);
  finger('pointermove', 1, 60, 420);
  const b = classed('time');
  assert.equal(b.attrs['aria-label'], 'Make it night');
  finger('pointerdown', 2, 270, 500, b);
  finger('pointerup', 2, 270, 500, b);
  assert.deepEqual(times, ['night']);
  assert.equal(b.attrs['aria-label'], 'Make it day');
  assert.ok(classed('stick').classes.has('on'), 'the walker keeps walking');
  fire(b, 'click');
  assert.deepEqual(times, ['night'], 'the click of the same tap does not count again');
  clock += 1000;
  fire(b, 'click');
  assert.deepEqual(times, ['night', 'day'], 'a click alone, as from a keyboard, works');
  clock += 1000;
  finger('pointerdown', 2, 270, 500, b);
  finger('pointerup', 2, 170, 500, b);
  assert.equal(times.length, 2, 'sliding off is not a tap');
  finger('pointerup', 1, 60, 420);
  click('Back to building');
});

test('a swipe from the day and night button looks around like one beside it, also with a thumb on the joystick', () => {
  click('Walk in my house');
  const b = classed('time');
  const { yaw } = walkers.at(-1);
  const turned = () => walkers.at(-1).yaw - yaw;
  const swipe = (id, target, to) => {
    clock += 1000;
    finger('pointerdown', id, 270, 500, target);
    for (let x = 260; x >= to; x -= 10) finger('pointermove', id, x, 500, target);
    finger('pointerup', id, to, 500, target);
    finger('lostpointercapture', id, to, 500, target);
  };
  swipe(1, ids.view, 170);
  const want = turned();
  assert.ok(want > 0.1);
  const before = times.length;
  for (const thumb of [false, true]) {
    if (thumb) {
      clock += 1000;
      finger('pointerdown', 7, 60, 480);
      finger('pointermove', 7, 60, 420);
    }
    const from = turned();
    swipe(2, b, 170);
    assert.ok(Math.abs(turned() - from - want) < 1e-9, 'as far as beside the button');
    fire(b, 'click');
    assert.equal(times.length, before, 'no tap');
    assert.equal(classed('stick').classes.has('on'), thumb);
    const still = turned();
    finger('pointermove', 2, 100, 500, b);
    assert.equal(turned(), still, 'the finger is up');
    clock += 1000;
    finger('pointerdown', 3, 270, 500, b);
    finger('pointermove', 3, 275, 504, b);
    finger('pointerup', 3, 275, 504, b);
    assert.equal(times.length % 2, (before + 1) % 2, 'a tap with a little wobble still switches');
    assert.equal(turned(), still);
    clock += 1000;
    fire(b, 'click');
    times.length = before;
  }
  finger('pointerup', 7, 60, 420);
  finger('pointerdown', 2, 270, 500, b);
  finger('pointermove', 2, 200, 500, b);
  finger('pointercancel', 2, 200, 500, b);
  const { yaw: rest } = walkers.at(-1);
  finger('pointermove', 2, 100, 500, b);
  assert.equal(walkers.at(-1).yaw, rest, 'a cancelled swipe is over');
  clock += 1000;
  finger('pointerdown', 4, 270, 300);
  finger('pointermove', 4, 250, 300);
  assert.notEqual(walkers.at(-1).yaw, rest, 'and leaves looking free for another finger');
  finger('pointerup', 4, 250, 300);
  click('Back to building');
  assert.deepEqual(times.length, before);
});

test('frames keep coming for pets while the walker stands still, and stop when the app is hidden or the walk ends', () => {
  click('Stuff');
  click('Add stuff');
  openGroup('fun');
  click('Dog');
  click('Walk in my house');
  runFrames(5);
  const count = pets.length;
  runFrames(5);
  assert.equal(pets.length, count + 5);
  doc.hidden = true;
  fire(doc, 'visibilitychange');
  assert.equal(frames.length, 0);
  fire(ids.view, 'webglcontextrestored');
  runFrames(3);
  assert.equal(frames.length, 0, 'nothing restarts it in the background');
  doc.hidden = false;
  fire(doc, 'visibilitychange');
  const back = pets.length;
  runFrames(4);
  assert.equal(pets.length, back + 4);
  fire(win, 'pagehide');
  assert.equal(frames.length, 0);
  fire(win, 'pageshow');
  click('Back to building');
  assert.equal(pets.at(-1), null);
  runFrames(5);
  assert.equal(frames.length, 0);
});

// --- my houses ---

const screen = () => classed('houses');
const cards = () => [...screen().all()].filter((n) => n.className.startsWith('house ') || n.className === 'house');
const textsIn = (node) => [...node.all()].map((n) => n.textContent).filter(Boolean);
const cardOf = (name) => {
  const found = cards().find((c) => textsIn(c).includes(name));
  assert.ok(found, `no card "${name}"`);
  return found;
};
const part = (card, label) => [...card.all()].find((n) => n.attrs['aria-label'] === label);
const open = (name) => press(cardOf(name).children[0]);
const names = () => cards().map((c) => textsIn(c).find((t) => ![WORDS.openNow, '🌱', '🩹', '🎁'].includes(t)));
const submit = () => { clock += 1000; const e = fire(classed('name-form'), 'submit'); clock += 1000; return e; };

test('my houses: the list, a new house in one tap, and back in one tap', () => {
  dismiss();
  click('My houses');
  assert.equal(screen().hidden, false);
  assert.deepEqual(names(), ['My house']);
  assert.ok(textsIn(cardOf('My house')).includes(WORDS.openNow));
  assert.equal(cardOf('My house').children[0].attrs['aria-current'], 'true');
  const rooms = [...cardOf('My house').all()].filter((n) => n.className === 'plan-room');
  assert.deepEqual(rooms.map((n) => n.style.backgroundColor), saved().rooms.map((r) => PAINTS.find((p) => p.id === r.floor).color));
  assert.match(rooms[0].style.left, /^[0-9.]+%$/);
  click('New house');
  assert.equal(screen().hidden, true);
  assert.equal(classed('start').hidden, false, 'it is empty');
  click('Add a room');
  click('Kitchen');
  assert.equal(saved().name, 'House 2');
  click('My houses');
  assert.deepEqual(names(), ['My house', 'House 2']);
  open('My house');
  assert.equal(screen().hidden, true);
  assert.equal(saved().name, 'My house');
  assert.equal(labelled('Undo').disabled, true);
  click('My houses');
  open('My house');
  assert.equal(screen().hidden, true, 'the open house is just shown again');
  click('My houses');
  click('Go back');
  assert.equal(screen().hidden, true);
});

test('the furniture group last used for a room does not carry over to the room with the same id in another house', () => {
  const pressed = () => GROUPS.find((g) => groupButton(g.id).attrs['aria-pressed'] === 'true').id;
  click('Stuff');
  click('Add stuff');
  openGroup('fun');
  click('Close');
  click('Add stuff');
  assert.equal(pressed(), 'fun');
  click('Close');
  click('My houses');
  open('House 2');
  assert.equal(saved().rooms[0].id, 'r1');
  click('Stuff');
  click('Add stuff');
  assert.equal(pressed(), 'cook');
  click('Close');
});

test('a double tap that opens a screen or a house does not press what appears under the finger', () => {
  click('My houses');
  clock += 1000;
  fire(part(cardOf('My house'), WORDS.remove), 'click');
  assert.equal(classed('houses-title').textContent, WORDS.removing);
  fire(classed('really'), 'click');
  assert.equal(classed('houses-title').textContent, WORDS.removing, 'too soon');
  click('Go back');
  clock += 1000;
  fire(cardOf('My house').children[0], 'click');
  fire(labelled('Walk in my house'), 'click');
  assert.equal(doc.body.dataset.mode, 'build');
  clock += 1000;
});

test('typing a name: the keyboard opens at once, its key or the button gives the name, and the cross keeps the old one', () => {
  click('My houses');
  click('New house');
  click('My houses');
  assert.equal(part(cardOf('House 3'), WORDS.remove), undefined, 'not stored, so nothing to remove');
  click('Go back');
  click('My houses');
  clock += 1000;
  fire(part(cardOf('House 2'), 'Change the name'), 'click');
  const input = classed('name-input');
  assert.equal(doc.activeElement, input, 'during the tap');
  assert.equal(input.value, 'House 2');
  assert.equal(input.attrs.maxlength, '24');
  input.value = '   ';
  assert.ok(submit().defaultPrevented);
  assert.equal(classed('toast').textContent, WORDS.noName);
  assert.equal(classed('name-input'), input, 'still typing');
  assert.equal(doc.activeElement, input);
  const sneaky = '<b>Hi</b>';
  input.value = sneaky;
  scrolls = 0;
  submit();
  assert.equal(doc.activeElement, null, 'the keyboard closes');
  assert.equal(scrolls, 1, 'and the page is moved back');
  assert.deepEqual(names().slice(0, 2), ['My house', sneaky], 'a name is only text');
  press(part(cardOf(sneaky), 'Change the name'));
  classed('name-input').value = 'Nope';
  click('Go back');
  assert.equal(doc.activeElement, null);
  assert.deepEqual(names().slice(0, 2), ['My house', sneaky]);
  press(part(cardOf(sneaky), 'Change the name'));
  classed('name-input').value = 'Castle';
  submit();
  click('Go back');
});

test('a keyboard that takes height changes neither the name screen nor the zoom', () => {
  let framed = 0;
  const { frameHouse } = view;
  view.frameHouse = () => { framed++; frameHouse(); };
  click('My houses');
  press(part(cardOf('Castle'), 'Change the name'));
  const input = classed('name-input');
  input.value = 'Cas';
  // Lower than wide, as a phone held upright can be with its keyboard open.
  for (const height of [250, HEIGHT]) {
    Object.assign(globalThis, { innerWidth: WIDTH, innerHeight: height });
    fire(win, 'resize');
    runFrames(2);
    assert.equal(classed('name-input'), input);
    assert.equal(input.value, 'Cas');
    assert.equal(doc.activeElement, input);
  }
  assert.equal(framed, 0);
  click('Go back');
  click('Go back');
  view.frameHouse = frameHouse;
});

test('removing a house asks first, shows which one, and offers it back', () => {
  click('My houses');
  open('My house');
  click('My houses');
  press(part(cardOf('Castle'), WORDS.remove));
  const ask = classed('ask');
  assert.ok(textsIn(ask).includes('Castle'));
  assert.ok([...ask.all()].some((n) => n.className === 'plan-room'));
  const order = ask.children.map((n) => n.className);
  assert.ok(order.indexOf('btn keep') < order.indexOf('btn really'));
  click(WORDS.keepIt);
  assert.deepEqual(names(), ['My house', 'Castle']);
  assert.equal(classed('bring-back'), undefined);
  press(part(cardOf('Castle'), WORDS.remove));
  press(classed('really'));
  assert.deepEqual(names(), ['My house']);
  assert.ok(textsIn(classed('bring-back')).includes(`${WORDS.bringBack} Castle`));
  press(part(cardOf('My house'), WORDS.remove));
  assert.ok(textsIn(classed('ask')).includes(WORDS.lastChance('Castle')), 'only the last one can come back');
  click('Go back');
  press(classed('bring-back'));
  assert.deepEqual(names(), ['My house', 'Castle']);
  assert.equal(classed('bring-back'), undefined);
  press(part(cardOf('My house'), WORDS.remove));
  press(classed('really'));
  assert.deepEqual(names(), ['Castle']);
  assert.ok(textsIn(cardOf('Castle')).includes(WORDS.openNow));
  press(classed('bring-back'));
  open('My house');
});

test('houses that cannot be opened say why on their card and have no bin', () => {
  store.set('crea-live.house.x', '8 0000 {oops');
  store.set('crea-live.house.y', '9 0000 {"version":999,"name":"Later"}');
  click('My houses');
  for (const [name, problem] of [[WORDS.noNameHouse, 'damaged'], ['Later', 'newer-save']]) {
    const card = cardOf(name);
    assert.ok(textsIn(card).includes(WORDS.card[problem]));
    assert.equal(part(card, WORDS.remove), undefined);
    const before = kept();
    open(name);
    assert.equal(screen().hidden, false);
    assert.equal(classed('note').hidden, false);
    assert.equal(classed('note-text').textContent, WORDS.open[problem]);
    dismiss();
    assert.equal(kept(), before);
  }
  store.delete('crea-live.house.x');
  store.delete('crea-live.house.y');
  click('Go back');
});

test('with a full storage every message waits its turn, and the list and the question tell what happens', () => {
  const { setItem } = win.localStorage;
  win.localStorage.setItem = (k, v) => {
    if (v.length > (store.get(k) ?? '').length) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    store.set(k, v);
  };
  click('Rooms');
  click('Add a room');
  click('Bathroom');
  assert.equal(classed('warn').hidden, false);
  click('My houses');
  open('Castle');
  assert.equal(screen().hidden, false, 'it stays here');
  assert.equal(classed('note-text').textContent, WORDS.save.fullHelp);
  clock += 10000;
  runFrames(3);
  assert.equal(classed('note').hidden, false, 'until it is dismissed');
  clock += 1000;
  fire(classed('note-ok'), 'click');
  assert.equal(classed('note-text').textContent, WORDS.stay.fullHelp);
  clock += 200;
  fire(classed('note-ok'), 'click');
  assert.equal(classed('note').hidden, false, 'a double tap leaves the next message');
  clock += 200;
  fire(classed('note-ok'), 'click');
  assert.equal(classed('note').hidden, true);
  press(part(cardOf('Castle'), WORDS.remove));
  assert.ok(textsIn(classed('ask')).includes(WORDS.forGood));
  click(WORDS.keepIt);
  press(part(cardOf('Castle'), 'Change the name'));
  classed('name-input').value = 'A longer name';
  submit();
  assert.equal(classed('note-text').textContent, WORDS.rename.full);
  assert.equal(doc.activeElement, null, 'no keyboard over the message');
  dismiss();
  click('Go back');
  win.localStorage.setItem = setItem;
  open('Castle');
  assert.equal(screen().hidden, true);
  assert.equal(classed('warn').hidden, true);
});

test('a list that cannot be read says so and still shows the open house', () => {
  const { key } = win.localStorage;
  win.localStorage.key = () => { throw new Error('no'); };
  click('My houses');
  assert.ok(textsIn(screen()).includes(WORDS.list.unavailable));
  assert.deepEqual(names(), ['Castle']);
  win.localStorage.key = key;
  click('Go back');
});

test('the buttons in the top row are in the order the stylesheet counts on', () => {
  assert.deepEqual(classed('top').children.map((n) => n.attrs['aria-label']), [
    'My houses', 'Undo', 'Redo', 'Not saved. Tap to try again.', 'Walk in my house',
  ]);
});

// --- copies in files ---

const picker = () => classed('picker');
const settled = () => new Promise((done) => { setTimeout(done, 5); });
const holdForParents = () => { clock += 1000; hold((type) => fire(classed('grown-ups'), type)); clock += 1000; };
/** Opens the page for the parent from the list, and gives its buttons for saving. */
const copies = () => {
  click('My houses');
  holdForParents();
  assert.equal(classed('houses-title').textContent, WORDS.grownUps);
  return nodes().filter((n) => n.className.includes('copy-save'));
};
/** Picks a file the way a player does: the button, the files of the phone, and then the page learns of it. */
const pick = (file) => {
  clicked.length = 0;
  click(WORDS.openCopy);
  assert.deepEqual(clicked, [picker()], 'during the tap');
  assert.equal(picker().value, '', 'so that the same file counts as a choice again');
  picker().value = 'C:\\fakepath\\x.json';
  picker().files = file ? [file] : [];
  fire(picker(), 'change');
};

// docs/ARCHITECTURE.md, "Copies in files", and README.md, "Save a copy of a house".
test('the page for the parent opens when its button is held for 2 seconds, and not by a tap or a shorter hold', () => {
  const page = () => classed('houses-title').textContent;
  const send = (type) => fire(classed('grown-ups'), type);
  click('My houses');
  clock += 1000;
  withFinger(send, (wait) => {
    wait(1999);
    assert.equal(page(), WORDS.houses);
    wait(1);
    assert.equal(page(), WORDS.grownUps);
  });
  click('Go back');
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) {
    withFinger(send, (wait) => {
      wait(1999);
      send(end);
      wait(5000);
      assert.equal(page(), WORDS.houses, end);
    });
    // After a long touch there can be no click, so letting go has to say it.
    assert.equal(classed('note').hidden, end !== 'pointerup', end);
    dismiss();
  }
  // Every press starts again.
  withFinger(send, (wait) => {
    wait(1500);
    send('pointerdown');
    wait(1999);
    assert.equal(page(), WORDS.houses);
  });
  // The page the button was on is gone before the time is over.
  withFinger(send, (wait) => {
    click('Go back');
    wait(5000);
    assert.equal(screen().hidden, true);
  });
  click('My houses');
  withFinger(send, (wait) => {
    click('Change the name');
    const other = page();
    wait(5000);
    assert.equal(page(), other);
  });
  click('Go back');
  press(classed('grown-ups'));
  assert.equal(page(), WORDS.houses);
  assert.equal(classed('note-text').textContent, WORDS.holdIt);
  assert.match(WORDS.holdIt, /hold it for 2 seconds/);
  const said = (path, pattern) => [...readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').matchAll(pattern)].map((m) => m[1]);
  assert.deepEqual(said('README.md', /hold[^.]* for (\d+) seconds/g), ['2', '2']);
  assert.deepEqual(said('docs/ARCHITECTURE.md', /is held for (\d+) seconds/g), ['2']);
  // Doing what it says takes it away, and only it.
  holdForParents();
  assert.deepEqual([page(), classed('note').hidden], [WORDS.grownUps, true]);
  click('Go back');
  click('Go back');
});

test('the message that says to hold the button goes when that is done, and the ones that wait with it stay', () => {
  const { setItem } = win.localStorage;
  click('Rooms');
  click('Add a room');
  win.localStorage.setItem = () => { throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); };
  click('Bathroom');
  click('My houses');
  const shown = () => (classed('note').hidden ? null : classed('note-text').textContent);
  const first = shown();
  assert.equal(first, WORDS.save.fullHelp);
  holdForParents();
  assert.deepEqual([classed('houses-title').textContent, shown()], [WORDS.grownUps, first], 'nothing to take back');
  click('Go back');
  press(classed('grown-ups'));
  holdForParents();
  assert.deepEqual([classed('houses-title').textContent, shown()], [WORDS.grownUps, first]);
  dismiss();
  assert.equal(shown(), null, 'and it does not come after it');
  win.localStorage.setItem = setItem;
  click('Go back');
  click('Go back');
  click('Not saved. Tap to try again.');
  click('Undo');
  fire(win, 'pagehide');
  fire(win, 'pageshow');
});

// docs/ARCHITECTURE.md, "Copies in files": what is under the finger gets no click.
test('the finger that held the button for the parent does nothing on the page that came', () => {
  for (const where of ['button', 'window']) for (const end of ['pointerup', 'pointercancel', 'nothing']) {
    click('My houses');
    const held = classed('grown-ups');
    const target = where === 'button' ? held : win;
    holdForParents();
    clicked.length = 0;
    const save = classed('copy-save');
    clock += 5000; // it stays down for long
    if (end !== 'nothing') fire(target, end);
    fire(save, 'click');
    assert.equal(clicked.length, end === 'pointerup' ? 0 : 1, `${where}, ${end}`);
    dismiss();
    // The next touch is an ordinary one.
    clicked.length = 0;
    clock += 1000;
    for (const type of ['pointerdown', 'pointerup']) fire(win, type);
    fire(save, 'click');
    assert.equal(clicked.length, 1, `${where}, ${end}, next touch`);
    dismiss();
    click('Go back');
    click('Go back');
  }
});

// docs/ARCHITECTURE.md, "Copies in files": a message after every copy asks to look for it.
test('a parent saves a copy of a house from below the list and opens it again, with nothing but files', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = () => assert.fail('no network');
  click('My houses');
  const order = classed('houses-body').children.map((n) => n.className);
  assert.ok(order.indexOf('house-cards') < order.indexOf('btn grown-ups'), 'below the houses');
  assert.equal(order.at(-1), 'btn grown-ups');
  click('Go back');
  const all = houses.list().houses;
  const before = kept();
  const rows = copies();
  assert.deepEqual(rows.map((n) => n.attrs['aria-label']), all.map(({ name }) => WORDS.saveCopy(name)));
  clicked.length = 0;
  clock += 1000;
  for (let i = 0; i < 2; i++) fire(rows[0], 'click');
  assert.equal(clicked.length, 1, 'a double tap makes one file');
  assert.deepEqual([classed('note').hidden, classed('note-text').textContent], [false, WORDS.lookForCopy], 'a parent is told to look');
  dismiss();
  const [link] = clicked;
  assert.deepEqual([link.tag, link.attrs.download], ['a', `Crea-live ${all[0].name}.json`]);
  const text = await resolveObjectURL(link.attrs.href).text();
  assert.equal(text, toJSON(all[0].house));
  assert.equal(kept(), before, 'saving a copy changes nothing here');
  pick(new File([text], 'x.json'));
  await settled();
  assert.equal(screen().hidden, true, 'the house is on the screen');
  const { id, ...opened } = saved();
  const { id: first, ...original } = all[0].house;
  assert.deepEqual(opened, original);
  assert.notEqual(id, first);
  assert.equal(houses.list().houses.length, all.length + 1);
  globalThis.fetch = real;
});

test('the open house is copied as it is on the screen, also when it could not be saved', async () => {
  const { setItem } = win.localStorage;
  win.localStorage.setItem = () => { throw new Error('no'); };
  const { length } = saved().rooms;
  click('Add a room');
  click('Kitchen');
  dismiss();
  const rows = copies();
  clicked.length = 0;
  press(rows.at(-1));
  dismiss();
  assert.equal(JSON.parse(await resolveObjectURL(clicked[0].attrs.href).text()).rooms.length, length + 1);
  win.localStorage.setItem = setItem;
  click('Go back');
  click('Go back');
  fire(win, 'pagehide');
  dismiss();
});

test('every file that cannot be opened is told, changes nothing and leaves the page open for another try', async () => {
  let reads = 0;
  const fake = (size, text) => ({ size, text: async () => { reads++; return text(); } });
  const good = toJSON(createHouse({ name: 'Padded' }));
  copies();
  for (const [file, problem] of [
    [fake(512_001, () => good), 'too-big'],
    [fake(9, () => { throw new Error('gone'); }), 'unreadable'],
    [new File(['{oops'], 'x.json'), 'damaged'],
    [new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg'), 'damaged'],
    [new File(['{"version":999}'], 'x.json'), 'newer-save'],
    [new File([good.padEnd(512_001)], 'x.json'), 'too-big'],
  ]) {
    const before = kept();
    pick(file);
    await settled();
    assert.equal(classed('note-text').textContent, WORDS.copy[problem]);
    assert.equal(classed('note').hidden, false);
    assert.equal(kept(), before);
    assert.equal(classed('houses-title').textContent, WORDS.grownUps);
    assert.equal(screen().hidden, false);
    dismiss();
  }
  assert.equal(reads, 1, 'the one that is too big is not read');
  pick(null);
  await settled();
  assert.equal(classed('note').hidden, true, 'choosing nothing is fine');
  pick(new File([good.padEnd(512_000)], 'x.json'));
  await settled();
  assert.equal(saved().name, 'Padded', 'exactly the limit still opens');
});

test('a file that arrives late does not open when the player has gone on or picked another one', async () => {
  const slow = () => {
    let give;
    const text = new Promise((done) => { give = done; });
    return { size: 9, text: () => text, give: (name) => give(toJSON(createHouse({ name }))) };
  };
  copies();
  const left = slow();
  pick(left);
  click('Go back');
  let before = kept();
  left.give('Left');
  await settled();
  assert.equal(kept(), before);
  assert.equal(screen().hidden, false);
  click('Go back');
  copies();
  const [one, two] = [slow(), slow()];
  pick(one);
  pick(two);
  before = kept();
  one.give('One');
  await settled();
  assert.equal(kept(), before);
  two.give('Two');
  await settled();
  assert.equal(saved().name, 'Two');
  assert.ok(!houses.list().houses.some(({ name }) => ['Left', 'One'].includes(name)));
});

test('a change from another tab while the files are shown does not get in the way of opening one', async () => {
  copies();
  clicked.length = 0;
  click(WORDS.openCopy);
  const input = picker();
  houses.save(addRoom(createHouse({ name: 'Meanwhile' }), 'bedroom').house);
  fire(win, 'storage');
  assert.ok(nodes().some((n) => n.attrs['aria-label'] === WORDS.saveCopy('Meanwhile')), 'the page follows');
  assert.equal(picker(), input);
  input.files = [new File([toJSON(createHouse({ name: 'Picked' }))], 'x.json')];
  fire(input, 'change');
  await settled();
  assert.equal(saved().name, 'Picked');
});

test('a copy that the browser refuses is told, and the next try works', (t) => {
  const rows = copies();
  clicked.length = 0;
  t.mock.method(URL, 'createObjectURL', () => { throw new Error('no'); });
  press(rows[0]);
  t.mock.restoreAll();
  assert.deepEqual([clicked.length, classed('note-text').textContent], [0, WORDS.noCopy.failed]);
  dismiss();
  press(rows[0]);
  assert.deepEqual([clicked.length, classed('note-text').textContent], [1, WORDS.lookForCopy]);
  dismiss();
  click('Go back');
  click('Go back');
});

// docs/ARCHITECTURE.md, "When the app does not start", and README.md, "Updates".
test('the page for the parent ends with the version, which is the one in package.json', () => {
  copies();
  assert.deepEqual([classed('copies').children.at(-1).textContent, classed('copies').children.at(-1).className], [WORDS.version, 'version']);
  const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(WORDS.version, `Crea-live ${version}`);
  click('Go back');
  click('Go back');
});

test('a house that cannot be read is not offered for a copy, and one that is too big is told', () => {
  store.set('crea-live.house.x', '8 0000 {oops');
  store.set('crea-live.house.y', '9 0000 {"version":999,"name":"Later"}');
  const rooms = [];
  for (let x = -200; x < 190; x += 3) for (let z = -200; z < 190; z += 3) {
    if (rooms.length < 4000) rooms.push({ id: `r${rooms.length + 1}`, type: 'bedroom', x, z, w: 3, d: 3, wall: 'red', floor: 'red', wallPattern: 'plain', floorPattern: 'plain' });
  }
  store.set('crea-live.house.z', `10 0000 ${JSON.stringify({ version: 2, id: 'z', name: 'Giant', nextId: 9999, rooms, items: [] })}`);
  const rows = copies();
  const readable = houses.list().houses.filter(({ house }) => house);
  assert.equal(readable.length, houses.list().houses.length - 2);
  const label = labelsFor({ houses: houses.list().houses, removed: houses.removed() });
  assert.deepEqual(rows.map((n) => n.attrs['aria-label']), readable.map(({ id }) => WORDS.saveCopy(label(id))));
  clicked.length = 0;
  press(rows.find((n) => n.attrs['aria-label'] === WORDS.saveCopy('Giant')));
  assert.deepEqual(clicked, []);
  assert.equal(classed('note-text').textContent, WORDS.noCopy['too-big']);
  dismiss();
  for (const id of ['x', 'y', 'z']) store.delete(`crea-live.house.${id}`);
  click('Go back');
  click('Go back');
});

test('houses with the same name are told apart on every page and in file names, and keep their own name', async () => {
  const twin = toJSON(addRoom(createHouse({ name: 'Twin' }), 'bedroom').house);
  for (let n = 0; n < 3; n++) {
    copies();
    pick(new File([twin], 'x.json'));
    await settled();
  }
  const twins = () => houses.list().houses.filter(({ name }) => name === 'Twin');
  assert.equal(twins().length, 3, 'the houses have the same name');
  const cards = () => nodes().filter((n) => n.className.startsWith('house') && n.className.split(' ')[0] === 'house');
  const shown = () => cards().map((n) => textsIn(n).find((text) => text.startsWith('Twin'))).filter(Boolean);
  const cardOf = (words) => cards().find((n) => textsIn(n).includes(words));
  const inCard = (words, label) => [...cardOf(words).all()].find((n) => n.attrs['aria-label'] === label);

  const rows = copies();
  clicked.length = 0;
  clock += 1000;
  fire(rows.find((n) => n.attrs['aria-label'] === WORDS.saveCopy('Twin 2')), 'click');
  assert.equal(clicked[0].attrs.download, 'Crea-live Twin 2.json');
  dismiss();
  assert.equal(JSON.parse(await resolveObjectURL(clicked[0].attrs.href).text()).name, 'Twin');
  click('Go back');
  assert.deepEqual(shown(), ['Twin', 'Twin 2', 'Twin 3']);

  press(inCard('Twin', WORDS.remove));
  assert.equal(classed('ask').children.find((n) => n.className === 'house-name').textContent, 'Twin');
  click(WORDS.remove);
  assert.deepEqual(shown(), ['Twin 2', 'Twin 3'], 'the others keep their numbers');
  assert.ok(textsIn(screen()).includes(`${WORDS.bringBack} Twin`));
  press(inCard('Twin 3', WORDS.remove));
  assert.ok(textsIn(screen()).includes(WORDS.lastChance('Twin')));
  click(WORDS.keepIt);
  press(classed('bring-back'));
  assert.deepEqual(shown(), ['Twin', 'Twin 2', 'Twin 3']);

  press(inCard('Twin 2', WORDS.remove));
  click(WORDS.remove);
  assert.deepEqual(shown(), ['Twin', 'Twin 3']);
  assert.ok(textsIn(screen()).includes(`${WORDS.bringBack} Twin 2`), 'the removed one has its number too');
  press(inCard('Twin 3', WORDS.remove));
  assert.ok(textsIn(screen()).includes(WORDS.lastChance('Twin 2')));
  click(WORDS.keepIt);
  press(classed('bring-back'));
  assert.deepEqual(shown(), ['Twin', 'Twin 2', 'Twin 3']);

  press(inCard('Twin 2', 'Change the name'));
  assert.equal(classed('name-input').value, 'Twin', 'the name it has');
  click('Go back');
  click('Go back');
});

test('every button with a word on it is also read aloud with that word, on every page and sheet', () => {
  const seen = new Set();
  const look = () => {
    for (const node of nodes().filter((n) => n.tag === 'button' && n.attrs['aria-label'])) {
      const words = textsIn(node).slice(1).join(' '); // without the icon
      if (!words) continue;
      seen.add(words);
      const spoken = node.attrs['aria-label'];
      assert.ok(spoken.toLowerCase().includes(words.toLowerCase()), `${words}: ${spoken}`);
    }
  };
  click('My houses');
  look();
  click(WORDS.remove);
  look();
  click(WORDS.keepIt);
  click('Change the name');
  look();
  click('Go back');
  holdForParents();
  look();
  click('Go back');
  click('Go back');
  click('Rooms');
  click('Add a room');
  look();
  click('Close');
  click('Stuff');
  click('Add stuff');
  for (const { label } of GROUPS) {
    click(`${label} stuff`);
    look();
  }
  click('Close');
  click('Rooms');
  const expected = [
    'Walk', 'Build', 'OK', 'Rooms', 'Stuff', 'Paint', 'Add', 'Walls', 'Floor',
    WORDS.newHouse, WORDS.grownUps, WORDS.keepIt, WORDS.remove, WORDS.openCopy, WORDS.saveCopy(saved().name),
    ...[...GROUPS, ...ROOM_TYPES, ...ITEMS].map(({ label }) => label),
  ];
  assert.deepEqual(expected.filter((words) => !seen.has(words)), [], 'all of them were looked at');
});

test('the reminder about the home screen only shows in Safari on an iPhone, below the houses', () => {
  const shown = () => {
    click('My houses');
    const hint = classed('home-first');
    const order = classed('houses-body').children.map((n) => n.className);
    if (hint) assert.ok(order.indexOf('house-cards') < order.indexOf(hint.className));
    click('Go back');
    return hint?.textContent;
  };
  assert.equal('standalone' in navigator, false);
  assert.equal(shown(), undefined, 'as on Android');
  for (const value of [true, undefined, null]) {
    Object.defineProperty(navigator, 'standalone', { value, configurable: true });
    assert.equal(shown(), undefined, String(value));
  }
  Object.defineProperty(navigator, 'standalone', { value: false, configurable: true });
  assert.equal(shown(), WORDS.homeFirst);
  delete navigator.standalone;
});

test('older copies show below the others, only when there are any, and open as one more house', () => {
  const heading = () => classed('older-title')?.textContent;
  copies();
  assert.equal(heading(), undefined);
  const old = toJSON(addRoom(createHouse({ id: saved().id, name: 'From before' }), 'bedroom').house);
  store.set('crea-live.backup', old);
  store.set('crea-live.backup.2', '{oops');
  store.set('crea-live.backup.other-tab', '{"version":999,"name":"Later"}');
  store.set('crea-live.backup.3', toJSON(saved()));
  fire(win, 'storage');
  assert.equal(heading(), WORDS.older, 'also when they come while the page is shown');
  const rows = nodes().filter((n) => n.className === 'btn older');
  assert.equal(rows.length, 1);
  assert.deepEqual(textsIn(rows[0]), [WORDS.openOlder('From before'), WORDS.inHouse(1, 0)]);
  assert.equal([...rows[0].all()].filter((n) => n.className === 'plan-room').length, 1);
  for (const words of [`${WORDS.noNameHouse}: ${WORDS.card.damaged}`, `Later: ${WORDS.card['newer-save']}`]) assert.ok(textsIn(screen()).includes(words), words);
  const { length } = houses.list().houses;
  const { id } = saved();
  press(rows[0]);
  assert.equal(screen().hidden, true);
  assert.deepEqual([saved().name, saved().id === id, houses.list().houses.length], ['From before', false, length + 1]);
  assert.equal(store.get('crea-live.backup'), old);
  copies();
  assert.equal(nodes().filter((n) => n.className === 'btn older').length, 0);
  const { getItem } = win.localStorage;
  win.localStorage.getItem = (key) => { if (key.includes('backup')) throw new Error('no'); return getItem(key); };
  fire(win, 'storage');
  assert.ok(textsIn(screen()).includes(WORDS.list.unavailable));
  assert.equal(classed('copy-open').hidden, false, 'the rest of the page is there');
  win.localStorage.getItem = getItem;
  for (const key of ['', '.2', '.3', '.other-tab']) store.delete(`crea-live.backup${key}`);
  click('Go back');
  click('Go back');
  assert.equal(WORDS.inHouse(2, 1), '2 rooms, 1 thing');
});

// --- another tab ---

test('what another tab did to the open house comes in when the page is shown again, or at once while it is in sight', () => {
  const show = (on) => { doc.hidden = !on; fire(doc, 'visibilitychange'); };
  const change = () => {
    const other = createStore(win.localStorage);
    const next = renameHouse(addRoom(other.load().house, 'living').house, `Tab ${clock}`);
    assert.equal(other.save(next).ok, true);
    return next;
  };
  const ways = {
    'shown again': () => { show(false); return () => show(true); },
    'brought back by the browser': () => { fire(win, 'pagehide'); return () => fire(win, 'pageshow', { persisted: true }); },
    'in sight': () => () => fire(win, 'storage'),
    'hidden, then shown': () => { show(false); return () => { fire(win, 'storage'); assert.equal(labelled('Undo').disabled, false, 'not yet'); show(true); }; },
  };
  for (const [name, leave] of Object.entries(ways)) {
    click('Rooms');
    click('Add a room');
    click('Kitchen');
    const back = leave();
    const theirs = change();
    assert.equal(labelled('Undo').disabled, false);
    back();
    runFrames();
    assert.equal(labelled('Undo').disabled, true, `${name}: a new history`);
    assert.equal(labelled('Delete').hidden, true);
    click('Add a room');
    click('Bathroom');
    assert.equal(saved().rooms.length, theirs.rooms.length + 1, name);
    assert.equal(saved().name, theirs.name);
  }
});

test('a finger on the glass and open cards do no harm when another tab saves', () => {
  click('Rooms');
  const [{ id }] = saved().rooms;
  clock += 1000;
  const p = middle();
  finger('pointerdown', 1, p.x, p.y); // this tap never ends on the room that goes
  elsewhere((house) => removeRoom(house, id));
  let now = JSON.stringify(saved());
  finger('pointerup', 1, p.x, p.y);
  runFrames();
  assert.equal(labelled('Delete').hidden, true);
  assert.equal(JSON.stringify(saved()), now);

  click('Stuff');
  click('Add stuff');
  assert.equal(classed('sheet').hidden, false);
  elsewhere((house) => house.rooms.reduce((left, room) => removeRoom(left, room.id), house));
  now = JSON.stringify(saved());
  assert.equal(classed('sheet').hidden, true, 'there is no room for the cards any more');
  runFrames();
  assert.equal(JSON.stringify(saved()), now);
  assert.equal(classed('start').hidden, false);
});

test('a save in another tab does not stop the walker', () => {
  click('Rooms');
  click('Add a room');
  click('Bedroom');
  click('Walk in my house');
  finger('pointerdown', 1, 60, 480);
  finger('pointermove', 1, 60, 420);
  elsewhere((house) => addRoom(house, 'living').house);
  assert.ok(classed('stick').classes.has('on'));
  finger('pointerup', 1, 60, 420);
  assert.equal(labelled('Undo').disabled, false);
  click('Back to building');
  assert.equal(labelled('Undo').disabled, true);
  assert.equal(saved().rooms.length, 2);
});

test('my houses shows the open house as it is stored, also when the browser has not told about another tab', () => {
  click('Rooms');
  click('Add a room');
  click('Bedroom');
  assert.equal(labelled('Undo').disabled, false);
  const other = createStore(win.localStorage);
  const { house } = other.load();
  assert.equal(other.save(renameHouse(house, 'Told late')).ok, true);
  click(WORDS.houses);
  click('Go back');
  assert.equal(labelled('Undo').disabled, true, 'that version is on the screen');
  assert.equal(saved().name, 'Told late');
});

test('my houses follows another tab, and a tap meant for the old list only shows the new one', () => {
  const other = createStore(win.localStorage);
  const add = (name) => {
    const house = addRoom(createHouse({ name }), 'bedroom').house;
    assert.equal(other.save(house).ok, true);
    return house;
  };
  const here = saved();
  const [red, blue] = [add('Red'), add('Blue')];
  other.open(here.id);
  click('My houses');
  const before = names();
  assert.ok(before.includes('Red') && before.includes('Blue'));
  const content = classed('houses-body');
  content.scrollTop = 77;
  fire(win, 'storage');
  assert.equal(content.scrollTop, 77);
  const card = cardOf('Blue');
  assert.equal(cardOf('Blue'), card, 'nothing is drawn again without a change');

  other.remove(red.id);
  fire(win, 'storage');
  assert.deepEqual(names(), before.filter((n) => n !== 'Red'));
  assert.equal(content.scrollTop, 77, 'it stays where the player was');
  assert.ok(textsIn(classed('bring-back')).includes(`${WORDS.bringBack} Red`));
  fire(cardOf('Blue').children[0], 'click');
  assert.equal(screen().hidden, false, 'a tap right after the change could be meant for something else');

  // The browser has not told about this one yet.
  const old = classed('bring-back');
  other.remove(blue.id);
  press(old);
  assert.equal(other.removed().name, 'Blue', 'nothing came back');
  assert.deepEqual(names(), before.filter((n) => !['Red', 'Blue'].includes(n)));
  assert.ok(textsIn(classed('bring-back')).includes(`${WORDS.bringBack} Blue`));
  press(classed('bring-back'));
  assert.ok(names().includes('Blue'));
  const stale = cardOf('Blue').children[0];
  other.remove(blue.id);
  press(stale);
  assert.equal(screen().hidden, false);
  assert.ok(!names().includes('Blue'));
  assert.equal(classed('note').hidden, true);
  press(classed('bring-back'));
  click('Go back');
});

test('the question before removing a house changes along with another tab', () => {
  const other = createStore(win.localStorage);
  const { house: blue } = other.open(other.list().houses.find(({ name }) => name === 'Blue').id);
  other.open(houses.list().houses.find(({ name }) => name !== 'Blue' && name !== 'Castle').id);
  click('My houses');
  press(part(cardOf('Blue'), WORDS.remove));
  other.rename(blue.id, 'Green');
  press(classed('really'));
  assert.equal(classed('houses-title').textContent, WORDS.removing, 'it asks again');
  assert.ok(textsIn(classed('ask')).includes('Green'));
  const { house: spare } = addRoom(createHouse({ name: 'Spare' }), 'bedroom');
  other.save(spare);
  other.remove(spare.id);
  press(classed('really'));
  assert.ok(textsIn(classed('ask')).includes(WORDS.lastChance('Spare')), 'and tells what is given up now');
  other.remove(blue.id);
  fire(win, 'storage');
  assert.equal(classed('houses-title').textContent, WORDS.houses, 'it is gone already');
  press(classed('bring-back'));
  click('Go back');
});

test('a name that is being typed stays when another tab changes the houses, and goes to the house on the screen', () => {
  const { setItem } = win.localStorage;
  for (const n of [-1, 0]) {
    click('My houses');
    open(names().at(n));
  }
  win.localStorage.setItem = () => { throw new Error('no'); };
  click('Add a room');
  click('Bathroom');
  win.localStorage.setItem = setItem;
  dismiss();
  const { id } = saved();
  const rooms = saved().rooms.length;
  click('My houses');
  press([...cards().find((c) => c.className === 'house open').all()].find((n) => n.attrs['aria-label'] === 'Change the name'));
  classed('name-input').value = 'Mine';
  elsewhere((house) => renameHouse(house, 'Theirs'));
  assert.equal(classed('name-input').value, 'Mine');
  submit();
  const now = houses.list().houses;
  assert.equal(now.find((h) => h.id === id).name, 'Theirs');
  assert.equal(now.find((h) => h.name === 'Mine').house.rooms.length, rooms + 1);
  assert.ok(textsIn(cardOf('Mine')).includes(WORDS.openNow));
  assert.equal(classed('note-text').textContent, WORDS.twoTabs.changed);
  dismiss();
  click('Go back');
});

// Last, because these start the app again.
let blocked = false;
const working = win.localStorage;
Object.defineProperty(win, 'localStorage', { get() { if (blocked) throw new Error('blocked'); return working; } });
function startAgain() {
  dismiss();
  blocked = true;
  ids.ui.replaceChildren();
  startApp(view);
  clock += 1000;
  runFrames();
}
const showAgain = () => { for (const hidden of [true, false]) { doc.hidden = hidden; fire(doc, 'visibilitychange'); } };

test('houses that could not be looked for at the start are there when the app is shown again and the storage works', () => {
  blocked = false;
  const [last, all] = [saved(), kept()];
  assert.ok(last.rooms.length > 0);
  startAgain();
  assert.equal(classed('start').hidden, false, 'an empty house');
  blocked = false;
  showAgain();
  assert.equal(classed('start').hidden, true);
  assert.equal(kept(), all);
  assert.equal(classed('toast').textContent, WORDS.isBack);
  dismiss();
  click('My houses');
  assert.ok(textsIn(cards().find((c) => c.className === 'house open')).includes(last.name));
  click('Go back');
});

test('a name that is being typed for the empty house never goes to the one that comes in its place', () => {
  for (const shown of [false, true]) {
    blocked = false;
    const before = houses.list().houses.map(({ name }) => name);
    startAgain();
    click('My houses');
    press([...cards()[0].all()].find((n) => n.attrs['aria-label'] === 'Change the name'));
    classed('name-input').value = `Typed ${shown}`;
    blocked = false;
    if (shown) showAgain();
    submit();
    const after = houses.list().houses.map(({ name }) => name);
    assert.deepEqual(after, shown ? before : [...before, 'Typed false']);
    dismiss();
    click('Go back');
    if (!screen().hidden) click('Go back');
  }
});

test('a browser that blocks storage still starts the app, and tells that nothing is kept', () => {
  startAgain();
  click('My houses');
  assert.equal(cards().length, 1);
  click('Go back');
  click('Add a room');
  click('Bedroom');
  assert.equal(classed('note-text').textContent, WORDS.load.unavailable);
  assert.equal(classed('warn').hidden, false);
});
