// The same houses in several tabs: each tab is a session with its own store over one shared storage.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../../src/ui/session.js';
import { labelsFor } from '../../src/ui/names.js';
import { WORDS } from '../../src/ui/words.js';
import { createStore } from '../../src/model/store.js';
import { addRoom, createHouse, paintRoom, renameHouse } from '../../src/model/house.js';
import { PAINTS } from '../../src/model/catalog.js';
import { fromJSON, toJSON } from '../../src/model/save.js';
import { memory, random } from '../model/helpers.js';

const OLD = 'crea-live.house';
const keyOf = (id) => `${OLD}.${id}`;
const NEWER = '{"version":999,"name":"Later","rooms":[]}';

/** Storage for several tabs. `fails` is null, 'full', 'throws' (writes) or 'blocked' (everything). */
function shared(entries) {
  const storage = memory(entries);
  const { getItem, setItem, removeItem, key } = storage;
  const no = () => { throw new Error('no'); };
  return Object.defineProperties(storage, {
    fails: { value: null, writable: true },
    writes: { value: 0, writable: true },
    length: { get: () => (storage.fails === 'blocked' ? no() : storage.data.size) },
    getItem: { value: (k) => (storage.fails === 'blocked' ? no() : getItem(k)) },
    key: { value: (n) => (storage.fails === 'blocked' ? no() : key(n)) },
    removeItem: { value: (k) => (storage.fails && storage.fails !== 'full' ? no() : removeItem(k)) },
    setItem: {
      value: (k, v) => {
        if (storage.fails === 'full') throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        if (storage.fails) no();
        storage.writes++;
        setItem(k, v);
      },
    },
  });
}

function openTab(storage) {
  const t = { storage, told: [], said: [], errors: [], moves: [], letGo: 0, warned: [], drawn: null, selected: null };
  const view = {
    setHouse: (h) => { t.drawn = h; },
    setSelection: (s) => { t.selected = s; },
    frameHouse: () => t.moves.push('house'),
    frameRoom: (id) => t.moves.push(id),
    panBy() {}, zoomBy() {}, setMode() {}, setBusy() {}, setWalker() {}, setTime() {}, setPets() {}, preview() {},
    toScreen: (x, z) => ({ x: 100 + x * 8, y: 200 + z * 8 }),
    buildScale: () => 8,
    pick: (x, y) => ({ x: (x - 100) / 8, z: (y - 200) / 8 }),
  };
  t.session = createSession({
    view, store: createStore(storage), clearArea: () => ({ x0: 4, y0: 68, x1: 316, y1: 492 }),
    say: (text) => t.said.push(text), report: (e) => t.errors.push(e),
    tell(text) {
      t.told.push(text);
      if (text.includes('⚠️')) t.warned.push(t.session.state.saveOk === false);
    },
    letGo: () => { t.letGo++; t.before = t.session.house; },
  });
  t.session.start();
  t.ids = () => t.session.houses().houses.map(({ id }) => id);
  return t;
}

// Nothing happens twice at the same moment, as with people.
const START = Date.UTC(2026, 0, 1);
let clock = START;
Date.now = () => ++clock;

const entryOf = (storage, id) => {
  const [, , removed, save] = /^(\d+) (\d{4,}) ([^]*)$/.exec(storage.data.get(keyOf(id)) ?? '') ?? [];
  return save === undefined ? null : { removed: Number(removed), save };
};
const savedIn = (storage, id) => {
  const entry = entryOf(storage, id);
  return entry && !entry.removed ? fromJSON(entry.save) : null;
};
/** Puts another text in the place of a save. */
const spoil = (storage, id, save) => storage.data.set(keyOf(id), storage.data.get(keyOf(id)).replace(/^(\d+ \d+ )[^]*$/, (_, front) => front + save));
const listed = (storage) => createStore(storage).list().houses;
const homes = (storage) => listed(storage).map(({ house }) => house);
/** What a player sees of a house. */
const looks = ({ name, rooms, items }) => JSON.stringify([name, rooms.map((r) => Object.entries(r).sort()), items.map((i) => Object.entries(i).sort())]);
const alike = (a, b, words) => assert.equal(looks(a), looks(b), words);
const home = (id, name, ...types) => types.reduce((h, type) => addRoom(h, type).house, createHouse({ id, name }));
const without = (storage, act) => { storage.fails = 'throws'; act(); storage.fails = null; };

/** Tabs that all show the house "Mine", which has one room, with "Other" beside it. */
function tabs(count = 2) {
  const storage = shared();
  const store = createStore(storage);
  store.save(home('other', 'Other', 'kitchen', 'living', 'gameroom'));
  store.save(home('mine', 'Mine', 'bedroom'));
  return [storage, ...Array.from({ length: count }, () => openTab(storage))];
}

// --- which house ---

test('a tab looks for news of the house it has open, whatever other tabs do with other houses', () => {
  const [storage, a, b] = tabs();
  a.session.addRoom('bathroom');
  b.session.catchUp();
  const { house, state } = a.session;
  const quiet = (what) => {
    a.moves.length = 0;
    const { writes } = storage;
    a.session.catchUp();
    a.session.flush();
    assert.equal(a.session.house, house, what);
    assert.deepEqual([a.session.state, a.moves, a.told, storage.writes], [state, [], [], writes], what);
  };
  b.session.openHouse('other');
  assert.equal(createStore(storage).load().house.id, 'other');
  quiet('opened');
  b.session.addRoom('living');
  quiet('changed');
  b.session.renameHouse('other', 'New name');
  quiet('renamed');
  b.session.newHouse();
  b.session.addRoom('living');
  quiet('made');
  b.session.removeHouse('other');
  quiet('removed');
  a.session.addItem('bed');
  alike(savedIn(storage, 'mine'), a.session.house);
});

// --- a later version ---

test('a tab takes over a later version of its house, with its name, a new undo history and nothing selected', () => {
  const [storage, a, b] = tabs();
  a.session.addRoom('bathroom');
  b.session.catchUp();
  b.session.addRoom('living');
  b.session.renameHouse('mine', 'Castle');
  a.moves.length = 0;
  assert.ok(a.session.state.canUndo && a.session.state.sel);
  const before = a.session.house;
  a.session.catchUp();
  assert.deepEqual(a.session.house, b.session.house);
  assert.equal(a.session.house.name, 'Castle');
  assert.equal(a.drawn, a.session.house);
  const { sel, canUndo, canRedo, saveOk } = a.session.state;
  assert.deepEqual([sel, canUndo, canRedo, saveOk, a.selected, a.moves], [null, false, false, true, null, ['house']]);
  assert.deepEqual([a.letGo, a.before], [1, before], 'touches end while the old house is still there');
  const stored = storage.data.get(keyOf('mine'));
  a.session.undo();
  a.session.removeSelected();
  assert.equal(storage.data.get(keyOf('mine')), stored);
  a.session.addItem('bed');
  b.session.catchUp();
  assert.deepEqual(b.session.house, a.session.house, 'and back');
  assert.deepEqual([homes(storage).length, a.told, b.told, a.letGo], [2, [], [], 1]);
});

test('a drag that is going on is dropped when a later version comes in', () => {
  const [storage, a, b] = tabs();
  a.session.gestures.tap({ target: { roomId: 'r1' } });
  a.session.gestures.dragStart({ target: { handle: 'e' }, x: 160, y: 250 });
  a.session.gestures.dragMove({ x: 200, y: 250 });
  assert.equal(a.session.state.dragging, 'size');
  b.session.addRoom('living');
  a.session.catchUp();
  assert.equal(a.session.state.dragging, null);
  const stored = storage.data.get(keyOf('mine'));
  a.session.gestures.dragMove({ x: 240, y: 250 });
  a.session.gestures.dragEnd();
  assert.equal(storage.data.get(keyOf('mine')), stored);
  assert.deepEqual(a.session.house, b.session.house);
});

test('during a walk the house stays as it is, whatever has happened to it; what comes next waits for the end', () => {
  const ways = {
    changed: (b) => b.session.addRoom('living'),
    removed: (b) => b.session.removeHouse('mine'),
    newer: (b) => spoil(b.storage, 'mine', NEWER),
  };
  for (const [name, act] of Object.entries(ways)) {
    const [, a, b] = tabs();
    a.session.enterWalk();
    const { house } = a.session;
    act(b);
    a.session.catchUp();
    a.session.flush();
    assert.deepEqual([a.session.house, a.session.state.mode, a.told], [house, 'walk', []], name);
    a.session.exitWalk();
    if (name === 'changed') assert.deepEqual(a.session.house, b.session.house);
    else assert.deepEqual(a.told, [WORDS.save[name === 'newer' ? 'newer-save' : 'removed']]);
  }
});

// --- two versions ---

test('work that only one tab has becomes a house of its own when another tab has stored the same house', () => {
  const ways = {
    'the tab is shown again': (a) => a.session.catchUp(),
    'the tab is left': (a) => a.session.flush(),
    'the tab is left during a walk': (a) => { a.session.enterWalk(); a.session.flush(); },
    'the walk ends': (a) => { a.session.enterWalk(); a.session.catchUp(); a.session.exitWalk(); },
    'another house opens': (a) => a.session.openHouse('other'),
    'a new house is made': (a) => a.session.newHouse(),
    'the player taps the button': (a) => a.session.retrySave(),
  };
  for (const [name, act] of Object.entries(ways)) {
    const [storage, a, b] = tabs();
    without(storage, () => a.session.addRoom('bathroom'));
    b.session.addRoom('living');
    const mine = a.session.house;
    act(a);
    const all = homes(storage);
    assert.equal(all.length, 3, name);
    alike(savedIn(storage, 'mine'), b.session.house, name);
    alike(all[2], mine, name);
    assert.equal(all[2].name, 'Mine');
    assert.deepEqual(a.told, [WORDS.save.unavailable, WORDS.twoTabs.changed], name);
    assert.equal(a.session.state.saveOk, true);
    if (['other', 'house'].some((word) => name.endsWith(`${word} opens`) || name.includes('new'))) continue;
    assert.equal(a.session.house.id, all[2].id);
    if (a.session.state.mode === 'walk') a.session.exitWalk();
    a.session.undo();
    alike(savedIn(storage, all[2].id), a.session.house, 'it goes on there, with its undo history');
    assert.equal(a.session.house.rooms.length, 1);
    b.session.catchUp();
    assert.equal(b.session.house.id, 'mine');
    assert.equal(b.told.length, 0, 'the other tab has no part in it');
  }
});

test('an edit in a tab that has not heard of the other version writes over nothing', () => {
  const edits = {
    'adds a room': (s) => s.addRoom('bathroom'),
    undoes: (s) => s.undo(),
  };
  for (const [name, act] of Object.entries(edits)) {
    const [storage, a, b] = tabs();
    a.session.addRoom('bathroom');
    b.session.catchUp();
    b.session.addRoom('living');
    act(a.session);
    alike(savedIn(storage, 'mine'), b.session.house, name);
    assert.equal(homes(storage).length, 3, name);
    alike(homes(storage)[2], a.session.house, name);
    assert.deepEqual(a.told, [WORDS.twoTabs.changed]);
  }
});

test('a new name goes to the latest version of the house', () => {
  const [storage, a, b] = tabs();
  b.session.addRoom('living');
  assert.equal(a.session.renameHouse('mine', 'Castle'), true);
  assert.deepEqual(homes(storage).map(({ name, rooms }) => [name, rooms.length]), [['Other', 3], ['Castle', 2]]);
});

test('giving another house a new name neither hides what another tab did to the open one nor makes that the last one', () => {
  const [storage, a, b] = tabs();
  without(storage, () => a.session.addRoom('bathroom'));
  b.session.addRoom('living');
  assert.equal(a.session.renameHouse('other', 'Castle'), true);
  assert.equal(createStore(storage).load().house.id, 'mine');
  a.session.flush();
  assert.equal(homes(storage).length, 3);
});

test('the same work in two tabs makes no second house', () => {
  const [storage, a, b] = tabs();
  without(storage, () => a.session.addRoom('bathroom'));
  b.session.addRoom('bathroom');
  a.session.catchUp();
  assert.deepEqual([homes(storage).length, a.session.house.id, a.told.length], [2, 'mine', 1]);
  // And when the same version has its own place already.
  without(storage, () => a.session.addRoom('living'));
  without(storage, () => b.session.addRoom('living'));
  openTab(storage).session.addRoom('kitchen');
  a.session.flush();
  b.session.flush();
  assert.equal(homes(storage).length, 3);
  assert.equal(a.session.house.id, b.session.house.id);
});

test('a clash ends with the two versions apart, so it makes one house and clashes over and over make no more', () => {
  const [storage, a, b, c] = tabs(3);
  for (const t of [a, b, c]) without(storage, () => { for (let i = 0; i <= [a, b, c].indexOf(t); i++) t.session.addRoom('bathroom'); });
  for (let n = 0; n < 50; n++) {
    for (const t of [a, b, c]) {
      t.session.setPaint(PAINTS[n % PAINTS.length].id);
      t.session.setTool('paint');
      t.session.gestures.tap({ target: { roomId: 'r1' } });
      t.session.flush();
      t.session.catchUp();
    }
  }
  assert.equal(homes(storage).length, 4, 'one for each tab, and the other house');
  assert.equal(new Set([a, b, c].map((t) => t.session.house.id)).size, 3);
});

test('when the second version cannot be stored, nothing is written over, the tab keeps it and tells once', () => {
  const [storage, a, b] = tabs();
  b.session.addRoom('living');
  storage.setQuota(storage.used());
  a.session.addRoom('bathroom');
  const before = JSON.stringify([...storage.data]);
  for (const act of ['catchUp', 'flush', 'catchUp']) a.session[act]();
  assert.equal(JSON.stringify([...storage.data]), before);
  assert.equal(a.session.house.rooms.length, 2);
  assert.deepEqual([a.told, a.session.state.saveOk], [[WORDS.save.fullHelp], false]);
  assert.equal(a.session.openHouse('other'), false, 'it stays');
  assert.equal(a.session.removeHouse('other'), true, 'as the message says');
  assert.equal(a.session.state.saveOk, true);
  assert.deepEqual(homes(storage).map(({ name, rooms }) => [name, rooms.length]), [['Mine', 2], ['Mine', 2]]);
  assert.equal(a.told.at(-1), WORDS.twoTabs.changed);
});

// --- removed in another tab ---

test('a house that was removed in another tab stays on the screen, does not come back by itself, and the button brings it back', () => {
  for (const ending of ['button', 'list']) {
    const [storage, a, b] = tabs();
    a.session.addRoom('bathroom');
    b.session.catchUp();
    b.session.removeHouse('mine');
    a.session.flush(); // it has not looked yet
    assert.equal(entryOf(storage, 'mine').removed, 1);
    a.session.catchUp();
    a.session.catchUp();
    assert.deepEqual([a.told, a.warned, a.session.state.saveOk], [[WORDS.save.removed], [true], false]);
    assert.equal(a.session.house.rooms.length, 2);
    a.session.flush();
    assert.equal(entryOf(storage, 'mine').removed, 1);
    const open = a.session.houses().houses.find((h) => h.open);
    assert.equal(open.kept, false);
    assert.equal(a.session.houses().removed.name, 'Mine');
    assert.equal(ending === 'button' ? a.session.retrySave() : a.session.bringBack('mine'), true);
    assert.equal(a.said.at(-1), WORDS.isBack);
    assert.equal(a.session.state.saveOk, true);
    assert.equal(a.session.state.canUndo, true);
    assert.deepEqual(homes(storage).map(({ id }) => id), ['other', 'mine']);
    assert.equal(a.told.length, 1);
  }
});

test('the player can also go to another house, and a house brought back elsewhere is there again', () => {
  for (const [act, wanted] of [[(s) => s.openHouse('other'), 'other'], [(s) => s.newHouse(), undefined], [(s) => s.removeHouse('mine'), 'other']]) {
    const [storage, a, b] = tabs();
    b.session.removeHouse('mine');
    a.session.catchUp();
    assert.equal(act(a.session), true);
    if (wanted) assert.equal(a.session.house.id, wanted);
    assert.notEqual(a.session.house.id, 'mine');
    assert.equal(a.session.state.saveOk, true);
    a.session.flush();
    assert.deepEqual([homes(storage).length, entryOf(storage, 'mine').removed], [1, 1]);
  }
  const [, a, b] = tabs();
  b.session.removeHouse('mine');
  a.session.catchUp();
  b.session.bringBack('mine');
  a.session.catchUp();
  assert.deepEqual([a.session.state.saveOk, a.told.length], [true, 1]);
});

test('a house that was removed in another tab but is still open here is shown last, also with its number, and goes back to its place', () => {
  const storage = shared();
  const store = createStore(storage);
  const all = ['one', 'two', 'three'];
  for (const id of all) store.save(home(id, 'Twin', 'bedroom'));
  const shown = (t) => {
    const label = labelsFor(t.session.houses());
    return t.ids().map((id) => `${id}: ${label(id)}`);
  };
  for (const open of all) {
    const [a, b] = [openTab(storage), openTab(storage)];
    a.session.openHouse(open);
    assert.deepEqual(shown(a), ['one: Twin', 'two: Twin 2', 'three: Twin 3']);
    b.session.removeHouse(open);
    a.session.catchUp();
    const others = all.filter((id) => id !== open);
    assert.deepEqual(shown(a), [`${others[0]}: Twin`, `${others[1]}: Twin 2`, `${open}: Twin 3`]);
    a.session.retrySave();
    assert.deepEqual(shown(a), ['one: Twin', 'two: Twin 2', 'three: Twin 3'], 'brought back');
  }
});

test('changes made after a house was removed elsewhere are stored as a house of their own, beside the removed one', () => {
  const ways = {
    'unsaved, then shown': [(a, storage) => without(storage, () => a.session.addRoom('bathroom')), (a) => a.session.catchUp()],
    'unsaved, then left': [(a, storage) => without(storage, () => a.session.addRoom('bathroom')), (a) => a.session.flush()],
    'an edit before the tab has looked': [() => {}, (a) => a.session.addRoom('bathroom')],
    'an edit after the message': [() => {}, (a) => { a.session.catchUp(); a.session.addRoom('bathroom'); }],
  };
  for (const [name, [first, then]] of Object.entries(ways)) {
    const [storage, a, b] = tabs();
    first(a, storage);
    b.session.removeHouse('mine');
    then(a);
    assert.equal(entryOf(storage, 'mine').removed, 1, name);
    alike(homes(storage)[1], a.session.house, name);
    assert.equal(a.session.house.rooms.length, 2);
    assert.equal(a.told.at(-1), WORDS.twoTabs.removed);
    assert.equal(a.session.state.saveOk, true);
    assert.equal(b.session.bringBack('mine'), true);
    assert.equal(homes(storage).length, 3);
  }
});

test('a house that is gone for good in another tab does not come back by itself either, also when its space was needed', () => {
  const ways = {
    'another one removed': (b) => { b.session.newHouse(); b.session.addRoom('living'); b.session.removeHouse('other'); },
    'no space': (b, storage) => {
      storage.setQuota(storage.used());
      b.session.openHouse('other');
      b.session.renameHouse('other', 'A longer name');
    },
  };
  for (const [name, act] of Object.entries(ways)) for (const walking of [false, true]) {
    const [storage, a, b] = tabs();
    if (walking) a.session.enterWalk();
    b.session.removeHouse('mine');
    act(b, storage);
    assert.equal(entryOf(storage, 'mine').save, 'gone', name);
    const before = JSON.stringify([...storage.data]);
    a.session.flush();
    if (walking) a.session.exitWalk();
    else a.session.catchUp();
    a.session.flush();
    assert.equal(JSON.stringify([...storage.data]), before, name);
    assert.deepEqual(a.told, [WORDS.save.removed]);
    storage.setQuota(Infinity);
    assert.equal(a.session.retrySave(), true, 'the button still keeps it');
    assert.equal(a.said.at(-1), WORDS.saved);
    alike(homes(storage).at(-1), a.session.house);
    assert.equal(homes(storage).at(-1).name, 'Mine');
    assert.equal(entryOf(storage, 'mine').save, 'gone');
  }
});

test('when the button cannot keep a house that is gone for good, that is told', () => {
  const [storage, a, b] = tabs();
  b.session.removeHouse('mine');
  b.session.newHouse();
  b.session.addRoom('living');
  b.session.removeHouse('other');
  a.session.catchUp();
  storage.fails = 'full';
  assert.equal(a.session.retrySave(), false);
  assert.deepEqual([a.told.at(-1), a.session.state.saveOk], [WORDS.save.fullHelp, false]);
});

test('a later version that was removed elsewhere comes back as that version', () => {
  const [storage, a, b] = tabs();
  b.session.addRoom('living');
  b.session.removeHouse('mine');
  a.session.catchUp();
  assert.equal(a.session.house.rooms.length, 1);
  a.session.retrySave();
  assert.equal(a.session.house.rooms.length, 2);
  assert.equal(homes(storage).length, 2);
});

test('undoing to the very house that was removed elsewhere does not bring it back', () => {
  const [storage, a, b] = tabs();
  without(storage, () => a.session.addRoom('bathroom'));
  b.session.removeHouse('mine');
  a.session.undo();
  a.session.flush();
  assert.deepEqual([homes(storage).length, entryOf(storage, 'mine').removed], [1, 1]);
  assert.deepEqual(a.told, [WORDS.save.unavailable, WORDS.save.removed]);
});

test('only the house that was shown as removed is brought back', () => {
  const [storage, a, b] = tabs();
  b.session.newHouse();
  b.session.removeHouse('other');
  assert.equal(a.session.houses().removed.id, 'other');
  b.session.removeHouse('mine');
  assert.equal(a.session.bringBack('other'), false);
  assert.deepEqual([a.told, homes(storage).length], [[WORDS.restore.missing], 0]);
});

test('removing the open house takes the version on the screen, never one that was not seen', () => {
  // Another tab has stored a later one: it comes in first.
  const [storage, a, b] = tabs();
  b.session.addRoom('living');
  assert.equal(a.session.removeHouse('mine'), false);
  assert.deepEqual([homes(storage).length, a.session.house.rooms.length], [2, 2]);
  assert.equal(a.session.removeHouse('mine'), true);
  // This tab has changes of its own: those go, the other version stays.
  const [second, c, d] = tabs();
  without(second, () => c.session.addRoom('bathroom'));
  d.session.addRoom('living');
  d.session.addRoom('living');
  assert.equal(c.session.removeHouse('mine'), true);
  assert.equal(savedIn(second, 'mine').rooms.length, 3);
  assert.equal(createStore(second).removed().house.rooms.length, 2);
});

// --- gone or broken ---

test('a house that is gone or broken in the store stays on the screen and is stored again', () => {
  for (const text of [undefined, '{oops']) for (const way of ['catchUp', 'flush', 'walk and flush', 'edit']) {
    const [storage, a] = tabs(1);
    if (way.startsWith('walk')) a.session.enterWalk();
    const { house } = a.session;
    if (text) spoil(storage, 'mine', text);
    else storage.data.delete(keyOf('mine'));
    if (way === 'edit') a.session.addRoom('living');
    else a.session[way === 'catchUp' ? 'catchUp' : 'flush']();
    const { id } = a.session.house;
    alike(savedIn(storage, id), a.session.house, way);
    if (way !== 'edit') alike(a.session.house, house);
    if (text) assert.equal(entryOf(storage, 'mine').save, text, 'the broken one is kept');
    assert.equal(listed(storage).length, text ? 3 : 2);
    assert.deepEqual([a.told, a.session.state.saveOk], [[], true]);
    const { writes } = storage;
    a.session.flush();
    a.session.catchUp();
    if (way.startsWith('walk')) a.session.exitWalk();
    assert.equal(storage.writes, writes, 'once');
  }
});

test('a house whose copy is gone or broken is stored again before another one opens', () => {
  for (const text of [undefined, '{oops']) for (const act of [(s) => s.newHouse(), (s) => s.openHouse('other')]) {
    const [storage, a] = tabs(1);
    const { house } = a.session;
    if (text) spoil(storage, 'mine', text);
    else storage.data.delete(keyOf('mine'));
    assert.equal(act(a.session), true);
    assert.notEqual(a.session.house.name, 'Mine');
    assert.ok(homes(storage).some((one) => one && looks(one) === looks(house)));
  }
});

test('a tab that is left without knowing whether its house is still stored says so, also during a walk', () => {
  for (const text of [undefined, '{oops']) for (const walking of [false, true]) {
    const [storage, a] = tabs(1);
    const { house } = a.session;
    if (walking) a.session.enterWalk();
    if (text) spoil(storage, 'mine', text);
    else storage.data.delete(keyOf('mine'));
    storage.fails = 'blocked';
    a.session.flush();
    assert.deepEqual([a.told, a.session.state.saveOk], [[WORDS.save.unavailable], false]);
    storage.fails = null;
    a.session.flush();
    assert.ok(homes(storage).some((one) => one && looks(one) === looks(house)), 'stored as soon as it can be');
    assert.equal(a.session.state.saveOk, true);
  }
});

const clear = (storage) => { for (const key of [...storage.data.keys()]) if (key.startsWith('crea-live.')) storage.data.delete(key); };

test('nothing is lost when the copy disappears during a walk, another tab stores something, and the tab is left', () => {
  const others = {
    'the same house, further on': (b) => b.session.addRoom('living'),
    'the same house, an earlier version': (b) => b.session.undo(),
    'the same house, broken after that': (b) => { b.session.addRoom('living'); spoil(b.storage, 'mine', '{oops'); },
    'the same house, removed after that': (b) => { b.session.addRoom('living'); b.session.removeHouse('mine'); },
    'a house of a newer app': (b) => { b.session.addRoom('living'); spoil(b.storage, 'mine', NEWER); },
    'a different house': (b) => { b.session.newHouse(); b.session.addRoom('living'); },
    'the same house from the first app': (b) => b.storage.data.set(OLD, toJSON(addRoom(home('mine', 'Mine', 'bedroom'), 'living').house)),
  };
  for (const [name, act] of Object.entries(others)) for (const gone of ['all', 'one']) for (const walking of [true, false]) {
    const [storage, a, b] = tabs();
    b.session.addRoom('kitchen');
    a.session.catchUp();
    a.session.addRoom('bathroom'); // tab b does not know about this
    if (walking) a.session.enterWalk();
    const mine = a.session.house;
    if (gone === 'all') clear(storage);
    else storage.data.delete(keyOf('mine'));
    act(b);
    a.session.flush();
    assert.ok(listed(storage).some(({ house }) => house && looks(house) === looks(mine)), `${name}, ${gone}`);
    if (walking) a.session.exitWalk();
    else a.session.catchUp();
    alike(a.session.house, mine, name);
    assert.equal(a.session.state.saveOk, true);
  }
});

test('a lost copy that cannot be stored again is told as that, and stored when it can be', () => {
  for (const [fails, words] of [['full', 'full'], ['throws', 'unavailable']]) {
    const [storage, a] = tabs(1);
    storage.data.delete(keyOf('mine'));
    storage.data.delete(keyOf('other'));
    storage.fails = fails;
    a.session.catchUp();
    a.session.flush();
    assert.deepEqual([a.told, a.session.state.saveOk], [[WORDS.lost[words]], false]);
    storage.fails = null;
    assert.equal(a.session.retrySave(), true);
    assert.equal(homes(storage).length, 1);
  }
});

test('a lost copy is also told as that when another house is to open or this one is to go, and no space is left', () => {
  for (const act of [(s) => s.newHouse(), (s) => s.openHouse('other'), (s) => s.removeHouse('mine')]) for (const text of [undefined, '{oops']) {
    const [storage, a] = tabs(1);
    if (text) spoil(storage, 'mine', text);
    else storage.data.delete(keyOf('mine'));
    storage.fails = 'full';
    assert.equal(act(a.session), false);
    a.session.flush();
    assert.deepEqual([a.told, a.session.house.id], [[WORDS.lost.fullHelp], 'mine']);
    assert.match(WORDS.lost.fullHelp, /gone/);
  }
});

test('an untouched new house is never stored, also not when the storage is cleared', () => {
  const [storage, a] = tabs(1);
  a.session.newHouse();
  clear(storage);
  a.session.catchUp();
  a.session.flush();
  assert.equal(storage.data.size, 0);
});

// --- a newer app ---

test('a save from a newer app is never written over; it is told once, and again when the player taps the button', () => {
  for (const walking of [false, true]) {
    const [storage, a] = tabs(1);
    spoil(storage, 'mine', NEWER);
    const text = storage.data.get(keyOf('mine'));
    a.session.flush();
    if (walking) a.session.enterWalk();
    a.session.catchUp();
    if (walking) a.session.exitWalk();
    a.session.catchUp();
    a.session.flush();
    assert.deepEqual([a.told, a.session.state.saveOk], [[WORDS.save['newer-save']], false]);
    assert.equal(a.session.retrySave(), false);
    assert.deepEqual(a.told, Array(2).fill(WORDS.save['newer-save']));
    assert.equal(a.session.houses().houses.find((h) => h.open).kept, false, 'no bin');
    assert.equal(a.session.removeHouse('mine'), false);
    assert.equal(a.told.at(-1), WORDS.notRemoved['newer-save']);
    assert.equal(listed(storage).length, 2);
    a.session.addRoom('living');
    assert.equal(a.told.at(-1), WORDS.twoTabs['newer-save']);
    assert.equal(a.session.state.saveOk, true, 'what is built next has its own place');
    alike(savedIn(storage, a.session.house.id), a.session.house);
    assert.equal(storage.data.get(keyOf('mine')), text);
  }
});

test('changes that were not saved get their own place beside a save from a newer app', () => {
  for (const act of ['flush', 'catchUp']) {
    const [storage, a] = tabs(1);
    without(storage, () => a.session.addRoom('living'));
    spoil(storage, 'mine', NEWER);
    a.session[act]();
    assert.equal(entryOf(storage, 'mine').save, NEWER);
    alike(homes(storage).at(-1), a.session.house);
    assert.equal(a.told.at(-1), WORDS.twoTabs['newer-save']);
  }
});

test('when the save from a newer app makes way for one that can be read, the tab goes on with that', () => {
  const [storage, a] = tabs(1);
  const good = entryOf(storage, 'mine').save;
  spoil(storage, 'mine', NEWER);
  a.session.catchUp();
  spoil(storage, 'mine', good);
  a.session.catchUp();
  assert.equal(a.session.state.saveOk, true);
  spoil(storage, 'mine', NEWER);
  a.session.catchUp();
  spoil(storage, 'mine', toJSON(home('mine', 'Mine', 'bedroom', 'living')));
  a.session.catchUp();
  assert.deepEqual([a.session.state.saveOk, a.session.house.rooms.length], [true, 2]);
});

// --- messages ---

test('a save that fails after a message about another tab is told too', () => {
  const [storage, a, b] = tabs();
  b.session.removeHouse('mine');
  a.session.catchUp();
  storage.fails = 'full';
  a.session.addItem('bed');
  a.session.addItem('bed');
  assert.deepEqual(a.told, [WORDS.save.removed, WORDS.save.fullHelp]);
  assert.equal(a.session.state.saveOk, false);
});

test('only messages that come with the warning button name it', () => {
  const naming = [];
  const visit = (words, path) => {
    if (typeof words === 'string' && words.includes('⚠️')) naming.push(path.join('.'));
    else if (typeof words === 'object') for (const [key, value] of Object.entries(words)) visit(value, [...path, key]);
  };
  visit(WORDS, []);
  assert.deepEqual(naming, ['save.removed']);
});

test('when the storage cannot be read the house stays on the screen, and a store that throws is reported', () => {
  const [storage, a] = tabs(1);
  const { house } = a.session;
  storage.fails = 'blocked';
  a.session.catchUp();
  assert.deepEqual([a.session.house, a.told, a.session.state.saveOk], [house, [], true], 'there may be nothing wrong');
  a.session.flush();
  assert.deepEqual([a.session.house, a.told, a.errors], [house, [WORDS.save.unavailable], []], 'told when the tab is left');
  assert.equal(a.session.newHouse(), false, 'the house could be nowhere else');
  storage.fails = null;
  a.session.flush();
  assert.equal(a.session.state.saveOk, true);
  const odd = { ...createStore(storage), news: () => { throw new Error('no'); } };
  const errors = [];
  const view = { setHouse() {}, setSelection() {}, setMode() {}, frameHouse() {}, toScreen: () => ({ x: 0, y: 0 }) };
  const session = createSession({ view, store: odd, clearArea: () => ({ x0: 0, y0: 0, x1: 9, y1: 9 }), report: (e) => errors.push(e) });
  without(storage, () => session.renameHouse('mine', 'Castle'));
  session.flush();
  assert.equal(savedIn(storage, 'mine').name, 'Castle', 'changes are saved all the same');
  assert.ok(errors.length > 0);
});

// --- a start without storage ---

/** Tabs as in `tabs`, and one more that was opened while the storage could not be read. */
function lateTab() {
  const [storage, other] = tabs(1);
  const before = [...storage.data];
  storage.fails = 'blocked';
  const a = openTab(storage);
  assert.deepEqual([a.told, a.session.house.rooms.length, a.session.state.saveOk], [[WORDS.load.unavailable], 0, false]);
  a.session.catchUp();
  assert.equal(a.told.length, 1, 'told once');
  a.told.length = 0;
  return [storage, a, before, other];
}

test('after a start without storage the house from last time comes back as soon as it can be read', () => {
  for (const [name, act] of Object.entries({ 'shown again': (s) => s.catchUp(), 'the warning button': (s) => s.retrySave() })) {
    const [storage, a, before] = lateTab();
    storage.fails = null;
    act(a.session);
    const mine = fromJSON(toJSON(home('mine', 'Mine', 'bedroom')));
    assert.deepEqual(a.session.house, mine, name);
    assert.equal(a.drawn, a.session.house);
    assert.deepEqual([a.session.state.saveOk, a.session.state.canUndo, a.moves.at(-1), a.letGo], [true, false, 'house', 1]);
    assert.deepEqual([a.told, a.said.at(-1)], [[], WORDS.isBack]);
    assert.deepEqual([...storage.data], before, 'nothing is written');
    a.session.catchUp();
    a.session.flush();
    assert.deepEqual([[...storage.data], a.letGo], [before, 1], 'once');
    a.session.addRoom('living');
    assert.deepEqual(openTab(storage).session.house, a.session.house, 'after a reload');
    assert.deepEqual(homes(storage).map((h) => h.name), ['Other', 'Mine']);
  }
});

test('tapping the warning button before anything is built neither saves nor counts as building', () => {
  const [storage, a, before] = lateTab();
  assert.equal(a.session.retrySave(), false);
  assert.deepEqual(a.told, [WORDS.load.unavailable], 'the tap is answered');
  storage.fails = null;
  a.session.catchUp();
  assert.equal(a.session.house.id, 'mine');
  assert.deepEqual([...storage.data], before);
});

test('what was built after a start without storage stays on the screen and becomes a house of its own', () => {
  const ways = {
    'shown again': (s) => s.catchUp(),
    'left, also without being shown again': (s) => s.flush(),
    'the next change': (s) => s.addRoom('kitchen'),
    'the warning button': (s) => s.retrySave(),
    'the end of a walk': (s) => { s.enterWalk(); s.catchUp(); assert.equal(s.state.saveOk, false, 'not during the walk'); s.exitWalk(); },
  };
  for (const [name, act] of Object.entries(ways)) {
    const [storage, a] = lateTab();
    a.session.addRoom('bathroom');
    assert.deepEqual(a.told, [], 'it was told at the start');
    const { house } = a.session;
    storage.fails = null;
    act(a.session);
    assert.deepEqual(a.session.house.rooms[0], house.rooms[0], name);
    assert.equal(a.session.house.id, house.id);
    assert.equal(a.session.state.canUndo, true);
    assert.deepEqual([a.told, a.session.state.saveOk], [[WORDS.othersHere], true], name);
    assert.deepEqual(homes(storage).map((h) => h.name), ['Other', 'Mine', house.name]);
    const again = openTab(storage);
    assert.deepEqual([again.session.house, again.told], [a.session.house, []], 'after a reload');
    again.session.openHouse('mine');
    assert.equal(again.session.house.rooms.length, 1);
  }
});

test('once it is stored, what was built after a start without storage counts as any other house', () => {
  const [storage, a] = lateTab();
  storage.fails = null;
  a.session.addRoom('bathroom');
  const { house } = a.session;
  a.session.catchUp();
  assert.deepEqual([a.session.house, a.session.state.canUndo, a.letGo], [house, true, 0], 'it is not loaded again');
});

test('what was built after a start without storage is not thrown away for another house while nothing can be stored', () => {
  for (const act of [(s) => s.newHouse(), (s) => s.openHouse('mine'), (s) => s.openCopy(toJSON(home('file', 'File', 'bedroom')))]) {
    const [storage, a] = lateTab();
    a.session.addRoom('bathroom');
    const { house } = a.session;
    assert.equal(act(a.session), false, act.toString());
    assert.equal(a.session.house, house);
    assert.deepEqual(a.told, [WORDS.stay.unavailable]);
    storage.fails = null;
    a.session.catchUp();
    assert.deepEqual(homes(storage)[2], house);
  }
});

test('the first change itself is kept when the storage works again just before it', () => {
  for (const change of [(s) => s.addRoom('bathroom'), (s) => s.renameHouse(s.house.id, 'Castle')]) {
    const [storage, a, before] = lateTab();
    storage.fails = null;
    const { id } = a.session.house;
    change(a.session);
    assert.equal(a.session.house.id, id);
    assert.deepEqual(a.told, [WORDS.othersHere]);
    const all = homes(storage);
    assert.deepEqual(all[2], a.session.house);
    assert.equal(all.length, 3);
    for (const [key, text] of before) if (key !== 'crea-live.open') assert.equal(storage.data.get(key), text);
  }
});

test('a drag goes on undisturbed when the storage works again', () => {
  const [storage, a] = lateTab();
  a.session.addRoom('bathroom');
  a.session.gestures.dragStart({ target: { handle: 'e' }, x: 160, y: 250 });
  a.session.gestures.dragMove({ x: 170, y: 250 });
  storage.fails = null;
  a.session.catchUp();
  assert.deepEqual([a.session.state.dragging, a.letGo], ['size', 0]);
  const { w } = a.session.house.rooms[0];
  a.session.gestures.dragMove({ x: 184, y: 250 });
  a.session.gestures.dragEnd();
  assert.equal(a.session.house.rooms[0].w, w + 3);
  assert.deepEqual(homes(storage)[2], a.session.house);
});

test('after a start without storage a house opened or made by the player is not replaced later', () => {
  const [storage, a] = lateTab();
  storage.fails = null;
  a.session.openHouse('other');
  a.session.catchUp();
  assert.deepEqual([a.letGo, a.said], [0, []]);
  a.session.addRoom('bathroom');
  a.session.catchUp();
  assert.deepEqual([a.session.house.id, a.session.state.canUndo], ['other', true]);
  const [second, b] = lateTab();
  second.fails = null;
  b.session.openCopy(toJSON(home('file', 'File', 'bedroom')));
  b.session.catchUp();
  assert.deepEqual([b.session.house.id, b.letGo], ['file', 0]);
});

test('when there turns out to be nothing, or nothing that can be read, the empty house stays and that is told', () => {
  for (const [spoilt, words] of [[null, []], ['{oops', [WORDS.load.damaged]], [NEWER, [WORDS.load['newer-save']]]]) {
    const [storage, a] = lateTab();
    storage.fails = null;
    if (spoilt) for (const id of ['mine', 'other']) spoil(storage, id, spoilt);
    else clear(storage);
    a.session.catchUp();
    assert.deepEqual([a.session.house.rooms.length, a.session.state.saveOk, a.told], [0, true, words]);
    assert.equal(a.session.house.name, spoilt ? 'House 2' : 'My house');
    a.session.catchUp();
    assert.equal(a.told.length, words.length, 'once');
    a.told.length = 0;
    a.session.addRoom('bedroom');
    assert.deepEqual(a.told, [], 'there is no other house to mention');
  }
  const [storage, a] = lateTab();
  a.session.addRoom('bedroom');
  clear(storage);
  storage.fails = null;
  a.session.catchUp();
  assert.deepEqual([homes(storage), a.told], [[a.session.house], []], 'nor after building first');
});

test('when the storage can be read but has no space, what was built stays marked and the houses stay', () => {
  const [storage, a, before] = lateTab();
  a.session.addRoom('bathroom');
  const { house } = a.session;
  storage.fails = 'full';
  a.session.catchUp();
  a.session.catchUp();
  assert.deepEqual([a.session.house, a.session.state.saveOk, a.told], [house, false, []], 'it was told at the start');
  a.session.retrySave();
  assert.deepEqual(a.told, [WORDS.save.fullHelp]);
  assert.deepEqual([...storage.data], before);
  storage.fails = null;
  a.session.catchUp();
  assert.deepEqual([a.session.state.saveOk, homes(storage)[2]], [true, house]);
});

// --- the first app ---

const released = readFileSync(new URL('../model/fixtures/save-v1.json', import.meta.url), 'utf8');

test('what a tab of the first app stores comes into the tab that has that house, or beside it when both changed', () => {
  const first = fromJSON(released);
  for (const changed of [false, true]) {
    const backup = { 'crea-live.backup': '{a', 'crea-live.backup.other-tab': toJSON(first) };
    const storage = shared({ [OLD]: released, ...backup });
    const a = openTab(storage);
    assert.equal(a.session.house.id, first.id);
    if (changed) a.session.addRoom('bathroom');
    const mine = a.session.house;
    const later = toJSON(renameHouse(first, 'Later'));
    storage.data.set(OLD, later);
    a.session.catchUp();
    assert.deepEqual(a.session.house, changed ? mine : fromJSON(later));
    assert.equal(homes(storage).length, changed ? 2 : 1);
    assert.deepEqual([storage.data.get(OLD), a.told], [later, []]);
    for (const [key, text] of Object.entries(backup)) assert.equal(storage.data.get(key), text);
  }
});

// --- long random play ---

const SEEDS = Number(process.env.PLAY_SEEDS ?? 120);
const FIRST_SEED = Number(process.env.PLAY_FROM ?? 1);
const STEPS = 80;
const THEIRS = { 'other-app.data': 'x', 'crea-live.backup': '{a', 'crea-live.backup.other-tab': 'b' };
// Messages that tell that something on the screen will be lost.
const LOSS = [...Object.values(WORDS.save), ...Object.values(WORDS.lost), ...Object.values(WORDS.load), ...Object.values(WORDS.stay), ...Object.values(WORDS.keep)].filter((text) => /will be gone/.test(text));

const readable = (save) => {
  try {
    return fromJSON(save);
  } catch {
    return null;
  }
};

/** All entries in the storage as they are, without the store. */
const entriesIn = (storage) => [...storage.data.keys()].filter((key) => key.startsWith(keyOf(''))).map((key) => {
  const id = key.slice(keyOf('').length);
  const entry = entryOf(storage, id);
  const house = readable(entry.save);
  return { id, ...entry, house, look: house && looks(house) };
});

/** The entry that can be brought back. */
const removedIn = (entries) => entries.filter((e) => e.removed && e.save !== 'gone').sort((a, b) => a.removed - b.removed).at(-1);

/** One game. `owed` has every version that was stored or shown, and that nobody has changed, removed or given up. */
function play(seed, counts) {
  const rng = random(seed);
  clock = START;
  Math.random = random(seed + 0.5 * 2 ** 32).next; // ids, so that a game always goes the same way
  const storage = shared(seed % 3 ? THEIRS : { ...THEIRS, [OLD]: released });
  const size = seed % 2 ? 2 : 3;
  let open = Array.from({ length: size }, () => openTab(storage));
  const everyTab = new Set(open);
  const hidden = new Set();
  const owed = new Map(); // look -> where it comes from
  const unreadable = new Set();
  let firstApp = seed % 3 ? null : fromJSON(released);
  let oldText = storage.data.get(OLD);
  if (firstApp) owed.set(looks(firstApp), 'first app');
  const screen = (t) => looks(t.session.house);
  const wentOn = new Set(); // versions that became later ones
  const lastLook = new Map(); // id -> the last version that could be read
  const lastSave = new Map(); // id -> its last text
  const firstLooks = new Set(firstApp ? [looks(firstApp)] : []); // the versions its house has had
  const files = []; // copies saved along the way
  const bases = new Map(); // tab -> the last version it had in common with the store
  const look = () => {
    const entries = entriesIn(storage);
    for (const t of everyTab) {
      const { id } = t.session.house;
      const was = bases.get(t);
      const now = entries.find((e) => e.id === id)?.look;
      if (was) {
        const stored = entries.find((e) => e.id === was.id)?.look;
        const old = lastLook.get(was.id);
        if (stored !== old && was.looks.has(old) && [was.shown, screen(t)].includes(stored)) {
          owed.delete(old); // this tab has gone on from it
          wentOn.add(old);
        }
      }
      bases.set(t, { id, shown: screen(t), looks: was?.id === id ? was.looks : new Set() });
      if (now === screen(t)) bases.get(t).looks.add(now);
    }
    const old = lastLook.get(firstApp?.id);
    const stored = entries.find((e) => e.id === firstApp?.id)?.look;
    if (stored !== old && firstLooks.has(old) && stored === looks(firstApp)) owed.delete(old); // the first app has gone on from it
    for (const e of entries) {
      if (e.look) lastLook.set(e.id, e.look);
      if (e.save !== 'gone') lastSave.set(e.id, e.save);
    }
    return entries;
  };
  const wait = (t) => t.session.state.mode === 'walk' || hidden.has(t);

  for (let n = 0; n < STEPS; n++) {
    const t = rng.pick(open);
    const s = t.session;
    let kind = rng.pick(['edit', 'edit', 'edit', 'edit', 'undo', 'redo', 'walk', 'walk', 'open', 'create', 'rename', 'rename other', 'remove', 'bring back', 'retry', 'hide', 'hide', 'show', 'show', 'leave', 'fill', 'fail', 'mend', 'mend', 'damage', 'lose', 'clear', 'newer', 'first app', 'open copy']);
    if (hidden.has(t) && !['leave', 'fill', 'fail', 'mend', 'damage', 'lose', 'clear', 'newer', 'first app'].includes(kind)) kind = 'show';
    if (storage.fails && rng.next() < 0.3) kind = 'mend';
    look();
    if (kind === 'rename') s.catchUp(); // the name is for the latest version
    if (kind === 'edit') s.exitWalk();
    const before = look();
    const shown = screen(t);
    const openId = s.house.id;
    const shownIds = new Set(open.map((other) => other.session.house.id));
    const all = before.filter((e) => !e.removed);
    // A newer app leaves broken houses alone.
    const choice = all.filter((e) => (kind === 'rename other' ? e.id !== openId : kind !== 'newer' || e.house));
    const one = choice.length ? rng.pick(choice) : null;
    const screens = new Set(open.map(screen));
    const label = `seed ${seed}, step ${n}, ${kind}`;
    const texts = t.told.length;
    let opened = false;

    if (kind === 'edit') {
      if (s.house.rooms.length > 4) { s.gestures.tap({ target: { roomId: s.house.rooms[0].id } }); s.removeSelected(); }
      else if (s.house.rooms.length && rng.next() < 0.5) s.addItem('lamp');
      else s.addRoom(rng.pick(['bedroom', 'kitchen', 'bathroom']));
    } else if (kind === 'undo' || kind === 'redo') s[kind]();
    else if (kind === 'walk') { if (s.state.mode === 'walk') s.exitWalk(); else s.enterWalk(); }
    else if (kind === 'open' && one) s.openHouse(one.id);
    else if (kind === 'create') s.newHouse();
    else if (kind === 'open copy') opened = s.openCopy(rng.pick(files.length ? files : [toJSON(s.house)]));
    else if (kind === 'rename') s.renameHouse(openId, `N${seed}-${n}`);
    else if (kind === 'rename other' && one) s.renameHouse(one.id, `O${seed}-${n}`);
    else if (kind === 'remove') { const target = rng.next() < 0.5 ? openId : one?.id; if (target && (target !== openId || all.some((e) => e.id === openId))) s.removeHouse(target); }
    else if (kind === 'bring back') { const r = s.houses().removed; if (r) s.bringBack(r.id); }
    else if (kind === 'retry') { if (s.state.mode === 'build' && !s.state.saveOk) s.retrySave(); }
    else if (kind === 'hide') { s.flush(); hidden.add(t); }
    else if (kind === 'show') { hidden.delete(t); s.catchUp(); }
    else if (kind === 'leave') { s.flush(); open = open.filter((other) => other !== t); hidden.delete(t); }
    else if (kind === 'fill') { storage.fails = null; storage.setQuota(storage.used() + rng.int(0, 300)); }
    else if (kind === 'fail') storage.fails = rng.pick(['full', 'throws', 'blocked']);
    else if (kind === 'mend') { storage.fails = null; storage.setQuota(Infinity); }
    else if (kind === 'damage' && one) spoil(storage, one.id, `{oops ${seed} ${n}`);
    else if (kind === 'lose' && one) storage.data.delete(keyOf(one.id));
    else if (kind === 'clear' && rng.next() < 0.3) { clear(storage); for (const [key, text] of Object.entries(THEIRS)) storage.data.set(key, text); }
    else if (kind === 'newer' && one) spoil(storage, one.id, `{"version":999,"name":"L ${seed} ${n}"}`);
    else if (kind === 'first app') {
      firstApp = firstApp && rng.next() < 0.7 ? addRoom(firstApp, 'kitchen').house : home(`old-${seed}-${n}`, `First ${n}`, 'bedroom');
      if (firstApp.rooms.length > 5) firstApp = home(`old-${seed}-${n}`, `First ${n}`, 'bedroom');
      if (firstApp.rooms.length === 1) firstLooks.clear();
      firstLooks.add(looks(firstApp));
      storage.data.set(OLD, toJSON(firstApp));
    }
    counts[kind] = (counts[kind] ?? 0) + 1;

    // What may be given up now.
    const after = look();
    const stored = (look) => after.some((e) => e.look === look && (!e.removed || e === removedIn(after)));
    const now = screen(t);
    if (opened) {
      const { id } = s.house;
      assert.ok(!before.some((e) => e.id === id), `${label}: the copy has a place of its own`);
      assert.ok(after.some((e) => e.id === id && e.look === now), `${label}: the copy is stored`);
      owed.set(now, label);
    }
    if (n % 7 === 0) files.push(toJSON(s.house));
    const made = { edit: 1, undo: 1, redo: 1, rename: 1 }[kind];
    if (made && now !== shown) {
      // Changed by the player: the version before it has gone on. It could be one that just came in, then both stay.
      owed.delete(shown);
      wentOn.add(shown);
      // Back at a version that another tab has gone on from: there is nothing new in it.
      if (stored(now) || !wentOn.has(now)) owed.set(now, label);
    }
    if (kind === 'rename other' && one?.look && !after.some((e) => e.id === one.id && e.look === one.look)) {
      owed.delete(one.look);
      wentOn.add(one.look);
      const next = after.find((e) => e.id === one.id);
      if (next?.look) {
        // The first app could have had a later version of it: that one has the new name then.
        const inside = (text) => JSON.stringify(JSON.parse(text).slice(1));
        for (const old of [...owed.keys()]) if (inside(old) === inside(next.look) && !screens.has(old)) owed.delete(old);
        owed.set(next.look, label);
      }
    }
    if (kind === 'remove') {
      // With a broken house the version on a screen is removed as well.
      for (const e of before) if (!e.house && !e.removed && after.find(({ id }) => id === e.id)?.removed) owed.delete(lastLook.get(e.id));
    }
    if (kind === 'damage' && one) unreadable.add(`{oops ${seed} ${n}`);
    if (kind === 'newer' && one) unreadable.add(`{"version":999,"name":"L ${seed} ${n}"}`);
    if (['damage', 'lose', 'clear', 'newer'].includes(kind)) {
      // The disturbance takes what no tab shows; a newer app has gone on with the version it found.
      // A tab that shows the same by chance has nothing to store: an untouched new house, or one that a newer
      // app has gone on from.
      const kept = (e) => open.some((other) => screen(other) === e.look
        && (other.session.house.id === e.id || (!other.session.state.saveOk && !bases.get(other).looks.has(e.look))));
      const left = new Set(open.map(screen));
      for (const e of before) {
        if (e.look && !stored(e.look) && (kind === 'newer' || !kept(e))) owed.delete(e.look);
        if (!e.house && !after.some((other) => other.save === e.save)) unreadable.delete(e.save);
      }
      for (const look of owed.keys()) if (kind === 'clear' && !left.has(look)) owed.delete(look);
    }
    if (kind === 'first app') {
      const last = oldText && readable(oldText);
      if (last && (last.id === firstApp.id || !stored(looks(last)))) owed.delete(looks(last)); // it has only one house
      owed.set(looks(firstApp), label);
      oldText = storage.data.get(OLD);
    }
    if (kind === 'clear' && !storage.data.has(OLD)) oldText = undefined;
    if (kind === 'leave' && !s.state.saveOk && t.told.some((text) => LOSS.includes(text)) && !stored(shown)) {
      if (owed.delete(shown)) counts['told it would be lost'] = (counts['told it would be lost'] ?? 0) + 1;
    }

    // The browser tells the other tabs, sometimes late.
    if (rng.next() < 0.7) for (const other of open) if (other !== t && !hidden.has(other)) other.session.catchUp();

    // Every version is somewhere.
    const last = look();
    for (const e of last) {
      if (!e.removed || e === removedIn(last)) continue;
      owed.delete(lastLook.get(e.id)); // the player removed it, and then another one or something that needed its space
      unreadable.delete(lastSave.get(e.id));
    }
    const places = new Set(open.map(screen));
    for (const e of last) if (e.look && (!e.removed || e === removedIn(last))) places.add(e.look);
    if (storage.data.has(OLD)) for (const { house } of createStore(memory(Object.fromEntries(storage.data))).list().houses) if (house) places.add(looks(house));
    for (const [look, from] of owed) assert.ok(places.has(look), `${label}: lost a version from ${from}: ${look.slice(0, 60)}`);
    for (const save of unreadable) assert.ok(last.some((e) => e.save === save), `${label}: lost ${save}`);
    // A removed house only comes back when the player asks for it.
    if (!['bring back', 'retry', 'clear', 'lose'].includes(kind)) {
      for (const e of before) if (e.removed) assert.ok(last.find((other) => other.id === e.id)?.removed !== 0, `${label}: ${e.id} came back`);
    }
    // Houses of the same look only come from what players do, not from keeping versions.
    if (['show', 'hide', 'leave'].includes(kind)) {
      for (const e of last) if (e.look && !e.removed && !before.some(({ id }) => id === e.id) && !shownIds.has(e.id)) assert.equal(last.filter((other) => other.look === e.look && !other.removed).length, 1, `${label}: a second copy`);
    }
    for (const [key, text] of Object.entries(THEIRS)) assert.equal(storage.data.get(key), text, label);
    assert.equal(storage.data.get(OLD), oldText, label);
    for (const key of storage.data.keys()) assert.ok(key in THEIRS || key === OLD || /^crea-live\.(open|taken|house\..+)$/.test(key), key);
    // A tab that has looked shows what is stored, or the warning button.
    if (!storage.fails && !hidden.has(t) && open.includes(t)) {
      t.session.catchUp();
      const entry = entriesIn(storage).find((e) => e.id === t.session.house.id);
      const inList = listed(memory(Object.fromEntries(storage.data))).find((h) => h.id === t.session.house.id)?.house;
      if (!wait(t) && t.session.state.saveOk && (entry || t.session.state.canUndo)) assert.equal(inList && looks(inList), screen(t), `${label}: shows something else`);
      if (t.blank === t.session.house && !entry) assert.ok(!listed(storage).some(({ house }) => house), `${label}: does not show the houses there are`);
      if (entry?.removed && !wait(t)) assert.equal(t.session.state.saveOk, false, label);
    }
    for (const other of [...open, t]) {
      assert.deepEqual(other.errors, [], label);
      assert.ok(other.warned.every(Boolean), `${label}: a message names a button that is not there`);
    }
    if (t.told.length > texts) counts.messages = (counts.messages ?? 0) + 1;
    if (open.length < size) {
      if (rng.next() < 0.3) storage.fails = 'blocked';
      const fresh = openTab(storage);
      if (storage.fails === 'blocked') {
        counts['opened without storage'] = (counts['opened without storage'] ?? 0) + 1;
        fresh.blank = fresh.session.house;
      }
      open.push(fresh);
      everyTab.add(fresh);
    }
  }
}

test('in long random play with two and three tabs no version of a house is lost without the player knowing', () => {
  const counts = {};
  const { random: chance } = Math;
  try {
    for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed++) play(seed, counts);
  } finally {
    Math.random = chance;
  }
  if (process.env.PLAY_SEEDS) console.log(JSON.stringify(counts));
  for (const [kind, n] of Object.entries(counts)) assert.ok(n > 2, `${kind}: ${n}`);
});
