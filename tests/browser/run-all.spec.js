// The lock of tests/run-all.js: one run at a time, and a new run replaces the lock a dead run left.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const tmp = require('./tmp.js');
const runAll = require('./run-all.js');

const RUNNER = path.join(__dirname, 'run-all.js');
const lockIn = (dir) => path.join(dir, runAll.LOCK_NAME);
const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid;

test('the first run gets the lock, a second run is refused, only the owner removes it', () => {
  const file = lockIn(tmp.mk('prr-lock-'));
  assert.deepEqual(runAll.lock(file), { ok: true, stale: null });
  const again = runAll.lock(file);
  assert.deepEqual([again.ok, again.held.pid], [false, process.pid]);
  assert.equal(runAll.unlock(file), true);
  assert.equal(fs.existsSync(file), false);
  fs.writeFileSync(file, JSON.stringify({ pid: process.ppid, started: 'earlier' }));
  assert.equal(runAll.unlock(file), false, 'a lock another process holds stays');
  assert.equal(fs.existsSync(file), true);
});

test('a lock whose process is gone, or that cannot be read, is stale and the next run gets it', () => {
  const file = lockIn(tmp.mk('prr-lock-'));
  const pid = deadPid();
  fs.writeFileSync(file, JSON.stringify({ pid, started: 'earlier' }));
  const got = runAll.lock(file);
  assert.deepEqual([got.ok, got.stale.pid], [true, pid]);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pid, process.pid);
  fs.writeFileSync(file, 'not json');
  assert.equal(runAll.lock(file).ok, true);
  assert.equal(runAll.alive(process.pid), true);
  assert.equal(runAll.alive(pid), false);
});

test('the runner refuses to start under a held lock, which it leaves alone', () => {
  const dir = tmp.mk('prr-lock-');
  fs.writeFileSync(lockIn(dir), JSON.stringify({ pid: process.pid, started: 'earlier' }));
  const done = spawnSync(process.execPath, [RUNNER, '--specs-only'], { encoding: 'utf8', env: { ...process.env, TMPDIR: dir } });
  assert.equal(done.status, runAll.REFUSED, done.stdout + done.stderr);
  assert.match(done.stdout, new RegExp('another test run holds .*pid ' + process.pid));
  assert.equal(JSON.parse(fs.readFileSync(lockIn(dir), 'utf8')).pid, process.pid);
  assert.deepEqual(fs.readdirSync(dir), [runAll.LOCK_NAME], 'a refused run makes no folder');
});

test('the Chromium and Playwright the environment names win over a search', () => {
  const home = tmp.mk('prr-home-');
  assert.equal(runAll.chromePath({ PRR_CHROME: '/somewhere/chrome' }, home), '/somewhere/chrome');
  assert.equal(runAll.chromePath({}, home), '');
  const binary = path.join(home, '.cache', 'ms-playwright', 'chromium-1200', 'chrome-linux', 'chrome');
  fs.mkdirSync(path.dirname(binary), { recursive: true });
  fs.writeFileSync(binary, '');
  assert.equal(runAll.chromePath({}, home), binary);
  const pkg = path.join(home, 'node_modules', 'playwright-core');
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), '{}');
  assert.equal(runAll.playwrightDir({}, path.join(home, 'a', 'b')), pkg);
  assert.equal(runAll.playwrightDir({ PRR_PLAYWRIGHT: pkg + '-missing' }, home), pkg, 'a named folder that does not exist is passed over');
});
