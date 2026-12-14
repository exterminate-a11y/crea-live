import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromJSON, toJSON } from '../../src/model/save.js';
import { createHistory } from '../../src/model/history.js';
import { createHouse, paintRoom } from '../../src/model/house.js';
import { itemKind, ITEMS, PAINTS, PATTERNS, ROOM_TYPES } from '../../src/model/catalog.js';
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

/** The furniture of the first version. Its rooms, paint and limits are the ones of today. */
const FIRST_KINDS = ['bed', 'sofa', 'table', 'lamp', 'toilet', 'arcade'];
const SIZES = Array.from({ length: 10 }, (_, n) => n + 3);
const FAR = 200; // rooms stay this many cells from the middle
const MOST = Number.MAX_SAFE_INTEGER;

/** The first and last half cell where a thing can stand in a square room: a wall takes 0.2. */
function endsFor(kind, rot, size) {
  const { w, d } = itemKind(kind);
  const [x, z] = (rot % 2 ? [d, w] : [w, d]).map((side) => Math.ceil((side / 2 + 0.2) * 2) / 2);
  return [{ x, z }, { x: size - x, z: size - z }];
}

/**
 * Raw saves with every size, paint, pattern, kind of room and furniture, and turn, and with the places of rooms and
 * furniture, names, ids and the number for the next part at their limits and somewhere in between.
 */
function* everyForm(version) {
  const kinds = version === 1 ? FIRST_KINDS : ITEMS.map(({ kind }) => kind);
  const looks = version === 1 ? [null] : PATTERNS.map(({ id }) => id);
  const room = (n, { x = 0, z = 0, w = 12, d = 12, type = 'bedroom', wall = 'snow', floor = 'wood', look = 'plain', under = look }) => ({
    id: `r${n}`, type, x, z, w, d, wall, floor, ...(version === 1 ? {} : { wallPattern: look, floorPattern: under }),
  });
  const save = (rooms, items = [], rest = {}) => ({ version, id: 'form', name: 'Form', nextId: 100, rooms, items, ...rest });
  yield save([]);
  for (const w of SIZES) for (const d of SIZES) {
    // One room in every corner of the land.
    yield save([[-FAR, -FAR], [FAR - w, -FAR], [-FAR, FAR - d], [FAR - w, FAR - d]].map(([x, z], n) => room(n + 1, { x, z, w, d })));
  }
  for (const { id: type } of ROOM_TYPES) for (const { id: wall } of PAINTS) for (const { id: floor } of PAINTS) yield save([room(1, { type, wall, floor })]);
  for (const look of looks) for (const under of looks) if (look) yield save([room(1, { look, under })]);
  for (const kind of kinds) for (const rot of [0, 1, 2, 3]) for (const [x, z] of [[6, 6], [5.5, 6], [6, 5.5], [5.5, 5.5]]) {
    yield save([room(1, {})], [{ id: 'i2', kind, roomId: 'r1', x, z, rot }]);
  }
  for (const w of [5, 12]) for (const kind of kinds) for (const rot of [0, 1, 2, 3]) {
    const [near, far] = endsFor(kind, rot, w);
    for (const x of [near.x, far.x]) for (const z of [near.z, far.z]) yield save([room(1, { w, d: w })], [{ id: 'i2', kind, roomId: 'r1', x, z, rot }]);
  }
  // More rooms with more in them, not in the order of their numbers; a room and a lamp can have the same one.
  const lamp = (n, roomId, x, z) => ({ id: `i${n}`, kind: 'lamp', roomId, x, z, rot: 0 });
  yield save([room(7, {}), room(2, { x: 12 }), room(5, { z: 12 })], [lamp(7, 'r2', 1, 1), lamp(3, 'r7', 1, 1), lamp(9, 'r2', 2, 1)]);
  for (const name of ['x', 'x'.repeat(500), '🏰 "\\\n\u0000 é', '\uD83C', '1.5, 2', '__proto__']) yield save([room(1, {})], [], { name });
  for (const id of ['x', 'x'.repeat(100)]) yield save([], [], { id });
  yield save([], [], { nextId: 1 });
  yield save([room(MOST - 1, {})], [], { nextId: MOST });
}

/** What is in a raw save, to count what was tried. */
function* formsIn(raw) {
  yield `rooms ${raw.rooms.length > 0}`;
  for (const [key, most] of [['name', 500], ['id', 100]]) if ([1, most].includes(raw[key].length)) yield `${key} of ${raw[key].length}`;
  if (raw.nextId === 1 || raw.nextId === MOST) yield `nextId ${raw.nextId}`;
  for (const { type, wall, floor, w, d, x, z, wallPattern, floorPattern } of raw.rooms) {
    yield* [`type ${type}`, `wall ${wall}`, `floor ${floor}`, `w ${w}`, `d ${d}`, `wallPattern ${wallPattern}`, `floorPattern ${floorPattern}`];
    if (x === -FAR) yield 'x first';
    if (z === -FAR) yield 'z first';
    if (x === FAR - w) yield 'x last';
    if (z === FAR - d) yield 'z last';
  }
  if (raw.items.length > 1) yield 'more items';
  for (const { kind, rot, x, z, roomId } of raw.items) {
    const [near, far] = endsFor(kind, rot, raw.rooms.find(({ id }) => id === roomId).w);
    for (const [name, end] of Object.entries({ near, far })) for (const axis of ['x', 'z']) if ({ x, z }[axis] === end[axis]) yield `${kind} turned ${rot} ${name} ${axis}`;
  }
  for (const { kind, rot, x, z } of raw.items) yield* [`${kind} turned ${rot}`, `half x ${x % 1 !== 0}`, `half z ${z % 1 !== 0}`];
}

/** Everything that has to be there, worked out from the catalogue and the limits and not from what was generated. */
function formsOf(version) {
  const first = version === 1;
  const ids = (what, list) => list.map(({ id }) => `${what} ${id}`);
  return [
    ...ids('type', ROOM_TYPES), ...ids('wall', PAINTS), ...ids('floor', PAINTS), ...SIZES.flatMap((n) => [`w ${n}`, `d ${n}`]),
    ...(first ? ['wallPattern undefined', 'floorPattern undefined'] : [...ids('wallPattern', PATTERNS), ...ids('floorPattern', PATTERNS)]),
    ...(first ? FIRST_KINDS : ITEMS.map(({ kind }) => kind)).flatMap((kind) => [0, 1, 2, 3].flatMap((rot) => ['', ' near x', ' near z', ' far x', ' far z'].map((end) => `${kind} turned ${rot}${end}`))),
    ...['x first', 'x last', 'z first', 'z last', 'half x true', 'half x false', 'half z true', 'half z false'],
    ...['name of 1', 'name of 500', 'id of 1', 'id of 100'],
    ...['more items', 'rooms true', 'rooms false', 'nextId 1', `nextId ${MOST}`],
  ].sort();
}

const asToday = (raw) => (raw.version === 1 ? upgraded(JSON.stringify(raw)) : raw);

// docs/ARCHITECTURE.md, "House data (version 2)".
for (const version of [1, 2]) test(`a save of version ${version} opens unchanged with every size, paint, pattern, kind and turn, and at every limit`, () => {
  const seen = new Map();
  for (const raw of everyForm(version)) {
    const house = fromJSON(JSON.stringify(raw));
    assert.deepEqual(house, asToday(raw));
    assert.deepEqual(fromJSON(toJSON(house)), house);
    for (const form of formsIn(raw)) seen.set(form, (seen.get(form) ?? 0) + 1);
  }
  assert.deepEqual([...seen.keys()].sort(), formsOf(version));
});

test('houses as the first version left them after building open unchanged', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const house = randomHouse(random(seed), seed % 8, seed % 8 ? seed : 0, FIRST_KINDS);
    const text = JSON.stringify({ ...house, version: 1, rooms: house.rooms.map(({ wallPattern, floorPattern, ...room }) => room) });
    assert.deepEqual(fromJSON(text), house);
  }
});

/** JSON by hand, with other ways to write the same. */
function written(value, { number = String, text = JSON.stringify, gap = '', list = (keys) => keys }) {
  const part = (inner) => written(inner, { number, text, gap, list });
  if (typeof value === 'number') return number(value);
  if (typeof value === 'string') return text(value);
  if (Array.isArray(value)) return `[${gap}${value.map(part).join(`${gap},${gap}`)}${gap}]`;
  return `{${gap}${list(Object.entries(value)).map(([key, inner]) => `${text(key)}${gap}:${gap}${part(inner)}`).join(`${gap},${gap}`)}${gap}}`;
}

test('the same save written another way, as another program could leave a file, is the same house', () => {
  const ways = {
    'on lines': { gap: '\n  ' },
    'with tabs and other line ends': { gap: ' \t\r\n' },
    'with a decimal part': { number: (n) => (Number.isInteger(n) ? `${n}.0` : `${n}0`) },
    'with an exponent': { number: (n) => n.toExponential() },
    'with a large exponent letter and no plus': { number: (n) => n.toExponential().replace('e+', 'E') },
    'with a minus before nothing': { number: (n) => (n === 0 ? '-0' : String(n)) },
    'with every sign as a number': { text: (s) => `"${Array.from({ length: s.length }, (_, n) => `\\u${s.charCodeAt(n).toString(16).padStart(4, '0')}`).join('')}"` },
    'the other way round': { list: (entries) => entries.toReversed() },
    'with fields nobody knows': { list: (entries) => [['later', [[], 1]], ...entries] },
  };
  for (const [name, way] of Object.entries(ways)) {
    let changed = 0;
    for (const version of [1, 2]) for (const raw of everyForm(version)) {
      const plain = JSON.stringify(raw);
      const text = written(raw, way);
      if (text !== plain) changed++;
      assert.deepEqual(fromJSON(text), asToday(raw), name);
    }
    assert.ok(changed > 1000, `${name}: ${changed}`);
  }
});

test('the first furniture keeps its size, which old saves rely on', () => {
  const sizes = { bed: [1.5, 2.5], sofa: [2.5, 1.5], table: [1.5, 1.5], lamp: [0.5, 0.5], toilet: [1, 1.5], arcade: [1, 1.5] };
  for (const [kind, size] of Object.entries(sizes)) assert.deepEqual([itemKind(kind).w, itemKind(kind).d], size, kind);
});

test('damage in an old save is noticed', () => {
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

// ---- Text from any file ----

test('text that is no house ends in an error from the model, whatever is in it', () => {
  const good = plan([[0, 0, 4, 4], [4, 0, 4, 4]], [['bed', 1, 1, 1.5], ['lamp', 2, 3.5, 3.5]]);
  const text = JSON.stringify(good);
  const deep = (n) => '['.repeat(n) + ']'.repeat(n);
  const fields = { ...good, ...good.rooms[0], ...good.items[0] };
  // Every field, in the house or in its first room or item, holding something monstrous.
  for (const value of [deep(50_000), '1e999', '-1e999', '1e308', '9007199254740993', `"${'x'.repeat(1e6)}"`, `[${'0,'.repeat(1e5)}0]`, '{"__proto__":{"id":"r1"}}']) {
    for (const key of Object.keys(fields)) {
      for (const part of [good, good.rooms[0], good.items[0]]) {
        if (!(key in part)) continue;
        const own = JSON.stringify(part);
        const spoilt = text.replace(own, own.replace(`${JSON.stringify(key)}:${JSON.stringify(part[key])}`, () => `"${key}":${value}`));
        assert.notEqual(spoilt, text, key);
        const expected = part === good && key === 'version' && ['1e308', '9007199254740993'].includes(value) ? 'newer-save' : 'bad-save';
        assert.throws(() => fromJSON(spoilt), code(expected), `${key}: ${value.slice(0, 30)}`);
      }
    }
  }
  for (const junk of [deep(3_000_000), '['.repeat(3_000_000), '\u0000', '\uFEFF', '\uD800', `"${'x'.repeat(3e6)}"`, '%PDF-1.7']) {
    assert.throws(() => fromJSON(junk), code('bad-save'), junk.slice(0, 30));
  }
});

test('__proto__ and unknown keys in a file leave no trace', () => {
  const good = plan([[0, 0, 4, 4]], [['lamp', 1, 1, 1]]);
  const extra = '{"__proto__":{"evil":1,"toString":1},"constructor":{"prototype":{"evil":1}},"evil":[[1]],';
  for (const version of [1, 2]) {
    const text = JSON.stringify({ ...good, version }).replaceAll('{', () => extra);
    const house = fromJSON(text);
    assert.deepEqual(house, good);
    for (const part of [house, house.rooms[0], house.items[0]]) {
      assert.equal(Object.getPrototypeOf(part), Object.prototype);
      assert.equal(part.evil, undefined);
    }
    assert.equal({}.evil, undefined);
  }
  // Fields that only a __proto__ would supply are missing.
  bad(JSON.parse(`{"__proto__":${JSON.stringify(good)}}`));
});

test('the largest house there is space for is read without a freeze', () => {
  const rooms = [];
  for (let x = -200; x + 3 <= 200; x += 3) for (let z = -200; z + 3 <= 200; z += 3) rooms.push([x, z, 3, 3]);
  const large = { ...plan(rooms), nextId: 1e6 };
  const text = JSON.stringify(large);
  const start = performance.now();
  assert.equal(fromJSON(text).rooms.length, 133 * 133);
  // Comparing all pairs of rooms takes several times as long as this.
  assert.ok(performance.now() - start < 1500);
  large.rooms.push({ ...large.rooms.at(-1), id: 'r999999', x: large.rooms.at(-1).x + 1 });
  bad(large);
});

test('a file from a newer version is told apart, whatever else is in it', () => {
  for (const rest of [{}, { rooms: 'other' }, { ...plan([[0, 0, 4, 4]]) }]) {
    assert.throws(() => fromJSON(JSON.stringify({ ...rest, version: 3 })), code('newer-save'));
  }
});
