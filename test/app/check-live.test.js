import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appFiles, look, run } from '../../tools/check-live.mjs';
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

/** The wrong answers of one look; every answer has to be counted as either right or wrong. */
async function wrongIn(address, files, get) {
  const { right, wrong } = await look(address, files, get);
  assert.equal(right + wrong.length, files.length * 3);
  return wrong;
}

test('every file of the app is checked, and so are sw.js and the address itself', () => {
  const files = appFiles(ROOT);
  assert.deepEqual(files.map(([file]) => file), ['', 'sw.js', ...listFiles(ROOT)]);
  assert.ok(files.length > 50);
  for (const [file, content] of files) assert.ok(content.length > 0, file);
});

test('every request goes past a cache on the machine that checks, and takes no redirect', async () => {
  const asked = [];
  await wrongIn(SITE, FILES, async (url, options) => {
    asked.push(`${options.cache} ${options.redirect}`);
    return site()(url, options);
  });
  assert.deepEqual(asked, Array(6).fill('no-store error'));
});

test('a website that sends everything right has no wrong answers', async () => {
  assert.deepEqual(await wrongIn(SITE, FILES, site()), []);
});

test('an empty file is noticed in whichever encoding it comes', async () => {
  for (const encoding of ['gzip, deflate, br, zstd', 'gzip', 'identity']) {
    for (const [file] of FILES) {
      const wrong = await wrongIn(SITE, FILES, site((f, e) => (f === file && e === encoding ? new Response('') : null)));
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
    // What fetch throws when a server with several addresses cannot be reached: the cause has no text of its own.
    [() => { throw new TypeError('fetch failed', { cause: new AggregateError([new Error('no route')]) }); }, 'fetch failed'],
    [() => { throw new TypeError('fetch failed', { cause: Object.assign(new AggregateError([]), { code: 'ECONNREFUSED' }) }); }, 'ECONNREFUSED'],
    [() => { throw new Error(''); }, 'no answer'],
    [() => { throw undefined; }, 'no answer'],
  ]) {
    const wrong = await wrongIn(SITE, FILES, site((file) => (file ? answer() : null)));
    assert.equal(wrong.length, 3);
    for (const line of wrong) assert.ok(line.startsWith('src/a.js (') && line.includes(words), line);
  }
});

test('a file that does not arrive within 30 seconds is wrong', async (t) => {
  const limits = new Set();
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    limits.add(ms);
    return AbortSignal.abort(new Error('too slow'));
  });
  const wrong = await wrongIn(SITE, FILES, async (url, { signal }) => { throw signal.reason; });
  assert.deepEqual([...limits], [30_000]);
  assert.equal(wrong.length, 6);
  for (const line of wrong) assert.ok(line.endsWith(': too slow'), line);
});

/**
 * The exit code for a website that is right in the minutes for which `right(minute)`, and the minute it ended in.
 * In the others one file is empty in one encoding.
 */
async function outcome(right, ...limit) {
  let minute = 0;
  const get = site((file, encoding) => (right(minute) || file !== 'src/a.js' || encoding !== 'gzip' ? null : new Response('')));
  const code = await run([SITE, ...limit], FILES, { get, log: () => {}, now: () => minute * 60_000, wait: async (ms) => { minute += ms / 60_000; } });
  return [code, minute];
}

test('a website passes once it has been right for 11 minutes, longer than its cache keeps an answer', async () => {
  assert.deepEqual(await outcome(() => true), [0, 11]);
  assert.deepEqual(await outcome((minute) => minute >= 10), [0, 21]);
});

test('one wrong look in any minute starts the 11 minutes again', async () => {
  for (let bad = 0; bad <= 11; bad++) assert.deepEqual(await outcome((minute) => minute !== bad), [0, bad + 12], `minute ${bad}`);
});

test('a website that stays wrong, keeps changing or is right too late fails at the limit', async () => {
  assert.deepEqual(await outcome(() => false), [1, 30]);
  assert.deepEqual(await outcome((minute) => minute % 11 !== 0), [1, 30]);
  assert.deepEqual(await outcome((minute) => minute >= 19), [0, 30]);
  assert.deepEqual(await outcome((minute) => minute >= 20), [1, 30]);
  assert.deepEqual(await outcome(() => true, '10'), [1, 10]);
  assert.deepEqual(await outcome(() => true, '11'), [0, 11]);
});

test('a website that cannot be reached never passes, whatever the error says', async () => {
  for (const error of [new TypeError('fetch failed', { cause: new AggregateError([new Error('no route')]) }), new Error(''), undefined]) {
    let time = 0;
    const lines = [];
    const code = await run([SITE], FILES, { get: async () => { throw error; }, log: (line) => lines.push(line), now: () => time, wait: async (ms) => { time += ms; } });
    assert.equal(code, 1);
    assert.equal(lines[0], '2 files in 3 encodings');
    assert.equal(lines.filter((line) => line.startsWith('0 of 6 answers right\n')).length, 31);
  }
});

test('a change of the clock of the machine does not shorten the 11 minutes', async (t) => {
  let minute = 0;
  t.mock.method(performance, 'now', () => minute * 60_000);
  t.mock.method(Date, 'now', () => minute * 60_000 * 100);
  assert.equal(await run([SITE], FILES, { get: site(), log: () => {}, wait: async (ms) => { minute += ms / 60_000; } }), 0);
  assert.equal(minute, 11);
});

test('without files there is nothing to pass', async () => {
  assert.equal(await run([SITE], [], { get: () => assert.fail('asked the website'), log: () => {} }), 2);
});

test('the command refuses an address or a limit it cannot use, with an exit code that stops the workflow', async () => {
  const get = () => assert.fail('asked the website');
  for (const args of [[], [''], ['example.com/'], ['https://example.com/house'], ['ftp://example.com/'], [SITE, '0'], [SITE, '-1'], [SITE, 'abc']]) {
    assert.equal(await run(args, FILES, { get, log: () => {} }), 2, args.join(' '));
  }
  assert.equal(spawnSync(process.execPath, [`${ROOT}tools/check-live.mjs`], { timeout: 20_000 }).status, 2);
});
