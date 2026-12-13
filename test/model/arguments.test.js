// Imports every model file and calls every export with bad arguments.
// An export that is missing from the table below fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { ModelError } from '../../src/model/errors.js';
import { createHistory } from '../../src/model/history.js';
import { createStore } from '../../src/model/store.js';
import { createPets } from '../../src/model/pets.js';
import { buildWorld } from '../../src/model/walk.js';
import { toJSON } from '../../src/model/save.js';
import { memory, randomHouse, random, plan } from './helpers.js';

const folder = new URL('../../src/model/', import.meta.url);
const good = randomHouse(random(2), 3, 6);
const [item] = good.items;

const throwing = (key) => Object.defineProperty({}, key, { enumerable: true, get: () => { throw new Error('trap'); } });
const hostile = new Proxy({}, { get: () => { throw new Error('trap'); }, ownKeys: () => { throw new Error('trap'); } });
const cyclic = {};
cyclic.self = cyclic;
const BAD = [undefined, null, '', 0, -1, false, true, NaN, Infinity, -Infinity, 'x', '1', 42, 1.5, 10n, Symbol('s'), [], {}, () => {}, hostile, cyclic,
  ...['id', 'x', 'version', 'kind', 'wall', 'getItem'].map(throwing)];

// What each kind of argument accepts from the list above.
const none = () => false;
const missing = (value) => value == null;
const empty = (value) => value !== null && typeof value === 'object' && value !== hostile && Reflect.ownKeys(value).length === 0 && !Array.isArray(value);
const filled = (value) => typeof value === 'string' && value !== '';
const house = { ok: good, accepts: none };
const roomId = { ok: good.rooms[0].id, accepts: none };
const itemId = { ok: item.id, accepts: none };
const number = { ok: 1, accepts: Number.isFinite };
const optional = (arg) => ({ ...arg, accepts: (value) => missing(value) || arg.accepts(value) });
const named = (ok) => ({ ok, accepts: none });
const options = (ok, accepts = empty) => ({ ok, accepts });

const CONSTANT = 'constant';
const TABLE = {
  'catalog.js': { ROOM_TYPES: CONSTANT, ITEMS: CONSTANT, PAINTS: CONSTANT, PATTERNS: CONSTANT, GROUPS: CONSTANT, roomType: [named('kitchen')], itemKind: [named('bed')], paint: [named('red')], pattern: [named('dots')] },
  'house.js': {
    createHouse: [optional(options({ id: 'a', name: 'b' }))],
    copyHouse: [house, optional({ ok: 'a', accepts: filled })],
    renameHouse: [house, { ok: 'Villa', accepts: filled }],
    addRoom: [house, named('kitchen'), optional(roomId)],
    snapRoom: [house, roomId, number, number],
    moveRoom: [house, roomId, number, number],
    resizeRoom: [house, roomId, options({ w: 4 })],
    removeRoom: [house, roomId],
    addItem: [house, named('lamp'), roomId, optional(number), optional(number)],
    snapItem: [house, itemId, number, number],
    moveItem: [house, itemId, number, number],
    rotateItem: [house, itemId],
    removeItem: [house, itemId],
    paintRoom: [house, roomId, options({ wall: 'red' })],
    itemRect: [house, named(item)],
  },
  'layout.js': { doors: [house], walls: [house], groups: [house], WALL_T: CONSTANT, WALL_H: CONSTANT, DOOR_W: CONSTANT, DOOR_H: CONSTANT },
  'walk.js': { startWalk: [house, optional(roomId)], buildWorld: [house], step: [named(buildWorld(good)), named({ x: 2, z: 2 }), number, number], WALKER_R: CONSTANT },
  'pets.js': {
    createPets: [house, optional(number)],
    stepPets: [named(createPets(good, 1)), { ok: 0.02, accepts: (value) => Number.isFinite(value) && value >= 0 }],
  },
  'history.js': { createHistory: [house] },
  'save.js': { toJSON: [house], fromJSON: [named(toJSON(good))] },
  'store.js': { createStore: [named(memory())] },
};
// Shared by the model files only; their callers pass checked values.
const INTERNAL = ['core.js', 'errors.js'];

const show = (value) => (value === hostile ? 'a hostile proxy' : typeof value === 'symbol' ? 'a symbol' : typeof value === 'bigint' ? '10n' : value === cyclic ? 'a cyclic object' : `${typeof value} ${value && typeof value === 'object' ? Object.keys(value) : String(value)}`);

function sweep(name, call, args) {
  const usual = args.map((arg) => arg.ok);
  call(...usual);
  for (const [i, arg] of args.entries()) {
    for (const value of BAD) {
      const given = usual.with(i, value);
      const label = `${name}, argument ${i + 1}: ${show(value)}`;
      if (arg.accepts(value)) assert.doesNotThrow(() => call(...given), label);
      else assert.throws(() => call(...given), (err) => err instanceof ModelError && typeof err.code === 'string', label);
    }
  }
}

test('every model file and export is in the table', async () => {
  const files = readdirSync(folder).filter((file) => !INTERNAL.includes(file));
  assert.deepEqual(files.toSorted(), Object.keys(TABLE).toSorted());
  for (const file of files) {
    const exported = await import(new URL(file, folder));
    assert.deepEqual(Object.keys(exported).toSorted(), Object.keys(TABLE[file]).toSorted(), file);
    for (const [name, spec] of Object.entries(TABLE[file])) {
      assert.equal(typeof exported[name] === 'function', spec !== CONSTANT, name);
      if (spec !== CONSTANT) assert.ok(spec.length > 0, name);
    }
  }
});

test('code outside the model does not use the internal files, apart from ModelError', () => {
  const root = new URL('../../src/', import.meta.url);
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.js') || file.startsWith('model/')) continue;
    const text = readFileSync(new URL(file, root), 'utf8');
    assert.ok(!text.includes('model/core.js'), file);
    for (const [, names] of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"][^'"]*model\/errors\.js['"]/g)) {
      assert.equal(names.trim().replace(/,$/, ''), 'ModelError', file);
    }
  }
});

test('every export rejects bad arguments with a ModelError', async () => {
  for (const [file, specs] of Object.entries(TABLE)) {
    const exported = await import(new URL(file, folder));
    for (const [name, spec] of Object.entries(specs)) if (spec !== CONSTANT) sweep(name, exported[name], spec);
  }
});

test('history and store methods reject bad arguments', () => {
  sweep('push', (next) => createHistory(good).push(next), [house]);
  const id = { ok: good.id, accepts: filled };
  const specs = { load: [], list: [], older: [], removed: [], restore: [], open: [id], remove: [id], save: [house], setAside: [house], add: [house], news: [house], rename: [id, { ok: 'Villa', accepts: filled }] };
  assert.deepEqual(Object.keys(createStore(memory())).toSorted(), Object.keys(specs).toSorted());
  for (const [name, spec] of Object.entries(specs)) sweep(name, (...args) => createStore(memory())[name](...args), spec);
  for (const name of ['open', 'remove']) sweep(name, (...args) => createStore(memory())[name](...args), [{ ok: 'x'.repeat(100), accepts: filled }]);
  assert.throws(() => createStore(memory()).open('x'.repeat(101)), (err) => err.code === 'bad-argument');
});

test('a store needs every storage method it uses', () => {
  for (const name of ['getItem', 'setItem', 'removeItem', 'key', 'length']) {
    const storage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
    createStore(storage);
    if (name !== 'length') assert.throws(() => createStore({ ...storage, [name]: 1 }), (err) => err.code === 'bad-argument', name);
    delete storage[name];
    assert.throws(() => createStore(storage), (err) => err.code === 'bad-argument', name);
  }
});

test('every option rejects bad values, and null or undefined means not given', async () => {
  const { createHouse, resizeRoom, paintRoom, itemRect } = await import('../../src/model/house.js');
  const { step } = await import('../../src/model/walk.js');
  const id = good.rooms[0].id;
  const text = { ok: 'a', accepts: (value) => missing(value) || filled(value) };
  for (const key of ['id', 'name']) sweep(`createHouse ${key}`, (value) => createHouse({ [key]: value }), [text]);
  for (const key of ['x', 'z', 'w', 'd']) sweep(`resizeRoom ${key}`, (value) => resizeRoom(good, id, { [key]: value }), [optional(number)]);
  for (const key of ['wall', 'floor']) sweep(`paintRoom ${key}`, (value) => paintRoom(good, id, { [key]: value }), [optional(named('red'))]);
  for (const key of ['wallPattern', 'floorPattern']) sweep(`paintRoom ${key}`, (value) => paintRoom(good, id, { [key]: value }), [optional(named('dots'))]);
  for (const key of ['x', 'z']) sweep(`step ${key}`, (value) => step(buildWorld(good), { x: 1, z: 1, [key]: value }, 0, 0), [number]);
  for (const key of ['kind', 'roomId']) sweep(`itemRect ${key}`, (value) => itemRect(good, { ...item, [key]: value }), [named(item[key])]);
  for (const key of ['x', 'z']) sweep(`itemRect ${key}`, (value) => itemRect(good, { ...item, [key]: value }), [number]);
  sweep('itemRect rot', (rot) => itemRect(good, { ...item, rot }), [{ ok: 1, accepts: (value) => value === 0 }]);
  assert.equal(createHouse({ id: null, name: undefined }).name, 'My house');
  assert.throws(() => paintRoom(good, id, { walls: 'red' }), ModelError);
});

test('a hand-made house is checked as strictly as a save', async () => {
  const { doors } = await import('../../src/model/layout.js');
  assert.equal(doors(plan([[0, 0, 4, 4], [4, 0, 4, 4]])).length, 1);
  assert.throws(() => doors(plan([[0, 0, 4, 4], [3, 0, 4, 4]])), (err) => err.code === 'bad-house');
  const copy = structuredClone(good);
  copy.rooms[0].w = 99;
  assert.throws(() => doors(copy), (err) => err.code === 'bad-house');
});
