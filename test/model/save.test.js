import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromJSON, toJSON } from '../../src/model/save.js';
import { createHistory } from '../../src/model/history.js';
import { createStore } from '../../src/model/store.js';
import { createHouse, paintRoom } from '../../src/model/house.js';
import { itemKind, PAINTS } from '../../src/model/catalog.js';
import { assertLegal, plan, random, randomHouse } from './helpers.js';

const code = (expected) => (err) => err.name === 'ModelError' && err.code === expected;
const bad = (data) => assert.throws(() => fromJSON(JSON.stringify(data)), code('bad-save'), JSON.stringify(data));

test('houses survive saving and loading, including an empty one', () => {
  assert.deepEqual(fromJSON(toJSON(createHouse())).rooms, []);
  for (let seed = 1; seed <= 40; seed++) {
    const house = randomHouse(random(seed), seed % 9, seed % 9 ? seed : 0);
    assert.deepEqual(fromJSON(toJSON(house)), house);
  }
});

test('damaging any one field of a save is noticed', () => {
  const good = plan([[0, 0, 4, 4], [4, 0, 4, 4]], [['bed', 1, 1, 1.5], ['lamp', 2, 3.5, 3.5]]);
  fromJSON(JSON.stringify(good));
  const junk = [null, '', 'x', -1, 0.3, 1e9, true, [], {}, undefined];
  // Values from the junk list that are fine for a field.
  const fine = { id: ['x'], name: ['x'], nextId: [1e9], rooms: [], items: [] };
  let tried = 0;
  const spoil = (target, root, allowed) => {
    for (const key of Object.keys(target)) {
      const old = target[key];
      for (const value of junk) {
        if (allowed[key]?.includes(value)) continue;
        if (key === 'rooms' && Array.isArray(value)) continue; // covered below: items without rooms
        if (key === 'items' && Array.isArray(value)) continue; // an empty list is a house without items
        if (key === 'version' && value === 1e9) continue; // a newer version, which has its own error
        target[key] = value;
        // Moving a room away from the house is allowed, so x and z accept whole numbers.
        if (!((key === 'x' || key === 'z') && value === -1 && target.type)) {
          bad(root);
          tried++;
        }
      }
      target[key] = old;
    }
  };
  spoil(good, good, fine);
  for (const entry of [...good.rooms, ...good.items]) spoil(entry, good, {});
  assert.ok(tried > 300);
});

test('saves that break the house rules are damaged', () => {
  bad({ ...plan([[0, 0, 4, 4]]), rooms: [], items: plan([], [['lamp', 1, 1, 1]]).items });
  bad(plan([[0, 0, 4, 4], [3, 3, 4, 4]])); // overlapping rooms
  bad(plan([[0, 0, 2, 4]]));
  bad(plan([[0, 0, 13, 4]]));
  bad(plan([[198, 0, 4, 4]]));
  bad(plan([[0, 0, 4, 4]], [['bed', 1, 0.5, 1.5]])); // in the wall
  bad(plan([[0, 0, 4, 4]], [['lamp', 1, 1, 1], ['lamp', 1, 1, 1]]));
  bad(plan([[0, 0, 4, 4]], [['lamp', 2, 1, 1]])); // unknown room
  const twice = plan([[0, 0, 4, 4], [4, 0, 4, 4]], [['lamp', 1, 1, 1], ['lamp', 1, 2, 1]]);
  bad({ ...twice, rooms: twice.rooms.map((r) => ({ ...r, id: 'r1' })) });
  bad({ ...twice, items: twice.items.map((i) => ({ ...i, id: 'i101' })) });
  bad({ ...twice, nextId: 102 }); // the next item would reuse an id
  for (const text of ['', '{', 'null', '[]', '3', '"x"', '{}']) assert.throws(() => fromJSON(text), code('bad-save'));
});

test('unknown versions are told apart', () => {
  const good = plan([[0, 0, 4, 4]]);
  assert.throws(() => fromJSON(JSON.stringify({ ...good, version: 3 })), code('newer-save'));
  for (const version of [0, -1, 1.5, '1']) bad({ ...good, version });
});

// Written by the first released version. It stands for the saves people already have, so it stays as it is.
const released = readFileSync(new URL('./fixtures/save-v1.json', import.meta.url), 'utf8');

/** What the old save has to become, worked out from its raw data. */
function upgraded(text) {
  const raw = JSON.parse(text);
  assert.equal(raw.version, 1);
  return { ...raw, version: 2, rooms: raw.rooms.map((r) => ({ ...r, wallPattern: 'plain', floorPattern: 'plain' })) };
}

test('a save from the first version opens with everything in it unchanged', () => {
  const house = fromJSON(released);
  assert.deepEqual([house.rooms.length, house.items.length], [5, 26]);
  assert.deepEqual(house, upgraded(released));
  assertLegal(house);
  assert.deepEqual(fromJSON(toJSON(house)), house);
});

test('the store opens a save from the first version, and only writes when asked to', () => {
  const storage = memory({ [KEY]: released });
  const writes = [];
  const { setItem } = storage;
  storage.setItem = (key, value) => {
    writes.push(key);
    setItem(key, value);
  };
  const store = createStore(storage);
  const { house, problem } = store.load();
  assert.equal(problem, null);
  assert.deepEqual(house, upgraded(released));
  assert.deepEqual(writes, []);
  assert.equal(storage.data.get(KEY), released);

  const painted = paintRoom(house, 'r1', { wallPattern: 'stars' });
  assert.deepEqual(store.save(painted), { ok: true, problem: null });
  assert.deepEqual(writes, [KEY], 'a healthy old save needs no backup');
  assert.deepEqual(createStore(storage).load(), { house: painted, problem: null });

});

test('every house the first version could write opens unchanged', () => {
  const old = ['bed', 'sofa', 'table', 'lamp', 'toilet', 'arcade'];
  for (let seed = 1; seed <= 60; seed++) {
    const house = randomHouse(random(seed), seed % 8, seed % 8 ? seed : 0, old);
    const text = JSON.stringify({ ...house, version: 1, rooms: house.rooms.map(({ wallPattern, floorPattern, ...room }) => room) });
    assert.deepEqual(fromJSON(text), house);
  }
});

test('the first furniture keeps its size, which old saves rely on', () => {
  const sizes = { bed: [1.5, 2.5], sofa: [2.5, 1.5], table: [1.5, 1.5], lamp: [0.5, 0.5], toilet: [1, 1.5], arcade: [1, 1.5] };
  for (const [kind, size] of Object.entries(sizes)) assert.deepEqual([itemKind(kind).w, itemKind(kind).d], size, kind);
});

test('damage in an old save is noticed and backed up', () => {
  const spoilt = [
    (data) => delete data.rooms,
    (data) => (data.rooms = [null]),
    (data) => (data.rooms = 'x'),
    (data) => (data.rooms[0] = []),
    (data) => (data.rooms[0].wall = 'gold'),
    (data) => (data.rooms[1].z = 4),
    (data) => (data.items[0].x = 0),
    (data) => (data.items = {}),
  ];
  for (const spoil of spoilt) {
    const data = JSON.parse(released);
    spoil(data);
    bad(data);
    const storage = memory({ [KEY]: JSON.stringify(data) });
    const store = createStore(storage);
    assert.deepEqual(store.load(), { house: null, problem: 'damaged' });
    store.save(one);
    assert.equal(storage.data.get(BACKUP), JSON.stringify(data));
  }
});

test('flat items may share the floor in a save, but not with each other', () => {
  const room = [[0, 0, 5, 5], [5, 0, 5, 5]];
  const under = plan(room, [['rug', 1, 2.5, 2.5], ['table', 1, 2.5, 2.5], ['dance', 2, 1.5, 2.5], ['cat', 2, 2, 2]]);
  assert.deepEqual(fromJSON(JSON.stringify(under)), under);
  bad(plan(room, [['rug', 1, 2.5, 2.5], ['roundrug', 1, 2.5, 2.5]]));
  bad(plan(room, [['dog', 1, 2.5, 2.5], ['table', 1, 2.5, 2.5]]));
  bad(plan(room, [['rug', 1, 1, 2.5]])); // in the wall
});

test('history undoes and redoes 100 steps and forgets redo after a new step', () => {
  let house = randomHouse(random(1), 1, 0);
  const history = createHistory(house);
  assert.deepEqual([history.canUndo, history.canRedo], [false, false]);
  const seen = [house];
  for (let n = 0; n < 130; n++) {
    house = paintRoom(house, 'r1', { wall: PAINTS[n % PAINTS.length].id });
    if (house === seen.at(-1)) continue;
    seen.push(house);
    assert.equal(history.push(house), house);
  }
  history.push(house); // the same house adds no step
  let undone = 0;
  while (history.canUndo) {
    history.undo();
    undone++;
    assert.equal(history.current, seen.at(-1 - undone));
  }
  assert.equal(undone, 100);
  assert.equal(history.undo(), history.current);
  assert.equal(history.redo(), seen.at(-100));
  const other = paintRoom(history.current, 'r1', { floor: 'red' });
  history.push(other);
  assert.equal(history.canRedo, false);
  assert.equal(history.redo(), other);
});

const KEY = 'crea-live.house';
const BACKUP = 'crea-live.backup';
const OTHER_TAB = 'crea-live.backup.other-tab';
function memory(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
  };
}
const one = randomHouse(random(1), 2, 3);
const two = { ...plan([[0, 0, 4, 4]]), id: 'second' };
const quota = () => {
  throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
};

test('the store loads what it saved', () => {
  const storage = memory();
  const store = createStore(storage);
  assert.deepEqual(store.load(), { house: null, problem: null });
  assert.deepEqual(store.save(one), { ok: true, problem: null });
  assert.deepEqual(createStore(storage).load(), { house: one, problem: null });
  assert.deepEqual([...storage.data.keys()], [KEY]);
});

test('the store backs up damaged, newer and unseen saves before writing over them', () => {
  const newer = JSON.stringify({ ...two, version: 9 });
  for (const [text, problem] of [['{oops', 'damaged'], ['', 'damaged'], [newer, 'newer-save']]) {
    const storage = memory({ [KEY]: text });
    const store = createStore(storage);
    assert.deepEqual(store.load(), { house: null, problem });
    assert.equal(storage.data.get(KEY), text, 'loading changes nothing');
    assert.equal(store.save(one).ok, true);
    assert.equal(storage.data.get(BACKUP), text);
    assert.deepEqual(store.load().house, one);
  }
  // A good save that was never loaded, for example because reading failed at the time.
  const storage = memory({ [KEY]: JSON.stringify(two) });
  assert.equal(createStore(storage).save(one).ok, true);
  assert.equal(storage.data.get(BACKUP), JSON.stringify(two));
});

test('older backups stay, and the same damage is kept once', () => {
  const storage = memory({ [KEY]: 'b', [BACKUP]: 'a' });
  const store = createStore(storage);
  store.save(one);
  assert.equal(storage.data.get(BACKUP), 'a');
  assert.equal(storage.data.get(`${BACKUP}.2`), 'b');
  storage.data.set(KEY, 'b');
  store.save(one);
  assert.equal(storage.data.size, 3);
});

test('news is what another tab has stored, and looking at it changes nothing', () => {
  const storage = memory();
  const [a, b] = [createStore(storage), createStore(storage)];
  assert.deepEqual([a.load(), b.load()], [{ house: null, problem: null }, { house: null, problem: null }]);
  assert.equal(a.news(), null);
  a.save(one);
  assert.equal(a.news(), null, 'its own save is not news');
  assert.deepEqual(b.news(), { house: one, problem: null });
  assert.deepEqual(b.news(), { house: one, problem: null }, 'until it is loaded');
  b.load();
  assert.equal(b.news(), null);
  for (const [text, problem] of [['{oops', 'damaged'], [JSON.stringify({ ...two, version: 9 }), 'newer-save']]) {
    storage.data.set(KEY, text);
    assert.deepEqual(a.news(), { house: null, problem });
    a.load();
    assert.equal(a.news(), null, 'the same trouble is not news again');
  }
  storage.data.delete(KEY);
  assert.deepEqual(a.news(), { house: null, problem: null });
  storage.getItem = () => { throw new Error('denied'); };
  assert.equal(a.news(), null);
});

test('an unseen version of the same house is kept before a save, only the last one, and a seen one is not', () => {
  const storage = memory();
  const [a, b] = [createStore(storage), createStore(storage)];
  a.save(one);
  b.load();
  let house = one;
  let unseen = null;
  for (let n = 0; n < 250; n++) {
    house = paintRoom(house, house.rooms[0].id, { wall: PAINTS[n % 2].id });
    unseen = toJSON(house);
    b.save(house);
    b.news();
    assert.equal(a.news().house.id, one.id, 'looking does not make it seen');
    assert.deepEqual(a.save(one), { ok: true, problem: null }, `time ${n + 1}`);
    assert.equal(storage.data.get(OTHER_TAB), unseen);
    b.load();
  }
  assert.deepEqual([...storage.data.keys()], [KEY, OTHER_TAB]);
  b.save(house);
  a.load();
  storage.data.delete(OTHER_TAB);
  assert.equal(a.save(one).ok, true);
  assert.deepEqual([...storage.data.keys()], [KEY]);
});

test('when an unseen version of the same house cannot be kept, it is not written over', () => {
  const storage = memory({ [KEY]: toJSON(one) });
  const write = storage.setItem;
  storage.setItem = (key, value) => (key === KEY ? write(key, value) : quota());
  const other = paintRoom(one, one.rooms[0].id, { wall: 'red', floor: 'red' });
  assert.deepEqual(createStore(storage).save(other), { ok: false, problem: 'full' });
  assert.deepEqual([...storage.data], [[KEY, toJSON(one)]]);
});

test('a house can be set aside, once, without touching the save', () => {
  const storage = memory({ [KEY]: toJSON(one), [BACKUP]: 'a' });
  const store = createStore(storage);
  assert.deepEqual(store.setAside(two), { ok: true, problem: null });
  assert.deepEqual(store.setAside(two), { ok: true, problem: null });
  assert.deepEqual([...storage.data], [[KEY, toJSON(one)], [BACKUP, 'a'], [`${BACKUP}.2`, toJSON(two)]]);
  storage.setItem = quota;
  assert.deepEqual(store.setAside(one), { ok: false, problem: 'full' });
});

test('starting a new house after a normal load makes no backup', () => {
  const storage = memory({ [KEY]: toJSON(one) });
  const store = createStore(storage);
  store.load();
  store.save(two);
  store.save(one);
  assert.deepEqual([...storage.data.keys()], [KEY]);
});

test('storage that fails gives a problem and keeps the old save', () => {
  const full = memory({ [KEY]: toJSON(one) });
  full.setItem = quota;
  assert.deepEqual(createStore(full).save(two), { ok: false, problem: 'full' });
  assert.equal(full.data.get(KEY), toJSON(one));

  // No space for the backup: the damaged data stays where it is.
  const tight = memory({ [KEY]: '{oops' });
  const write = tight.setItem;
  tight.setItem = (key, value) => (key === KEY ? write(key, value) : quota());
  assert.deepEqual(createStore(tight).save(one), { ok: false, problem: 'full' });
  assert.equal(tight.data.get(KEY), '{oops');

  const refuse = () => {
    throw new Error('denied');
  };
  const closed = createStore({ getItem: refuse, setItem: refuse });
  assert.deepEqual(closed.load(), { house: null, problem: 'unavailable' });
  assert.deepEqual(closed.save(one), { ok: false, problem: 'unavailable' });
  const silent = createStore({ getItem: () => null, setItem: () => {} });
  assert.deepEqual(silent.save(one), { ok: false, problem: 'unavailable' });
  const stuck = createStore({ getItem: () => 'x', setItem: () => {} });
  assert.deepEqual(stuck.save(one), { ok: false, problem: 'unavailable' });
});
