import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { appFiles, settles, wrongAnswers } from '../../tools/check-live.mjs';
import { listFiles } from '../../tools/make-sw.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'https://example.com/house/';
const FILES = [['', Buffer.from('page')], ['src/a.js', Buffer.from('one')]];

/** A website with `FILES`; `odd(path, encoding)` may give another answer or throw. */
const site = (odd = () => null) => async (url, { headers }) => {
  assert.ok(url.startsWith(SITE), url);
  const file = url.slice(SITE.length);
  return odd(file, headers['accept-encoding']) ?? new Response(FILES.find(([name]) => name === file)[1]);
};

test('every file of the app is checked, and so are sw.js and the address itself', () => {
  const files = appFiles(ROOT);
  assert.deepEqual(files.map(([file]) => file), ['', 'sw.js', ...listFiles(ROOT)]);
  assert.ok(files.length > 50);
  for (const [file, content] of files) assert.ok(content.length > 0, file);
});

test('a website that sends everything right has no wrong answers', async () => {
  assert.deepEqual(await wrongAnswers(SITE, FILES, site()), []);
});

test('an empty file is noticed in whichever encoding it comes', async () => {
  for (const encoding of ['gzip, deflate, br', 'gzip', 'identity']) {
    for (const [file] of FILES) {
      const wrong = await wrongAnswers(SITE, FILES, site((f, e) => (f === file && e === encoding ? new Response('') : null)));
      assert.equal(wrong.length, 1);
      assert.ok(wrong[0].startsWith(`${file || 'the address itself'} (${encoding}): 0 bytes`), wrong[0]);
    }
  }
});

test('other content of the same length, an error page and a lost connection are noticed', async () => {
  for (const [answer, words] of [
    [() => new Response('two'), '3 bytes'],
    [() => new Response('one', { status: 404 }), 'status 404'],
    [() => { throw new TypeError('fetch failed', { cause: new Error('no route') }); }, 'no route'],
  ]) {
    const wrong = await wrongAnswers(SITE, FILES, site((file) => (file ? answer() : null)));
    assert.equal(wrong.length, 3);
    for (const line of wrong) assert.ok(line.startsWith('src/a.js (') && line.includes(words), line);
  }
});

/** The outcome for a website whose looks go as in `looks` (1 is right), the last one for ever, and how many looks it took. */
async function outcome(looks, limit) {
  let time = 0;
  let count = 0;
  const look = async () => (looks[Math.min(count++, looks.length - 1)] ? [] : ['wrong']);
  const settled = await settles(look, { limit, log: () => {}, now: () => time, wait: async (ms) => { time += ms; } });
  return [settled, count];
}

test('a website counts as right after three right looks in a row', async () => {
  const MINUTE = 60_000;
  assert.deepEqual(await outcome([1], 20 * MINUTE), [true, 3]);
  assert.deepEqual(await outcome([0, 0, 1], 20 * MINUTE), [true, 5]);
  assert.deepEqual(await outcome([1, 1, 0, 1], 20 * MINUTE), [true, 6]);
});

test('a website that stays wrong, or is right too late, fails at the limit', async () => {
  const MINUTE = 60_000;
  assert.deepEqual(await outcome([0], 2 * MINUTE), [false, 5]);
  assert.deepEqual(await outcome([0, 0, 0, 1], 2 * MINUTE), [false, 5]);
});
