import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../../src/ui/session.js';
import { createGestures } from '../../src/ui/gestures.js';
import { MAX_FRAME } from '../../src/ui/walkinput.js';
import { WORDS } from '../../src/ui/words.js';
import { createStore } from '../../src/model/store.js';
import { ITEMS, PAINTS, PATTERNS, ROOM_TYPES } from '../../src/model/catalog.js';
import { createHouse } from '../../src/model/house.js';
import { toJSON } from '../../src/model/save.js';
import { itemButtons, screenRect } from '../../src/ui/overlay.js';
import { createHouseScene } from '../../src/view/scene.js';
import { createBuildCamera, frame } from '../../src/view/camera.js';

const WIDTH = 320;
const HEIGHT = 496;

function memory(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    broken: false,
    writes: 0,
    getItem: (k) => data.get(k) ?? null,
    setItem(k, v) {
      if (this.broken) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      this.writes++;
      data.set(k, String(v));
    },
  };
}

/** A stand-in for the view's own close-ups, with the margins of the whole house. */
function closeUps(scene, house, width, height) {
  const buildScale = () => scene.toScreen(1, 0).x - scene.toScreen(0, 0).x;
  return {
    buildScale,
    frameRoom(id) {
      const want = Object.assign(createBuildCamera(), { width, height });
      frame(want, [house().rooms.find((r) => r.id === id)]);
      scene.zoomBy(want.scale / buildScale(), width / 2, height / 2);
      const p = scene.toScreen(want.x, want.z);
      scene.panBy(width / 2 - p.x, height / 2 - p.y);
    },
  };
}

// The real scene, camera and picking; only the drawing is missing.
function rig({ storage = memory(), store = createStore(storage), width = WIDTH, height = HEIGHT } = {}) {
  const scene = createHouseScene();
  scene.setSize(width, height);
  const previews = [];
  const modes = [];
  const busy = [];
  const times = [];
  const pets = [];
  const moves = []; // camera moves: 'house', a room id, 'pan' or 'zoom'
  const near = closeUps(scene, () => session.house, width, height);
  const view = {
    ...scene,
    buildScale: near.buildScale,
    frameHouse: () => { moves.push('house'); scene.frameHouse(); },
    frameRoom: (id) => { moves.push(id); near.frameRoom(id); },
    panBy: (...a) => { moves.push('pan'); scene.panBy(...a); },
    zoomBy: (...a) => { moves.push('zoom'); scene.zoomBy(...a); },
    preview: (p) => { previews.push(p); scene.preview(p); },
    setMode: (m) => { modes.push(m); scene.setMode(m); },
    setBusy: (b) => busy.push(b),
    setTime: (t) => times.push(t),
    setPets: (p) => pets.push(p),
  };
  const said = [];
  const told = [];
  const errors = [];
  const session = createSession({
    view, store,
    clearArea: () => ({ x0: 4, y0: 68, x1: width - 4, y1: height - 4 }),
    say: (t) => said.push(t), tell: (t) => told.push(t), report: (e) => errors.push(e),
  });
  session.start();
  let timer = null;
  const g = createGestures({
    hitTest: session.hitTest, canDrag: session.canDrag, canHold: session.canHold, on: session.gestures,
    setTimer: (fn) => { timer = fn; return 1; }, clearTimer: () => { timer = null; },
  });
  const at = (x, z) => { const p = view.toScreen(x, z); return [p.x, p.y]; };
  const room = (i = 0) => session.house.rooms[i];
  const middle = (r) => at(r.x + r.w / 2, r.z + r.d / 2);
  const item = (i = 0) => {
    const it = session.house.items[i];
    const r = session.house.rooms.find((x) => x.id === it.roomId);
    return at(r.x + it.x, r.z + it.z);
  };
  function swipe([x, y], [tx, ty], target) {
    g.down(1, x, y, target);
    for (let i = 1; i <= 10; i++) g.move(1, x + ((tx - x) * i) / 10, y + ((ty - y) * i) / 10);
  }
  const drag = (from, to, target) => { swipe(from, to, target); g.up(1, ...to); };
  const tap = (p) => { g.down(1, ...p); g.up(1, ...p); };
  /** Undo steps available. */
  const steps = () => {
    let n = 0;
    while (session.state.canUndo) { session.undo(); n++; }
    for (let i = 0; i < n; i++) session.redo();
    return n;
  };
  return {
    storage, session, view, g, previews, modes, busy, times, pets, moves, said, told, errors, at, room, middle, item, swipe, drag, tap, steps,
    hold: () => timer?.(),
  };
}

const cells = (r, dx, dz) => {
  const a = r.at(0, 0);
  const b = r.at(dx, dz);
  return [b[0] - a[0], b[1] - a[1]];
};
const plus = (p, q) => [p[0] + q[0], p[1] + q[1]];

test('adding a room selects it, shows it and saves it', () => {
  const r = rig();
  assert.equal(r.session.state.empty, true);
  for (const type of ROOM_TYPES) {
    r.session.addRoom(type.id);
    const last = r.session.house.rooms.at(-1);
    assert.deepEqual(r.session.state.sel, { roomId: last.id });
    const rect = r.session.selectionRect();
    assert.ok(rect.x0 >= 0 && rect.y0 >= 0 && rect.x1 <= WIDTH && rect.y1 <= HEIGHT);
  }
  assert.equal(r.steps(), ROOM_TYPES.length);
  assert.equal(rig({ storage: r.storage }).session.house.rooms.length, ROOM_TYPES.length);
  assert.deepEqual(r.errors, []);
});

test('dragging the selected room previews the snapped spot and commits it in one undo step', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.addRoom('kitchen');
  const before = r.session.house;
  const writes = r.storage.writes;
  const from = r.middle(r.room(1));
  const to = plus(r.middle(r.room(0)), cells(r, 0, 5));
  r.swipe(from, to);
  assert.equal(r.session.house, before, 'nothing changes until the finger lifts');
  assert.equal(r.session.state.dragging, 'room');
  const last = r.previews.at(-1);
  r.g.up(1, ...to);
  assert.equal(r.storage.writes, writes + 1);
  assert.deepEqual([r.room(1).x, r.room(1).z], [last.x, last.z]);
  assert.equal(r.previews.at(-1), null);
  assert.equal(r.steps(), 3);
  r.session.undo();
  assert.equal(r.session.house, before);
});

test('dragging a room that is not selected pans and explains; tapping or holding picks it up', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.addRoom('kitchen');
  const before = r.session.house;
  const target = r.middle(r.room(0));
  r.drag(target, plus(target, [30, 10]));
  assert.equal(r.session.house, before);
  assert.deepEqual(r.said, [WORDS.tapThenDrag]);
  const moved = r.middle(r.room(0));
  assert.ok(Math.abs(moved[0] - target[0]) > 10, 'the camera moved');

  r.g.down(1, ...moved);
  r.hold();
  assert.deepEqual(r.session.state.sel, { roomId: r.room(0).id });
  const to = plus(moved, cells(r, 0, 6));
  r.g.move(1, ...to);
  r.g.up(1, ...to);
  assert.notEqual(r.session.house, before);
  assert.equal(r.steps(), 3);
});

test('a second finger, a cancel or leaving the app mid-drag changes nothing and saves nothing', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.addRoom('kitchen');
  const before = r.session.house;
  const { writes } = r.storage;
  const ends = [
    () => { r.g.down(2, 20, 100); r.g.up(2, 20, 100); r.g.up(1, 100, 400); },
    () => r.g.cancel(1),
    () => { r.g.cancelAll(); r.session.flush(); },
  ];
  for (const end of ends) {
    const p = r.middle(r.room(1));
    r.swipe(p, plus(p, [-90, 120]));
    assert.equal(r.session.state.dragging, 'room');
    end();
    assert.equal(r.session.state.dragging, null);
    assert.equal(r.previews.at(-1), null);
    assert.equal(r.session.house, before);
  }
  assert.equal(r.storage.writes, writes);
  assert.equal(r.steps(), 2);
});

test('a button pressed during a drag drops the drag first', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.addRoom('kitchen');
  const p = r.middle(r.room(1));
  r.swipe(p, plus(p, [-90, 120]));
  r.session.undo();
  assert.equal(r.session.house.rooms.length, 1);
  r.g.move(1, 10, 10);
  r.g.up(1, 10, 10);
  assert.equal(r.session.house.rooms.length, 1);
  assert.equal(r.session.state.canRedo, true);
});

test('each handle moves its own side, in one undo step', () => {
  for (const [side, dx, dz] of [['n', 0, -2], ['s', 0, 2], ['w', -2, 0], ['e', 2, 0]]) {
    const r = rig();
    r.session.addRoom('bedroom');
    const old = r.room();
    const from = [200, 300];
    r.drag(from, plus(from, cells(r, dx, dz)), { handle: side });
    const now = r.room();
    assert.deepEqual([now.w, now.d], [old.w + Math.abs(dx), old.d + Math.abs(dz)], side);
    assert.deepEqual([now.x, now.z], [old.x + Math.min(dx, 0), old.z + Math.min(dz, 0)], side);
    assert.equal(r.steps(), 2);
  }
});

test('a handle dragged far past the other side stops at the smallest size and keeps that side still', () => {
  for (const [side, dx, dz] of [['n', 0, 30], ['s', 0, -30], ['w', 30, 0], ['e', -30, 0]]) {
    const r = rig();
    r.session.addRoom('living');
    const old = r.room();
    r.drag([160, 300], plus([160, 300], cells(r, dx, dz)), { handle: side });
    const now = r.room();
    const sideways = dx !== 0;
    assert.equal(sideways ? now.w : now.d, 3);
    assert.equal(sideways ? now.d : now.w, sideways ? old.d : old.w);
    if (side === 'n') assert.equal(now.z + now.d, old.z + old.d);
    if (side === 'w') assert.equal(now.x + now.w, old.x + old.w);
    if (side === 's' || side === 'e') assert.deepEqual([now.x, now.z], [old.x, old.z]);
  }
});

test('shrinking a furnished room stops where the furniture still fits', () => {
  const r = rig();
  r.session.addRoom('gameroom');
  for (let i = 0; i < 4; i++) r.session.addItem('bed');
  const count = r.session.house.items.length;
  r.session.setTool('rooms');
  r.tap(r.at(r.room().x + 0.1, r.room().z + r.room().d - 0.1));
  r.drag([160, 300], plus([160, 300], cells(r, -9, 0)), { handle: 'e' });
  assert.equal(r.session.house.items.length, count);
  assert.ok(r.room().w >= 3);
  r.drag([160, 300], plus([160, 300], cells(r, 0, -9)), { handle: 's' });
  assert.equal(r.session.house.items.length, count);
  assert.deepEqual(r.errors, []);
});

test('furniture drags straight away in the furniture tool, also into another room', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.addRoom('living');
  r.session.addItem('lamp');
  const [first, second] = r.session.house.rooms;
  const lamp = () => r.session.house.items[0];
  assert.equal(lamp().roomId, second.id, 'goes to the selected room');
  r.tap(r.at(40, 40));
  assert.equal(r.session.state.sel, null);
  r.drag(r.item(), r.at(first.x + 1, first.z + 1));
  assert.equal(lamp().roomId, first.id);
  assert.deepEqual(r.session.state.sel, { itemId: lamp().id });
  assert.equal(r.steps(), 4);
  const before = r.session.house;
  const floor = r.at(second.x + second.w - 0.5, second.z + 0.5);
  r.drag(floor, plus(floor, [40, 40]));
  assert.equal(r.session.house, before, 'rooms stay put in this tool');
});

test('turning and deleting are one step each, and undo brings things back', () => {
  const r = rig();
  r.session.addRoom('living');
  r.session.addItem('lamp');
  r.session.rotateSelected();
  assert.equal(r.session.house.items[0].rot, 1);
  r.session.removeSelected();
  assert.equal(r.session.house.items.length, 0);
  assert.equal(r.session.state.sel, null);
  assert.equal(r.steps(), 4);
  r.session.undo();
  assert.equal(r.session.house.items[0].rot, 1);
});

test('a full room says so and adds no undo step', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  let n = 0;
  while (!r.said.length) {
    r.session.addItem('bed');
    assert.ok(n++ < 50);
  }
  assert.deepEqual(r.said, [WORDS.full]);
  assert.equal(r.steps(), 1 + r.session.house.items.length);
});

test('painting needs a colour, uses the chosen part, and repeats make no step', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.setTool('paint');
  r.tap(r.middle(r.room()));
  assert.deepEqual(r.said, [WORDS.pickPaint]);
  const colour = PAINTS.find((p) => p.id !== r.room().wall && p.id !== r.room().floor).id;
  const old = r.room();
  r.session.setPaint(colour);
  r.tap(r.middle(r.room()));
  assert.deepEqual([r.room().wall, r.room().floor], [colour, old.floor]);
  r.tap(r.middle(r.room()));
  r.session.setPart('floor');
  r.tap(r.middle(r.room()));
  assert.deepEqual([r.room().wall, r.room().floor], [colour, colour]);
  assert.equal(r.steps(), 3);
});

test('with no rooms, furniture, paint and walking point to adding a room', () => {
  const r = rig();
  r.session.addItem('bed');
  r.session.setTool('paint');
  r.tap([100, 200]);
  assert.equal(r.session.enterWalk(), false);
  assert.deepEqual(r.said, [WORDS.roomFirst, WORDS.roomFirst, WORDS.roomFirst]);
  assert.equal(r.session.state.mode, 'build');
  assert.equal(r.session.state.tool, 'rooms');
});

test('walking starts in the selected room, moves, and returns to the same selection', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.addRoom('living');
  const { sel } = r.session.state;
  const living = r.room(1);
  assert.equal(r.session.enterWalk(), true);
  const w = r.session.walker;
  assert.ok(w.x > living.x && w.x < living.x + living.w && w.z > living.z && w.z < living.z + living.d);
  r.session.walk({ x: 0, y: 1 }, 0.1);
  assert.notDeepEqual({ x: r.session.walker.x, z: r.session.walker.z }, { x: w.x, z: w.z });
  r.session.look(100, 0);
  assert.ok(r.session.walker.yaw !== w.yaw);
  assert.equal(r.session.selectionRect(), null);
  r.session.exitWalk();
  assert.deepEqual(r.session.state.sel, sel);
  assert.deepEqual(r.modes, ['build', 'walk', 'build']);
  assert.equal(r.steps(), 2);
});

test('a failed save is told once, stays marked, and a later save clears it', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.storage.broken = true;
  r.session.addItem('bed');
  r.session.addItem('lamp');
  assert.deepEqual(r.told, [WORDS.save.full]);
  assert.equal(r.session.state.saveOk, false);
  r.session.retrySave();
  assert.equal(r.told.length, 2, 'asking again answers again');
  r.storage.broken = false;
  r.session.flush();
  assert.equal(r.session.state.saveOk, true);
  assert.equal(rig({ storage: r.storage }).session.house.items.length, 2);
});

test('flush writes nothing when everything is saved already', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  const { writes } = r.storage;
  r.session.flush();
  assert.equal(r.storage.writes, writes);
});

test('a damaged save is told, left alone until the first edit, and then kept as a copy', () => {
  const storage = memory({ 'crea-live.house': '{oops' });
  const r = rig({ storage });
  assert.deepEqual(r.told, [WORDS.load.damaged]);
  r.session.flush();
  assert.equal(storage.data.get('crea-live.house'), '{oops');
  r.session.addRoom('bedroom');
  assert.equal(r.session.state.saveOk, true);
  assert.ok([...storage.data.entries()].some(([k, v]) => k !== 'crea-live.house' && v === '{oops'));
});

test('a save from a newer version is told and stays untouched', () => {
  const text = '{"version":999,"rooms":[]}';
  const storage = memory({ 'crea-live.house': text });
  const r = rig({ storage });
  assert.deepEqual(r.told, [WORDS.load['newer-save']]);
  r.session.addRoom('bedroom');
  r.session.retrySave();
  assert.deepEqual(r.told, [WORDS.load['newer-save'], WORDS.load['newer-save']], 'told again when asked to save');
  r.session.flush();
  assert.deepEqual([...storage.data], [['crea-live.house', text]]);
  assert.equal(r.session.state.saveOk, false);
});

test('storage that throws is told, not swallowed', () => {
  const boom = () => { throw new Error('no'); };
  const r = rig({ storage: { getItem: boom, setItem: boom } });
  assert.deepEqual(r.told, [WORDS.load.unavailable]);
  assert.equal(r.session.state.saveOk, false);
  const odd = rig({ store: { load: boom, save: boom } });
  odd.session.addRoom('bedroom');
  assert.ok(odd.told.length >= 1);
  assert.ok(odd.errors.length >= 1);
  assert.equal(odd.session.state.saveOk, false);
});

// --- the same house in two tabs ---

const STORED = 'crea-live.house';
const copies = (storage) => [...storage.data].filter(([key]) => key !== STORED).map(([, text]) => text);

/** Tab A with a room in the house, and tab B that opened the same house and added a lot. */
function twoTabs() {
  const storage = memory();
  const a = rig({ storage });
  a.session.addRoom('bedroom');
  const b = rig({ storage });
  for (let i = 0; i < 8; i++) {
    b.session.addRoom('kitchen');
    b.session.addItem('lamp');
  }
  return { storage, a, b, stored: () => storage.data.get(STORED) };
}

test('a tab that is shown again goes on with what another tab has saved since', () => {
  const { storage, a, b } = twoTabs();
  a.moves.length = 0;
  a.session.catchUp();
  assert.deepEqual(a.session.house, b.session.house);
  assert.deepEqual(a.moves, ['house'], 'all of it is in sight');
  a.session.addItem('bed');
  assert.equal(a.session.house.rooms.length, 9);
  assert.equal(a.session.house.items.length, 9);
  assert.equal(rig({ storage }).session.house.items.length, 9);
  b.session.catchUp();
  assert.deepEqual(b.session.house, a.session.house, 'and back');
  assert.deepEqual([...copies(storage), ...a.told, ...a.said, ...a.errors], []);
});

test('taking over drops the selection and starts a new undo history', () => {
  const { a, b, stored } = twoTabs();
  assert.ok(a.session.state.sel && a.session.state.canUndo);
  a.session.catchUp();
  const before = stored();
  assert.equal(a.session.state.sel, null);
  assert.equal(a.session.selectionRect(), null);
  a.session.undo();
  a.session.redo();
  a.session.removeSelected();
  assert.equal(stored(), before);
  assert.deepEqual(a.session.house, b.session.house);
});

test('with nothing new from another tab, coming back changes nothing', () => {
  const a = rig();
  a.session.catchUp();
  a.session.addRoom('bedroom');
  a.moves.length = 0;
  const { house, state } = a.session;
  const { writes } = a.storage;
  rig({ storage: a.storage }); // only opened there
  a.session.catchUp();
  a.session.flush();
  assert.equal(a.session.house, house);
  assert.deepEqual(a.session.state, state);
  assert.deepEqual([a.storage.writes, a.moves], [writes, []]);
});

test('a drag that is going on is dropped when another tab has saved, and the finger does no harm after it', () => {
  for (const target of ['room', 'size', 'item']) {
    const { a, b } = twoTabs();
    b.session.setTool('rooms');
    a.session.setTool('rooms');
    if (target === 'item') a.session.addItem('lamp');
    if (target === 'item') b.session.addRoom('kitchen'); // after the edit in tab A
    if (target === 'room') a.swipe(a.middle(a.room()), [60, 400]);
    else if (target === 'size') a.swipe([200, 300], [260, 300], { handle: 'e' });
    else a.swipe(a.item(), [60, 400]);
    assert.equal(a.session.state.dragging, target);
    a.session.catchUp();
    assert.equal(a.session.state.dragging, null);
    assert.deepEqual([a.busy.at(-1), a.previews.at(-1)], [false, null]);
    const before = a.storage.data.get(STORED);
    a.g.move(1, 100, 420);
    a.g.up(1, 100, 420);
    assert.equal(a.storage.data.get(STORED), before);
    assert.deepEqual(a.session.house, b.session.house);
    assert.deepEqual(a.errors, []);
  }
});

test('every touch is ended before a house from another tab comes in, and only then', () => {
  const storage = memory();
  const calls = [];
  const make = () => createSession({
    view: rig({ storage }).view, store: createStore(storage), clearArea: () => ({ x0: 4, y0: 68, x1: 316, y1: 492 }),
    letGo: () => calls.push(a.house.rooms.length),
  });
  const a = make();
  a.start();
  const b = rig({ storage });
  a.catchUp();
  assert.deepEqual(calls, []);
  b.session.addRoom('bedroom');
  a.catchUp();
  assert.deepEqual(calls, [0], 'while the old house is still there');
  assert.equal(a.house.rooms.length, 1);
});

test('during a walk the house stays as it is; the one from the other tab comes when the walk ends', () => {
  const { a, b } = twoTabs();
  a.session.enterWalk();
  const { house, walker } = a.session;
  a.session.catchUp();
  a.session.walk({ x: 0, y: 1 }, 0.1);
  a.session.flush();
  assert.equal(a.session.house, house);
  assert.notEqual(a.session.walker, walker);
  assert.equal(a.session.state.mode, 'walk');
  a.session.exitWalk();
  assert.deepEqual(a.session.house, b.session.house);
  assert.equal(a.storage.data.get(STORED), toJSON(b.session.house));
});

test('a change saved on leaving is in the house the other tab goes on with', () => {
  const { storage, a, b } = twoTabs();
  a.session.catchUp();
  storage.broken = true;
  a.session.addItem('bed');
  storage.broken = false;
  a.session.flush(); // on leaving
  b.session.catchUp();
  b.session.addRoom('living');
  a.session.catchUp();
  assert.deepEqual([a.session.house.rooms.length, a.session.house.items.length], [10, 9]);
  assert.equal(a.session.house.items.at(-1).kind, 'bed');
  assert.deepEqual(copies(storage), []);
});

test('changes that could not be saved stay on the screen, told once, and saving them keeps a copy of the other tab', () => {
  const { storage, a, b, stored } = twoTabs();
  a.session.catchUp();
  storage.broken = true;
  a.session.addItem('bed');
  storage.broken = false;
  b.session.addRoom('living');
  const theirs = stored();
  const mine = a.session.house;
  a.session.catchUp();
  a.session.catchUp();
  assert.equal(a.session.house, mine);
  assert.equal(a.session.state.canUndo, true);
  assert.equal(a.session.state.saveOk, false);
  assert.equal(stored(), theirs);
  assert.deepEqual(a.told, [WORDS.save.full, WORDS.twoTabs.changed]);
  assert.equal(a.session.retrySave(), true);
  assert.equal(stored(), toJSON(mine));
  assert.deepEqual(copies(storage), [theirs]);
  b.session.catchUp();
  assert.deepEqual(b.session.house, mine);
});

test('a tab that is left does not write over what another tab has stored; its own unsaved house is set aside', () => {
  for (const walking of [false, true]) for (const newer of [false, true]) {
    const { storage, a, b, stored } = twoTabs();
    a.session.catchUp();
    storage.broken = true;
    a.session.addItem('bed');
    storage.broken = false;
    if (walking) a.session.enterWalk();
    if (newer) storage.data.set(STORED, '{"version":999,"rooms":[]}');
    else b.session.addRoom('living');
    const theirs = stored();
    const mine = a.session.house;
    a.session.flush(); // hidden, so it has not looked
    a.session.flush();
    assert.equal(stored(), theirs);
    assert.deepEqual(copies(storage), [toJSON(mine)], 'one copy');
    if (walking) a.session.exitWalk();
    else a.session.catchUp();
    assert.equal(a.session.house, mine);
    assert.equal(a.told.at(-1), newer ? WORDS.load['newer-save'] : WORDS.twoTabs.changed);
  }
  // With everything saved there is nothing to set aside.
  const { storage, a, stored } = twoTabs();
  const theirs = stored();
  a.session.flush();
  assert.deepEqual([stored(), copies(storage)], [theirs, []]);
});

test('a house that is gone or broken when the tab is left is stored again, also during a walk', () => {
  for (const text of [undefined, '{oops']) for (const walking of [false, true]) {
    const { storage, a, stored } = twoTabs();
    a.session.catchUp();
    if (walking) a.session.enterWalk();
    if (text) storage.data.set(STORED, text);
    else storage.data.delete(STORED);
    a.session.flush();
    assert.equal(stored(), toJSON(a.session.house));
    assert.deepEqual(copies(storage), text ? [text] : []);
  }
});

test('when the stored house is gone or broken, the one on the screen stays and is stored again on leaving', () => {
  for (const text of [undefined, '{oops']) {
    const { storage, a, stored } = twoTabs();
    a.session.catchUp();
    const { house } = a.session;
    if (text) storage.data.set(STORED, text);
    else storage.data.delete(STORED);
    a.session.catchUp();
    assert.equal(a.session.house, house);
    assert.equal(stored(), text, 'looking changes nothing');
    assert.deepEqual(a.told, []);
    a.session.flush();
    assert.equal(stored(), toJSON(house));
    assert.deepEqual(copies(storage), text ? [text] : []);
    const { writes } = storage;
    a.session.flush();
    assert.equal(storage.writes, writes, 'once');
  }
  // An empty house is not worth storing again.
  const empty = rig({ storage: memory({ [STORED]: toJSON(createHouse()) }) });
  empty.storage.data.delete(STORED);
  empty.session.catchUp();
  empty.session.flush();
  assert.equal(empty.storage.data.size, 0);
});

test('a house lost from the store gives way to a later one from another tab', () => {
  const { storage, a, b } = twoTabs();
  storage.data.delete(STORED);
  a.session.catchUp();
  b.session.addRoom('living');
  a.session.catchUp();
  const { writes } = storage;
  a.session.flush();
  assert.equal(storage.writes, writes);
  assert.deepEqual(a.session.house, b.session.house);
  assert.deepEqual([a.told, copies(storage)], [[], []]);
});

test('when a newer app has saved in another tab, its house is left alone from then on, also after a walk', () => {
  for (const walking of [false, true]) {
    const { a, stored, storage } = twoTabs();
    a.session.catchUp();
    storage.broken = true;
    a.session.addItem('bed');
    storage.broken = false;
    a.told.length = 0;
    const { house } = a.session;
    if (walking) a.session.enterWalk();
    const text = '{"version":999,"rooms":[]}';
    storage.data.set(STORED, text);
    a.session.catchUp();
    assert.deepEqual(a.told, [WORDS.load['newer-save']], 'told at once, also during a walk');
    a.session.catchUp();
    a.session.flush(); // on leaving, with a change that is not saved
    assert.equal(stored(), text);
    assert.deepEqual(copies(storage), [], 'nothing is set aside');
    a.session.exitWalk();
    assert.deepEqual(a.told, [WORDS.load['newer-save']]);
    assert.equal(a.session.house, house);
    a.session.addRoom('living');
    a.session.retrySave();
    a.session.flush();
    assert.equal(stored(), text);
    assert.equal(a.session.state.saveOk, false);
  }
});

test('a tab that could not read the save goes on when another tab has stored a house, unless something was built in it', () => {
  for (const text of ['{oops', '{"version":999,"rooms":[]}']) for (const built of [false, true]) {
    const storage = memory({ [STORED]: text });
    const a = rig({ storage });
    const frozen = a.told[0] === WORDS.load['newer-save'];
    if (built) a.session.addRoom('bedroom');
    const b = fiveRooms();
    storage.data.set(STORED, b.getItem(STORED));
    a.session.catchUp();
    const keeps = built && frozen;
    assert.equal(a.session.house.rooms.length, keeps ? 1 : 5);
    assert.equal(a.session.state.saveOk, !keeps);
    if (frozen) assert.deepEqual(a.told, [WORDS.load['newer-save']], 'no second message');
    a.session.flush();
    assert.equal(storage.data.get(STORED), b.getItem(STORED));
    a.session.addRoom('bedroom');
    assert.equal(storage.data.get(STORED) === toJSON(a.session.house), !keeps, 'and it saves again');
  }
});

test('an untouched empty tab takes over the first house of another tab; a built one is set aside for a different house', () => {
  const storage = memory();
  const [a, b] = [rig({ storage }), rig({ storage })];
  b.session.addRoom('bedroom');
  a.session.catchUp();
  assert.deepEqual(a.session.house, b.session.house);
  assert.deepEqual([copies(storage), a.told], [[], []]);

  // The save was cleared, and another tab started over.
  const mine = toJSON(a.session.house);
  const other = fiveRooms().getItem(STORED);
  storage.data.set(STORED, other);
  a.session.catchUp();
  b.session.catchUp();
  for (const r of [a, b]) {
    assert.equal(toJSON(r.session.house), other);
    assert.deepEqual(r.told, [WORDS.twoTabs.other]);
  }
  assert.deepEqual(copies(storage), [mine], 'one copy, however many tabs');
  assert.equal(storage.data.get(STORED), other);
});

test('a house that cannot be set aside stays on the screen', () => {
  const { storage, a, stored } = twoTabs();
  const other = fiveRooms().getItem(STORED);
  storage.data.set(STORED, other);
  storage.broken = true;
  const { house } = a.session;
  a.session.catchUp();
  assert.equal(a.session.house, house);
  assert.deepEqual(a.told, [WORDS.twoTabs.changed]);
  assert.equal(a.session.state.saveOk, false, 'the button in the message shows');
  storage.broken = false;
  a.session.catchUp();
  assert.equal(a.session.state.saveOk, true);
  assert.equal(toJSON(a.session.house), other);
  assert.equal(stored(), other);
  assert.deepEqual(copies(storage), [toJSON(house)]);
});

test('after a house could not be set aside, the first save that fails is told, once', () => {
  const { storage, a } = twoTabs();
  storage.data.set(STORED, fiveRooms().getItem(STORED));
  storage.broken = true;
  a.session.catchUp();
  a.session.catchUp();
  assert.deepEqual(a.told, [WORDS.twoTabs.changed]);
  a.session.addItem('bed');
  a.session.addItem('lamp');
  a.session.catchUp();
  a.session.addItem('lamp');
  assert.deepEqual(a.told, [WORDS.twoTabs.changed, WORDS.save.full]);
  assert.equal(a.session.state.saveOk, false);
  storage.broken = false;
  assert.equal(a.session.retrySave(), true);
  assert.equal(storage.data.get(STORED), toJSON(a.session.house));
});

test('storage that fails while looking for news changes nothing', () => {
  const { storage, a } = twoTabs();
  const { house } = a.session;
  storage.getItem = () => { throw new Error('no'); };
  a.session.catchUp();
  assert.equal(a.session.house, house);
  assert.deepEqual([a.told, a.errors], [[], []]);
  const odd = rig({ store: { load: () => ({ house: null, problem: null }), news: () => { throw new Error('no'); } } });
  odd.session.catchUp();
  assert.equal(odd.errors.length, 1);
});

test('a tab that is left saves its changes even when looking for news fails', () => {
  const storage = memory();
  const store = { ...createStore(storage), news: () => { throw new Error('no'); } };
  const a = rig({ storage, store });
  storage.broken = true;
  a.session.addRoom('bedroom');
  storage.broken = false;
  a.session.flush();
  assert.equal(storage.data.get(STORED), toJSON(a.session.house));
  assert.equal(a.errors.length, 1);
});

test('a house seen to be gone from storage is set aside when another house is there as the tab is left', () => {
  for (const other of [fiveRooms().getItem(STORED), '{"version":999,"rooms":[]}']) {
    const { storage, a, stored } = twoTabs();
    a.session.catchUp();
    storage.data.delete(STORED);
    a.session.catchUp();
    storage.data.set(STORED, other);
    a.session.flush();
    assert.equal(stored(), other);
    assert.deepEqual(copies(storage), [toJSON(a.session.house)]);
  }
});

test('a house that was gone when the tab was left, and could not be stored again, is set aside the next time', () => {
  const { storage, a, stored } = twoTabs();
  a.session.catchUp();
  a.session.enterWalk();
  storage.data.delete(STORED);
  storage.broken = true;
  a.session.flush();
  storage.broken = false;
  const other = fiveRooms().getItem(STORED);
  storage.data.set(STORED, other);
  a.session.flush();
  assert.equal(stored(), other);
  assert.deepEqual(copies(storage), [toJSON(a.session.house)]);
});

test('the button named in the message keeps the house on the screen', () => {
  const { storage, a, b } = twoTabs();
  storage.broken = true;
  a.session.addItem('bed');
  storage.broken = false;
  b.session.addRoom('living');
  a.session.catchUp();
  assert.equal(a.told.at(-1), WORDS.twoTabs.changed);
  assert.match(WORDS.twoTabs.changed, /Tap ⚠️ to keep/);
  assert.equal(a.session.state.saveOk, false);
  const mine = a.session.house;
  a.session.retrySave();
  a.session.flush();
  assert.deepEqual(rig({ storage }).session.house, mine);
});

test('every kind of furniture can be added to a fresh living room', () => {
  for (const { kind } of ITEMS) {
    const r = rig();
    r.session.addRoom('living');
    r.session.addItem(kind);
    assert.equal(r.session.house.items[0]?.kind, kind);
    assert.deepEqual(r.session.state.sel, { itemId: r.session.house.items[0].id });
  }
});

test('in the room tool a second tap on furniture selects the furniture', () => {
  const r = rig();
  r.session.addRoom('living');
  r.session.addItem('table');
  r.session.setTool('rooms');
  assert.equal(r.session.state.sel, null);
  r.tap(r.item());
  assert.deepEqual(r.session.state.sel, { roomId: r.room().id });
  r.tap(r.item());
  assert.deepEqual(r.session.state.sel, { itemId: r.session.house.items[0].id });
  assert.equal(r.session.state.tool, 'stuff');
});

test('an edit that cuts a room off says so once, and joining it again is quiet', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.addRoom('kitchen');
  const id = r.session.house.rooms[1].id;
  const told = () => r.said.filter((text) => text === WORDS.apart).length;
  assert.equal(told(), 0);
  const drop = (dx) => {
    const room = r.session.house.rooms.find((x) => x.id === id);
    const from = r.view.toScreen(room.x + 1, room.z + 1);
    const to = r.view.toScreen(room.x + 1 + dx, room.z + 1);
    r.session.gestures.dragStart({ target: { roomId: id }, ...from });
    r.session.gestures.dragMove(to);
    r.session.gestures.dragEnd();
  };
  drop(40);
  assert.equal(told(), 1);
  drop(1);
  assert.equal(told(), 1);
  drop(-41);
  assert.equal(told(), 1);
});

test('nothing can be changed while walking', () => {
  const r = rig();
  r.session.addRoom('living');
  r.session.addItem('lamp');
  r.session.setPaint('red');
  const roomId = r.session.house.rooms[0].id;
  const itemId = r.session.house.items[0].id;
  for (const sel of [{ roomId }, { itemId }]) {
    const steps = r.steps();
    // Counting the steps undoes and redoes everything, which drops the selection.
    r.session.setTool(sel.itemId ? 'stuff' : 'rooms');
    r.session.gestures.tap({ target: { itemId: null, roomId, ...sel } });
    assert.deepEqual(r.session.state.sel, sel);
    const before = r.session.house;
    const stored = JSON.stringify([...r.storage.data]);
    const { tool } = r.session.state;
    assert.ok(r.session.enterWalk());
    const { session: s } = r;
    const edits = [
      () => s.addRoom('kitchen'), () => s.addItem('bed'), () => s.removeSelected(), () => s.rotateSelected(),
      () => s.undo(), () => s.redo(), () => s.setTool('paint'),
      () => s.gestures.tap({ target: { roomId } }), () => s.gestures.hold({ roomId }),
      ...[{ handle: 'e' }, { roomId }, { roomId, itemId }].map((target) => () => {
        s.gestures.dragStart({ target, x: 100, y: 200 });
        s.gestures.dragMove({ x: 200, y: 300 });
        s.gestures.dragEnd();
      }),
    ];
    for (const edit of edits) {
      edit();
      assert.equal(s.house, before, edit.toString());
      assert.equal(s.state.mode, 'walk');
      assert.equal(s.state.tool, tool, edit.toString());
      assert.equal(s.state.dragging, null);
      assert.deepEqual(s.state.sel, sel, edit.toString());
    }
    s.exitWalk();
    assert.equal(r.steps(), steps);
    assert.equal(JSON.stringify([...r.storage.data]), stored);
  }
  assert.deepEqual(r.errors, []);
});

test('a new room of each type takes at least five things, also with a doorway on two sides', () => {
  for (const { id: type } of ROOM_TYPES) {
    const r = rig();
    r.session.addRoom(type);
    const roomId = r.session.house.rooms[0].id;
    for (let i = 0; i < 2; i++) {
      r.session.setTool('rooms');
      r.session.gestures.tap({ target: { roomId } });
      r.session.addRoom('bedroom');
    }
    r.session.gestures.tap({ target: { roomId } });
    for (const kind of ['bed', 'table', 'toilet', 'arcade', 'lamp']) {
      r.session.setTool('rooms');
      r.session.gestures.tap({ target: { roomId } });
      r.session.addItem(kind);
    }
    assert.equal(r.session.house.items.filter((item) => item.roomId === roomId).length, 5, type);
  }
});

test('a color and a pattern go on together in one step, and either can go on alone', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.session.setTool('paint');
  const look = () => { const { wall, floor, wallPattern, floorPattern } = r.room(); return [wall, wallPattern, floor, floorPattern]; };
  const [wall, , floor] = look();
  r.session.setPaint('mint');
  r.session.setPattern('dots');
  r.tap(r.middle(r.room()));
  assert.deepEqual(look(), ['mint', 'dots', floor, 'plain']);
  assert.equal(r.steps(), 2);
  r.session.setPaint('red');
  r.session.setPattern(null);
  r.tap(r.middle(r.room()));
  assert.deepEqual(look(), ['red', 'dots', floor, 'plain'], 'a color alone keeps the pattern');
  r.session.setPaint(null);
  r.session.setPart('floor');
  for (const { id } of PATTERNS) {
    r.session.setPattern(id);
    r.tap(r.middle(r.room()));
    assert.deepEqual(look(), ['red', 'dots', floor, id], 'a pattern alone keeps the color');
  }
  assert.notEqual(wall, 'red');
  r.session.setPattern(null);
  r.tap(r.middle(r.room()));
  assert.equal(r.said.at(-1), WORDS.pickPaint);
});

test('the view is busy from the start of a drag until it ends, however it ends', () => {
  const ends = {
    'a lift': (r) => r.g.up(1, 100, 400),
    'a second finger': (r) => r.g.down(2, 20, 100),
    'a cancel': (r) => r.g.cancel(1),
    'letting go of everything': (r) => r.g.cancelAll(),
    undo: (r) => r.session.undo(),
    'a new room': (r) => r.session.addRoom('bedroom'),
    'another tool': (r) => r.session.setTool('paint'),
    walking: (r) => r.session.enterWalk(),
  };
  const starts = {
    room: (r) => { r.session.setTool('rooms'); r.tap(r.at(r.room().x + 0.2, r.room().z + 0.2)); return [r.at(r.room().x + 0.2, r.room().z + 0.2)]; },
    item: (r) => [r.item()],
    size: (r) => { r.session.setTool('rooms'); r.tap(r.at(r.room().x + 0.2, r.room().z + 0.2)); return [[200, 300], { handle: 'e' }]; },
  };
  for (const [kind, start] of Object.entries(starts)) for (const [name, end] of Object.entries(ends)) {
    const r = rig();
    r.session.addRoom('living');
    r.session.addItem('lamp');
    const [from, target] = start(r);
    assert.deepEqual(r.busy, []);
    r.swipe(from, plus(from, [40, 30]), target);
    assert.equal(r.session.state.dragging, kind);
    assert.deepEqual(r.busy, [true]);
    end(r);
    assert.deepEqual(r.busy, [true, false], `${kind} ended by ${name}`);
  }
});

test('panning, pinching and tapping do not make the view busy', () => {
  const r = rig();
  r.session.addRoom('living');
  r.drag([10, 80], [60, 90]);
  r.g.down(1, 100, 200);
  r.g.down(2, 200, 200);
  r.g.move(2, 220, 200);
  r.g.cancelAll();
  r.tap(r.middle(r.room()));
  assert.deepEqual(r.busy, []);
});

test('furniture too big for an empty room gets the same advice as a full room', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  r.drag([160, 300], plus([160, 300], cells(r, -9, 0)), { handle: 'e' });
  r.drag([160, 300], plus([160, 300], cells(r, 0, -9)), { handle: 's' });
  assert.deepEqual([r.room().w, r.room().d], [3, 3]);
  r.session.addItem('pool');
  assert.deepEqual(r.said, [WORDS.full]);
  assert.equal(r.session.house.items.length, 0);
});

test('day and night switch only while walking, without an undo step or a save', () => {
  const r = rig();
  r.session.addRoom('living');
  assert.equal(r.session.state.time, 'day');
  r.session.toggleTime();
  assert.deepEqual(r.times, []);
  const { writes } = r.storage;
  const before = r.session.house;
  r.session.enterWalk();
  r.session.toggleTime();
  r.session.toggleTime();
  r.session.toggleTime();
  assert.deepEqual(r.times, ['night', 'day', 'night']);
  r.session.exitWalk();
  r.session.flush();
  assert.equal(r.storage.writes, writes);
  assert.equal(r.session.house, before);
  assert.equal(r.steps(), 1);
});

test('pets walk while the walk lasts, by capped time, and go back to their spots after it', () => {
  const r = rig();
  r.session.addRoom('living');
  r.session.enterWalk();
  assert.equal(r.session.state.hasPets, false);
  assert.ok(r.pets.every((p) => p === null));
  r.session.exitWalk();
  r.session.addItem('dog');
  r.session.addItem('cat');
  r.session.movePets(1);
  r.pets.length = 0;
  r.session.enterWalk();
  assert.equal(r.session.state.hasPets, true);
  assert.deepEqual(r.pets[0].map((p) => p.itemId).sort(), r.session.house.items.map((i) => i.id).sort());
  for (let i = 0; i < 600; i++) r.session.movePets(0.05);
  const at = (p) => p.map(({ x, z }) => [x, z]);
  assert.notDeepEqual(at(r.pets.at(-1)), at(r.pets[0]), 'they went somewhere');
  for (let i = 0; i < 300; i++) {
    const before = r.pets.at(-1);
    r.session.movePets(3600);
    r.pets.at(-1).forEach((p, j) => assert.ok(Math.hypot(p.x - before[j].x, p.z - before[j].z) < 2 * MAX_FRAME, 'no leap'));
  }
  r.session.exitWalk();
  assert.equal(r.pets.at(-1), null);
  assert.equal(r.session.state.hasPets, false);
  const count = r.pets.length;
  r.session.movePets(1);
  assert.equal(r.pets.length, count);
  assert.deepEqual(r.errors, []);
});

test('a pet problem is reported and does not stop the walk', () => {
  const r = rig();
  r.session.addRoom('living');
  r.session.addItem('dog');
  r.session.enterWalk();
  const { setPets } = r.view;
  r.view.setPets = (p) => { if (p) throw new Error('no'); setPets(p); };
  r.session.movePets(0.1);
  assert.equal(r.errors.length, 1);
  assert.equal(r.session.state.hasPets, false);
  assert.equal(r.session.state.mode, 'walk');
});

// --- coming close to furnish ---

const SCREENS = [[320, 496], [375, 595], [667, 303]]; // the canvas of two phones upright and one on its side

/** A saved house with rooms given as [x, z, w, d]. */
function built(...rects) {
  const rooms = rects.map(([x, z, w, d], i) => ({
    id: `r${i + 1}`, type: 'living', x, z, w, d, wall: 'mint', floor: 'wood', wallPattern: 'plain', floorPattern: 'plain',
  }));
  return memory({ 'crea-live.house': toJSON({ ...createHouse(), nextId: rooms.length + 1, rooms }) });
}
const fiveRooms = () => built([0, 0, 6, 6], [6, 0, 6, 6], [12, 0, 6, 6], [0, 6, 6, 6], [6, 6, 6, 6]);

/** A rig whose list of camera moves starts empty. */
function ready(options) {
  const r = rig(options);
  r.moves.length = 0;
  r.choose = (target) => r.session.gestures.tap({ target: { itemId: null, ...target } });
  r.pinch = (factor, dx = 0, dy = 0) => {
    r.session.gestures.pinch({ factor, x: 160, y: 280, dx, dy });
    r.moves.length = 0;
  };
  /** The camera moves made by `act`. */
  r.during = (act) => { r.moves.length = 0; act(); return [...r.moves]; };
  return r;
}
const lastItem = (r) => r.session.house.items.at(-1);

test('adding an item comes close to its room, so the item is drawn larger and completely in sight', () => {
  for (const [width, height] of SCREENS.slice(0, 2)) {
    const r = ready({ storage: fiveRooms(), width, height });
    const far = r.view.buildScale();
    r.choose({ roomId: 'r4' });
    assert.deepEqual(r.during(() => r.session.addItem('lamp')), ['r4']);
    assert.equal(lastItem(r).roomId, 'r4');
    assert.ok(r.view.buildScale() > far * 2);
    const rect = r.session.selectionRect();
    assert.ok(rect.x0 >= 4 && rect.y0 >= 68 && rect.x1 <= width - 4 && rect.y1 <= height - 4);
  }
});

test('adding more to a room that is close already leaves the camera alone', () => {
  const r = ready({ storage: fiveRooms() });
  r.session.addItem('lamp');
  for (const kind of ['bed', 'sofa', 'lamp']) assert.deepEqual(r.during(() => r.session.addItem(kind)), [], kind);
  r.pinch(0.9);
  assert.deepEqual(r.during(() => r.session.addItem('lamp')), [], 'about as close');
  r.pinch(0.6);
  assert.equal(r.during(() => r.session.addItem('lamp')).length, 1, 'clearly smaller');
});

test('a player who is closer than the app would go stays there while the new item is in sight', () => {
  const r = ready({ storage: fiveRooms() });
  r.choose({ roomId: 'r1' });
  r.session.addItem('lamp');
  const p = r.session.selectionRect();
  r.session.removeSelected();
  // The same lamp comes back to the same spot.
  r.session.gestures.pinch({ factor: 2, x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, dx: 0, dy: 0 });
  const close = r.view.buildScale();
  r.choose({ roomId: 'r1' });
  assert.deepEqual(r.during(() => r.session.addItem('lamp')), []);
  assert.equal(r.view.buildScale(), close);
  r.session.removeSelected();
  r.choose({ roomId: 'r1' });
  r.pinch(1, -300, 0);
  assert.deepEqual(r.during(() => r.session.addItem('lamp')), ['r1'], 'out of sight');
});

test('a small room with large cells is close enough, however little of the screen it fills', () => {
  const r = ready({ storage: built([0, 0, 3, 3], [3, 0, 12, 12]), width: 375, height: 595 });
  r.choose({ roomId: 'r1' });
  assert.deepEqual(r.during(() => r.session.addItem('lamp')), ['r1']);
  r.pinch(1, 10, 10);
  assert.deepEqual(r.during(() => r.session.addItem('lamp')), []);
});

test('the app never calls a room too small right after coming close to it', () => {
  for (const [width, height] of SCREENS) for (let w = 3; w <= 12; w++) for (let d = 3; d <= 12; d++) {
    const r = ready({ storage: built([0, 0, w, d], [w, 0, 12, 12], [w + 12, 0, 12, 12]), width, height });
    r.pinch(0.5);
    r.choose({ roomId: 'r1' });
    assert.deepEqual(r.during(() => r.session.setTool('stuff')), ['r1'], `${w}x${d}`);
    assert.deepEqual(r.during(() => r.session.setTool('stuff')), [], `${w}x${d} on ${width}x${height}`);
  }
});

test('the furniture tool comes close to a selected room, but not when it is close already', () => {
  const r = ready({ storage: fiveRooms() });
  r.choose({ roomId: 'r5' });
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), ['r5']);
  r.pinch(0.9);
  r.session.setTool('rooms');
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), []);
  r.session.setTool('rooms');
  r.pinch(2);
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), [], 'closer, with a part of the room in sight');
  r.session.setTool('rooms');
  r.pinch(1, -700, 0);
  r.pinch(1, -700, 0);
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), ['r5'], 'out of sight');
});

test('the furniture tool comes close to a selected item, also when the tool is on already', () => {
  const r = ready({ storage: fiveRooms() });
  r.choose({ roomId: 'r2' });
  r.session.addItem('lamp');
  const itemId = lastItem(r).id;
  r.session.setTool('rooms');
  r.choose({ roomId: 'r2' });
  assert.deepEqual(r.during(() => r.choose({ roomId: 'r2', itemId })), [], 'a tap does not move the camera');
  assert.equal(r.session.state.tool, 'stuff');
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), ['r2']);
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), []);
});

test('with nothing selected the furniture tool leaves the camera alone', () => {
  const r = ready({ storage: fiveRooms() });
  assert.equal(r.session.state.sel, null);
  assert.deepEqual(r.during(() => { r.session.setTool('stuff'); r.session.setTool('stuff'); }), []);
});

test('the room tool shows the whole house again after the app came close', () => {
  const ways = {
    'straight away': () => {},
    'by way of paint': (r) => r.session.setTool('paint'),
    'after a walk': (r) => { r.session.enterWalk(); r.session.exitWalk(); },
    'after more furniture': (r) => r.session.addItem('lamp'),
  };
  for (const [name, way] of Object.entries(ways)) {
    const r = ready({ storage: fiveRooms() });
    const far = r.view.toScreen(0, 0);
    r.session.addItem('lamp');
    way(r);
    assert.deepEqual(r.during(() => r.session.setTool('rooms')), ['house'], name);
    const now = r.view.toScreen(0, 0);
    assert.ok(Math.hypot(now.x - far.x, now.y - far.y) < 0.01, name);
    assert.deepEqual(r.during(() => { r.session.setTool('paint'); r.session.setTool('rooms'); }), [], 'only once');
  }
});

test('the room tool leaves the camera alone when the player moved it last', () => {
  const moves = {
    pan: (r) => r.session.gestures.pan({ dx: 20, dy: 0, target: {}, first: true }),
    pinch: (r) => r.session.gestures.pinch({ factor: 1.1, x: 160, y: 280, dx: 0, dy: 0 }),
    'two-finger slide': (r) => r.session.gestures.pinch({ factor: 1, x: 160, y: 280, dx: 20, dy: 0 }),
  };
  for (const [name, move] of Object.entries(moves)) {
    const r = ready({ storage: fiveRooms() });
    r.session.addItem('lamp');
    move(r);
    assert.deepEqual(r.during(() => r.session.setTool('rooms')), [], name);
  }
  const r = ready({ storage: fiveRooms() });
  assert.deepEqual(r.during(() => { r.session.setTool('stuff'); r.session.setTool('rooms'); }), [], 'no zooming at all');
});

test('a new room ends in sight, with the whole house around it when the app had come close', () => {
  const r = ready({ storage: fiveRooms() });
  r.session.addItem('lamp');
  const check = () => {
    const rect = r.session.selectionRect();
    assert.deepEqual(r.session.state.sel, { roomId: r.session.house.rooms.at(-1).id });
    assert.ok(rect.x0 >= 4 && rect.y0 >= 68 && rect.x1 <= WIDTH - 4 && rect.y1 <= HEIGHT - 4);
  };
  assert.deepEqual(r.during(() => r.session.addRoom('bedroom')), ['house']);
  check();
  assert.deepEqual(r.during(() => { r.session.setTool('paint'); r.session.setTool('rooms'); }), []);
  r.pinch(3);
  assert.deepEqual(r.during(() => r.session.addRoom('bedroom')), ['house'], 'out of sight');
  check();

  // Here the new room fits beside the small one without moving the camera.
  const small = ready({ storage: built([0, 0, 3, 3]), width: 2000, height: 2000 });
  assert.deepEqual(small.during(() => small.session.addRoom('bedroom')), [], 'in sight already');
  small.pinch(0.4);
  small.session.addItem('lamp');
  assert.deepEqual(small.during(() => small.session.addRoom('bedroom')), ['house'], 'in sight, but after a close-up');
});

test('taps, drags, walking, undo, redo, turning and deleting never move the camera', () => {
  for (const close of [false, true]) {
    const r = ready({ storage: fiveRooms() });
    r.session.addItem('lamp');
    const lamp = { roomId: lastItem(r).roomId, itemId: lastItem(r).id };
    if (!close) r.session.setTool('rooms');
    const { gestures } = r.session;
    const acts = {
      'tap a room': () => r.choose({ roomId: 'r3' }),
      'tap an item': () => r.choose(lamp),
      'tap it again': () => { r.choose(lamp); r.choose(lamp); },
      'tap the grass': () => r.choose({ roomId: null }),
      'hold a room': () => gestures.hold({ roomId: 'r2' }),
      'drag a thing': () => {
        r.session.gestures.tap({ target: lamp });
        gestures.dragStart({ target: lamp, x: 100, y: 200 });
        gestures.dragMove({ x: 300, y: 480 });
        gestures.dragEnd();
      },
      'drop a drag': () => {
        gestures.dragStart({ target: lamp, x: 100, y: 200 });
        gestures.dragMove({ x: 300, y: 480 });
        gestures.dragCancel();
      },
      turn: () => { r.choose(lamp); r.session.rotateSelected(); },
      walk: () => { r.session.enterWalk(); r.session.walk({ x: 0, y: 1 }, 0.1); r.session.look(50, 0); r.session.setTool('rooms'); r.session.exitWalk(); },
      'undo and redo': () => { while (r.session.state.canUndo) r.session.undo(); while (r.session.state.canRedo) r.session.redo(); },
      delete: () => { r.choose(lamp); r.choose(lamp); r.session.removeSelected(); },
    };
    for (const [name, act] of Object.entries(acts)) assert.deepEqual(r.during(act), [], `${name}, ${close ? 'close' : 'far'}`);
    assert.deepEqual(r.errors, []);
  }
});

test('dragging a room or its side does not move the camera', () => {
  const r = ready({ storage: fiveRooms() });
  r.choose({ roomId: 'r5' });
  const { gestures } = r.session;
  for (const target of [{ roomId: 'r5' }, { handle: 'e' }]) {
    assert.deepEqual(r.during(() => {
      gestures.dragStart({ target, x: 160, y: 300 });
      gestures.dragMove({ x: 230, y: 420 });
      gestures.dragEnd();
    }), []);
  }
});

test('a new screen shape frames the room the app came close to, otherwise the house', () => {
  const r = ready({ storage: fiveRooms() });
  assert.deepEqual(r.during(() => r.session.reframe()), ['house'], 'never close');
  r.choose({ roomId: 'r2' });
  r.session.setTool('stuff');
  assert.deepEqual(r.during(() => { r.session.reframe(); r.session.reframe(); }), ['r2', 'r2']);
  assert.deepEqual(r.during(() => r.session.setTool('rooms')), ['house'], 'it still counts as a close-up');
  assert.deepEqual(r.during(() => r.session.reframe()), ['house'], 'the whole house is shown');
  r.session.setTool('stuff');
  r.session.gestures.pan({ dx: 5, dy: 0 });
  assert.deepEqual(r.during(() => r.session.reframe()), ['house'], 'the player moved on');
  r.session.setTool('stuff');
  r.session.setTool('rooms');
  r.choose({ roomId: 'r2' });
  r.session.setTool('stuff');
  r.session.removeSelected();
  assert.deepEqual(r.during(() => r.session.reframe()), ['house'], 'the room is gone');
});

test('after coming close every item has its turn and bin buttons, on each screen', () => {
  for (const [width, height] of SCREENS) for (const [w, d] of [[3, 3], [8, 3], [3, 8], [6, 6], [8, 8], [12, 12]]) {
    const r = ready({ storage: built([0, 0, w, d], [w, 0, 12, 12], [w + 12, 0, 12, 12]), width, height });
    r.choose({ roomId: 'r1' });
    r.session.setTool('stuff');
    const area = { x0: 4, y0: 68, x1: width - 4, y1: height - 4 };
    for (let x = 0; x <= w - 0.5; x += 0.5) for (let z = 0; z <= d - 0.5; z += 0.5) {
      const spots = itemButtons(screenRect(r.view.toScreen, { x0: x, z0: z, x1: x + 0.5, z1: z + 0.5 }), area, { ...area, y0: 0 });
      assert.deepEqual(Object.keys(spots), ['turn', 'bin'], `${w}x${d} on ${width}x${height} at ${x},${z}`);
    }
  }
});
