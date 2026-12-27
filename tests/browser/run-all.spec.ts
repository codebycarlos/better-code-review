// The lock and the verdict of tests/browser/run-all.ts: one run at a time, and a new run replaces the lock a dead run left.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const tmp = require('./tmp.ts');
const runAll = require('./run-all.ts');

const RUNNER = path.join(__dirname, 'run-all.ts');
const lockIn = (dir: any) => path.join(dir, runAll.LOCK_NAME);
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

const summary = (pass: any, skipped: any, lines: string[] = []) => lines.concat('ℹ pass ' + pass, 'ℹ fail 0', 'ℹ skipped ' + skipped, '').join('\n');
const SHOT = '﹣ dark theme (0.1ms) # set PRR_SHOTS to take screenshots';

test('a run where browser tests did not run is not a pass', () => {
  assert.equal(runAll.judge(summary(3, 0), 0).ok, true);
  assert.equal(runAll.judge(summary(3, 1, [SHOT]), 0).ok, true, 'the screenshot test is the one allowed skip');
  const none = runAll.judge(summary(0, 40, ['﹣ a (0ms) # no Chromium found (set PRR_CHROME)']), 0);
  assert.equal(none.ok, false);
  assert.match(none.line, /did not run \(no Chromium found/);
  assert.equal(runAll.judge(summary(9, 2, [SHOT]), 0).ok, false);
  assert.equal(runAll.judge('', 0).ok, false, 'nothing counted');
  assert.equal(runAll.judge(summary(3, 0), 1).ok, false);
});

test('the runner has the unit tests and the review format test, and CI runs the runner', () => {
  const files = runAll.suites();
  const names = (list: any) => list.map((f: any) => path.basename(f));
  assert.deepEqual(names(files.unit), fs.readdirSync(path.join(__dirname, '..', 'unit')).filter((f: string) => f.endsWith('.cts')).sort());
  assert.ok(names(files.python).includes('test_review_format.py'));
  assert.ok(names(files.python).includes('test_interface.py'));
  assert.ok(names(files.specs).includes('run-all.spec.ts'));
  const ci = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(ci, /run: node tests\/browser\/run-all\.ts --unit-and-python$/m);
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', '.githooks', 'pre-push'), 'utf8'), /node tests\/browser\/run-all\.ts \|\| exit 1$/m);
});

test('every test file the support files and the live check name is there', () => {
  const root = path.join(__dirname, '..', '..');
  const read = fs.readdirSync(__dirname).filter((f: string) => /\.(ts|md)$/.test(f) && f !== 'run-all.spec.ts');
  const gone = read.flatMap((file: string) => (fs.readFileSync(path.join(__dirname, file), 'utf8').match(/\btests\/[\w/.-]+\.(ts|js|py|md)\b/g) ?? [])
    .filter((named: any) => !fs.existsSync(path.join(root, named))).map((named: string) => file + ': ' + named));
  assert.deepEqual(gone, []);
});
