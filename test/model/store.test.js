import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromJSON, toJSON } from '../../src/model/save.js';
import { createStore } from '../../src/model/store.js';
import { createStore as createFirstStore } from './fixtures/first-store.js';
import { memory, plan, random, randomEdit, randomHouse } from './helpers.js';

const OLD = 'crea-live.house';
const keyOf = (id) => `${OLD}.${id}`;
const OK = { ok: true, problem: null };

// Written by the first released version, like the houses people already have.
const released = readFileSync(new URL('./fixtures/save-v1.json', import.meta.url), 'utf8');
const first = fromJSON(released);

const house = (id, seed = 1) => ({ ...randomHouse(random(seed), 2, 4), id, name: `House ${id}` });
const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id, n) => house(id, n + 1));
const changed = (old, name = 'Changed') => ({ ...old, name });
const newer = JSON.stringify({ ...a, id: 'future', name: 'From the future', version: 9 });

const ids = (storage) => createStore(storage).list().houses.map(({ id }) => id);
const houses = (storage) => createStore(storage).list().houses.map((entry) => entry.house);
const copy = (storage) => memory(Object.fromEntries(storage.data));
/** Saves over a stored house, which a store has to read first. */
const edit = (store, next) => {
  store.open(next.id);
  return store.save(next);
};

/** A storage holding these houses. */
function filled(...all) {
  const storage = memory();
  for (const one of all) assert.deepEqual(createStore(storage).save(one), OK);
  return storage;
}

// ---- Without failures ----

test('the store keeps several houses apart', () => {
  const storage = memory();
  const store = createStore(storage);
  assert.deepEqual(store.load(), { house: null, problem: null });
  assert.deepEqual(store.list(), { houses: [], problem: null });
  assert.equal(store.removed(), null);
  assert.deepEqual(store.restore(), { ok: false, problem: 'missing', id: null });
  for (const one of [b, a, c]) assert.deepEqual(store.save(one), OK);
  const listed = [b, a, c].map((one) => ({ id: one.id, name: one.name, house: one, problem: null }));
  assert.deepEqual(store.list(), { houses: listed, problem: null });
  assert.deepEqual(store.load(), { house: c, problem: null });
  assert.deepEqual(store.open('b'), { house: b, problem: null });
  assert.deepEqual(createStore(storage).load(), { house: b, problem: null });

  const others = [...storage.data].filter(([key]) => key !== keyOf('a') && key !== 'crea-live.open');
  assert.deepEqual(edit(store, changed(a)), OK);
  for (const [key, text] of others) assert.equal(storage.data.get(key), text, key);
  assert.deepEqual(ids(storage), ['b', 'a', 'c'], 'saving keeps the order');
  assert.deepEqual(createStore(storage).load().house, changed(a));
  assert.deepEqual(store.open('zzz'), { house: null, problem: 'missing' });
  assert.deepEqual(store.remove('zzz'), { ok: false, problem: 'missing' });
});

test('the last removed house can be put back in its place', () => {
  const storage = filled(a, b, c);
  const store = createStore(storage);
  assert.deepEqual(store.remove('a'), OK);
  assert.deepEqual(ids(storage), ['b', 'c']);
  assert.deepEqual(store.removed(), { id: 'a', name: a.name, house: a, place: 0 });
  assert.deepEqual(store.open('a'), { house: null, problem: 'missing' });
  assert.deepEqual(store.remove('a'), { ok: false, problem: 'missing' });
  assert.deepEqual(store.remove('b'), OK);
  assert.equal(store.removed().place, 0, 'a house that cannot come back does not count');
  assert.match(storage.data.get(keyOf('a')), /^\d+ \d{4} gone$/, 'only the last one is kept');
  assert.deepEqual(createStore(storage).restore(), { ok: true, problem: null, id: 'b' });
  assert.equal(store.removed(), null);
  assert.deepEqual(houses(storage), [b, c]);
  assert.deepEqual(store.remove('c'), OK);
  assert.equal(store.removed().place, 1);
});

test('a stored text is read and written with every length its two numbers can have', () => {
  const numbers = (digits) => [10 ** (digits - 1), Math.min(10 ** digits - 1, Number.MAX_SAFE_INTEGER)];
  const lengths = new Set();
  for (let digits = 1; digits <= 15; digits++) for (const removals of numbers(digits).map((n) => Math.min(n, 10 ** 15 - 2))) { // the next one has 15 as well
    const text = String(removals).padStart(4, '0');
    lengths.add(text.length);
    const storage = memory({ [keyOf('a')]: `7 ${text} ${toJSON(a)}`, [keyOf('b')]: `8 0000 ${toJSON(b)}`, [keyOf('c')]: `9 0000 ${toJSON(c)}` });
    const store = createStore(storage);
    assert.deepEqual(houses(storage), [b, c]);
    assert.deepEqual(store.removed(), { id: 'a', name: a.name, house: a, place: 0 }, text);
    assert.deepEqual(store.remove('b'), OK);
    // The next one is one higher, and it is the one that can come back.
    assert.equal(storage.data.get(keyOf('b')), `8 ${String(removals + 1).padStart(4, '0')} ${toJSON(b)}`);
    assert.equal(storage.data.get(keyOf('a')), `7 ${text} gone`);
    assert.equal(createStore(storage).removed().id, 'b');
    assert.deepEqual(store.restore(), { ok: true, problem: null, id: 'b' });
    assert.equal(storage.data.get(keyOf('b')), `8 0000 ${toJSON(b)}`);
  }
  assert.deepEqual([...lengths], [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  for (let digits = 1; digits <= 16; digits++) for (const made of numbers(digits)) {
    const storage = memory({ [keyOf('a')]: `${made} 0000 ${toJSON(a)}` });
    assert.deepEqual(edit(createStore(storage), changed(a)), OK);
    assert.equal(storage.data.get(keyOf('a')), `${made} 0000 ${toJSON(changed(a))}`, 'its place in the list stays');
  }
});

test('when the open house is removed, load gives the newest one that can be read', () => {
  const storage = filled(a, b, c);
  const store = createStore(storage);
  storage.data.set(keyOf('damaged'), '99 0000 {oops');
  store.open('a');
  store.remove('a');
  assert.deepEqual(store.load(), { house: c, problem: null });
  store.restore();
  assert.deepEqual(store.load(), { house: a, problem: null });
  for (const id of ['a', 'b', 'c']) store.remove(id);
  assert.deepEqual(store.load(), { house: null, problem: 'damaged' });
});

test('a house that cannot be read is listed, stays as it is, and can be removed and put back', () => {
  const texts = [['{oops', 'damaged', null], ['', 'damaged', null], [newer, 'newer-save', 'From the future']];
  for (const front of ['3 0000 ', '']) {
    for (const [save, problem, name] of texts) {
      const storage = filled(a, b);
      const text = front + save;
      storage.data.set(keyOf('odd'), text);
      const store = createStore(storage);
      assert.deepEqual(store.list().houses.find(({ id }) => id === 'odd'), { id: 'odd', name, house: null, problem });
      assert.deepEqual(store.open('odd'), { house: null, problem });
      assert.deepEqual(store.load().house, b, 'it does not become the open house');
      assert.deepEqual(store.save({ ...c, id: 'odd' }), { ok: false, problem });
      assert.deepEqual(store.save(c), OK);
      assert.equal(storage.data.get(keyOf('odd')), text);
      assert.deepEqual(store.remove('odd'), OK);
      assert.deepEqual(store.removed(), { id: 'odd', name, house: null, place: 0 });
      assert.deepEqual(store.save({ ...c, id: 'odd' }), { ok: false, problem: 'removed' });
      assert.equal(store.restore().id, 'odd');
      assert.ok(storage.data.get(keyOf('odd')).endsWith(save));
      assert.deepEqual(store.open('odd'), { house: null, problem });
    }
  }
});

test('a lost or wrong note about the open house hides nothing', () => {
  for (const spoil of [(data) => data.delete('crea-live.open'), (data) => data.set('crea-live.open', 'nobody')]) {
    const storage = filled(a, b);
    spoil(storage.data);
    assert.deepEqual(houses(storage), [a, b]);
    assert.deepEqual(createStore(storage).load(), { house: b, problem: null });
  }
});

test('two stores over the same storage see each other\'s houses', () => {
  const storage = memory();
  const [one, two] = [createStore(storage), createStore(storage)];
  one.save(a);
  two.save(b);
  one.save(changed(a));
  one.save(c);
  assert.deepEqual(two.list(), one.list());
  assert.deepEqual(houses(storage), [changed(a), b, c]);
  two.remove('a');
  one.open('a');
  assert.deepEqual(one.save(changed(a, 'Still open here')), { ok: false, problem: 'removed' });
  assert.deepEqual(two.removed().house, changed(a));
  assert.deepEqual(houses(storage), [b, c]);
});

test('keys of other things are not taken for houses', () => {
  const storage = filled(a);
  for (const key of ['crea-live.backup', 'crea-live.house.', 'crea-live.houses', 'other', `${OLD}.${'x'.repeat(101)}`]) storage.data.set(key, toJSON(b));
  assert.deepEqual(ids(storage), ['a']);
});

// ---- The house of the first releases ----

const OLD_SAVES = {
  'version 1': [released, first, null],
  'version 2': [toJSON(d), d, null],
  damaged: ['{"version":1,"id":', null, 'damaged'],
  newer: [newer, null, 'newer-save'],
};

test('the old house is taken over the first time the houses are looked at, and nothing is written after that', () => {
  for (const [kind, [text, old, problem]] of Object.entries(OLD_SAVES)) {
    for (const name of ['load', 'list', 'open']) {
      const storage = memory({ [OLD]: text });
      createStore(storage)[name]('some id');
      const noted = copy(storage);
      const [entry] = createStore(storage).list().houses;
      assert.deepEqual([entry.house, entry.problem], [old, problem], kind);
      assert.ok(storage.data.get(keyOf(entry.id)).endsWith(text), kind);
      for (const write of ['setItem', 'removeItem']) storage[write] = () => assert.fail('a write');
      const store = createStore(storage);
      store.load();
      store.list();
      store.removed();
      assert.deepEqual(storage.data, noted.data, kind);
      // The older app may put something else there without the house being lost.
      noted.data.set(OLD, toJSON(b));
      assert.deepEqual(createStore(noted).list().houses.map((other) => other.house), [old, b], kind);
    }
  }
});

const BACKUPS = { 'crea-live.backup': '{first', 'crea-live.backup.2': toJSON(c) };

test('the old house is there from the start, and its key and the backups are left alone', () => {
  for (const [kind, [text, old, problem]] of Object.entries(OLD_SAVES)) {
    const storage = memory({ [OLD]: text, ...BACKUPS });
    const store = createStore(storage);
    const untouched = () => Object.entries({ [OLD]: text, ...BACKUPS }).forEach(([key, value]) => assert.equal(storage.data.get(key), value, kind));
    assert.deepEqual(store.load(), { house: old, problem }, kind);
    const [entry, ...more] = store.list().houses;
    assert.deepEqual([entry.house, entry.problem, more], [old, problem, []], kind);
    if (old) assert.equal(entry.id, old.id);
    assert.deepEqual(store.open(entry.id), { house: old, problem }, kind);

    assert.deepEqual(store.save(a), OK);
    assert.deepEqual(ids(storage), [entry.id, 'a'], kind);
    untouched();
    // Removed for good, it does not come back, also not for a store that starts later.
    assert.deepEqual(store.remove(entry.id), OK);
    assert.deepEqual(ids(storage), ['a'], kind);
    assert.deepEqual(store.save(b), OK);
    assert.deepEqual(store.remove('a'), OK);
    assert.deepEqual(ids(storage), ['b'], kind);
    assert.match(storage.data.get(keyOf(entry.id)), / gone$/);
    untouched();
  }
});

test('the old house can be changed or removed straight away, and is there once', () => {
  for (const [text, old] of [OLD_SAVES['version 1'], OLD_SAVES['version 2']]) {
    const saved = memory({ [OLD]: text });
    assert.deepEqual(edit(createStore(saved), changed(old)), OK);
    assert.deepEqual(houses(saved), [changed(old)]);
    const removed = memory({ [OLD]: text });
    assert.deepEqual(createStore(removed).remove(old.id), OK);
    assert.deepEqual(houses(removed), []);
    assert.deepEqual(createStore(removed).restore().id, old.id);
    assert.deepEqual(houses(removed), [old]);
    assert.equal(removed.data.get(OLD), text);
  }
});

test('what an older app saves later is taken over without losing anything', () => {
  const later = changed(first, 'Later');
  const start = () => {
    const storage = memory({ [OLD]: released });
    createStore(storage).save(a);
    return storage;
  };
  // Not changed here: it is the same house, further on.
  const same = start();
  same.data.set(OLD, toJSON(later));
  assert.deepEqual(houses(same), [later, a]);
  createStore(same).save(b);
  assert.deepEqual(houses(same), [later, a, b]);
  // The older text again is not news.
  same.data.set(OLD, released);
  createStore(same).save(b);
  assert.deepEqual(houses(same), [later, a, b]);

  // Changed here as well: both stay, and the copy follows the older app from then on.
  const both = start();
  edit(createStore(both), changed(first, 'Here'));
  for (const name of ['Later', 'Even later']) {
    both.data.set(OLD, toJSON(changed(first, name)));
    for (let n = 0; n < 2; n++) {
      const [mine, , theirs, ...more] = houses(both);
      assert.deepEqual([mine, more], [changed(first, 'Here'), []]);
      assert.deepEqual(theirs, { ...changed(first, name), id: theirs.id });
      assert.notEqual(theirs.id, first.id);
      createStore(both).save(a);
    }
  }

  // Removed here: the removed one can still be put back.
  const gone = start();
  createStore(gone).remove(first.id);
  gone.data.set(OLD, toJSON(later));
  assert.deepEqual(houses(gone).map(({ name }) => name), [a.name, 'Later']);
  assert.equal(createStore(gone).restore().id, first.id);
  assert.deepEqual(houses(gone).map(({ name }) => name), [first.name, a.name, 'Later']);

  // Another house, a damaged one and a newer one.
  for (const [text, house, problem] of [[toJSON(d), d, null], ['{oops', null, 'damaged'], [newer, null, 'newer-save']]) {
    const storage = start();
    storage.data.set(OLD, text);
    createStore(storage).save(b);
    const found = createStore(storage).list().houses.map((entry) => [entry.house, entry.problem]);
    assert.deepEqual(found, [[first, null], [a, null], [house, problem], [b, null]]);
  }
});

test('an old house that is in the list already under another id is not taken over a second time', () => {
  const storage = memory({ [OLD]: released });
  const same = { ...first, id: 'own' };
  storage.data.set(keyOf('own'), `5 0000 ${toJSON(same)}`);
  assert.deepEqual(houses(storage), [same]);
  assert.deepEqual(createStore(storage).remove('own'), OK);
  assert.deepEqual(houses(storage), [], 'and does not come back');
  // Once removed it is no place for what the old app stores.
  const second = memory({ [OLD]: released, [keyOf('own')]: `5 0001 ${toJSON(same)}` });
  assert.deepEqual(houses(second), [first]);
});

test('when it is forgotten what was taken over, no house is written over', () => {
  const storage = memory({ [OLD]: released });
  edit(createStore(storage), changed(first));
  storage.data.delete('crea-live.taken');
  createStore(storage).save(a);
  const names = () => houses(storage).map(({ name }) => name);
  assert.deepEqual(names(), [changed(first).name, first.name, a.name]);
  // The same for the second one, which has an id of its own.
  edit(createStore(storage), changed(houses(storage)[1], 'Second'));
  storage.data.delete('crea-live.taken');
  createStore(storage).save(a);
  assert.deepEqual(names(), [changed(first).name, 'Second', a.name]);
});

// ---- Full storage ----

test('removing and putting back works when not one character more fits', () => {
  const storage = filled(a, b, c);
  storage.setQuota(storage.used());
  const store = createStore(storage);
  assert.deepEqual(edit(store, { ...a, name: `${a.name}!` }), { ok: false, problem: 'full' });
  assert.deepEqual(houses(storage), [a, b, c]);
  assert.deepEqual(store.remove('a'), OK);
  assert.deepEqual(store.restore(), { ok: true, problem: null, id: 'a' });
  assert.deepEqual(houses(storage), [a, b, c]);
  assert.deepEqual(store.remove('a'), OK);
  assert.deepEqual(store.remove('b'), OK);
  assert.deepEqual(houses(storage), [c]);
});

test('a save that does not fit takes the room of the removed house, if that is enough', () => {
  const storage = filled(a, b);
  const store = createStore(storage);
  storage.setQuota(storage.used());
  store.remove('a');
  const huge = randomHouse(random(3), 12, 60);
  assert.deepEqual(store.save(huge), { ok: false, problem: 'full' });
  assert.deepEqual(store.removed().house, a, 'kept when it does not help');
  const bigger = { ...b, name: 'x'.repeat(100) };
  assert.deepEqual(edit(store, bigger), OK);
  assert.equal(store.removed(), null);
  assert.deepEqual(houses(storage), [bigger]);
});

test('the removed house is kept when storage takes nothing, and when houses are only looked at', () => {
  const storage = filled(a, b);
  createStore(storage).remove('a');
  // Not even a text of the same length goes in any more.
  const stuck = copy(storage);
  stuck.setItem = () => { throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); };
  assert.deepEqual(edit(createStore(stuck), changed(b)), { ok: false, problem: 'full' });
  assert.deepEqual(stuck.data, storage.data);

  storage.data.set(OLD, toJSON(plan([[0, 0, 4, 4]])));
  storage.setQuota(storage.used());
  const store = createStore(storage);
  assert.equal(store.list().houses.length, 2);
  store.load();
  assert.deepEqual(store.removed().house, a);
});

test('a removed house is not taken out of storage to make room for a save of itself', () => {
  const storage = filled(a, b);
  createStore(storage).remove('a');
  storage.setQuota(storage.used());
  storage.removeItem = () => assert.fail('a removal');
  assert.deepEqual(createStore(storage).save({ ...a, name: 'x'.repeat(100) }), { ok: false, problem: 'removed' });
  assert.deepEqual(createStore(storage).removed().house, a);
});

test('an old house that does not fit is shown, and the others can still be changed', () => {
  const storage = filled(a, b);
  storage.data.set(OLD, released);
  storage.setQuota(storage.used());
  const store = createStore(storage);
  assert.deepEqual(houses(storage), [a, b, first]);
  assert.deepEqual(edit(store, { ...a, name: 'House A' }), OK);
  assert.deepEqual(edit(store, changed(first)), { ok: false, problem: 'full' });
  assert.deepEqual(store.save(c), { ok: false, problem: 'full' });
  assert.deepEqual(store.remove(first.id), { ok: false, problem: 'full' });
  assert.deepEqual(store.open(first.id), { house: first, problem: null });
  assert.deepEqual(store.remove('b'), OK);
  assert.deepEqual(houses(storage), [{ ...a, name: 'House A' }, first]);
  assert.equal(storage.data.get(OLD), released);
});

/** What the first public version puts under other keys than the one for its house, by using its own store. */
function putAside(storage, work) {
  const keys = new Set();
  const { setItem } = storage;
  storage.setItem = (key, text) => {
    if (key !== OLD) keys.add(key);
    setItem(key, text);
  };
  work(createFirstStore(storage));
  storage.setItem = setItem;
  return keys;
}

test('everything the first public version can put aside is found, as it was, and not touched', () => {
  const storage = memory();
  const kept = [];
  const keys = putAside(storage, (store) => {
    // Another house, a broken text and one from a newer app are in its way, and then two versions of one house.
    for (const save of ['{oops', newer, toJSON({ ...a, name: 'In the way' })]) {
      storage.data.set(OLD, save);
      assert.equal(store.save(b).ok, true);
      kept.push(save);
    }
    for (let n = kept.length + 1; store.setAside({ ...c, name: `Copy ${n}` }).ok; n++) kept.push(toJSON({ ...c, name: `Copy ${n}` }));
    const theirs = toJSON(changed(b, 'Theirs'));
    storage.data.set(OLD, theirs);
    assert.equal(store.save(b).ok, true);
    kept.push(theirs);
  });
  assert.equal(keys.size, 101, 'it has no more places');
  assert.deepEqual([...keys].map((key) => storage.data.get(key)), kept);
  const before = [...keys].map((key) => [key, storage.data.get(key)]);
  const store = createStore(storage);
  const { copies, problem } = store.older();
  assert.equal(problem, null);
  assert.deepEqual(copies.map(({ save }) => save), kept);
  assert.deepEqual(copies[0], { save: '{oops', name: null, house: null, problem: 'damaged' });
  assert.deepEqual(copies[1], { save: newer, name: 'From the future', house: null, problem: 'newer-save' });
  assert.deepEqual(copies[2], { save: kept[2], name: 'In the way', house: { ...a, name: 'In the way' }, problem: null });
  assert.deepEqual(houses(storage), [b], 'nothing is taken over by itself');
  store.save(c);
  store.remove('c');
  for (const [key, text] of before) assert.equal(storage.data.get(key), text, key);
});

test('an older copy is left out while the same is in the list, and shown once', () => {
  const storage = filled(a, b);
  const turned = (part) => Object.fromEntries(Object.entries(part).reverse());
  const same = JSON.stringify({ ...turned(a), id: 'other', nextId: a.nextId + 3, rooms: a.rooms.map(turned), items: a.items.map(turned) });
  storage.data.set(keyOf('broken'), '5 0000 {broken');
  for (const [n, save] of [same, toJSON(c), '{oops', '{oops', JSON.stringify({ ...c, id: 'again' }), '{broken'].entries()) {
    storage.data.set(`crea-live.backup${n ? `.${n + 1}` : ''}`, save);
  }
  const shown = () => createStore(storage).older().copies.map(({ save }) => save);
  assert.deepEqual(shown(), [toJSON(c), '{oops']);
  edit(createStore(storage), changed(a));
  assert.deepEqual(shown(), [same, toJSON(c), '{oops'], 'the house in the list is another one now');
  createStore(storage).save(c);
  assert.deepEqual(shown(), [same, '{oops']);
  createStore(storage).remove('c');
  assert.deepEqual(shown(), [same, toJSON(c), '{oops'], 'a removed house is not in the list');
  for (const key of ['crea-live.backup.1', 'crea-live.backup.101', 'crea-live.backups', 'crea-live.backup.other']) storage.data.set(key, toJSON(d));
  assert.equal(shown().length, 3, 'keys that version does not use');
});

// ---- Storage that fails ----

test('blocked storage gives a problem from every method', () => {
  const refuse = () => { throw new Error('denied'); };
  const blocked = { getItem: refuse, setItem: refuse, removeItem: refuse, key: refuse, get length() { return refuse(); } };
  const ignoring = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
  const problem = 'unavailable';
  const store = createStore(blocked);
  assert.deepEqual(store.load(), { house: null, problem });
  assert.deepEqual(store.list(), { houses: [], problem });
  assert.deepEqual(store.open('a'), { house: null, problem });
  assert.deepEqual(store.remove('a'), { ok: false, problem });
  assert.deepEqual(store.restore(), { ok: false, problem, id: null });
  assert.deepEqual(store.add(a), { ok: false, problem, id: null });
  assert.deepEqual(store.older(), { copies: [], problem });
  assert.equal(store.removed(), null);
  for (const length of [undefined, NaN, '1']) assert.deepEqual(createStore({ ...ignoring, length }).list(), { houses: [], problem });
  for (const storage of [blocked, ignoring, { ...ignoring, length: undefined }]) assert.deepEqual(createStore(storage).save(a), { ok: false, problem });
});

// ---- Several stores ----

const entry = (storage, id) => storage.data.get(keyOf(id));
/** Puts another text in the place of a save, as something else than the store would. */
const spoil = (storage, id, save) => storage.data.set(keyOf(id), entry(storage, id).replace(/^(\d+ \d+ )[^]*$/, (_, front) => front + save));
/** Two stores that have both read the house a, with b beside it. */
function two() {
  const storage = filled(b, a);
  const stores = [createStore(storage), createStore(storage)];
  for (const store of stores) assert.deepEqual(store.load().house, a);
  return [storage, ...stores];
}

test('a store only writes over the version it read or wrote last', () => {
  const [storage, one, other] = two();
  assert.deepEqual(other.save(changed(a)), OK);
  assert.deepEqual(one.save(changed(a, 'Mine')), { ok: false, problem: 'changed' });
  assert.deepEqual(createStore(storage).save(changed(a, 'Mine')), { ok: false, problem: 'changed' }, 'it has read nothing');
  one.list();
  one.news(a);
  assert.deepEqual(one.save(changed(a, 'Mine')), { ok: false, problem: 'changed' }, 'looking is not reading');
  assert.deepEqual(one.save(changed(a)), OK, 'the same house');
  assert.deepEqual(one.save(changed(a, 'Mine')), OK);
  one.open('b');
  assert.deepEqual(one.save(changed(a)), { ok: false, problem: 'changed' }, 'it has gone on to another house');
  assert.deepEqual(houses(storage), [b, changed(a, 'Mine')]);

  for (const [save, problem] of [['{oops', 'damaged'], [newer, 'newer-save']]) {
    const [second, store] = two();
    spoil(second, 'a', save);
    const before = entry(second, 'a');
    assert.deepEqual(store.save(changed(a)), { ok: false, problem });
    assert.equal(entry(second, 'a'), before);
  }
  const [third, store, remover] = two();
  remover.remove('a');
  for (const next of [a, changed(a)]) assert.deepEqual(store.save(next), { ok: false, problem: 'removed' });
  third.data.delete(keyOf('a'));
  assert.deepEqual(store.save(a), { ok: false, problem: 'missing' });
  assert.deepEqual(ids(third), ['b']);
});

test('a save that failed but is there all the same does not stand in the way of the next one', () => {
  for (const blind of [false, true]) { // whether nothing can be read for a while after it
    const [storage, one] = two();
    const { getItem, setItem } = storage;
    const fails = (next) => {
      storage.setItem = (key, text) => {
        setItem(key, text);
        if (blind) storage.getItem = () => { throw new Error('late'); };
        throw new Error('late');
      };
      assert.deepEqual(one.save(next), { ok: false, problem: 'unavailable' });
      Object.assign(storage, { getItem, setItem });
      assert.deepEqual(houses(storage), [b, next]);
    };
    fails(changed(a));
    assert.deepEqual(one.save(changed(a, 'Further')), OK);
    fails(changed(a));
    assert.equal(one.news(changed(a, 'Further')), null);
  }
});

test('a save that failed and is not there gives no right to write over the same version from another tab', () => {
  const [storage, one, other] = two();
  const { setItem } = storage;
  storage.setItem = () => { throw new Error('no'); };
  assert.equal(one.save(changed(a)).problem, 'unavailable');
  storage.setItem = setItem;
  assert.deepEqual(edit(other, changed(a)), OK);
  assert.deepEqual(one.save(changed(a, 'Mine')), { ok: false, problem: 'changed' });
});

test('a version that this store wrote long ago is not its last one', () => {
  const [, one, other] = two();
  one.save(changed(a));
  other.open('a');
  other.save(changed(a, 'Other'));
  one.open('a');
  other.save(changed(a));
  assert.deepEqual(one.save(changed(a, 'Mine')), { ok: false, problem: 'changed' });
  assert.equal(one.news(changed(a, 'Other')).house.name, 'Changed');
});

test('news tells what there is instead of the version this store knows, and changes nothing', () => {
  const [storage, one, other] = two();
  assert.equal(one.news(a), null);
  assert.equal(one.news(changed(a)), null, 'a change that was not saved is no news');
  assert.equal(one.news(c), null, 'a house that was never stored');
  other.open('b');
  other.save(changed(b));
  other.save(d);
  assert.equal(one.news(a), null, 'other houses');

  const cases = {
    'a later version': [() => edit(other, changed(a)), { house: changed(a), problem: null }, false, true],
    'a newer app': [() => spoil(storage, 'a', newer), { house: null, problem: 'newer-save' }, false, true],
    damaged: [() => spoil(storage, 'a', '{oops'), { house: null, problem: 'damaged' }, true, true],
    missing: [() => storage.data.delete(keyOf('a')), { house: null, problem: 'missing' }, true, true],
    'stored again after it was missing': [() => {
      storage.data.delete(keyOf('a'));
      createStore(storage).save(changed(a));
    }, { house: changed(a), problem: null }, true, true],
    removed: [() => other.remove('a'), { house: null, problem: 'removed' }, false, true],
    'removed for good': [() => { other.remove('a'); other.remove('b'); }, { house: null, problem: 'removed' }, false, true],
  };
  const start = [...storage.data];
  for (const [name, [act, found, mine, mineWhenChanged]] of Object.entries(cases)) {
    act();
    const before = [...storage.data];
    assert.deepEqual(one.news(a), { ...found, mine }, name);
    assert.deepEqual(one.news(changed(a, 'Mine')), { ...found, mine: mineWhenChanged }, name);
    assert.deepEqual([...storage.data], before, name);
    storage.data.clear();
    for (const [key, text] of start) storage.data.set(key, text);
  }
  edit(other, changed(a));
  other.remove('a');
  assert.equal(one.news(changed(a)).mine, false, 'the very house that can be brought back');
});

test('when the storage cannot be read, a house that was stored could be in no other place', () => {
  const storage = filled(a);
  const store = createStore(storage);
  store.load();
  storage.getItem = () => { throw new Error('no'); };
  assert.deepEqual(store.news(a), { house: null, problem: 'unavailable', mine: true });
  assert.deepEqual(store.news(b), { house: null, problem: 'unavailable', mine: false });
});

test('a house whose place is taken gets one of its own, once', () => {
  const [storage, one, other] = two();
  edit(other, changed(a));
  const mine = changed(a, 'Mine');
  const before = [...storage.data];
  const { id, ...result } = one.setAside(mine);
  assert.deepEqual(result, OK);
  assert.notEqual(id, 'a');
  assert.deepEqual(houses(storage), [b, changed(a), { ...mine, id }], 'after the others');
  for (const [key, text] of before) if (key !== 'crea-live.open') assert.equal(storage.data.get(key), text);
  assert.deepEqual(createStore(storage).load().house.id, id);
  assert.deepEqual(one.save({ ...mine, id, name: 'Further' }), OK, 'it is the one this store goes on with');
  assert.deepEqual(one.save({ ...mine, id }), OK);

  // The same house, though the fields are in another order and the next number is another one.
  const turned = (part) => Object.fromEntries(Object.entries(part).reverse());
  const same = { ...mine, rooms: mine.rooms.map(turned), items: mine.items.map(turned), nextId: mine.nextId + 5 };
  assert.deepEqual(other.setAside(same), { ...OK, id });
  assert.equal(ids(storage).length, 3);

  // Its own place is free: there it stays.
  storage.data.delete(keyOf('b'));
  assert.deepEqual(other.setAside(b), { ...OK, id: 'b' });
  storage.data.delete(keyOf('b'));
  assert.deepEqual(other.setAside(changed(a)), { ...OK, id: 'a' });
});

test('the removed house is not set aside, because it can be brought back', () => {
  const [storage, one, other] = two();
  other.remove('a');
  assert.deepEqual(one.setAside(a), { ok: false, problem: 'removed', id: null });
  assert.deepEqual(ids(storage), ['b']);
  const { id } = one.setAside(changed(a));
  assert.deepEqual(ids(storage), ['b', id]);
  other.remove('b');
  assert.equal(one.setAside(a).ok, true, 'now it cannot');

  // A removed house that happens to be the same is no place for it either.
  const [second, store, editor] = two();
  edit(editor, changed(a));
  editor.save({ ...a, id: 'z' });
  editor.remove('z');
  const kept = store.setAside(a);
  assert.deepEqual(kept, { ...OK, id: kept.id });
  assert.deepEqual(ids(second), ['b', 'a', kept.id]);
});

test('a house that cannot be set aside leaves nothing behind', () => {
  const [storage, one, other] = two();
  edit(other, changed(a));
  const before = [...storage.data];
  const { setItem } = storage;
  storage.setItem = (key, text) => {
    setItem(key, text);
    throw new Error('late');
  };
  assert.deepEqual(one.setAside(changed(a, 'Mine')), { ok: false, problem: 'unavailable', id: null });
  storage.setItem = setItem;
  assert.deepEqual([...storage.data], before);
});

test('a house that is added goes over no other one: its id is kept only when nothing is stored under it', () => {
  const storage = filled(a, b, c, d);
  const store = createStore(storage);
  for (const id of ['b', 'c']) store.remove(id); // of b only the note is left
  storage.data.set(keyOf('damaged'), '5 0000 {oops');
  storage.data.set(keyOf('newer'), `6 0000 ${newer}`);
  for (const id of ['a', 'b', 'c', 'damaged', 'newer', 'free']) {
    const before = [...storage.data].filter(([key]) => key !== 'crea-live.open');
    const listed = ids(storage);
    const { id: place, ...result } = store.add({ ...d, id });
    assert.deepEqual(result, OK, id);
    assert.equal(place === id, id === 'free', id);
    assert.deepEqual(ids(storage), [...listed, place], 'after the others');
    for (const [key, text] of before) assert.equal(storage.data.get(key), text, `${id}: ${key}`);
    const added = { ...d, id: place };
    assert.deepEqual(createStore(storage).load().house, added, 'it is the one that is open');
    assert.equal(store.news(added), null);
    assert.deepEqual(store.save(changed(added)), OK, 'and this store goes on with it');
  }
  assert.equal(store.removed().id, 'c');
});

test('a house that cannot be added leaves nothing behind', () => {
  for (const id of ['a', 'new']) {
    const storage = filled(b, a);
    const before = [...storage.data];
    const { setItem } = storage;
    storage.setItem = (key, text) => {
      setItem(key, text);
      throw new Error('late');
    };
    assert.deepEqual(createStore(storage).add({ ...c, id }), { ok: false, problem: 'unavailable', id: null });
    storage.setItem = setItem;
    assert.deepEqual([...storage.data], before);
  }
});

test('another name changes one house and not what is open', () => {
  const [storage, one, other] = two();
  assert.deepEqual(one.rename('b', 'Castle'), OK);
  assert.deepEqual(houses(storage), [changed(b, 'Castle'), a]);
  assert.deepEqual(createStore(storage).load().house.id, 'a');
  assert.deepEqual(one.save(changed(a)), OK, 'it still knows its own house');
  assert.deepEqual(one.rename('a', 'Villa'), OK);
  assert.equal(one.news(changed(a)).house.name, 'Villa', 'a new name is not read until the house is opened');
  other.remove('b');
  for (const id of ['b', 'zzz']) assert.deepEqual(one.rename(id, 'New'), { ok: false, problem: 'missing' });
  for (const [save, problem] of [['{oops', 'damaged'], [newer, 'newer-save']]) {
    spoil(storage, 'a', save);
    assert.deepEqual(one.rename('a', 'New'), { ok: false, problem });
    assert.ok(entry(storage, 'a').endsWith(save));
  }
});

test('of houses removed for good the last 50 notes are kept', () => {
  const storage = filled(b);
  const store = createStore(storage);
  for (let n = 0; n < 53; n++) {
    store.save({ ...a, id: `h${n}` });
    store.remove(`h${n}`);
  }
  // One house can be brought back, and of the 52 before it two notes are gone.
  const left = [...storage.data.keys()].filter((key) => key.startsWith(keyOf('h'))).map((key) => Number(key.slice(keyOf('h').length)));
  assert.deepEqual(left.sort((x, y) => x - y), Array.from({ length: 51 }, (_, n) => n + 2));
  assert.equal(store.removed().id, 'h52');
  assert.deepEqual(ids(storage), ['b']);
});

const NAMES = ['getItem', 'setItem', 'removeItem', 'key'];
const boom = (name) => { throw Object.assign(new Error('failed'), { name }); };
/** What a call does when it fails. Only writes can be ignored or be full; the others then just throw. */
const FAILURES = {
  throws: () => boom('Error'),
  full: (name) => boom(name === 'setItem' ? 'QuotaExceededError' : 'Error'),
  ignores: (name, work) => (name === 'setItem' || name === 'removeItem' ? undefined : work()),
  'works but throws': (name, work) => { work(); boom('Error'); },
};

/** Passes calls on; call number `at` fails, and with `lasting` the ones after it too. */
function failing(storage, how, at, lasting) {
  let calls = 0;
  const call = (name, work) => {
    calls++;
    return calls === at || (lasting && calls > at) ? FAILURES[how](name, work) : work();
  };
  const out = Object.fromEntries(NAMES.map((name) => [name, (...args) => call(name, () => storage[name](...args))]));
  return Object.defineProperties(out, { length: { get: () => call('length', () => storage.length) }, calls: { get: () => calls } });
}

/** Storages a store can come across, each with an operation worth trying under several ids. */
function situations() {
  const many = filled(a, b, c, d);
  createStore(many).remove('b');
  many.data.set(keyOf('damaged'), '5 0000 {oops');
  many.data.set(keyOf('newer'), `6 0000 ${newer}`);
  const out = { empty: memory(), many };
  for (const [kind, [text]] of Object.entries(OLD_SAVES)) {
    out[`old ${kind}`] = memory({ [OLD]: text, ...BACKUPS });
    const beside = copy(many);
    beside.data.set(OLD, text);
    out[`old ${kind} beside others`] = beside;
    const noted = copy(beside);
    createStore(noted).save(a);
    noted.data.delete('crea-live.taken');
    out[`old ${kind} without a note`] = noted;
  }
  const taken = memory({ [OLD]: released });
  createStore(taken).save(a);
  createStore(taken).save(b);
  const removed = copy(taken);
  createStore(removed).remove(first.id);
  const unnoted = copy(removed);
  unnoted.data.delete('crea-live.taken');
  out['old removed'] = removed;
  out['old removed without a note'] = unnoted;
  const later = toJSON(changed(first, 'Later'));
  const differs = copy(taken);
  edit(createStore(differs), changed(first, 'Here'));
  for (const [name, storage] of Object.entries({ 'old further on': taken, 'old differs': differs, 'old removed, then changed': copy(removed) })) {
    storage.data.set(OLD, later);
    out[name] = storage;
  }
  return out;
}

/** What a store shows. Looking at the houses can take over the old one, so this looks at a copy. */
const view = (storage) => {
  const store = createStore(copy(storage));
  const { houses: listed, problem } = store.list();
  assert.equal(problem, null);
  assert.equal(new Set(listed.map(({ id }) => id)).size, listed.length, 'ids are unique');
  return { listed, removed: store.removed() };
};

test('whichever call to the storage fails, no house is lost, doubled or hidden', () => {
  let failures = 0;
  let refusals = 0;
  for (const [situation, start] of Object.entries(situations())) {
    const before = view(start);
    const somewhere = before.listed.map(({ id }) => id);
    const operations = {
      load: [(store) => store.load()],
      list: [(store) => store.list()],
      removed: [(store) => store.removed()],
      older: [(store) => store.older()],
      restore: [(store) => store.restore()],
      'save new': [(store) => store.save({ ...a, id: 'brand-new' }), 'brand-new'],
    };
    // c and d are stored just like a, so trying those adds nothing.
    for (const id of somewhere.filter((one) => one !== 'c' && one !== 'd')) {
      operations[`open ${id}`] = [(store) => store.open(id)];
      operations[`remove ${id}`] = [(store) => store.remove(id), id];
      operations[`save ${id}`] = [(store) => edit(store, { ...c, id, name: 'Edited' }), id];
      operations[`rename ${id}`] = [(store) => store.rename(id, 'Edited'), id];
    }
    // The place it has does not matter for these, so one is enough.
    const one = { ...c, id: somewhere[0] ?? 'none', name: 'Edited' };
    operations['set aside'] = [(store) => { store.open(one.id); return store.setAside(one); }, 'new'];
    operations['add under an id in use'] = [(store) => store.add(one), 'new'];
    operations['add under a free id'] = [(store) => store.add({ ...a, id: 'brand-new' }), 'brand-new'];
    operations.news = [(store) => { store.news(one); }];
    // A house that is set aside gets an id that is made up.
    const plain = ({ listed, removed }) => ({ removed, listed: listed.map((entry) => (entry.house?.name === 'Edited' && !somewhere.includes(entry.id) ? { ...entry, id: 'new', house: { ...entry.house, id: 'new' } } : entry)) });
    const look = (storage) => plain(view(storage));
    for (const [name, [run, target]] of Object.entries(operations)) {
      const control = copy(start);
      const usual = run(createStore(control));
      const goal = look(control);
      for (const how of Object.keys(FAILURES)) {
        for (const lasting of [false, true]) {
          for (let at = 1; ; at++) {
            const storage = copy(start);
            const broken = failing(storage, how, at, lasting);
            const store = createStore(broken);
            const result = run(store);
            if (broken.calls < at) break;
            failures++;
            const label = `${situation}, ${name}, call ${at} ${how}${lasting ? ' from then on' : ''}`;
            const after = look(storage);
            for (const [key, text] of start.data) {
              if (!key.startsWith(keyOf('')) && !['crea-live.open', 'crea-live.taken'].includes(key)) assert.equal(storage.data.get(key), text, label);
            }
            const changes = 'ok' in (result ?? {});
            if (changes && result.ok) {
              assert.deepEqual(after.listed, goal.listed, label);
            } else if (changes && usual.ok) {
              refusals++;
              // A change that was made but not confirmed may show: a saved house can be in either state, and a
              // house can be among the removed ones when the storage did not let it be put back.
              const rest = ({ listed }) => listed.filter(({ id }) => id !== target && id !== before.removed?.id);
              assert.deepEqual(rest(after), rest(before), label);
              const old = before.listed.find(({ id }) => id === target);
              const now = after.listed.find(({ id }) => id === target) ?? (after.removed?.id === target ? after.removed : null);
              if (old && /^(save|rename)/.test(name)) assert.ok([old.name, 'Edited'].includes(now?.name), label);
              else if (old) assert.deepEqual([now?.name, now?.house], [old.name, old.house], label);
              if (!lasting && name.startsWith('remove')) assert.deepEqual(after, before, label);
            } else {
              assert.deepEqual(after.listed, before.listed, label);
            }
            // The removed house only goes when another one, such as the old one, takes its place or its room.
            const note = (from) => from.data.get('crea-live.taken');
            const kept = !storage.data.get(keyOf(before.removed?.id))?.endsWith(' gone');
            if (before.removed && !(changes && result.ok) && note(storage) === note(start)) assert.ok(kept, label);
            if (before.removed && result?.ok && /^(save|set|rename|add)/.test(name) && how !== 'full') assert.ok(kept, label);
            // Trying again once the storage works ends up where it would have without the failure.
            if (changes && !result.ok) {
              run(createStore(storage));
              const again = look(storage).listed;
              const extra = again.length - goal.listed.length;
              // A house that was stored while everything after that failed could not be taken away again, so
              // adding it a second time gives two. That is the one way to get a house twice.
              if (extra && name.startsWith('add') && lasting) {
                assert.equal(extra, 1, label);
                const bare = ({ house: { id, ...rest } }) => rest;
                assert.deepEqual(bare(again.at(-1)), bare(again.at(-2)), label);
                assert.deepEqual(again.slice(0, -2), goal.listed.slice(0, -1), label);
              } else assert.deepEqual(again, goal.listed, `${label}, then again`);
            }
          }
        }
      }
    }
  }
  assert.ok(failures > 10000 && refusals > 1000, `${failures} failures, ${refusals} refusals`);
});

// ---- Long random use ----

test('a long random use matches a simple model', () => {
  const counts = {};
  for (let seed = 1; seed <= 60; seed++) {
    const rng = random(seed);
    const storage = memory(seed % 2 ? { [OLD]: released } : {});
    let stores = [createStore(storage), createStore(storage)];
    stores[0].load();
    // Houses in the order they were made, each with its text as it was last saved, here or by the older app.
    let all = seed % 2 ? [{ id: first.id, house: first, text: released }] : [];
    const oldTexts = new Map([[released, first.id]]);
    let removed = null;
    const gone = new Set();
    let open = null;
    let old = seed % 2 ? first : null;
    const live = () => all.filter((one) => one !== removed);
    const put = (one) => {
      const at = all.findIndex(({ id }) => id === one.id);
      if (at < 0) all.push(one);
      else all[at] = one;
    };
    for (let n = 0; n < 60; n++) {
      const store = rng.pick(stores);
      const one = live().length ? rng.pick(live()) : null;
      const kind = rng.pick(['make', 'edit', 'edit', 'edit', 'open', 'remove', 'remove', 'restore', 'reopen', 'damage', 'old app', 'old app', 'add']);
      counts[kind] = (counts[kind] ?? 0) + 1;
      if (kind === 'make') {
        const next = { ...randomHouse(rng, rng.int(0, 3), 0), id: `made-${seed}-${n}` };
        assert.deepEqual(store.save(next), OK);
        put({ id: next.id, house: next, text: toJSON(next) });
        open = next.id;
      } else if (kind === 'add') {
        // Under an id that is free, in use, that of the removed house, or one of a house that is gone for good.
        const next = { ...randomHouse(rng, rng.int(0, 3), 0), id: rng.pick([`added-${seed}-${n}`, ...all.map(({ id }) => id), ...gone]) };
        const { ok, id } = store.add(next);
        assert.ok(ok);
        assert.equal(id === next.id, !gone.has(next.id) && !all.some((other) => other.id === next.id));
        put({ id, house: { ...next, id }, text: toJSON({ ...next, id }) });
        open = id;
      } else if (kind === 'edit' && one) {
        const { next } = randomEdit(rng, one.house ?? { ...a, id: one.id });
        assert.deepEqual(edit(store, next), one.house ? OK : { ok: false, problem: 'damaged' });
        if (one.house) {
          put({ id: one.id, house: next, text: toJSON(next) });
          open = one.id;
        }
      } else if (kind === 'open' && one) {
        assert.deepEqual(store.open(one.id), { house: one.house, problem: one.house ? null : 'damaged' });
        if (one.house) open = one.id;
      } else if (kind === 'remove' && one) {
        assert.deepEqual(store.remove(one.id), OK);
        all = all.filter((other) => other !== removed);
        if (removed) gone.add(removed.id);
        removed = one;
      } else if (kind === 'restore') {
        assert.deepEqual(store.restore(), removed ? { ok: true, problem: null, id: removed.id } : { ok: false, problem: 'missing', id: null });
        removed = null;
      } else if (kind === 'reopen') {
        stores = [createStore(storage), createStore(storage)];
      } else if (kind === 'damage' && one && storage.data.has(keyOf(one.id)) && rng.next() < 0.3) {
        store.restore(); // also makes sure that the old house is taken over
        removed = null;
        const key = keyOf(one.id);
        storage.data.set(key, storage.data.get(key).slice(0, -rng.int(1, 40)));
        all[all.indexOf(one)] = { id: one.id, house: null };
      } else if (kind === 'old app') {
        const next = old && rng.next() < 0.7 ? changed(old, `Old ${n}`) : { ...c, id: `old-${seed}-${n}`, name: `Old ${n}` };
        storage.data.set(OLD, toJSON(next));
        const same = live().findLast((other) => oldTexts.get(other.text) === next.id);
        const taken = { house: next, text: toJSON(next) };
        oldTexts.set(taken.text, next.id);
        if (same) put({ ...taken, id: same.id, house: { ...next, id: same.id } });
        else if (!all.some(({ id }) => id === next.id) && !gone.has(next.id)) put({ ...taken, id: next.id });
        else {
          const { id } = store.list().houses.find((entry) => !all.some((other) => other.id === entry.id));
          put({ ...taken, id, house: { ...next, id } });
        }
        old = next;
        // An older text that was seen before is covered elsewhere, so each one is seen here.
        store.restore();
        removed = null;
      }
      const label = `seed ${seed}, step ${n}, ${kind}`;
      for (const reader of [store, createStore(storage)]) {
        const listed = reader.list().houses.map(({ id, house: found, problem }) => [id, found, problem]);
        assert.deepEqual(listed, live().map(({ id, house: want }) => [id, want, want ? null : 'damaged']), label);
        const { house: kept = null, id = null } = reader.removed() ?? {};
        assert.deepEqual([id, kept], [removed?.id ?? null, removed?.house ?? null], label);
        const current = live().find((other) => other.id === open) ?? live().findLast((other) => other.house) ?? live().at(-1);
        assert.deepEqual(reader.load(), { house: current?.house ?? null, problem: current && !current.house ? 'damaged' : null }, label);
      }
    }
  }
  for (const kind of ['make', 'edit', 'open', 'remove', 'restore', 'reopen', 'damage', 'old app', 'add']) assert.ok(counts[kind] > 100, kind);
});
