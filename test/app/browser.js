// A small model of what a browser does with a service worker, to run the real sw.js in Node.
import { readFileSync } from 'node:fs';
import { fillList } from '../../tools/make-sw.mjs';

export const ROOT = 'https://example.org/crea-live/';
const SOURCE = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');

export const V1 = { 'index.html': '<p>one</p>', 'src/main.js': 'one()', 'src/same.js': 'same()' };
export const V2 = { 'index.html': '<p>two</p>', 'src/main.js': 'two()', 'src/same.js': 'same()', 'src/extra.js': 'extra()' };

export const swFor = (files) => fillList(SOURCE, Object.entries(files));

export function createCaches() {
  const stores = new Map();
  const state = { stores, putsLeft: Infinity, puts: [] };
  return Object.assign(state, {
    keys: async () => [...stores.keys()],
    has: async (name) => stores.has(name),
    delete: async (name) => stores.delete(name),
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        match: async (url) => store.get(String(url))?.clone(),
        async put(url, response) {
          if (state.putsLeft-- <= 0) throw new DOMException('No room', 'QuotaExceededError');
          state.puts.push(String(url));
          store.set(String(url), response);
        },
      };
    },
  });
}

/** A server with the files of one version and its sw.js; tests change `files`, `online` and `fail` as they go. */
export function createServer(files) {
  const server = {
    files: { ...files }, sw: swFor(files), online: true, fail: new Set(), asked: [],
    publish(next) {
      server.files = { ...next };
      server.sw = swFor(next);
    },
    async fetch(request, options = {}) {
      const url = new URL(request.url ?? request);
      server.asked.push({ url: url.href, cache: options.cache });
      if (!server.online) throw new TypeError('No network');
      const path = url.href.slice(ROOT.length).replace(/[?#].*/, '') || 'index.html';
      if (server.fail.has(path)) throw new TypeError('Connection lost');
      const body = server.files[path];
      return body == null ? new Response('Not found', { status: 404 })
        : new Response(body, { headers: { 'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html' } });
    },
  };
  return server;
}

export function createBrowser(server, caches = createCaches()) {
  const pages = new Set();
  let active = null;
  let waiting = null;

  async function send(worker, type, details = {}) {
    const work = [];
    const event = { ...details, waitUntil: (p) => work.push(p), respondWith: (p) => { event.reply = p; work.push(p); } };
    worker.on[type]?.(event);
    const reply = await event.reply;
    for (let i = 0; i < work.length; i++) await work[i]; // more can be added while waiting
    return reply;
  }

  async function activate() {
    if (!waiting) return;
    [active, waiting] = [waiting, null];
    await send(active, 'activate');
  }

  /** Looks for another sw.js, the way a browser does after a page was opened. Says whether an install failed. */
  async function update() {
    if (!server.online || server.sw === (waiting ?? active)?.text) return 'nothing new';
    const worker = { text: server.sw, on: {}, skip: false };
    const self = {
      location: new URL('sw.js', ROOT),
      addEventListener: (type, act) => { worker.on[type] = act; },
      skipWaiting: async () => { worker.skip = true; },
      clients: { claim: async () => { for (const page of pages) page.worker = worker; } },
    };
    new Function('self', 'caches', 'fetch', worker.text)(self, caches, server.fetch);
    try {
      await send(worker, 'install');
    } catch (e) {
      return e;
    }
    waiting = worker;
    if (worker.skip || ![...pages].some((page) => page.worker === active && active)) await activate();
    return 'installed';
  }

  function request(worker, url, { method = 'GET', mode = 'no-cors' } = {}) {
    const wanted = { url: new URL(url, ROOT).href, method, mode };
    return worker ? send(worker, 'fetch', { request: wanted }) : undefined;
  }

  return {
    caches,
    update,
    /** What sw.js answers; undefined when it leaves the request to the browser. */
    ask: (url, options) => request(active, url, options),
    /** Opens a page and gives what it shows and runs. */
    async open(url = './') {
      if (![...pages].some((page) => page.worker === active)) await activate();
      const page = { worker: active };
      page.load = async (path, options) => {
        const answer = await request(page.worker, path, options);
        return (answer ?? await server.fetch(new URL(path, ROOT))).text();
      };
      // A reload asks for the new page while the old one is still there.
      page.reload = async () => {
        if (![...pages].some((p) => p.worker === active)) await activate();
        page.worker = active;
        return page.load(url, { mode: 'navigate' });
      };
      page.close = () => pages.delete(page);
      page.html = await page.load(url, { mode: 'navigate' });
      pages.add(page);
      return page;
    },
  };
}
