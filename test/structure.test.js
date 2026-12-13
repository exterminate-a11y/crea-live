// Checks on the files themselves: which file may import which, and what the page may load.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const src = new URL('src/', root);

// For the files of each folder in src, and for each file beside the folders, where their imports may lead.
const LAYERS = {
  model: ['src/model/'],
  view: ['src/model/', 'src/view/', 'vendor/three/'],
  ui: ['src/model/', 'src/view/', 'src/ui/'],
  'main.js': ['src/ui/app.js', 'src/offline.js'],
  'offline.js': [],
};

/** What a file imports, in any form: import, export ... from, and import() with a plain text. */
function importsOf(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  assert.equal(code.match(/\bimport\s*\(/g)?.length ?? 0, code.match(/\bimport\s*\(\s*(['"])[^'"]*\1\s*\)/g)?.length ?? 0, 'the target of an import() can be read');
  return [...code.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*(['"])([^'"]+)\1/g)].map(([, , target]) => target);
}

/** The imports of a file that its layer does not allow. */
function forbidden(file, text) {
  const allowed = LAYERS[file.split('/')[0]];
  return importsOf(text).filter((target) => {
    if (!/^\.{1,2}\//.test(target)) return true;
    const path = new URL(target, new URL(file, src)).href.slice(root.href.length);
    return !allowed.some((place) => path.startsWith(place));
  });
}

test('imports only go downwards, and only the view uses three.js', () => {
  const files = readdirSync(src, { recursive: true }).filter((file) => file.endsWith('.js'));
  for (const layer of Object.keys(LAYERS)) assert.ok(files.some((file) => file === layer || file.startsWith(`${layer}/`)), layer);
  let seen = 0;
  for (const file of files) {
    assert.ok(Object.hasOwn(LAYERS, file.split('/')[0]), `${file} is in a known layer`);
    const text = readFileSync(new URL(file, src), 'utf8');
    assert.deepEqual(forbidden(file, text), [], file);
    seen += importsOf(text).length;
  }
  assert.ok(seen > 50, `${seen} imports`);
});

test('the check notices an import that goes up, in every form', () => {
  for (const [file, target] of [['model/a.js', '../view/b.js'], ['model/a.js', '../ui/b.js'], ['model/a.js', '../../vendor/three/b.js'], ['view/a.js', '../ui/b.js'], ['view/furniture/a.js', '../../ui/b.js'], ['ui/a.js', 'three'], ['ui/a.js', 'https://example.com/b.js'], ['ui/a.js', '../offline.js'], ['model/a.js', '../main.js'], ['main.js', './view/view.js'], ['main.js', './ui/session.js'], ['offline.js', './ui/app.js']]) {
    for (const line of [`import '${target}';`, `import { b } from "${target}";`, `import {\n  b,\n} from '${target}';`, `export * from '${target}';`, `const b = await import('${target}');`]) {
      assert.deepEqual(forbidden(file, line), [target], line);
    }
  }
  assert.deepEqual(forbidden('ui/a.js', "import { b } from '../view/b.js';\n// import '../nowhere.js'"), []);
  assert.throws(() => importsOf('import(name)'));
});

test('the service worker is one file that loads no other code', () => {
  const text = readFileSync(new URL('sw.js', root), 'utf8');
  assert.deepEqual(importsOf(text), []);
  assert.doesNotMatch(text, /\bimportScripts\b/);
});

test('the page may only load from its own site', () => {
  const page = readFileSync(new URL('index.html', root), 'utf8');
  const policies = [...page.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g)];
  assert.equal(policies.length, 1);
  assert.ok(policies[0].index < page.search(/<(script|link)\b/), 'it comes before anything is loaded');
  const rules = new Map(policies[0][1].split(';').map((rule) => rule.trim().split(/\s+/)).map(([name, ...sources]) => [name, sources]));
  // What has no rule of its own falls back to default-src; forms and the base address do not.
  assert.deepEqual(rules.get('default-src'), ["'self'"]);
  for (const name of ['form-action', 'base-uri']) assert.deepEqual(rules.get(name), ["'none'"], name);
  const extra = { 'style-src': ["'unsafe-inline'"], 'img-src': ['data:', 'blob:'] };
  for (const [name, sources] of rules) {
    assert.ok(sources.length > 0, name);
    for (const source of sources) assert.ok(["'self'", "'none'", ...(extra[name] ?? [])].includes(source), `${name} ${source}`);
  }
});
