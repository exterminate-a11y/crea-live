// Local static server for trying the app. Loopback only unless --lan is given.
// The real sw.js is only served with --offline: the offline copy shows changes one opening late, which is
// confusing while working on the app. That has its own port, because the browser keeps a copy per address.
import http from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Only what the app needs is served, so --lan never exposes the rest of the folder.
const PUBLIC = ['index.html', 'css', 'src', 'vendor', 'icons', 'manifest.webmanifest'];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

// In place of sw.js: keeps nothing, and takes an earlier service worker of this address out of use. Without it the
// browser reports an error.
const NO_COPY = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', () => self.registration.unregister());
`;

/** Where to listen and whether to serve the real sw.js, from what is typed after the command. */
export function settings(args, env) {
  const offline = args.includes('--offline');
  return { offline, port: Number(env.PORT ?? (offline ? 8081 : 8080)), host: args.includes('--lan') ? '0.0.0.0' : '127.0.0.1' };
}

/** Answers requests with the files of the app in `root`, which is a path without links in it. */
export const answerFrom = (root, offline) => async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, '') || 'index.html';
    const send = (type, body) => {
      res.writeHead(200, { 'content-type': type ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    };
    if (rel === 'sw.js' && !offline) return send(TYPES['.js'], NO_COPY);
    if (rel !== 'sw.js' && !PUBLIC.includes(rel.split(path.sep)[0])) throw new Error('not public');
    const file = await realpath(path.join(root, rel));
    if (!file.startsWith(root + path.sep) || !(await stat(file)).isFile()) throw new Error('not a file');
    send(TYPES[path.extname(file)], await readFile(file));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
};

if (import.meta.main) {
  const { offline, port, host } = settings(process.argv.slice(2), process.env);
  const root = await realpath(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  http.createServer(answerFrom(root, offline)).listen(port, host, () => console.log(`Crea-live on http://${host}:${port}`));
}
