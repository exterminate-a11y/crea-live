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
    get length() { return data.size; },
    key: (n) => [...data.keys()][n] ?? null,
    removeItem: (k) => { data.delete(k); },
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

test('a house that cannot be read is told and stays as it is, and what is built next is saved beside it', () => {
  for (const [problem, text] of [['damaged', '{oops'], ['newer-save', '{"version":999,"rooms":[]}']]) {
    const storage = memory({ 'crea-live.house.house-a': `1 0000 ${text}`, 'crea-live.open': 'house-a' });
    const before = JSON.stringify([...storage.data]);
    const r = rig({ storage });
    assert.deepEqual(r.told, [WORDS.load[problem]]);
    assert.equal(r.session.state.saveOk, true, 'nothing waits to be saved');
    r.session.flush();
    assert.equal(JSON.stringify([...storage.data]), before);
    r.session.addRoom('bedroom');
    assert.equal(r.session.state.saveOk, true);
    assert.equal(storage.data.get('crea-live.house.house-a'), `1 0000 ${text}`);
    const again = rig({ storage });
    assert.deepEqual(again.told, []);
    assert.equal(again.session.house.rooms.length, 1);
    assert.equal(again.session.house.name, 'House 2');
  }
});

test('storage that throws is told, not swallowed', () => {
  const boom = () => { throw new Error('no'); };
  const r = rig({ storage: { ...memory(), getItem: boom, setItem: boom, key: boom, length: 1 } });
  assert.deepEqual(r.told, [WORDS.load.unavailable]);
  assert.equal(r.session.state.saveOk, false);
  const odd = rig({ store: { load: boom, save: boom, list: boom, removed: boom } });
  odd.session.addRoom('bedroom');
  assert.ok(odd.told.length >= 1);
  assert.ok(odd.errors.length >= 1);
  assert.equal(odd.session.state.saveOk, false);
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
    r.view.zoomBy(0.5, 160, 280); // not by the player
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

test('after the player moved the camera the furniture tool zooms only to something out of sight', () => {
  const moves = {
    pan: (r) => r.session.gestures.pan({ dx: 5, dy: 0, target: {}, first: true }),
    pinch: (r) => r.pinch(0.9),
    'two-finger slide': (r) => r.pinch(1, 5, 5),
  };
  const small = (r) => {
    const { x0, x1 } = r.session.selectionRect();
    return (x1 - x0) / 312 < 0.5;
  };
  for (const [name, move] of Object.entries(moves)) for (const what of ['room', 'item']) {
    const start = () => {
      const r = ready({ storage: fiveRooms() });
      r.choose({ roomId: 'r2' });
      r.session.addItem('lamp');
      const itemId = lastItem(r).id;
      r.session.setTool('rooms');
      r.choose({ roomId: 'r2' });
      if (what === 'item') r.choose({ roomId: 'r2', itemId });
      assert.ok(small(r));
      return r;
    };
    const control = start();
    assert.deepEqual(control.during(() => control.session.setTool('stuff')), ['r2'], 'the app moved the camera last');
    const r = start();
    move(r);
    assert.deepEqual(r.during(() => r.session.setTool('stuff')), [], `${what} after a ${name}`);
    r.choose({ roomId: 'r2' });
    assert.deepEqual(r.during(() => r.session.setTool('stuff')), [], 'also another thing');
    assert.deepEqual(r.during(() => r.session.addItem('lamp')), ['r2'], 'a new item still comes close');
    r.session.setTool('rooms');
    r.choose({ roomId: 'r3' });
    assert.deepEqual(r.during(() => r.session.setTool('stuff')), ['r3'], 'the app moved the camera since');
    const away = start();
    move(away);
    for (let i = 0; i < 8; i++) away.pinch(1.5);
    away.pinch(1, -700, 0);
    away.pinch(1, -700, 0);
    assert.deepEqual(away.during(() => away.session.setTool('stuff')), ['r2'], `${what} out of sight after a ${name}`);
  }
});

test('once adding an item moved the camera, a pan before that no longer counts', () => {
  const r = ready({ storage: built([0, 0, 12, 12], [12, 0, 3, 3]) });
  r.session.gestures.pan({ dx: 5, dy: 0, target: {}, first: true });
  r.choose({ roomId: 'r1' });
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), []);
  r.view.zoomBy(0.5, 160, 280);
  assert.deepEqual(r.during(() => r.session.addItem('lamp')), ['r1']);
  r.choose({ roomId: 'r2' });
  assert.deepEqual(r.during(() => r.session.setTool('stuff')), ['r2'], 'the small room beside it');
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

// --- things that cover each other ---

/** A living room with things at the same spot; each one is [kind, x, z]. */
function piled(...things) {
  const rooms = [{ id: 'r1', type: 'living', x: 0, z: 0, w: 7, d: 6, wall: 'mint', floor: 'wood', wallPattern: 'plain', floorPattern: 'plain' }];
  const items = things.map(([kind, x, z], i) => ({ id: `i${i + 2}`, kind, roomId: 'r1', x, z, rot: 0 }));
  return memory({ 'crea-live.house': toJSON({ ...createHouse(), nextId: items.length + 2, rooms, items }) });
}

test('with the furniture tool, tapping the chosen thing again goes through everything at that spot', () => {
  const r = rig({ storage: piled(['roundrug', 3, 3], ['table', 3, 3], ['lamp', 6, 1]) });
  r.session.setTool('stuff');
  const chosen = () => r.session.house.items.find((i) => i.id === r.session.state.sel?.itemId)?.kind;
  const seen = [];
  for (let i = 0; i < 5; i++) {
    r.tap(r.item(1));
    seen.push(chosen());
  }
  assert.deepEqual(seen, ['table', 'roundrug', 'table', 'roundrug', 'table']);
  for (let i = 0; i < 3; i++) {
    r.tap(r.item(2));
    assert.equal(chosen(), 'lamp', 'a single thing stays chosen');
  }
  r.tap(r.item(1));
  assert.equal(chosen(), 'table', 'coming from elsewhere starts at the top');
  r.tap(r.item(1));
  const from = r.item(0);
  r.drag(from, plus(from, cells(r, -1.5, 0)));
  assert.deepEqual(r.session.house.items.map((i) => i.x), [1.5, 3, 6], 'the rug moves without the table');
});

test('the next thing comes from the stack the view gives; without one the thing stays chosen', () => {
  const r = rig({ storage: piled(['roundrug', 3, 3], ['table', 3, 3], ['lamp', 6, 1]) });
  r.session.setTool('stuff');
  const tap = (itemId, stack) => {
    const { pick } = r.view;
    r.view.pick = () => ({ itemId, roomId: 'r1', x: 3, z: 3, ...(stack && { stack }) });
    r.tap([100, 200]);
    r.view.pick = pick;
    return r.session.state.sel.itemId;
  };
  assert.equal(tap('i3', ['i4', 'i3', 'i2']), 'i3');
  assert.equal(tap('i3', ['i4', 'i3', 'i2']), 'i2');
  assert.equal(tap('i2', ['i4', 'i3', 'i2']), 'i4', 'it wraps around');
  assert.equal(tap('i4'), 'i4');
  assert.equal(tap('i4'), 'i4', 'no stack');
  assert.equal(tap('i4', ['i2', 'i3']), 'i4', 'a stack without it');
  r.session.setTool('rooms');
  r.tap(r.item(1));
  assert.deepEqual(r.session.state.sel, { roomId: 'r1' });
  r.tap(r.item(1));
  assert.deepEqual(r.session.state.sel, { itemId: 'i3' }, 'the room tool gives the thing on top');
});
