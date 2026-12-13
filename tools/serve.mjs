// Local static server for trying the app. Loopback only unless --lan is given.
// sw.js is only served with --offline: the offline copy shows changes one opening late, which is confusing
// while working on the app. That has its own port, because the browser keeps a copy per address.
import http from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await realpath(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const offline = process.argv.includes('--offline');
const port = Number(process.env.PORT ?? (offline ? 8081 : 8080));
const host = process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1';
// Only what the app needs is served, so --lan never exposes the rest of the folder.
const PUBLIC = new Set(['index.html', 'css', 'src', 'vendor', 'icons', 'manifest.webmanifest']);
if (offline) PUBLIC.add('sw.js');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, '') || 'index.html';
    if (!PUBLIC.has(rel.split(path.sep)[0])) throw new Error('not public');
    const file = await realpath(path.join(root, rel));
    if (!file.startsWith(root + path.sep) || !(await stat(file)).isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
}).listen(port, host, () => console.log(`Crea-live on http://${host}:${port}`));
