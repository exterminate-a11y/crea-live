// Switching between houses, without the page: what is saved, what is told and what starts again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../../src/ui/session.js';
import { planOf } from '../../src/ui/plan.js';
import { WORDS } from '../../src/ui/words.js';
import { createStore } from '../../src/model/store.js';
import { addItem, addRoom, createHouse } from '../../src/model/house.js';
import { PAINTS } from '../../src/model/catalog.js';

const PROBLEMS = ['damaged', 'newer-save', 'full', 'unavailable', 'missing'];

function memory() {
  const data = new Map();
  return {
    data, space: Infinity,
    get length() { return data.size; },
    key: (n) => [...data.keys()][n] ?? null,
    getItem: (k) => data.get(k) ?? null,
    removeItem: (k) => { data.delete(k); },
    setItem(k, v) {
      const used = [...data].reduce((sum, [key, text]) => sum + (key === k ? 0 : key.length + text.length), 0);
      if (used + k.length + v.length > this.space) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      data.set(k, v);
    },
    /** No space is left beyond what is in use. */
    fill() { this.space = [...data].reduce((sum, [key, text]) => sum + key.length + text.length, 0); },
  };
}

const home = (id, name, ...rooms) => rooms.reduce((h, type) => addRoom(h, type).house, createHouse({ id, name }));

/**
 * The real store with three houses, A, B and C, and C open. `fail` makes a store function give a problem
 * without doing anything, or throw when the problem is 'throw'. Setting aside fails along with saving.
 */
function rig({ storage = memory(), houses = [home('a', 'A', 'bedroom'), home('b', 'B', 'kitchen', 'living'), home('c', 'C', 'gameroom')] } = {}) {
  const real = createStore(storage);
  for (const h of houses) assert.ok(real.save(h).ok);
  const fail = {};
  const calls = [];
  const store = Object.fromEntries(Object.entries(real).map(([name, fn]) => [name, (...args) => {
    calls.push(name);
    const problem = fail[name === 'setAside' ? 'save' : name];
    if (problem === 'throw') throw new Error('no');
    if (!problem) return fn(...args);
    return name === 'list' ? { houses: [], problem } : { ok: false, house: null, problem };
  }]));
  const start = () => {
    const r = { storage, store, real, fail, calls, said: [], told: [], errors: [], moves: [], drawn: null, selected: null, mode: null };
    const view = {
      setHouse: (h) => { r.drawn = h; },
      setSelection: (s) => { r.selected = s; },
      setMode: (m) => { r.mode = m; },
      frameHouse: () => r.moves.push('house'),
      frameRoom: (id) => r.moves.push(id),
      panBy: () => r.moves.push('pan'),
      zoomBy: () => r.moves.push('zoom'),
      toScreen: (x, z) => ({ x: 100 + x * 8, y: 200 + z * 8 }),
      buildScale: () => 8,
      pick: (x, y) => ({ x: (x - 100) / 8, z: (y - 200) / 8 }),
      preview: (p) => { r.preview = p; }, setBusy() {}, setWalker() {}, setTime() {}, setPets() {},
    };
    r.session = createSession({
      view, store, clearArea: () => ({ x0: 4, y0: 68, x1: 316, y1: 492 }),
      say: (t) => r.said.push(t), tell: (t) => r.told.push(t), report: (e) => r.errors.push(e),
    });
    r.session.start();
    r.names = () => r.session.houses().houses.map((h) => h.name);
    r.stored = () => real.list().houses.map((h) => h.name);
    r.restart = start;
    return r;
  };
  return start();
}

test('the list has every house in the order they were made, with the open one marked and as it is now', () => {
  const r = rig();
  r.session.openHouse('b');
  r.fail.save = 'full';
  r.session.addRoom('bathroom');
  const { houses, problem, removed, full } = r.session.houses();
  assert.deepEqual(houses.map(({ name, open, kept }) => [name, open, kept]), [['A', false, true], ['B', true, true], ['C', false, true]]);
  assert.equal(houses[1].house, r.session.house, 'with the room that is not stored');
  assert.deepEqual([problem, removed, full], [null, null, true]);
  r.fail.list = 'unavailable';
  const failed = r.session.houses();
  assert.deepEqual(failed.houses.map(({ name, kept }) => [name, kept]), [['B', false]], 'the open house is always there');
  assert.equal(failed.problem, 'unavailable');
});

test('another house opens with one step, and the one before it is saved first', () => {
  const r = rig();
  r.fail.save = 'unavailable';
  r.session.addRoom('bedroom');
  assert.equal(r.real.open('c').house.rooms.length, 1);
  delete r.fail.save;
  r.calls.length = 0;
  assert.equal(r.session.openHouse('a'), true);
  assert.deepEqual(r.calls.filter((c) => !['list', 'news'].includes(c)), ['save', 'open']);
  assert.equal(r.session.house.id, 'a');
  assert.equal(r.drawn, r.session.house);
  assert.equal(r.session.state.saveOk, true);
  assert.equal(r.real.list().houses[2].house.rooms.length, 2, 'the new room was saved');
  assert.equal(r.restart().session.house.id, 'a', 'and it is the one to start with');
});

test('undo, selection, tool, zoom and a drag do not carry over to another house', () => {
  const ways = { open: (s) => s.openHouse('a'), new: (s) => s.newHouse(), remove: (s) => s.removeHouse('c') };
  for (const [name, go] of Object.entries(ways)) {
    const r = rig();
    const { session: s } = r;
    s.addRoom('bedroom');
    s.addItem('lamp');
    s.undo();
    s.gestures.tap({ target: { roomId: 'r1' } });
    s.setTool('stuff');
    assert.equal(r.moves.at(-1), 'r1', 'zoomed to a room');
    s.setTool('rooms');
    s.gestures.tap({ target: { roomId: 'r1' } });
    s.setTool('stuff');
    s.gestures.pan({ dx: 9, dy: 9 });
    s.gestures.dragStart({ target: { handle: 'e' }, x: 160, y: 250 });
    s.gestures.dragMove({ x: 200, y: 250 });
    assert.equal(s.state.dragging, 'size');
    assert.ok(s.state.canUndo && s.state.canRedo);
    const { paintId } = s.state;
    go(s);
    const { canUndo, canRedo, sel, tool, dragging, mode } = s.state;
    assert.deepEqual({ canUndo, canRedo, sel, tool, dragging, mode }, {
      canUndo: false, canRedo: false, sel: null, tool: 'rooms', dragging: null, mode: 'build',
    }, name);
    assert.equal(r.selected, null);
    assert.equal(r.preview, null);
    assert.equal(r.drawn, s.house);
    assert.equal(r.moves.at(-1), 'house');
    assert.equal(s.state.paintId, paintId);
    const { house } = s;
    s.undo();
    s.gestures.dragMove({ x: 300, y: 250 });
    s.gestures.dragEnd();
    assert.equal(s.house, house);
    r.moves.length = 0;
    s.reframe();
    assert.deepEqual(r.moves, ['house'], 'no room of the old house is framed');
    if (!s.house.rooms.length) continue;
    s.gestures.tap({ target: { roomId: 'r1' } });
    r.moves.length = 0;
    s.setTool('stuff');
    assert.deepEqual(r.moves, ['r1'], 'the pan in the old house does not count');
  }
});

test('houses cannot be changed while walking', () => {
  const r = rig();
  r.session.enterWalk();
  const stored = JSON.stringify([...r.storage.data]);
  for (const act of [(s) => s.openHouse('a'), (s) => s.newHouse(), (s) => s.removeHouse('a'), (s) => s.renameHouse('a', 'X')]) {
    assert.equal(act(r.session), false, act.toString());
  }
  assert.equal(r.session.house.id, 'c');
  assert.equal(r.session.state.mode, 'walk');
  assert.equal(JSON.stringify([...r.storage.data]), stored);
});

for (const problem of [...PROBLEMS, 'throw']) {
  const given = problem === 'throw' ? 'unavailable' : problem;

  test(`when the open house cannot be saved (${problem}) nothing replaces or removes it, and that is told`, () => {
    const acts = [
      [(s) => s.openHouse('a'), WORDS.stay], [(s) => s.newHouse(), WORDS.stay], [(s) => s.removeHouse('c'), WORDS.keep],
    ];
    for (const [act, words] of acts) {
      const r = rig();
      r.fail.save = problem;
      r.session.addRoom('bedroom');
      const { house } = r.session;
      assert.equal(r.told.length, 1);
      r.calls.length = 0;
      assert.equal(act(r.session), false);
      assert.equal(r.session.house, house);
      assert.equal(r.session.state.canUndo, true);
      assert.ok(!r.calls.includes('open') && !r.calls.includes('remove'));
      assert.equal(r.told.length, 2, 'once, and not also as a failed save');
      assert.equal(r.told[1], given === 'full' ? words.fullHelp : words[given] ?? words.unavailable);
      assert.equal(r.session.state.saveOk, false, 'the warning stays');
      assert.deepEqual(r.stored(), ['A', 'B', 'C']);
      delete r.fail.save;
      assert.equal(act(r.session), true, 'the same works once saving does');
      assert.equal(r.session.state.saveOk, true);
    }
  });

  test(`when a house cannot be opened, removed, renamed or brought back (${problem}) everything stays and it is told`, () => {
    const acts = [
      ['open', (s) => s.openHouse('a'), WORDS.open],
      ['remove', (s) => s.removeHouse('a'), WORDS.notRemoved],
      ['remove', (s) => s.removeHouse('c'), WORDS.notRemoved],
      ['rename', (s) => s.renameHouse('a', 'X'), WORDS.rename],
      ['restore', (s) => s.bringBack('b'), WORDS.restore],
    ];
    for (const [op, act, words] of acts) {
      const r = rig();
      r.session.addRoom('bedroom');
      r.session.removeHouse('b');
      const { house } = r.session;
      const stored = JSON.stringify([...r.storage.data]);
      r.fail[op] = problem;
      assert.equal(act(r.session), false, act.toString());
      assert.deepEqual(r.told, [words[given] ?? words.unavailable]);
      assert.equal(r.session.house, house);
      assert.equal(r.session.state.canUndo, true);
      assert.equal(JSON.stringify([...r.storage.data]), stored);
      assert.equal(r.session.state.saveOk, true, 'the open house is stored');
      assert.equal(r.errors.length, problem === 'throw' ? 1 : 0);
    }
  });

  test(`a failed save (${problem}) of the open house is told once and marked until it works`, () => {
    const r = rig();
    r.fail.save = problem;
    r.session.addRoom('bedroom');
    r.session.addRoom('bedroom');
    assert.deepEqual(r.told, [given === 'full' ? WORDS.save.fullHelp : WORDS.save[given]]);
    assert.equal(r.session.state.saveOk, false);
    r.session.flush();
    assert.equal(r.session.state.saveOk, false);
    r.session.renameHouse('c', 'New');
    assert.equal(r.told.length, 2, 'a new name is answered again');
    delete r.fail.save;
    r.session.retrySave();
    assert.equal(r.session.state.saveOk, true);
    assert.deepEqual([r.told.length, r.said.at(-1)], [2, WORDS.saved]);
    assert.deepEqual(r.stored(), ['A', 'B', 'New']);
  });

  test(`a start without the last house (${problem}) is told, and marked when saving does not work`, () => {
    const r = rig();
    r.fail.load = problem;
    const again = r.restart();
    assert.deepEqual(again.told, [WORDS.load[given]]);
    assert.equal(again.session.state.empty, true);
    assert.equal(again.session.house.name, 'House 4');
    assert.equal(again.session.state.saveOk, !['full', 'unavailable'].includes(given));
    again.session.addRoom('bedroom');
    assert.equal(again.session.state.saveOk, true);
    assert.deepEqual(r.stored(), ['A', 'B', 'C', 'House 4'], 'the others are untouched');
  });
}

test('when storage works again after a bad start, opening a stored house clears the warning', () => {
  const r = rig();
  r.fail.load = 'unavailable';
  const again = r.restart();
  assert.equal(again.session.state.saveOk, false);
  assert.equal(again.session.openHouse('a'), true);
  assert.equal(again.session.state.saveOk, true);
});

test('every problem has words for everything that can go wrong', () => {
  for (const list of ['load', 'save', 'open', 'rename', 'notRemoved', 'restore', 'card', 'list']) {
    for (const problem of PROBLEMS) assert.ok(WORDS[list][problem]?.length > 10, `${list} ${problem}`);
  }
});

test('help with a full storage is only given when there is another house to remove', () => {
  for (const [houses, words] of [[[home('c', 'C', 'bedroom')], 'full'], [undefined, 'fullHelp']]) {
    const r = rig({ houses });
    r.fail.save = 'full';
    r.session.addRoom('bedroom');
    r.session.newHouse();
    r.session.removeHouse('c');
    assert.deepEqual(r.told, [WORDS.save[words], WORDS.stay[words], WORDS.keep[words]]);
  }
});

test('with a really full storage, removing a house saves the open one at once', () => {
  const r = rig();
  r.storage.fill();
  r.session.addRoom('bedroom');
  assert.deepEqual(r.told, [WORDS.save.fullHelp]);
  assert.equal(r.session.houses().full, true);
  assert.equal(r.session.openHouse('a'), false);
  assert.equal(r.session.removeHouse('b'), true);
  assert.equal(r.session.state.saveOk, true);
  assert.equal(r.said.at(-1), WORDS.saved);
  assert.equal(r.session.houses().full, false);
  assert.equal(r.session.openHouse('a'), true);
  assert.equal(r.real.open('c').house.rooms.length, 2);
});

test('a new house is empty, has a free name and is not stored before it is changed', () => {
  const r = rig({ houses: [home('a', 'My house', 'bedroom'), home('b', 'House 3', 'bedroom')] });
  for (let i = 0; i < 4; i++) assert.equal(r.session.newHouse(), true);
  assert.equal(r.session.house.name, 'House 4');
  assert.equal(r.session.state.empty, true);
  assert.deepEqual(r.names(), ['My house', 'House 3', 'House 4']);
  assert.equal(r.session.houses().houses[2].kept, false);
  r.session.flush();
  assert.deepEqual(r.stored(), ['My house', 'House 3']);
  r.session.openHouse('a');
  assert.deepEqual(r.names(), ['My house', 'House 3'], 'it is gone without a change');
  r.session.newHouse();
  r.session.addRoom('bedroom');
  r.session.undo();
  r.session.newHouse();
  assert.deepEqual(r.stored(), ['My house', 'House 3', 'House 4'], 'a changed one stays, also when it is empty again');
  assert.equal(r.session.house.name, 'House 5');
});

test('the very first house is "My house"', () => {
  const r = rig({ houses: [] });
  assert.equal(r.session.house.name, 'My house');
  r.session.newHouse();
  assert.equal(r.session.house.name, 'My house');
  r.session.addRoom('bedroom');
  r.session.newHouse();
  assert.equal(r.session.house.name, 'House 2');
});

test('a new name is saved, and stays through undo and redo', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  assert.equal(r.session.renameHouse('c', '  Castle  '), true);
  assert.equal(r.drawn.name, 'Castle');
  assert.deepEqual(r.stored(), ['A', 'B', 'Castle']);
  const { house } = r.session;
  assert.equal(r.session.house, house, 'one object as long as nothing changes');
  r.session.undo();
  assert.deepEqual([r.session.house.name, r.session.house.rooms.length], ['Castle', 1]);
  assert.deepEqual(r.stored(), ['A', 'B', 'Castle']);
  r.session.redo();
  r.session.addRoom('kitchen');
  assert.deepEqual([r.session.house.name, r.session.house.rooms.length], ['Castle', 3]);
  r.session.undo();
  r.session.undo();
  assert.equal(r.session.state.canUndo, false, 'the name was no step');
});

test('another house can get a new name while this one stays open, also after a restart', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  assert.equal(r.session.renameHouse('a', 'Castle'), true);
  assert.equal(r.session.house.id, 'c');
  assert.equal(r.session.state.canUndo, true);
  assert.deepEqual(r.stored(), ['Castle', 'B', 'C']);
  assert.equal(r.restart().session.house.id, 'c');
});

test('names are trimmed and cut to 24 characters; an empty one is asked for again and the same one changes nothing', () => {
  const r = rig();
  const before = JSON.stringify([...r.storage.data]);
  for (const id of ['c', 'a']) for (const text of ['', '   ']) assert.equal(r.session.renameHouse(id, text), false);
  assert.deepEqual(r.said, Array(4).fill(WORDS.noName));
  assert.equal(r.session.renameHouse('c', ' C '), true);
  assert.equal(JSON.stringify([...r.storage.data]), before);
  const family = '👨‍👩‍👧‍👦';
  for (const [typed, want] of [['x'.repeat(40), 'x'.repeat(24)], [family.repeat(30), family.repeat(24)], [`${'y'.repeat(23)} zz`, 'y'.repeat(23)]]) {
    assert.equal(r.session.renameHouse('c', typed), true);
    assert.equal(r.session.house.name, want);
  }
  assert.deepEqual(r.errors, []);
});

test('a new house gets into the list when it gets a name', () => {
  const r = rig();
  r.session.newHouse();
  const { id, name } = r.session.house;
  assert.equal(r.session.renameHouse(id, name), true);
  assert.deepEqual(r.stored(), ['A', 'B', 'C'], 'the same name is no change');
  assert.equal(r.session.renameHouse(id, 'Castle'), true);
  assert.deepEqual(r.stored(), ['A', 'B', 'C', 'Castle']);
});

test('removing another house leaves the open one alone, and it can be brought back', () => {
  const r = rig();
  r.session.addRoom('bedroom');
  const { house } = r.session;
  assert.equal(r.session.removeHouse('b'), true);
  assert.equal(r.session.house, house);
  assert.equal(r.session.state.canUndo, true);
  assert.deepEqual(r.names(), ['A', 'C']);
  assert.equal(r.session.houses().removed.name, 'B');
  assert.equal(r.session.bringBack('b'), true);
  assert.equal(r.said.at(-1), WORDS.isBack);
  assert.deepEqual(r.names(), ['A', 'B', 'C']);
  assert.equal(r.session.houses().removed, null);
  assert.equal(r.session.house, house);
});

test('removing the open house opens the next one that can be opened, or else a new one', () => {
  const r = rig();
  r.session.openHouse('b');
  r.fail.save = 'full';
  r.session.addRoom('bathroom');
  delete r.fail.save;
  assert.equal(r.session.removeHouse('b'), true);
  assert.equal(r.session.house.id, 'c', 'the one after it');
  r.session.flush();
  assert.deepEqual(r.stored(), ['A', 'C'], 'it does not come back by itself');
  r.session.bringBack('b');
  assert.equal(r.real.list().houses[1].house.rooms.length, 3, 'it comes back with the last changes');
  r.session.removeHouse('b');
  r.storage.data.set('crea-live.house.a', '1 0000 {oops');
  assert.equal(r.session.removeHouse('c'), true);
  assert.equal(r.session.state.empty, true, 'the broken one is passed over');
  assert.deepEqual(r.told, [WORDS.save.fullHelp], 'and not mentioned');
  assert.equal(r.names().length, 2);
  const last = rig({ houses: [home('a', 'A', 'bedroom')] });
  last.session.removeHouse('a');
  assert.deepEqual([last.session.house.name, last.session.state.empty, last.stored().length], ['My house', true, 0]);
  last.session.bringBack('a');
  last.session.openHouse('a');
  assert.equal(last.session.house.rooms.length, 1);
});

test('a house that cannot be read is listed with the reason, cannot be opened, and stays stored', () => {
  for (const [problem, text] of [['damaged', '{oops'], ['newer-save', '{"version":999,"name":"Later"}']]) {
    const r = rig();
    const [front] = /^\d+ 0000 /.exec(r.storage.data.get('crea-live.house.b'));
    r.storage.data.set('crea-live.house.b', front + text);
    const entry = r.session.houses().houses[1];
    assert.deepEqual([entry.house, entry.problem], [null, problem]);
    assert.equal(r.session.openHouse('b'), false);
    assert.equal(r.session.renameHouse('b', 'X'), false);
    assert.deepEqual(r.told, [WORDS.open[problem], WORDS.rename[problem]]);
    assert.equal(r.session.house.id, 'c');
    r.session.addRoom('bedroom');
    r.session.openHouse('a');
    assert.equal(r.storage.data.get('crea-live.house.b'), front + text);
  }
});

test('a house removed elsewhere is told as missing', () => {
  const r = rig();
  r.real.remove('a');
  assert.equal(r.session.openHouse('a'), false);
  assert.equal(r.session.renameHouse('a', 'X'), false);
  assert.equal(r.session.removeHouse('a'), false);
  assert.deepEqual(r.told, [WORDS.open.missing, WORDS.rename.missing, WORDS.notRemoved.missing]);
});

test('a floor plan shows each room in its floor color, in proportion, whole and in the middle', () => {
  const ratio = 1.5;
  for (const house of [
    home('a', 'A', 'bedroom'), home('b', 'B', 'kitchen', 'living', 'gameroom', 'bathroom', 'bedroom'),
    addItem(home('c', 'C', 'gameroom', 'bedroom'), 'bed', 'r1').house,
  ]) {
    const plan = planOf(house, ratio);
    assert.equal(plan.length, house.rooms.length);
    const cells = plan.map((p, i) => (p.width * ratio) / house.rooms[i].w);
    plan.forEach((p, i) => {
      const room = house.rooms[i];
      assert.equal(p.color, PAINTS.find((c) => c.id === room.floor).color);
      assert.ok(Math.abs(cells[i] - cells[0]) < 1e-9 && Math.abs(p.height / room.d - cells[0]) < 1e-9, 'one scale');
      assert.ok(Math.abs((p.left - plan[0].left) * ratio - (room.x - house.rooms[0].x) * cells[0]) < 1e-9);
      assert.ok(Math.abs(p.top - plan[0].top - (room.z - house.rooms[0].z) * cells[0]) < 1e-9);
    });
    for (const [from, size] of [['left', 'width'], ['top', 'height']]) {
      const least = Math.min(...plan.map((p) => p[from]));
      const most = Math.max(...plan.map((p) => p[from] + p[size]));
      assert.ok(least >= 5 && Math.abs(least + most - 100) < 1e-9);
    }
  }
  assert.deepEqual(planOf(createHouse(), ratio), []);
});
