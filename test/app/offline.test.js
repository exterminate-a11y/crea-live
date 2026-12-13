import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import { startOffline } from '../../src/offline.js';

const HOUR = 60 * 60 * 1000;

/** A window that writes down what it is asked; `workers` and `storage` replace or take away parts. */
function fakeWindow({ workers = {}, storage = {} } = {}) {
  const calls = [];
  const page = {
    calls, time: 0, seen: [],
    now: () => page.time,
    document: { hidden: false, addEventListener: (type, act) => { if (type === 'visibilitychange') page.seen.push(act); } },
    navigator: {
      serviceWorker: workers && {
        register: async (url) => { calls.push(`register ${url}`); return { update: async () => { calls.push('update'); } }; },
        ...workers,
      },
      storage: storage && {
        persisted: async () => false,
        persist: async () => { calls.push('persist'); return true; },
        ...storage,
      },
    },
    async show(hidden) {
      page.document.hidden = hidden;
      for (const act of page.seen) act();
      await settle();
    },
  };
  return page;
}

async function start(parts) {
  const page = fakeWindow(parts);
  startOffline(page);
  await settle();
  return page;
}

test('registers the service worker and asks to keep the data', async () => {
  assert.deepEqual((await start()).calls.sort(), ['persist', 'register sw.js']);
});

test('the page starts it', () => {
  assert.match(readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8'), /^startOffline\(window\);$/m);
});

test('does not ask again for what was granted', async () => {
  assert.deepEqual((await start({ storage: { persisted: async () => true } })).calls, ['register sw.js']);
});

test('looks for an update on return, at most once an hour', async () => {
  const page = await start({ storage: null });
  page.calls.length = 0;
  page.time = HOUR - 1;
  await page.show(false);
  assert.deepEqual(page.calls, []);
  page.time = HOUR;
  await page.show(true);
  assert.deepEqual(page.calls, []);
  await page.show(false);
  await page.show(false);
  assert.deepEqual(page.calls, ['register sw.js', 'update']);
});

const refuse = async () => { throw new Error('refused'); };
const crash = () => { throw new Error('crashed'); };
for (const [what, parts, calls] of [
  ['no service workers', { workers: null }, ['persist']],
  ['no storage manager', { storage: null }, ['register sw.js']],
  ['no way to keep data', { storage: { persist: undefined } }, ['register sw.js']],
  ['a refused service worker', { workers: { register: refuse } }, ['persist']],
  ['a service worker that crashes', { workers: { register: crash } }, ['persist']],
  ['refused storage', { storage: { persist: refuse } }, ['register sw.js']],
  ['storage that crashes', { storage: { persisted: crash } }, ['register sw.js']],
]) {
  test(`${what}: the rest goes on`, async (t) => {
    t.mock.method(console, 'warn', () => {});
    const page = await start(parts); // an unhandled rejection would fail this test
    assert.deepEqual(page.calls, calls);
    page.time = HOUR;
    await page.show(false);
  });
}
