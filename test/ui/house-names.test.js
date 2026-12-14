// The same house has to have the same name wherever My houses shows it. Plays many small games with the real
// session, store and screen on a stand-in for the page, and compares all places at the same moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHousesScreen } from '../../src/ui/houses.js';
import { createSession } from '../../src/ui/session.js';
import { WORDS } from '../../src/ui/words.js';
import { createStore } from '../../src/model/store.js';
import { addRoom, createHouse } from '../../src/model/house.js';
import { toJSON } from '../../src/model/save.js';
import { memory, random } from '../model/helpers.js';
import { hold } from './hold.js';

const links = [];

class Part extends EventTarget {
  constructor(tag) {
    super();
    Object.assign(this, { tag, children: [], attrs: {}, style: {}, className: '', textContent: '' });
  }
  append(...parts) { this.children.push(...parts); }
  replaceChildren(...parts) { this.children = parts; }
  setAttribute(k, v) { this.attrs[k] = v; }
  focus() {}
  blur() {}
  select() {}
  click() { links.push(this.attrs.download); }
  *all() { yield this; for (const c of this.children) yield* c.all(); }
}
globalThis.document = { createElement: (tag) => new Part(tag) };
globalThis.window = new EventTarget();

const inside = (part, name) => [...part.all()].filter((p) => p.className.split(' ').includes(name));
const text = (part, name) => inside(part, name)[0]?.textContent;
const spoken = (part, label) => [...part.all()].find((p) => p.attrs['aria-label'] === label);
const tap = (part) => part.dispatchEvent(new Event('click'));

function open(storage) {
  const view = {
    setHouse() {}, setSelection() {}, frameHouse() {}, frameRoom() {}, panBy() {}, zoomBy() {}, setMode() {}, setBusy() {}, setWalker() {}, setTime() {}, setPets() {}, preview() {},
    toScreen: (x, z) => ({ x, y: z }), buildScale: () => 8, pick: () => ({ x: 0, z: 0 }),
  };
  const session = createSession({
    view, store: createStore(storage), clearArea: () => ({ x0: 4, y0: 68, x1: 316, y1: 492 }), say() {}, tell() {}, letGo() {}, report: (e) => { throw e; },
  });
  session.start();
  const screen = createHousesScreen({ session: () => session, press: (act) => () => act(), lock() {}, tell() {}, untell() {} });
  return { session, screen, page: screen.node };
}

const NAMES = {
  plain: ['My house', 'Blue'],
  'ends in a number': ['My house 2', 'My house 3', 'Blue 2 2'],
  emoji: ['🏰', '👨‍👩‍👧‍👦'.repeat(8)],
  'as long as can be typed': ['x'.repeat(24), 'हि'.repeat(24), 'é'.repeat(24)],
  'signs and spaces': ['a/b\\c:d', '<b>&amp;</b>', 'No.1!'],
  'no name': [''],
};
const ENDINGS = ['nothing', 'removed here', 'removed in another tab', 'not saved', 'empty and new'];

test('a house has the same name on its card, on every button, in every question and in its file name', (t) => {
  const rng = random(24);
  const seen = {};
  const count = (what) => { seen[what] = (seen[what] ?? 0) + 1; };
  const same = (what, a, b) => { count(what); assert.equal(a, b, what); };
  let now = Date.UTC(2026, 0, 1);
  const real = Date.now;
  Date.now = () => ++now;
  for (let game = 0; game < 400; game++) {
    const storage = memory();
    const store = createStore(storage);
    const some = Array.from({ length: rng.int(1, 3) }, () => rng.pick(Object.keys(NAMES)));
    const pool = some.map((kind) => rng.pick(NAMES[kind]));
    for (const kind of some) count(kind);
    const ids = Array.from({ length: rng.int(2, 6) }, (_, n) => `h${n}`);
    for (const id of ids) {
      // A name that is not there comes from a file made by hand; the screen has words for it.
      const house = { ...addRoom(createHouse({ id }), rng.pick(['bedroom', 'kitchen'])).house, name: rng.pick(pool) };
      if (house.name) store.save(house);
      else storage.setItem(`crea-live.house.${id}`, `${++now * 1000} 0000 {"name":7}`);
    }
    if (rng.next() < 0.3) {
      storage.setItem('crea-live.house.broken', `${++now * 1000} 0000 {"name":${JSON.stringify(rng.pick(pool))}}`);
      count('unreadable');
    }
    const old = { ...createHouse({ id: 'old' }), name: 'My house' };
    if (rng.next() < 0.3) storage.setItem('crea-live.backup', toJSON(old));
    const { session, screen, page } = open(storage);
    const readable = session.houses().houses.filter((h) => h.house && h.kept);
    if (!readable.length) continue;
    const target = rng.pick(readable);
    if (rng.next() < 0.7) session.openHouse(target.id);
    const ending = rng.pick(ENDINGS);
    count(ending);
    if (ending === 'removed here') session.removeHouse(target.id);
    if (ending === 'removed in another tab') createStore(storage).remove(session.house.id);
    if (ending === 'empty and new') session.newHouse();
    if (ending === 'not saved') {
      storage.setQuota(0);
      session.addRoom('bathroom');
    }

    screen.open();
    const { houses, removed } = session.houses();
    const cards = () => inside(page, 'house');
    const names = cards().map((card) => text(card, 'house-name'));
    assert.equal(names.length, houses.length);
    assert.equal(new Set(names).size, names.length, 'every card has a name of its own');
    const label = new Map(houses.map(({ id }, n) => [id, names[n]]));
    const back = inside(page, 'bring-back')[0];
    const backName = back && text(back, 'words').slice(WORDS.bringBack.length + 1);
    assert.equal(!!back, !!removed);
    if (removed && label.has(removed.id)) same('Bring back, for a house that is still on the screen', backName, label.get(removed.id));
    else if (removed) {
      count('Bring back, for one that is not');
      assert.ok(!names.includes(backName), 'not the name of another house');
    }

    houses.forEach((entry, n) => {
      const bin = spoken(cards()[n], WORDS.remove);
      if (bin) {
        tap(bin);
        same('the question', text(inside(page, 'ask')[0], 'house-name'), names[n]);
        if (removed) same('the last chance', inside(page, 'houses-words').at(-1).textContent, WORDS.lastChance(backName));
        tap(spoken(page, WORDS.keepIt));
      }
      const pencil = spoken(cards()[n], 'Change the name');
      if (pencil) {
        tap(pencil);
        // The one place with the name of the house itself: what is in the box is stored.
        same('the box, with its own name', inside(page, 'name-input')[0].value, entry.name);
        tap(spoken(page, 'Go back'));
      }
    });

    const forParents = spoken(page, WORDS.grownUps);
    hold((type) => forParents.dispatchEvent(new Event(type)));
    const rows = inside(page, 'copy-save');
    const offered = houses.filter(({ house }) => house);
    assert.equal(rows.length, offered.length);
    const files = new Map();
    rows.forEach((row, n) => {
      const { id, name } = offered[n];
      same('the button to save a copy', text(row, 'words'), WORDS.saveCopy(label.get(id)));
      same('the same, read aloud', row.attrs['aria-label'], WORDS.saveCopy(label.get(id)));
      links.length = 0;
      tap(row);
      assert.equal(links.length, 1);
      const signs = (s) => s.replace(/[^\p{L}\p{M}\p{N}-]+/gu, ' ').trim();
      // Letters that are left out are named in the docs, and so is the middle of a long name.
      const plain = signs(label.get(id)) || 'house';
      const file = links[0].slice('Crea-live '.length, -'.json'.length);
      if (Array.from(plain).length <= 40) same('the file, with the whole name', file, plain);
      else {
        count('the file, with a shortened name');
        assert.ok(plain.startsWith(Array.from(file).slice(0, 30).join('')) && plain.endsWith(Array.from(file).slice(-10).join('')), file);
      }
      for (const other of files.get(name) ?? []) {
        count('files of houses with the same name');
        assert.notEqual(file, other, 'houses with the same name get different files');
      }
      files.set(name, [...(files.get(name) ?? []), file]);
    });
    for (const row of inside(page, 'older')) same('an older copy, with its own name', text(row, 'words'), WORDS.openOlder(old.name));
  }
  Date.now = real;
  const least = {
    'the question': 1000, 'the last chance': 200, 'the box, with its own name': 1000, 'the button to save a copy': 1000, 'the same, read aloud': 1000,
    'the file, with the whole name': 800, 'the file, with a shortened name': 100, 'files of houses with the same name': 500,
    'Bring back, for a house that is still on the screen': 30, 'Bring back, for one that is not': 30, 'an older copy, with its own name': 50, unreadable: 50,
  };
  for (const kind of [...Object.keys(NAMES), ...ENDINGS]) least[kind] = 30;
  for (const [what, n] of Object.entries(least)) assert.ok(seen[what] >= n, `${what}: only ${seen[what]}`);
  t.diagnostic(Object.entries(seen).map(([what, n]) => `${what}: ${n}`).join(', '));
});
