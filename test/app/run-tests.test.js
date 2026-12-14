// The tool that runs the tests has to stop a run that is stuck, with everything it started.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const tool = fileURLToPath(new URL('../../tools/run-tests.mjs', import.meta.url));

// Stuck for far longer than the limit below, but not for ever: when the run around this one is stopped, nothing else
// would stop the loop.
const STUCK = 'for (const end = Date.now() + 20_000; Date.now() < end;);';

/** Runs a test file with the given text. The file's process number is left in `pid`. */
function run(t, text, limit, options = '') {
  const folder = mkdtempSync(join(tmpdir(), 'run-tests-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, 'a.test.mjs');
  const pid = join(folder, 'pid');
  writeFileSync(file, `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(pid)}, String(process.pid));\n${text}`);
  const { NODE_TEST_CONTEXT, ...rest } = process.env; // with it the inner run would not start
  const env = { ...rest, NODE_OPTIONS: options };
  const { status, stderr } = spawnSync(process.execPath, [tool, String(limit), file], { env, encoding: 'utf8' });
  return { status, stderr, pid: Number(readFileSync(pid, 'utf8')) };
}

async function ended(pid) {
  for (let n = 0; n < 100; n++) {
    try {
      process.kill(pid, 0);
    } catch (e) {
      return e.code === 'ESRCH';
    }
    await wait(20);
  }
  return false;
}

test('a run that is stuck is stopped at the limit, with nothing left behind and no other error', async (t) => {
  const { status, stderr, pid } = run(t, STUCK, 3);
  assert.equal(status, 124);
  assert.equal(stderr.trim(), 'Stopped: the tests took longer than 3 seconds');
  assert.ok(await ended(pid), 'the test file is stopped too');
});

test('a second stop that is refused because all has ended is no error', (t) => {
  const refuse = `let n = 0; const { kill } = process; process.kill = (pid, signal) => {
    if (signal === 'SIGKILL' && n++) throw Object.assign(new Error('kill EPERM'), { code: 'EPERM' });
    return kill.call(process, pid, signal);
  };`;
  const { status, stderr } = run(t, STUCK, 3, `--import=data:text/javascript,${encodeURIComponent(refuse)}`);
  assert.deepEqual([status, stderr.trim()], [124, 'Stopped: the tests took longer than 3 seconds']);
});

test('the exit code tells whether the tests passed', (t) => {
  assert.equal(run(t, '', 30).status, 0);
  assert.equal(run(t, "throw new Error('no');", 30).status, 1);
});
