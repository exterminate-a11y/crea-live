// Checks that a website sends every file of the app exactly as it is in this folder:
// node tools/check-live.mjs <address> [limit in minutes]
// GitHub Pages has sent empty files as if all was well, for some only compressed or only uncompressed, and
// different ones from one minute to the next. So every form is asked for, and all has to stay right for longer than the
// website's own cache keeps an answer: looks within that time mostly get the same copy again.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listFiles } from './make-sw.mjs';

const ENCODINGS = ['gzip, deflate, br, zstd', 'gzip', 'identity']; // the first is what browsers ask for
const MINUTE = 60_000;
const STAY_MS = 11 * MINUTE; // GitHub Pages keeps answers for 10 minutes
const PAUSE_MS = MINUTE;
const ANSWER_MS = 30_000; // for one file
const LIMIT = 30; // minutes; at first the website may still send the version before this one

/** The files of the app in `root`, as `[path, content]`; the address itself is the path ''. */
export function appFiles(root) {
  const read = (file) => readFileSync(path.join(root, file));
  return [['', read('index.html')], ...['sw.js', ...listFiles(root)].map((file) => [file, read(file)])];
}

/**
 * Asks `address` once for every file in every encoding: how many answers were `right`, and a line for each that was
 * `wrong`. A redirect is wrong, because browsers take no service worker from one. Only an answer that was compared and is the same counts as right; whatever else happens is wrong.
 */
export async function look(address, files, get = fetch) {
  let right = 0;
  const wrong = [];
  for (const encoding of ENCODINGS) {
    await Promise.all(files.map(async ([file, content]) => {
      let problem;
      try {
        const reply = await get(new URL(file, address).href, {
          headers: { 'accept-encoding': encoding }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(ANSWER_MS),
        });
        const body = Buffer.from(await reply.arrayBuffer());
        if (reply.ok && body.equals(content)) {
          right++;
          return;
        }
        problem = reply.ok ? `${body.length} bytes that are not the ${content.length} expected` : `status ${reply.status}`;
      } catch (e) {
        // The cause says more, but has no text when a server with several addresses cannot be reached.
        problem = e?.cause?.message || e?.cause?.code || e?.message || 'no answer';
      }
      wrong.push(`${file || 'the address itself'} (${encoding}): ${problem}`);
    }));
  }
  return { right, wrong };
}

/** Looks until all `total` answers have been right for `STAY_MS`: true, or false when that takes longer than `limit` ms. */
async function settles(lookOnce, total, { limit, log, now, wait }) {
  const end = now() + limit;
  for (let since = null; ;) {
    const started = now();
    const { right, wrong } = await lookOnce();
    since = right === total ? since ?? started : null;
    log([`${right} of ${total} answers right${since === null ? '' : `, for ${Math.floor((started - since) / MINUTE)} minutes`}`, ...wrong].join('\n  '));
    if (since !== null && started - since >= STAY_MS) return true;
    if (now() + PAUSE_MS > end) return false;
    await wait(PAUSE_MS);
  }
}

/** What the command does with `args`; gives its exit code. */
export async function run(args, files, { get = fetch, log = console.log, now = () => performance.now(), wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  const [address, minutes = LIMIT] = args;
  if (!/^https?:\/\/.*\/$/.test(address ?? '') || !(Number(minutes) > 0)) {
    log('Usage: node tools/check-live.mjs <address that ends in /> [limit in minutes]');
    return 2;
  }
  if (!files.length) {
    log('There are no files to check');
    return 2;
  }
  log(`${files.length} files in ${ENCODINGS.length} encodings`);
  if (await settles(() => look(address, files, get), files.length * ENCODINGS.length, { limit: minutes * MINUTE, log, now, wait })) return 0;
  log('The website does not keep sending the app as it is here. Publish it again.');
  return 1;
}

if (import.meta.main) {
  process.exitCode = await run(process.argv.slice(2), appFiles(fileURLToPath(new URL('..', import.meta.url))));
}
