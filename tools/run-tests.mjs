// Runs the tests with a time limit: node tools/run-tests.mjs [limit in seconds] [test files]
// --test-timeout cannot stop a test that is stuck in a loop, so this also stops the whole run from outside.
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const limit = /^\d+$/.test(args[0] ?? '') ? Number(args.shift()) : 300;
if (!(limit > 0)) throw new Error('The limit must be above 0 seconds');

// Its own process group, so that the test files' processes can be stopped along with it.
const run = spawn(process.execPath, ['--test', '--test-timeout=60000', ...args], { stdio: 'inherit', detached: true });

let stopped = false;

function stopAll() {
  try {
    process.kill(-run.pid, 'SIGKILL');
    stopped = true;
  } catch (e) {
    // Nothing left to stop. After a first stop macOS says EPERM for that while the processes are cleared away.
    if (e.code !== 'ESRCH' && !(stopped && e.code === 'EPERM')) throw e;
  }
}

const timer = setTimeout(() => {
  console.error(`Stopped: the tests took longer than ${limit} seconds`);
  process.exitCode = 124;
  stopAll();
}, limit * 1000);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1));
process.on('exit', stopAll);
run.on('error', (e) => { throw e; });
run.on('exit', (code) => {
  clearTimeout(timer);
  process.exitCode ??= code ?? 1;
});
