import test from 'node:test';
import assert from 'node:assert/strict';
import { fillList } from '../../tools/make-sw.mjs';
import { ROOT, V1, V2, createBrowser, createCaches, createServer, swFor } from './browser.js';

const copies = (browser) => [...browser.caches.stores.keys()];
const inCopy = (browser, name = copies(browser)[0]) => [...browser.caches.stores.get(name).keys()].sort();
const urls = (files) => Object.keys(files).map((path) => ROOT + path).sort();

/** A browser that opened version 1 once and has it on the phone. */
async function installed() {
  const server = createServer(V1);
  const browser = createBrowser(server);
  (await browser.open()).close();
  assert.equal(await browser.update(), 'installed');
  return { server, browser };
}

/** Every file of `files` comes from the phone, with the network off. */
async function worksOffline(server, browser, files) {
  server.online = false;
  const page = await browser.open();
  assert.equal(page.html, files['index.html']);
  for (const [path, content] of Object.entries(files)) assert.equal(await page.load(path), content, path);
  page.close();
  server.online = true;
}

test('after one visit the whole app opens without a network', async () => {
  const { server, browser } = await installed();
  assert.equal(copies(browser).length, 1);
  assert.deepEqual(inCopy(browser), urls(V1));
  await worksOffline(server, browser, V1);
  const kept = await browser.ask('src/main.js');
  assert.equal(kept.headers.get('content-type'), 'text/javascript');
});

test('downloads go past the HTTP cache', async () => {
  const { server } = await installed();
  const downloads = server.asked.filter(({ cache }) => cache);
  assert.deepEqual(downloads.map(({ url }) => url).sort(), urls(V1));
  assert.deepEqual(new Set(downloads.map(({ cache }) => cache)), new Set(['no-store']));
});

test('an update waits while a page is open, also when that page is reloaded, and is used the next time', async () => {
  const { server, browser } = await installed();
  const page = await browser.open();
  server.publish(V2);
  assert.equal(await browser.update(), 'installed');
  assert.equal(await page.load('src/main.js'), V1['src/main.js']);
  assert.equal(await page.reload(), V1['index.html']);
  assert.equal(await page.load('src/main.js'), V1['src/main.js']);
  page.close();
  await worksOffline(server, browser, V2);
  assert.equal(copies(browser).length, 1);
  assert.deepEqual(inCopy(browser), urls(V2));
});

test('an update downloads only what changed', async () => {
  const { server, browser } = await installed();
  server.publish(V2);
  server.asked = [];
  await browser.update();
  assert.deepEqual(server.asked.map(({ url }) => url.slice(ROOT.length)).sort(), ['index.html', 'src/extra.js', 'src/main.js']);
});

for (const [what, spoil, repair] of [
  ['a file from another version', (s) => { s.files['src/main.js'] = 'old()'; }, (s) => { s.files['src/main.js'] = V2['src/main.js']; }],
  ['a lost connection', (s) => s.fail.add('src/extra.js'), (s) => s.fail.clear()],
  ['a missing file', (s) => { delete s.files['src/extra.js']; }, (s) => { s.files['src/extra.js'] = V2['src/extra.js']; }],
  ['a full phone', (s, b) => { b.caches.putsLeft = 2; }, (s, b) => { b.caches.putsLeft = Infinity; }],
]) {
  test(`an update with ${what} keeps the old version and is tried again`, async () => {
    const { server, browser } = await installed();
    server.publish(V2);
    spoil(server, browser);
    assert.ok(await browser.update() instanceof Error);
    assert.equal(copies(browser).length, 1);
    assert.deepEqual(inCopy(browser), urls(V1));
    await worksOffline(server, browser, V1);
    repair(server, browser);
    assert.equal(await browser.update(), 'installed');
    await worksOffline(server, browser, V2);
  });

  test(`a first install with ${what} leaves nothing behind and is tried again`, async () => {
    const server = createServer(V2);
    const browser = createBrowser(server);
    spoil(server, browser);
    assert.ok(await browser.update() instanceof Error);
    assert.deepEqual(copies(browser), []);
    repair(server, browser);
    assert.equal(await browser.update(), 'installed');
    await worksOffline(server, browser, V2);
  });
}

test('an error page is refused, even one with the right content', async () => {
  const server = createServer(V1);
  const { fetch } = server;
  server.fetch = async (...args) => new Response(await (await fetch(...args)).text(), { status: 500 });
  assert.ok(await createBrowser(server).update() instanceof Error);
});

test('going back to a version that is in use cannot harm its copy', async () => {
  const { server, browser } = await installed();
  const page = await browser.open();
  server.publish(V2);
  await browser.update(); // version 2 waits
  server.publish(V1);
  browser.caches.putsLeft = 1;
  assert.ok(await browser.update() instanceof Error);
  server.online = false;
  for (const [path, content] of Object.entries(V1)) assert.equal(await page.load(path), content);
});

test('index.html is stored last, because it marks a complete copy', async () => {
  const { browser } = await installed();
  assert.equal(browser.caches.puts.length, Object.keys(V1).length);
  assert.equal(browser.caches.puts.at(-1), `${ROOT}index.html`);
});

test('a half-written copy from an interrupted install is completed', async () => {
  const server = createServer(V1);
  const { browser: other } = await installed();
  const caches = createCaches();
  await (await caches.open(copies(other)[0])).put(`${ROOT}src/main.js`, new Response(V1['src/main.js']));
  const browser = createBrowser(server, caches);
  assert.equal(await browser.update(), 'installed');
  await worksOffline(server, browser, V1);
});

test('only old copies of this app are removed', async () => {
  const { server, browser } = await installed();
  const [name] = copies(browser);
  const others = ['photos-v1', 'crea-live', name.replace('/crea-live/', '/crea-live/copy/'), name.replace('/crea-live/', '/crea-live-2/')];
  for (const other of others) await browser.caches.open(other);
  const old = name.replace(/\S+$/, 'older');
  await browser.caches.open(old);
  server.publish(V2);
  await browser.update();
  const left = copies(browser);
  assert.equal(left.length, others.length + 1);
  for (const other of others) assert.ok(left.includes(other), other);
  assert.ok(!left.includes(name) && !left.includes(old));
});

test('the app opens at its folder and at index.html, with any query or hash', async () => {
  const { server, browser } = await installed();
  server.online = false;
  for (const url of ['./', './?from=home', 'index.html', 'index.html?a=1&b=2', './#top', './?a#b']) {
    assert.equal(await (await browser.ask(url, { mode: 'navigate' })).text(), V1['index.html'], url);
  }
});

test('requests that are not for the app are left alone', async () => {
  const { browser } = await installed();
  for (const [url, options] of [
    ['./', { mode: 'navigate', method: 'POST' }],
    ['src/main.js', { method: 'HEAD' }],
    ['src/main.js', { method: 'PUT' }],
    ['https://elsewhere.example/crea-live/src/main.js'],
    ['https://elsewhere.example/crea-live/', { mode: 'navigate' }],
    ['/', { mode: 'navigate' }],
    ['/other-app/index.html', { mode: 'navigate' }],
    ['/src/main.js'],
    ['src/unknown.js'],
    ['src/main.js?x=1'],
    ['unknown/', { mode: 'navigate' }],
    ['sw.js'],
  ]) assert.equal(await browser.ask(url, options), undefined, url);
  assert.ok(await browser.ask('src/main.js')); // the same question about a file of the app
});

test('when the browser lost the copy, the app opens from the network and is copied again', async () => {
  const { server, browser } = await installed();
  browser.caches.stores.clear();
  (await browser.open()).close();
  await worksOffline(server, browser, V1);
  browser.caches.stores.clear();
  server.files['src/main.js'] = 'newer()';
  const page = await browser.open(); // no new copy, but the page works
  assert.equal(page.html, V1['index.html']);
  assert.equal(await page.load('src/main.js'), 'newer()');
});

test('a browser without working caches still opens the app', async () => {
  const { browser } = await installed();
  browser.caches.open = browser.caches.keys = async () => { throw new Error('broken'); };
  assert.equal((await browser.open()).html, V1['index.html']);
});

test('the version follows the content and the code', () => {
  assert.equal(swFor(V1), swFor({ ...V1 }));
  const version = (text) => /VERSION = '(\w+)'/.exec(text)[1];
  assert.notEqual(version(swFor(V1)), version(swFor(V2)));
  assert.notEqual(version(swFor(V1)), version(swFor({ ...V1, 'src/main.js': 'One()' })));
  assert.notEqual(version(swFor(V1)), version(fillList(`${swFor(V1)}// more`, Object.entries(V1))));
});
