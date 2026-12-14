// Copies of houses in files: what is written, what is read, and what opening one does to the houses here.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveObjectURL } from 'node:buffer';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readCopy, saveCopy } from '../../src/ui/copies.js';
import { createSession } from '../../src/ui/session.js';
import { WORDS } from '../../src/ui/words.js';
import { createStore } from '../../src/model/store.js';
import { createStore as createFirstStore } from '../model/fixtures/first-store.js';
import { fromJSON, toJSON } from '../../src/model/save.js';
import { addItem, addRoom, createHouse, rotateItem } from '../../src/model/house.js';
import { ITEMS, PAINTS, PATTERNS, ROOM_TYPES } from '../../src/model/catalog.js';
import { memory, plan, random, randomEdit, randomHouse } from '../model/helpers.js';

const LIMIT = 512_000;
const keyOf = (id) => `crea-live.house.${id}`;
const released = readFileSync(new URL('../model/fixtures/save-v1.json', import.meta.url), 'utf8');

// --- the file ---

const links = [];
globalThis.document = {
  createElement: (tag) => ({ tag, setAttribute(k, v) { this[k] = v; }, append() {}, click() { links.push(this); } }),
};

/** Saves a copy and gives the file as the phone keeps it; null when there is none. */
async function download(house) {
  links.length = 0;
  const problem = saveCopy(house);
  assert.equal(links.length, problem ? 0 : 1);
  if (problem) {
    assert.equal(problem, 'too-big');
    return null;
  }
  const [{ tag, href, download: name }] = links;
  assert.equal(tag, 'a');
  const blob = resolveObjectURL(href);
  assert.equal(blob.type, 'application/json');
  return new File([await blob.arrayBuffer()], name);
}

const sized = (size) => {
  const file = { size, reads: 0, text: async () => { file.reads++; return 'text'; } };
  return file;
};

const NAMES = [
  'My house', 'Zoë’s “Castle”', `"'\`<b>&amp;</b>`, 'a/b\\c:d*e?f|g', '../../etc', '.hidden', '🏰👨‍👩‍👧‍👦🇳🇱', 'Ηouse 家 منزل', ' spaces ', '\u0000\n\t\u202Egnp', '\uD83C', 'e\u0301'.repeat(24),
  'x'.repeat(500), '👨‍👩‍👧‍👦'.repeat(24), '𝒳'.repeat(250), 'CON', '%2F%00', '__proto__',
];

test('a house that is saved as a file and opened again is the same house, whatever is in it and whatever its name', async () => {
  const rng = random(11);
  const seen = new Set();
  const houses = [createHouse({ id: 'empty' }), createHouse({ id: 'x'.repeat(100) }), fromJSON(released)];
  for (let n = 0; n < 200; n++) {
    let house = randomHouse(rng, rng.int(1, 6), rng.int(0, 12));
    for (let i = 0; i < 6; i++) house = randomEdit(rng, house).next;
    houses.push({ ...house, id: `h${n}`, name: NAMES[n % NAMES.length] });
  }
  // Every kind of room and furniture at least once, turned every way.
  for (const { id } of ROOM_TYPES) for (const { kind } of ITEMS) {
    const { house, id: item } = addItem(addRoom(createHouse(), id).house, kind, 'r1');
    let turned = house;
    for (let i = 0; i < 4 && item; i++) houses.push((turned = rotateItem(turned, item)));
  }
  // Every size, and all paint and patterns on walls and floors.
  for (let w = 3; w <= 12; w++) for (let d = 3; d <= 12; d++) {
    const base = plan([[0, 0, w, d]]);
    const [wall, floor] = [PAINTS[w % PAINTS.length].id, PAINTS[d % PAINTS.length].id];
    const [wallPattern, floorPattern] = [PATTERNS[w % PATTERNS.length].id, PATTERNS[d % PATTERNS.length].id];
    houses.push({ ...base, rooms: [{ ...base.rooms[0], wall, floor, wallPattern, floorPattern }] });
  }
  for (const house of houses) {
    const { text, problem } = await readCopy(await download(house));
    assert.equal(problem, null);
    assert.deepEqual(fromJSON(text), fromJSON(toJSON(house)));
    assert.deepEqual({ ...fromJSON(text) }, { ...house });
    for (const room of house.rooms) for (const key of ['type', 'wall', 'floor', 'wallPattern', 'floorPattern', 'w', 'd']) seen.add(`${key} ${room[key]}`);
    for (const item of house.items) seen.add(`${item.kind} turned ${item.rot}`);
  }
  const ids = (list) => list.map(({ id }) => id);
  const sizes = Array.from({ length: 10 }, (_, n) => n + 3);
  const forms = { type: ids(ROOM_TYPES), wall: ids(PAINTS), floor: ids(PAINTS), wallPattern: ids(PATTERNS), floorPattern: ids(PATTERNS), w: sizes, d: sizes };
  for (const { kind } of ITEMS) forms[`${kind} turned`] = [0, 1, 2, 3];
  assert.deepEqual([...seen].sort(), Object.entries(forms).flatMap(([what, all]) => all.map((one) => `${what} ${one}`)).sort());
});

test('the file has a name that can be read and that every phone takes', async () => {
  for (const name of NAMES) {
    const file = (await download({ ...createHouse(), name })).name;
    assert.match(file, /^Crea-live [\p{L}\p{M}\p{N}-]+( [\p{L}\p{M}\p{N}-]+)*\.json$/u, JSON.stringify(name));
    assert.ok(Buffer.byteLength(file) <= 255, file);
    assert.equal(file, Buffer.from(file).toString(), 'no half characters');
  }
  for (const [name, file] of [
    ['My house', 'Crea-live My house.json'], ['Zoë’s “Castle”', 'Crea-live Zoë s Castle.json'], ['a/b\\c', 'Crea-live a b c.json'],
    ['🏰', 'Crea-live house.json'], ['❤\uFE0F', 'Crea-live \uFE0F.json'], ['a-b', 'Crea-live a-b.json'], ['a  b', 'Crea-live a b.json'], ['a !? b', 'Crea-live a b.json'], [' !a! ', 'Crea-live a.json'],
    ['😀'.repeat(30), 'Crea-live house.json'], ['y'.repeat(41), `Crea-live ${'y'.repeat(40)}.json`], ['कि'.repeat(20), `Crea-live ${'कि'.repeat(20)}.json`], [`${'कि'.repeat(20)}ab`, `Crea-live ${'कि'.repeat(19)}ab.json`],
    ['家', 'Crea-live 家.json'], ['x'.repeat(500), `Crea-live ${'x'.repeat(40)}.json`], [`${'x'.repeat(50)}yz 12`, `Crea-live ${'x'.repeat(30)}xxxxxyz 12.json`],
  ]) assert.equal((await download({ ...createHouse(), name })).name, file);
  // Houses that get the same file name in spite of their different names.
  const long = `${'x'.repeat(45)} 2 2 2 2 2`;
  for (const [one, other] of [['No.1', 'No 1!'], [long, `${long} 2`]]) {
    assert.equal((await download({ ...createHouse(), name: one })).name, (await download({ ...createHouse(), name: other })).name);
  }
});

test('a file over 500 KB is refused without reading it; one of exactly that size is read', async () => {
  const [most, over, huge] = [LIMIT, LIMIT + 1, 5e9].map(sized);
  assert.deepEqual(await readCopy(most), { text: 'text', problem: null });
  for (const file of [over, huge]) {
    assert.deepEqual(await readCopy(file), { text: null, problem: 'too-big' });
    assert.equal(file.reads, 0);
  }
  assert.equal(most.reads, 1);
});

test('a file that cannot be read is told apart', async () => {
  for (const text of [async () => { throw new DOMException('gone', 'NotReadableError'); }, () => { throw new Error('no'); }]) {
    assert.deepEqual(await readCopy({ size: 9, text }), { text: null, problem: 'unreadable' });
  }
});

test('a copy that would be too big to open is not saved, down to the byte', async () => {
  const rooms = [];
  for (let x = -200; x + 3 <= 200; x += 3) for (let z = -200; z + 3 <= 200; z += 3) rooms.push([x, z, 3, 3]);
  let count = 1;
  const big = (name) => ({ ...plan(rooms.slice(0, count)), nextId: 1e6, name });
  const size = (house) => Buffer.byteLength(toJSON(house));
  while (size(big('x')) < LIMIT - 400) count += Math.max(1, Math.floor((LIMIT - 400 - size(big('x'))) / 200));
  const spare = LIMIT - size(big('x'));
  assert.ok(spare > 0 && spare < 498);
  const most = big('x'.repeat(1 + spare));
  assert.equal(size(most), LIMIT);
  const { text } = await readCopy(await download(most));
  assert.deepEqual({ ...fromJSON(text) }, most);
  assert.equal(await download(big('x'.repeat(2 + spare))), null);
});

// docs/ARCHITECTURE.md, "Copies in files": what saveCopy gives.
test('a browser that refuses to make or take the file is a failure and not a surprise', (t) => {
  const refuse = () => { throw new Error('no'); };
  links.length = 0;
  t.mock.method(URL, 'createObjectURL', refuse);
  assert.equal(saveCopy(copy), 'failed');
  t.mock.restoreAll();
  t.mock.method(document, 'createElement', () => ({ setAttribute() {}, append() {}, click: refuse }));
  assert.equal(saveCopy(copy), 'failed');
  t.mock.restoreAll();
  assert.deepEqual([links.length, saveCopy(copy), links.length], [0, null, 1]);
  assert.throws(() => saveCopy(copy, null), TypeError, 'a mistake in the app is not taken for that');
});

const sources = new URL('../../src/', import.meta.url);

/**
 * What in a piece of code could reach outside the app, as far as its text shows: whole lines with a name that has to
 * do with addresses or sending, what is asked of the window and the page by name, the things made with `new`, and the
 * elements and attributes. Code that hides what it does on purpose can get past it.
 */
function reaches(code) {
  // Only comments on lines of their own are left out, because a text in the code can have the signs of a comment too.
  const text = code.replace(/^[ \t]*(\/\*[^]*?\*\/|\/\/.*$)/gm, '');
  const sending = /\b(navigator|location|fetch|XMLHttpRequest|sendBeacon|WebSocket|WebTransport|EventSource|RTCPeerConnection|postMessage|BroadcastChannel|clipboard|execCommand|eval|Function|Worker|Image|Audio|\w*Loader|innerHTML|outerHTML|insertAdjacentHTML|cookie|requestSubmit|show\w*Picker|clipboardData|dataTransfer|setHTMLUnsafe)\b|\b(import|url)\s*\(|\.submit\b|(?<![.\w])(open|print)\s*\(/;
  const addresses = /\b(href|src|srcset|srcdoc|action|formaction|ping|poster|mailto|sms|tel|https?)\b|(?<![.\w])el\(\s*["'`](a|form)["'`]/i;
  const found = new Set();
  for (const line of text.split('\n')) {
    const whole = /(?<![.\w])(window|document|globalThis|self)\b(?!\s*(\?\.|\.)\s*\w)/; // handed on, or asked in a way that hides the name
    if (sending.test(line) || addresses.test(line) || whole.test(line)) found.add(line.trim());
  }
  for (const [, owner, member] of text.matchAll(/(?<![.\w])(window|document|globalThis|self)\s*(?:\?\.|\.)\s*(\w+)/g)) found.add(`${owner}.${member}`);
  // Things the browser makes; the ones of the app and of three.js are imported or declared.
  const own = new Set([...text.matchAll(/\bimport\s*\{([^}]*)\}/g)].flatMap((m) => m[1].split(',').map((name) => name.trim().split(/\s+as\s+/).at(-1))));
  for (const [, name] of text.matchAll(/\bclass\s+(\w+)/g)) own.add(name);
  for (const [, made] of text.matchAll(/\bnew\s+([\w.]+)\s*\(/g)) if (!own.has(made)) found.add(`new ${made}`);
  for (const [, tag] of text.matchAll(/(?<![.\w])el\(\s*([^,)]+)/g)) found.add(`<${tag}>`);
  for (const [, tag] of text.matchAll(/\bcreateElement(?:NS)?\s*\(\s*([^)]*)/g)) found.add(`createElement ${tag}`);
  for (const [, key] of text.matchAll(/\bsetAttribute(?:NS)?\s*\(\s*([^,]*)/g)) found.add(`attribute ${key}`);
  return found;
}

const KNOWN = [
  "<'a'>",
  "<'button'>",
  "<'div'>",
  "<'form'>",
  "<'h2'>",
  "<'h3'>",
  "<'input'>",
  "<'nav'>",
  "<'p'>",
  "<'section'>",
  "<'span'>",
  '<tag>',
  "attribute 'aria-current'",
  "attribute 'aria-label'",
  "attribute 'aria-pressed'",
  "attribute 'color'",
  "attribute 'normal'",
  "attribute 'position'",
  "attribute 'type'",
  "attribute 'uv'",
  'attribute k',
  "const form = el('form', 'name-form', {}, input, ok);",
  'const workers = navigator.serviceWorker; // missing on pages without https',
  'const { storage } = navigator;',
  'createElement tag',
  'document.addEventListener',
  'document.body',
  'document.createElement',
  'document.getElementById',
  'document.hidden',
  "el('a', '', { href: URL.createObjectURL(file), download }).click();",
  'export function startOffline({ navigator, document, now = Date.now }) {',
  'for (const at of [b, window]) for (const name of ends) at.addEventListener(name, end, true);',
  'for (const at of [b, window]) for (const name of ends) at.removeEventListener(name, end, true);',
  'globalThis.devicePixelRatio',
  'globalThis.document',
  "if (navigator.standalone === false) parts.push(el('p', 'houses-words home-first', { text: WORDS.homeFirst }));",
  'new Blob',
  'new Error',
  'new Float32Array',
  'new Float64Array',
  'new Int32Array',
  'new Intl.Segmenter',
  'new Map',
  'new ResizeObserver',
  'new Set',
  'new Uint16Array',
  'new Uint32Array',
  'new Uint8Array',
  'new WeakMap',
  'new WeakSet',
  'open(id) {',
  'startOffline(window);',
  'window.addEventListener',
  'window.localStorage',
  'window.scrollTo',
];

// docs/ARCHITECTURE.md, "Copies in files": it is a download and nothing else.
test('a copy only becomes a download: the ways out of the app that this test knows are not in the code, apart from the ones listed', () => {
  const files = readdirSync(fileURLToPath(sources), { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory()).map((entry) => `${entry.parentPath}/${entry.name}`);
  assert.deepEqual(files.filter((file) => !file.endsWith('.js')), [], 'only these are looked at');
  assert.ok(files.length > 30);
  const found = new Set(files.flatMap((file) => [...reaches(readFileSync(file, 'utf8'))]));
  assert.deepEqual([...found].sort(), KNOWN, 'look whether the new thing can send a house, and what docs/ARCHITECTURE.md says about that');
  // And it would be noticed if there were more.
  for (const way of [
    "location.href = 'mailto:?body=' + text;", 'location = to;', 'window.location.assign(to);', "window['loca' + 'tion'] = to;", 'document.location = to;',
    "el('a', '', { href: `mailto:?body=${text}` }).click();", "el('a', '', props).click();", "link.setAttribute('href', to);", 'link.href = to;', "const link = document.createElement('a');",
    'window.open(to);', 'open(to);', 'const { open: show } = window; show(to);', 'globalThis.open(to);', 'globalThis?.[name](to);',
    "new Image().src = 'x.png?' + text;", 'picture.src = to;', "el('img', '', { SRC: to });", "b.style.background = `url(${to})`;", 'new Audio(to);', 'new TextureLoader().load(to);',
    "el('form', '', { action: to }).submit();", "el('iframe', '', props);", 'page.innerHTML = text;', 'import(to);', 'new Function(text)();',
    'navigator.share({ text });', "navigator?.['share']?.({ text });", 'navigator.clipboard.writeText(text);', 'navigator.sendBeacon(to, text);', 'fetch(to);', 'new WebSocket(to);', 'new Request(to);', 'window.print();', 'print();', 'showSaveFilePicker(options);', "e.clipboardData.setData('text', text);", 'e.dataTransfer.setData(type, text);',
    "const some = '.json,image/*';\nlocation.href = to;\n/* more */", "say('a // b'); location.href = to;",
  ]) assert.ok([...reaches(way)].some((use) => !KNOWN.includes(use)), way);
});

// --- opening ---

/** Storage that can fail: 'full' and 'throws' for writes, 'blocked' for everything. */
function shared() {
  const storage = memory();
  const no = () => { throw new Error('no'); };
  const out = { data: storage.data, used: storage.used, setQuota: storage.setQuota, fails: null };
  for (const name of ['getItem', 'key']) out[name] = (...args) => (out.fails === 'blocked' ? no() : storage[name](...args));
  for (const name of ['setItem', 'removeItem']) {
    out[name] = (...args) => {
      if (out.fails === 'full' && name === 'setItem') throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      return out.fails && out.fails !== 'full' ? no() : storage[name](...args);
    };
  }
  return Object.defineProperty(out, 'length', { get: () => (out.fails === 'blocked' ? no() : storage.length) });
}

const home = (id, name, ...types) => types.reduce((h, type) => addRoom(h, type).house, createHouse({ id, name }));

function openTab(storage, change = (store) => store) {
  const t = { told: [], errors: [], drawn: null };
  const view = {
    setHouse: (h) => { t.drawn = h; },
    setSelection() {}, frameHouse() {}, frameRoom() {}, panBy() {}, zoomBy() {}, setMode() {}, setBusy() {}, setWalker() {}, setTime() {}, setPets() {}, preview() {},
    toScreen: (x, z) => ({ x: 100 + x * 8, y: 200 + z * 8 }), buildScale: () => 8, pick: (x, y) => ({ x, z: y }),
  };
  t.session = createSession({
    view, store: change(createStore(storage)), clearArea: () => ({ x0: 4, y0: 68, x1: 316, y1: 492 }),
    say() {}, tell: (text) => t.told.push(text), report: (e) => t.errors.push(e),
  });
  t.session.start();
  return t;
}

/** Houses A and B with B open, and one tab per `count`. */
function rig(count = 1) {
  const storage = shared();
  const store = createStore(storage);
  for (const house of [home('a', 'A', 'kitchen'), home('b', 'B', 'bedroom')]) assert.ok(store.save(house).ok);
  return [storage, ...Array.from({ length: count }, () => openTab(storage))];
}

const list = (storage) => createStore(storage).list().houses;
const names = (storage) => list(storage).map(({ name }) => name);
/** Everything that is stored, apart from the note which house is open. */
const kept = ({ data }) => [...data].filter(([key]) => key !== 'crea-live.open');
const bare = ({ id, ...house }) => house;
const copy = home('c', 'Copy', 'living', 'bathroom');
const unsaved = (storage, t) => {
  storage.fails = 'throws';
  t.session.addRoom('bathroom');
  storage.fails = null;
  t.told.length = 0;
  assert.equal(t.session.state.saveOk, false);
};

test('a copy with a free id keeps it, opens like any other house and is last in the list', () => {
  const [storage, t] = rig();
  t.session.addRoom('kitchen');
  const before = kept(storage);
  assert.equal(t.session.openCopy(toJSON(copy)), true);
  assert.deepEqual({ ...t.session.house }, { ...copy });
  assert.equal(t.drawn, t.session.house);
  const { canUndo, canRedo, sel, tool, saveOk } = t.session.state;
  assert.deepEqual([canUndo, canRedo, sel, tool, saveOk, t.told], [false, false, null, 'rooms', true, []]);
  assert.deepEqual(names(storage), ['A', 'B', 'Copy']);
  assert.deepEqual(kept(storage).slice(0, before.length), before);
  t.session.addRoom('kitchen');
  assert.deepEqual(openTab(storage).session.house, t.session.house, 'it is the one to start with, with what was built since');
});

test('a copy never goes over a house: with an id that is taken, or was once, it gets a new one', () => {
  const [storage, t] = rig();
  for (const id of ['late', 'last']) {
    createStore(storage).save(home(id, id, 'bedroom'));
    createStore(storage).remove(id);
  }
  storage.data.set(keyOf('broken'), '5 0000 {oops');
  assert.match(storage.data.get(keyOf('late')), / gone$/, 'only the note of a house removed before the last one');
  for (const id of ['a', 'b', 'late', 'last', 'broken']) {
    t.session.openHouse('b');
    const before = kept(storage);
    const count = list(storage).length;
    assert.equal(t.session.openCopy(toJSON({ ...copy, id })), true, id);
    assert.notEqual(t.session.house.id, id);
    assert.deepEqual(bare(t.session.house), bare(copy));
    assert.deepEqual(kept(storage).slice(0, before.length), before, id);
    assert.equal(list(storage).length, count + 1);
    assert.deepEqual(list(storage).at(-1).house, t.session.house);
  }
  assert.deepEqual(t.told, []);
  assert.equal(createStore(storage).removed().id, 'last', 'the removed house can still come back');
});

test('the same file twice gives two houses, also while the first one is open', () => {
  const [storage, t] = rig();
  for (let i = 0; i < 2; i++) assert.equal(t.session.openCopy(toJSON(copy)), true);
  const found = list(storage).slice(2);
  assert.deepEqual(found.map(({ house }) => bare(house)), [bare(copy), bare(copy)]);
  assert.equal(found[0].id, 'c');
  t.session.addRoom('kitchen');
  assert.deepEqual(list(storage)[2].house, found[0].house, 'the first one does not change along');
});

test('text that is no house is told, and changes nothing, not even for a house that is not saved', () => {
  const texts = [
    ['', 'damaged'], ['{oops', 'damaged'], ['null', 'damaged'], ['[]', 'damaged'], ['{"version":2}', 'damaged'], [toJSON(copy).slice(0, -5), 'damaged'],
    [toJSON(copy).replace('"living"', '"dungeon"'), 'damaged'], ['\uFFFD\uFFFD', 'damaged'], ['{"version":999,"name":"Later"}', 'newer-save'],
    [toJSON(copy).replace('"version":2', '"version":3'), 'newer-save'],
  ];
  for (const [text, problem] of texts) {
    const [storage, t] = rig();
    unsaved(storage, t);
    const before = [...storage.data];
    const { house } = t.session;
    assert.equal(t.session.openCopy(text), false);
    assert.deepEqual(t.told, [WORDS.copy[problem]], text);
    assert.deepEqual([...storage.data], before);
    assert.equal(t.session.house, house);
    assert.deepEqual([t.session.state.canUndo, t.errors], [true, []]);
  }
});

test('what is unsaved in the open house is saved before a copy opens, beside a version from another tab', () => {
  for (const clash of [false, true]) {
    const [storage, a, b] = rig(2);
    unsaved(storage, a);
    if (clash) b.session.addRoom('living');
    const mine = a.session.house;
    assert.equal(a.session.openCopy(toJSON(copy)), true);
    assert.deepEqual(names(storage), clash ? ['A', 'B', 'B', 'Copy'] : ['A', 'B', 'Copy']);
    assert.deepEqual(bare(list(storage)[clash ? 2 : 1].house), bare(mine));
    if (clash) assert.deepEqual(list(storage)[1].house, b.session.house);
    assert.deepEqual(a.told, clash ? [WORDS.twoTabs.changed] : []);
    assert.equal(a.session.state.saveOk, true);
  }
});

test('when the open house cannot be saved it stays, and the copy is not stored either', () => {
  for (const [fails, words] of [['full', WORDS.stay.fullHelp], ['throws', WORDS.stay.unavailable], ['blocked', WORDS.stay.unavailable]]) {
    const [storage, t] = rig();
    unsaved(storage, t);
    const before = [...storage.data];
    const { house } = t.session;
    storage.fails = fails;
    assert.equal(t.session.openCopy(toJSON(copy)), false);
    assert.deepEqual(t.told, [words]);
    assert.deepEqual([...storage.data], before);
    assert.equal(t.session.house, house);
    assert.equal(t.session.state.saveOk, false);
  }
});

test('when a copy cannot be stored nothing changes, the open house stays, and it is told', () => {
  for (const id of ['c', 'b']) for (const [fails, words] of [['full', WORDS.copy.fullHelp], ['throws', WORDS.copy.unavailable]]) {
    const [storage, t] = rig();
    t.session.addRoom('kitchen');
    const before = [...storage.data];
    const { house } = t.session;
    storage.fails = fails;
    assert.equal(t.session.openCopy(toJSON({ ...copy, id })), false);
    assert.deepEqual(t.told, [words]);
    assert.deepEqual([...storage.data], before);
    assert.deepEqual([t.session.house, t.session.state.canUndo, t.session.state.saveOk], [house, true, true]);
    storage.fails = null;
    t.session.addRoom('kitchen');
    assert.deepEqual([list(storage)[1].house, t.told.length], [t.session.house, 1], 'building goes on as before');
    assert.equal(t.session.openCopy(toJSON({ ...copy, id })), true, 'and the same file opens later');
    assert.equal(list(storage).length, 3);
  }
});

test('with storage that cannot be read a copy does not open', () => {
  const [storage, t] = rig();
  const { house } = t.session;
  storage.fails = 'blocked';
  assert.equal(t.session.openCopy(toJSON(copy)), false);
  assert.equal(t.told.length, 1);
  assert.equal(t.session.house, house);
  storage.fails = null;
  assert.deepEqual(names(storage), ['A', 'B']);
});

test('help with a full storage is only given when there is a house to remove', () => {
  const storage = shared();
  const t = openTab(storage);
  storage.fails = 'full';
  assert.equal(t.session.openCopy(toJSON(copy)), false);
  assert.deepEqual(t.told, [WORDS.copy.full]);
});

test('when not one character more fits, the copy takes the room of the removed house, or is refused whole', () => {
  for (const enough of [true, false]) {
    const [storage, t] = rig();
    const spare = home('spare', 'Spare', 'living', 'bathroom', 'kitchen', 'gameroom');
    createStore(storage).save(spare);
    t.session.openHouse('b');
    t.session.removeHouse('spare');
    storage.setQuota(storage.used());
    const before = [...storage.data];
    const text = toJSON(enough ? copy : { ...spare, id: 'n', name: 'x'.repeat(400) });
    assert.equal(t.session.openCopy(text), enough);
    assert.equal(createStore(storage).removed()?.id, enough ? undefined : 'spare');
    if (!enough) assert.deepEqual([[...storage.data], t.told], [before, [WORDS.copy.fullHelp]]);
  }
});

test('a store that throws is reported and told', () => {
  const storage = shared();
  const t = openTab(storage, (store) => ({ ...store, add: () => { throw new Error('no'); } }));
  assert.equal(t.session.openCopy(toJSON(copy)), false);
  assert.deepEqual([t.told, t.errors.length], [[WORDS.copy.unavailable], 1]);
});

test('no copy opens during a walk', () => {
  const [storage, t] = rig();
  t.session.enterWalk();
  const before = [...storage.data];
  assert.equal(t.session.openCopy(toJSON(copy)), false);
  assert.deepEqual([[...storage.data], t.session.house.id, t.session.state.mode], [before, 'b', 'walk']);
});

test('a copy of the house another tab has open comes beside it, and neither tab disturbs the other', () => {
  const [storage, a, b] = rig(2);
  const text = toJSON(a.session.house);
  b.session.addRoom('living');
  const theirs = b.session.house;
  assert.equal(a.session.openCopy(text), true);
  b.session.catchUp();
  assert.equal(b.session.house, theirs);
  a.session.addRoom('bathroom');
  b.session.addRoom('gameroom');
  assert.deepEqual(list(storage).map(({ house }) => house).slice(1), [b.session.house, a.session.house]);
  assert.deepEqual([a.told, b.told], [[], []]);
});

test('a copy of a house that was removed in another tab opens while that one can still be brought back', () => {
  const [storage, a, b] = rig(2);
  const text = toJSON(a.session.house);
  b.session.removeHouse('b');
  assert.equal(a.session.openCopy(text), true);
  assert.notEqual(a.session.house.id, 'b');
  assert.equal(a.session.state.saveOk, true);
  assert.deepEqual(names(storage), ['A', 'B']);
  assert.equal(createStore(storage).removed().id, 'b');
});

test('a copy from the first version of the app opens', () => {
  const [storage, t] = rig();
  assert.equal(t.session.openCopy(released), true);
  assert.deepEqual(list(storage).at(-1).house, fromJSON(released));
});

test('a tab of the first public version that is still open loses nothing: what it saves and puts aside is found', () => {
  const storage = shared();
  const old = createFirstStore(storage);
  const first = home('first', 'First', 'bedroom');
  old.save(first);
  const t = openTab(storage);
  t.session.addRoom('living');
  const mine = t.session.house;
  const aside = home('first', 'Set aside', 'kitchen');
  assert.equal(old.setAside(aside).ok, true);
  const later = home('first', 'Later', 'gameroom');
  old.save(later);
  t.session.catchUp();
  assert.equal(t.session.house, mine);
  assert.deepEqual(names(storage).toSorted(), ['First', 'Later']);
  const { copies, problem } = t.session.olderCopies();
  assert.equal(problem, null);
  assert.deepEqual(copies.map(({ name }) => name), ['Set aside']);
  const before = storage.data.get('crea-live.backup');
  assert.equal(t.session.openCopy(copies[0].save), true);
  assert.deepEqual(bare(t.session.house), bare(aside));
  assert.equal(list(storage).length, 3);
  assert.equal(storage.data.get('crea-live.backup'), before);
  assert.deepEqual(t.session.olderCopies().copies, [], 'it is in the list now');
  assert.deepEqual(t.told, []);
});

test('older copies that cannot be read are a problem and not an error, also from a store that throws', () => {
  const [storage, t] = rig();
  storage.fails = 'blocked';
  assert.deepEqual(t.session.olderCopies(), { copies: [], problem: 'unavailable' });
  const odd = openTab(shared(), (store) => ({ ...store, older: () => { throw new Error('no'); } }));
  assert.deepEqual([odd.session.olderCopies(), odd.errors.length], [{ copies: [], problem: 'unavailable' }, 1]);
});

test('there are words for every way in which opening a copy can fail', () => {
  const problems = ['too-big', 'unreadable', 'damaged', 'newer-save', 'full', 'fullHelp', 'unavailable'];
  assert.deepEqual(Object.keys(WORDS.copy), problems);
  assert.equal(new Set(Object.values(WORDS.copy)).size, problems.length);
  assert.deepEqual(Object.keys(WORDS.noCopy), ['too-big', 'failed'], 'and in which saving one can');
});
