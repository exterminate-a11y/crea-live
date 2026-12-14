// Writes the file list, the hashes and the version into sw.js: node tools/make-sw.mjs
// Run it after the last change to the app and commit everything together: a listed file that is not on the
// server, or differs there, makes phones keep the version they have.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = ['index.html', 'manifest.webmanifest', 'css', 'icons', 'src', 'vendor'];
// The rest of the repository is no part of the app. A test fails for a file or folder that is in neither list.
export const NOT_APP = {
  'README.md': 'for people', docs: 'for people', 'package.json': 'for Node', test: 'for Node', tools: 'for Node',
  'sw.js': 'holds the list, so it cannot be on it',
};
const SKIP = /^\.|^LICENSE$/; // hidden files and what the app never loads
const BLOCK = /(\/\/ --- written by .* ---\n)[^]*?(\/\/ --- end ---\n)/;

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** Paths of all files the app is made of, with `/` and in a fixed order. */
export function listFiles(root, entries = readdirSync(root, { recursive: true, withFileTypes: true })) {
  const files = [];
  for (const entry of entries) {
    const parts = path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep);
    if (!APP.includes(parts[0]) || parts.some((part) => SKIP.test(part)) || entry.isDirectory()) continue;
    if (!entry.isFile()) throw new Error(`${parts.join('/')} is neither a file nor a folder`); // a link, for example
    files.push(parts.join('/'));
  }
  return files.sort();
}

/** `source` of sw.js with its list written for `files`, a list of `[path, content]`. */
export function fillList(source, files) {
  if (!BLOCK.test(source)) throw new Error('sw.js has lost the lines around its file list');
  const list = files.map(([file, content]) => `  '${file}': '${sha256(content)}',\n`).join('');
  const write = (version) => source.replace(BLOCK, (_, start, end) => (
    `${start}const VERSION = '${version}';\nconst FILES = {\n${list}};\n${end}`));
  // The rest of sw.js counts too, so a change to it alone also gives a new version.
  return write(sha256(write('')).slice(0, 16));
}

/** The text sw.js should have for the files in `root`. */
export function makeSw(root) {
  const read = (file) => readFileSync(path.join(root, file));
  return fillList(read('sw.js').toString(), listFiles(root).map((file) => [file, read(file)]));
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  writeFileSync(path.join(root, 'sw.js'), makeSw(root));
  const files = listFiles(root);
  const size = files.reduce((sum, file) => sum + readFileSync(path.join(root, file)).length, 0);
  console.log(`sw.js lists ${files.length} files, ${Math.round(size / 1000)} kB`);
}
