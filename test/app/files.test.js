// index.html, the manifest, the icons and the list in sw.js have to agree with each other and with the files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync, inflateSync } from 'node:zlib';
import { APP, NOT_APP, listFiles, makeSw } from '../../tools/make-sw.mjs';

const ROOT = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const html = read('index.html');
const manifest = JSON.parse(read('manifest.webmanifest'));
const listed = [...read('sw.js').matchAll(/^ {2}'(.+)': '[0-9a-f]{64}',$/gm)].map((m) => m[1]);

const tags = (name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))]
  .map(([tag]) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])));
const meta = (name) => tags('meta').find((m) => m.name === name)?.content;
const link = (rel) => tags('link').find((l) => l.rel === rel);

/** What a file makes the browser load, as written in it. */
function loads(path) {
  const text = read(path);
  const all = (pattern) => [...text.matchAll(pattern)].map((m) => m[1]);
  if (path.endsWith('.html')) return all(/\b(?:src|href|srcset|action|poster|data)\s*=\s*["']?([^"'\s>]+)/g);
  if (path.endsWith('.css')) return [...all(/url\(\s*["']?([^"')]+)/g), ...all(/@import\s+["']([^"']+)/g)];
  if (path.endsWith('.webmanifest')) return JSON.parse(text).icons.map((icon) => icon.src);
  if (path.endsWith('.js')) {
    return [
      ...all(/^\s*import\s+["']([^"']+)["']/gm),
      ...all(/^\s*(?:import|export)\b[^'"`;]*\bfrom\s+["']([^"']+)["']/gm),
      ...all(/\bimport\(\s*["'`]([^"'`]+)/g),
      ...all(/new URL\(\s*["'`]([^"'`]+)["'`]\s*,\s*import\.meta\.url/g),
    ];
  }
  return [];
}

/** Everything the app loads, followed from index.html. */
function needed() {
  const found = new Set(['index.html']);
  for (const path of found) {
    for (const to of loads(path)) {
      const url = new URL(to, new URL(path, 'https://app.example/app/'));
      assert.ok(url.href.startsWith('https://app.example/app/'), `${path} loads ${to}`);
      assert.ok(!to.startsWith('/'), `${path} needs a relative address instead of ${to}`);
      found.add(url.pathname.slice('/app/'.length));
    }
  }
  return found;
}

test('sw.js is up to date; if not, run: node tools/make-sw.mjs', () => {
  assert.ok(read('sw.js') === makeSw(fileURLToPath(ROOT)), 'sw.js is out of date; run: node tools/make-sw.mjs');
});

test('everything the app loads exists, is inside the app and is on the list', () => {
  const files = needed();
  assert.ok(files.size > 30 && files.has('vendor/three/three.core.js') && files.has('src/offline.js'));
  for (const file of files) {
    assert.ok(existsSync(new URL(file, ROOT)), `${file} is missing`);
    assert.ok(listed.includes(file), `${file} is not in sw.js`);
  }
});

test('everything in the repository is known to be part of the app or not', () => {
  const ignored = (existsSync(new URL('.gitignore', ROOT)) ? read('.gitignore') : '').split('\n').map((line) => line.replace(/\/$/, ''));
  const unknown = readdirSync(ROOT).filter((name) => !APP.includes(name) && !Object.hasOwn(NOT_APP, name)
    && !name.startsWith('.') && !ignored.includes(name)); // hidden files are not published
  assert.deepEqual(unknown, [], 'add it to APP or NOT_APP in tools/make-sw.mjs');
  for (const name of [...APP, ...Object.keys(NOT_APP)]) assert.ok(existsSync(new URL(name, ROOT)), `${name} is gone`);
  assert.deepEqual(APP.filter((name) => Object.hasOwn(NOT_APP, name)), []);
});

test('a link in a folder of the app is refused instead of left out', () => {
  const entry = (parentPath, name, kind) => ({ parentPath, name, isFile: () => kind === 'file', isDirectory: () => kind === 'folder' });
  const others = [entry('/app', 'src', 'folder'), entry('/app/src', 'b.js', 'file'), entry('/app/src', '.hidden', 'file'), entry('/app/test', 'link.js', 'link')];
  assert.deepEqual(listFiles('/app', others), ['src/b.js']);
  assert.throws(() => listFiles('/app', [...others, entry('/app/src', 'a.js', 'link')]), /src\/a\.js is neither/);
});

test('the list has only files of the app', () => {
  assert.ok(listed.length > 30);
  for (const file of listed) assert.match(file, /^(index\.html|manifest\.webmanifest|(css|icons|src|vendor)\/[\w./-]+)$/);
});

test('no file of the app names an outside address to load', () => {
  for (const file of listed.filter((path) => !path.endsWith('.png'))) {
    const code = file.startsWith('vendor/') ? read(file).replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, '') : read(file);
    const outside = [...code.matchAll(/["'`(=]\s*((?:(?:https?|wss?):)?\/\/[\w.-]+\.\w[^"'`)\s]*)/g)].map((m) => m[1]);
    // The name of HTML itself, which is never loaded.
    assert.deepEqual(outside.filter((url) => url !== 'http://www.w3.org/1999/xhtml'), [], file);
  }
});

test('the security policy allows this site only', () => {
  const policy = tags('meta').find((m) => m['http-equiv'] === 'Content-Security-Policy').content;
  const rules = new Map(policy.split(';').map((rule) => rule.trim().split(/\s+/)).map(([name, ...from]) => [name, from]));
  for (const name of ['default-src', 'connect-src', 'script-src', 'worker-src', 'manifest-src']) {
    assert.deepEqual(rules.get(name) ?? rules.get('default-src'), ["'self'"], name);
  }
  for (const from of [...rules.values()].flat()) assert.match(from, /^('self'|'none'|'unsafe-inline'|data:|blob:)$/);
});

test('index.html and the manifest agree', () => {
  assert.equal(link('manifest').href, 'manifest.webmanifest');
  assert.equal(manifest.name, /<title>(.*)<\/title>/.exec(html)[1]);
  assert.equal(manifest.short_name, meta('apple-mobile-web-app-title'));
  assert.equal(manifest.theme_color, meta('theme-color'));
  assert.equal(manifest.background_color, /--sky: (#\w+)/.exec(read('css/app.css'))[1]);
  assert.equal(manifest.display, 'standalone');
  const home = 'https://example.github.io/crea-live/';
  for (const key of ['start_url', 'scope']) assert.equal(new URL(manifest[key], `${home}manifest.webmanifest`).href, home, key);
  // Browsers read the id from the top of the origin, not from the manifest's folder.
  assert.equal(new URL(manifest.id, new URL(home).origin).href, home);
});

/** Size and pixels of a PNG as tools/make-icons.mjs writes them. */
function readPng(path) {
  const data = readFileSync(new URL(path, ROOT));
  assert.equal(data.toString('latin1', 1, 4), 'PNG', path);
  assert.equal(data.toString('latin1', 12, 16), 'IHDR');
  const [w, h] = [data.readUInt32BE(16), data.readUInt32BE(20)];
  const at = data.indexOf('IDAT');
  const lines = inflateSync(data.subarray(at + 4, at + 4 + data.readUInt32BE(at - 4)));
  assert.equal(lines.length, h * (w * 4 + 1));
  return { w, h, pixel: (x, y) => [...lines.subarray(y * (w * 4 + 1) + 1 + x * 4).subarray(0, 4)] };
}

test('the icons have the sizes that are promised', () => {
  const icons = [...manifest.icons, { src: link('icon').href, sizes: link('icon').sizes }, { src: link('apple-touch-icon').href, sizes: '180x180' }];
  for (const { src, sizes } of icons) {
    const { w, h } = readPng(src);
    assert.equal(`${w}x${h}`, sizes, src);
  }
  const has = (sizes, purpose) => manifest.icons.some((icon) => icon.sizes === sizes && icon.purpose === purpose);
  assert.ok(has('192x192') && has('512x512') && has('512x512', 'maskable'));
});

test('icons that a phone cuts into shape fill their square and keep the house in the safe circle', () => {
  const sky = [0x7c, 0xc6, 0xf2, 255], grass = [0x2f, 0x9e, 0x5b, 255];
  const background = (p) => [sky, grass].some((c) => c.every((v, i) => v === p[i]));
  const maskable = manifest.icons.find((icon) => icon.purpose === 'maskable').src;
  for (const path of [maskable, link('apple-touch-icon').href]) {
    const { w, h, pixel } = readPng(path);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = pixel(x, y);
        assert.equal(p[3], 255, `${path} is see-through at ${x}, ${y}`);
        // The edge between sky and grass is a mix of the two, so only the part above the grass is checked.
        if (path === maskable && y < h * 0.7 && Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) > w * 0.4) {
          assert.ok(background(p), `the house leaves the safe circle at ${x}, ${y}`);
        }
      }
    }
  }
});

test('the first visit downloads about as much as README.md says', () => {
  // Once for the page and once for the copy that works offline, as the server sends them: packed with gzip.
  const bytes = 2 * listed.reduce((sum, path) => sum + gzipSync(readFileSync(new URL(path, ROOT))).length, 0);
  const [, said] = /The first visit downloads about (\d+) MB/.exec(read('README.md'));
  assert.equal(Math.round(bytes / 1e6), Number(said), `${bytes} bytes`);
});
