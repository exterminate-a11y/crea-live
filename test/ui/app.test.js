// Starts the app against a small stand-in for the page. Checks the wiring, not the looks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHouseScene } from '../../src/view/scene.js';
import { WORDS } from '../../src/ui/words.js';
import { GROUPS, ITEMS, PAINTS, PATTERNS } from '../../src/model/catalog.js';
import { addRoom, removeRoom } from '../../src/model/house.js';
import { fromJSON, toJSON } from '../../src/model/save.js';

const WIDTH = 320;
const HEIGHT = 568;
let clock = 1000;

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
  getContext() { return null; }
  *all() { yield this; for (const c of this.children) yield* c.all(); }
}

const ids = { view: new Node_('canvas'), ui: new Node_('div') };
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
win.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); } };
performance.now = () => clock;

const { error } = console;
console.error = () => {};
const { startApp } = await import('../../src/ui/app.js');
console.error = error;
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
const finger = (type, id, x, y, target = ids.view) => fire(target, type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', button: 0 });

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
startApp(view);
runFrames();
const saved = () => JSON.parse(store.get('crea-live.house'));
const middle = () => {
  const r = saved().rooms[0];
  return view.toScreen(r.x + r.w / 2, r.z + r.d / 2);
};

test('the page ignores browser zoom, menus, selection and scrolling', () => {
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'selectstart', 'dblclick']) {
    assert.ok(fire(doc, type).defaultPrevented, type);
  }
  const card = new Node_('div');
  card.closest = (s) => s === '.scroll';
  const ground = new Node_('div');
  ground.closest = () => null;
  assert.ok(fire(doc, 'touchmove', { target: ground, touches: [1] }).defaultPrevented);
  assert.ok(!fire(doc, 'touchmove', { target: card, touches: [1] }).defaultPrevented, 'cards scroll');
  assert.ok(fire(doc, 'touchmove', { target: card, touches: [1, 2] }).defaultPrevented, 'but do not zoom');
  assert.ok(fire(ids.view, 'touchstart').defaultPrevented);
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
    const before = store.get('crea-live.house');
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
    assert.equal(store.get('crea-live.house'), before);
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
  click('Furniture');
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
  const before = store.get('crea-live.house');
  click('Back to building');
  assert.equal(doc.body.dataset.mode, 'build');
  clock -= 1000;
  fire(labelled('Undo'), 'click');
  assert.equal(store.get('crea-live.house'), before);
});

const cardLabels = () => classed('cards').children.map((n) => n.attrs['aria-label']);
const groupButton = (id) => classed('tabs').children[GROUPS.findIndex((g) => g.id === id)];
const openGroup = (id) => { clock += 1000; fire(groupButton(id), 'click'); clock += 1000; };

test('furniture cards come one group at a time, starting with the one that suits the room', () => {
  click('Furniture');
  click('Add furniture');
  assert.equal(classed('tabs').hidden, false);
  assert.equal(groupButton('sleep').attrs['aria-pressed'], 'true');
  for (const { id } of GROUPS) {
    openGroup(id);
    assert.deepEqual(cardLabels(), ITEMS.filter((it) => it.group === id).map((it) => it.label));
    assert.deepEqual(GROUPS.filter((g) => groupButton(g.id).attrs['aria-pressed'] === 'true').map((g) => g.id), [id]);
  }
  click('Close');
  click('Add furniture');
  assert.equal(groupButton(GROUPS.at(-1).id).attrs['aria-pressed'], 'true', 'the last group is still open');
  click('Close');
});

test('furniture can be added, turned and deleted from the buttons', () => {
  click('Furniture');
  click('Add furniture');
  openGroup('live');
  click('Lamp');
  assert.equal(saved().items.length, 1);
  click('Turn');
  assert.equal(saved().items[0].rot, 1);
  click('Delete');
  assert.equal(saved().items.length, 0);
});

test('furniture level with the top buttons still has its own buttons', () => {
  click('Furniture');
  click('Add furniture');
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

test('the message about another house comes with the warning button, and tapping that keeps the house on the screen', () => {
  const { setItem } = win.localStorage;
  const mine = store.get('crea-live.house');
  const warn = classed('warn');
  assert.equal(warn.hidden, true);
  const other = JSON.stringify({ ...JSON.parse(mine), id: 'another-house' });
  store.set('crea-live.house', other);
  win.localStorage.setItem = () => { throw new Error('no'); };
  fire(win, 'storage');
  assert.equal(classed('note').hidden, false);
  assert.equal(classed('note-text').textContent, WORDS.twoTabs.changed);
  assert.equal(warn.hidden, false);
  win.localStorage.setItem = setItem;
  assert.equal(store.get('crea-live.house'), other);
  click('Not saved. Tap to try again.');
  assert.equal(store.get('crea-live.house'), mine);
  assert.equal(warn.hidden, true);
  assert.ok([...store.values()].includes(other), 'the other one is kept');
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

test('frames keep coming for pets while the walker stands still, and stop when the app is hidden or the walk ends', () => {
  click('Furniture');
  click('Add furniture');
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

test('a house that another tab has saved comes in when the page is shown again, or at once while it is in sight', () => {
  const show = (on) => { doc.hidden = !on; fire(doc, 'visibilitychange'); };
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
    const theirs = addRoom(fromJSON(store.get('crea-live.house')), 'living').house;
    store.set('crea-live.house', toJSON(theirs));
    assert.equal(labelled('Undo').disabled, false);
    back();
    runFrames();
    assert.equal(labelled('Undo').disabled, true, `${name}: a new history`);
    assert.equal(labelled('Delete').hidden, true);
    click('Rooms');
    click('Add a room');
    click('Bathroom');
    assert.equal(saved().rooms.length, theirs.rooms.length + 1, name);
  }
});

test('a finger on the glass and open cards do no harm when another tab saves', () => {
  const elsewhere = (change) => {
    store.set('crea-live.house', toJSON(change(fromJSON(store.get('crea-live.house')))));
    fire(win, 'storage');
    return store.get('crea-live.house');
  };
  click('Rooms');
  const [{ id }] = saved().rooms;
  clock += 1000;
  const p = middle();
  finger('pointerdown', 1, p.x, p.y); // this tap never ends on the room that goes
  let now = elsewhere((house) => removeRoom(house, id));
  finger('pointerup', 1, p.x, p.y);
  runFrames();
  assert.equal(labelled('Delete').hidden, true);
  assert.equal(store.get('crea-live.house'), now);

  click('Furniture');
  click('Add furniture');
  assert.equal(classed('sheet').hidden, false);
  now = elsewhere((house) => house.rooms.reduce((left, room) => removeRoom(left, room.id), house));
  assert.equal(classed('sheet').hidden, true, 'there is no room for the cards any more');
  runFrames();
  assert.equal(store.get('crea-live.house'), now);
  assert.equal(classed('start').hidden, false);
});

test('a save in another tab does not stop the walker', () => {
  click('Rooms');
  click('Add a room');
  click('Bedroom');
  click('Walk in my house');
  finger('pointerdown', 1, 60, 480);
  finger('pointermove', 1, 60, 420);
  store.set('crea-live.house', toJSON(addRoom(fromJSON(store.get('crea-live.house')), 'living').house));
  fire(win, 'storage');
  assert.ok(classed('stick').classes.has('on'));
  finger('pointerup', 1, 60, 420);
  assert.equal(labelled('Undo').disabled, false);
  click('Back to building');
  assert.equal(labelled('Undo').disabled, true);
  assert.equal(saved().rooms.length, 2);
});
