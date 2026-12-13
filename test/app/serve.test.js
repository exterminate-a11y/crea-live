// What the local server gives away, asked without a network.
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { answerFrom, settings } from '../../tools/serve.mjs';
import { listFiles } from '../../tools/make-sw.mjs';

async function ask(answer, url) {
  const got = {};
  await answer({ url }, { writeHead: (status, headers) => Object.assign(got, { status, headers }), end: (body) => { got.body = String(body); } });
  return got;
}

/** A folder with the app, other files in it, and a secret beside it. */
function folder(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'serve-')));
  t.after(() => rmSync(top, { recursive: true }));
  const root = join(top, 'app');
  for (const file of ['app/index.html', 'app/src/main.js', 'app/css/app.css', 'app/sw.js', 'app/package.json', 'app/.git/config', 'app/docs/a.md', 'app/test/a.js', 'app/srcs/a.js', 'secret.txt', 'app-two/secret.txt']) {
    mkdirSync(dirname(join(top, file)), { recursive: true });
    writeFileSync(join(top, file), `text of ${file}`);
  }
  symlinkSync(join(top, 'secret.txt'), join(root, 'src', 'link.js'));
  symlinkSync(join(top, 'app-two'), join(root, 'src', 'folder'));
  symlinkSync(join(root, 'src', 'main.js'), join(root, 'src', 'inside.js'));
  return root;
}

test('the files of the app are served, and the real sw.js only for trying the offline copy', async (t) => {
  const root = folder(t);
  for (const [url, file] of [['/', 'index.html'], ['/index.html', 'index.html'], ['/src/main.js?x=1', 'src/main.js'], ['/src/inside.js', 'src/main.js'], ['/css/app.css', 'css/app.css']]) {
    const { status, body, headers } = await ask(answerFrom(root, false), url);
    assert.deepEqual([status, body, headers['cache-control']], [200, `text of app/${file}`, 'no-store'], url);
  }
  assert.equal((await ask(answerFrom(root, false), '/src/main.js')).headers['content-type'], 'text/javascript; charset=utf-8');
  const { status, headers, body } = await ask(answerFrom(root, false), '/sw.js');
  assert.deepEqual([status, headers['content-type'], headers['cache-control']], [200, 'text/javascript; charset=utf-8', 'no-store']);
  const done = [];
  const on = {};
  const self = { addEventListener: (type, fn) => { on[type] = fn; }, skipWaiting: () => done.push('skip'), registration: { unregister: () => done.push('leave') } };
  new Function('self', body)(self);
  assert.deepEqual(Object.keys(on), ['install', 'activate'], 'it answers no requests');
  on.install();
  on.activate();
  assert.deepEqual(done, ['skip', 'leave'], 'it takes the place of an earlier one and goes');
  assert.equal((await ask(answerFrom(root, true), '/sw.js')).body, 'text of app/sw.js');
});

test('nothing else is served: other files, folders, paths that lead outside, and links to outside', async (t) => {
  const root = folder(t);
  for (const url of [
    '/package.json', '/.git/config', '/docs/a.md', '/test/a.js', '/srcs/a.js', '/tools/serve.mjs', '/src', '/src/', '/src/none.js',
    '/../secret.txt', '/src/../../secret.txt', '/src/../package.json', '//x/secret.txt',
    '/%2e%2e/secret.txt', '/src/%2e%2e/package.json', '/src%2f..%2fpackage.json', '/src/..%2f..%2fsecret.txt', '/..%2fsecret.txt', '/src/..%2f..%2fapp-two%2fsecret.txt',
    '/src/%252e%252e/package.json', '/src/..%5c..%5csecret.txt', '/%2fetc%2fpasswd', '/src/main.js%00.css', '/%', '/src/%ff',
    '/src/link.js', '/src/folder/secret.txt',
  ]) for (const offline of [false, true]) {
    const { status, body } = await ask(answerFrom(root, offline), url);
    assert.deepEqual([status, body], [404, 'Not found'], url);
  }
});

test('every file of the real app is served', async () => {
  const root = realpathSync(new URL('../..', import.meta.url));
  for (const file of listFiles(root)) assert.equal((await ask(answerFrom(root, false), `/${file}`)).body, String(readFileSync(join(root, file))), file);
});

test('only this computer can reach the server, unless --lan is given', () => {
  assert.deepEqual(settings([], {}), { offline: false, port: 8080, host: '127.0.0.1' });
  assert.deepEqual(settings(['--offline'], {}), { offline: true, port: 8081, host: '127.0.0.1' });
  assert.deepEqual(settings(['--lan'], { PORT: '90' }), { offline: false, port: 90, host: '0.0.0.0' });
});
