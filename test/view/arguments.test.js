// Calls every function of the view with bad arguments. The list of functions comes from the view itself,
// so one that is missing from the table below fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as entry from '../../src/view/view.js';
import { ViewError } from '../../src/view/errors.js';
import { addItem } from '../../src/model/house.js';
import { bigHouse } from './helpers.js';

const { createView } = entry;
const pet = addItem(bigHouse(3, 6), 'cat', 'r1');
const house = pet.house;
const [room, next] = house.rooms;
const [item] = house.items;

const boom = () => { throw new Error('trap'); };
const throwing = (key) => Object.defineProperty({}, key, { enumerable: true, get: boom });
const hostile = new Proxy({}, { get: boom, has: boom, ownKeys: boom, getPrototypeOf: boom, getOwnPropertyDescriptor: boom });
const revoked = Proxy.revocable([], {});
revoked.revoke();
const cyclic = {};
cyclic.self = cyclic;
const BAD = [cyclic, undefined, null, '', 0, -1, false, true, NaN, Infinity, -Infinity, 'x', '1', 42, 1.5, 10n, Symbol('s'), [], [1], {}, () => {}, new Date(0), hostile, revoked.proxy,
  ...['rooms', 'roomId', 'itemId', 'x', 'length'].map(throwing)];

// What each argument accepts from the list above.
const none = () => false;
const missing = (value) => value == null;
const number = { ok: 1, accepts: Number.isFinite };
const optional = (arg) => ({ ...arg, accepts: (value) => missing(value) || arg.accepts(value) });
const named = (ok) => ({ ok, accepts: none });
const emptyList = (v) => v !== revoked.proxy && Array.isArray(v) && v.length === 0;
const withoutIds = (v) => typeof v === 'object' && v !== hostile && v !== revoked.proxy && !Array.isArray(v) && !Object.hasOwn(v, 'roomId') && !Object.hasOwn(v, 'itemId');
const text = { ok: 'x', accepts: (value) => typeof value === 'string' && value !== '' };
const PET = { itemId: pet.id, x: 1, z: 1, yaw: 1, moving: true };

// For every function its arguments, and for an argument with fields what each field accepts, `among` the others.
const TABLE = {
  setHouse: [{ ...named(bigHouse(2, 3)), fields: { rooms: named([]), items: { ok: [], accepts: emptyList }, version: named(2), id: text } }],
  // Only the ids are read, so an object without them is the same as null.
  setSelection: [{ ok: { roomId: room.id }, accepts: (v) => missing(v) || withoutIds(v), fields: { roomId: optional(text), itemId: optional(text) } }],
  setMode: [named('walk')],
  setTime: [named('night')],
  setPets: [{ ok: [PET], accepts: (v) => missing(v) || emptyList(v) }],
  setBusy: [{ ok: true, accepts: (v) => typeof v === 'boolean' }],
  setWalker: [{ ...named({ x: 1, z: 1, yaw: 1, pitch: 0.1 }), fields: { x: number, z: number, yaw: number, pitch: optional(number) } }],
  preview: [{
    ok: { roomId: room.id, x: 3, z: 3, ok: true }, accepts: missing,
    fields: {
      roomId: text, itemId: { ...text, among: { x: 3, z: 3, ok: true } }, x: number, z: number, ok: { ok: true, accepts: (v) => typeof v === 'boolean' },
    },
  }],
  pick: [number, number],
  toScreen: [number, number],
  panBy: [number, number],
  zoomBy: [{ ok: 1.5, accepts: (v) => Number.isFinite(v) && v > 0 }, number, number],
  frameHouse: [],
  frameRoom: [named(next.id)],
  buildScale: [],
  resize: [],
  render: [],
};

const label = (value) => {
  if (value === hostile || value === revoked.proxy) return 'a hostile proxy';
  return value && typeof value === 'object' ? `an object with ${Object.keys(value)}` : `${typeof value} ${String(value)}`;
};

const queue = []; // animation frames asked for
globalThis.requestAnimationFrame = (fn) => queue.push(fn);
const frame = () => { for (const fn of queue.splice(0)) fn(); };

// A view whose pictures can be compared: what is drawn, where, and with which camera.
function open() {
  const canvas = Object.assign(new EventTarget(), { clientWidth: 375, clientHeight: 600, getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  let picture = null;
  let draws = 0;
  const render = (scene, camera) => {
    draws++;
    const things = [];
    scene.traverseVisible((o) => {
      if (!o.isMesh) return;
      const copies = o.isInstancedMesh ? [o.count, ...o.instanceMatrix.array.slice(0, o.count * 16), ...o.instanceColor.array.slice(0, o.count * 3)] : [];
      things.push([o.name, ...o.matrix.compose(o.position, o.quaternion, o.scale).elements, o.geometry.attributes.position.count, ...copies].join());
    });
    picture = [camera.matrixWorld.elements.join(), camera.projectionMatrix.elements.join(), ...things];
  };
  const view = createView(canvas, () => ({ setPixelRatio() {}, setSize() {}, render }));
  const draw = () => {
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    frame();
    return picture;
  };
  return {
    view, draw, get draws() { frame(); return draws; },
    /** Pictures that also depend on what cannot be seen yet, such as what a new screen size frames again. */
    later() {
      const seen = [draw()];
      Object.assign(canvas, { clientWidth: 600, clientHeight: 375 });
      view.resize();
      seen.push(draw());
      for (const mode of ['walk', 'build']) { view.setMode(mode); seen.push(draw()); }
      return seen;
    },
  };
}

/** Something in every part of the view, to see whether it changes. */
function furnish({ view }) {
  view.setHouse(house);
  view.frameRoom(room.id);
  view.setSelection({ itemId: item.id });
  view.setWalker({ x: 2, z: 2, yaw: 0.5, pitch: 0.2 });
  view.setPets([{ itemId: pet.id, x: 2, z: 2, yaw: 0, moving: false }]);
}

test('the table has every function of the view with all its arguments', () => {
  assert.deepEqual(Object.keys(entry), ['createView']);
  const { view } = open();
  assert.deepEqual(Object.keys(view).sort(), Object.keys(TABLE).sort());
  for (const [name, args] of Object.entries(TABLE)) assert.equal(view[name].length, args.length, name);
});

test('bad arguments are a ViewError with code BAD_INPUT and leave the view as it was', () => {
  let refused = 0;
  for (const [name, args] of Object.entries(TABLE)) {
    const usual = args.map((arg) => arg.ok);
    const calls = args.flatMap((arg, i) => [
      ...BAD.map((value) => [arg, value, value]),
      ...Object.entries(arg.fields ?? {}).flatMap(([key, field]) => BAD.map((value) => [field, value, { ...(field.among ?? arg.ok), [key]: value }, key])),
    ].map(([spec, value, given, key = '']) => ({ good: spec.accepts(value), given: usual.with(i, given), what: `${name}, argument ${i + 1} ${key}: ${label(value)}` })));
    const it = open();
    furnish(it);
    const before = it.draw();
    for (const { given, what } of calls.filter((call) => !call.good)) {
      const { draws } = it;
      assert.throws(() => it.view[name](...given), (e) => e instanceof ViewError && e.code === 'BAD_INPUT', what);
      assert.equal(it.draws, draws, `${what} asks for no picture`);
      assert.deepEqual(it.draw(), before, what);
      refused++;
    }
    const control = open();
    furnish(control);
    assert.deepEqual(it.later(), control.later(), name);
    for (const { given, what } of calls.filter((call) => call.good)) assert.doesNotThrow(() => open().view[name](...given), what);
    if (name !== 'frameRoom') assert.doesNotThrow(() => open().view[name](...usual), name);
  }
  assert.ok(refused > 400, `${refused} refused`);
});

test('every field of a pet is checked, also for a pet that was there before', () => {
  const it = open();
  furnish(it);
  it.view.setMode('walk');
  const before = it.draw();
  const fields = { itemId: none, x: Number.isFinite, z: Number.isFinite, yaw: Number.isFinite, moving: (v) => typeof v === 'boolean' };
  const lists = [
    ...BAD.map((value) => [value]), [, PET], new Proxy([PET], { get: boom }),
    ...Object.entries(fields).flatMap(([key, accepts]) => BAD.filter((v) => !accepts(v) && !(key === 'itemId' && ['x', '1'].includes(v))).map((value) => [PET, { ...PET, [key]: value }])),
  ];
  for (const list of lists) assert.throws(() => it.view.setPets(list), { name: 'ViewError', code: 'BAD_INPUT' });
  assert.deepEqual(it.draw(), before);
});

test('createView itself refuses what is not a canvas', () => {
  for (const value of BAD) assert.throws(() => createView(value), { name: 'ViewError', code: 'BAD_INPUT' }, label(value));
});
