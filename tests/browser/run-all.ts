#!/usr/bin/env node
// Runs every test, one run at a time on this machine: the browser specs, the unit tests, then the helper and packaging tests.
// Usage: node tests/browser/run-all.ts [--specs-only | --helper-only | --unit-and-helper]
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const tmp = require('./tmp.ts');

const EXT = path.resolve(__dirname, '..', '..', 'extension');
const PLUGIN = path.resolve(EXT, '..');
const LOCK_NAME = 'prr-tests.lock';
const REFUSED = 3;
type Held = { pid: number; started: string };

function alive(pid: unknown) {
  if (!Number.isInteger(pid)) return false;
  try { process.kill(pid as number, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}
function holder(file: string): Held | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}
function claim(file: string) {
  try { fs.writeFileSync(file, JSON.stringify({ pid: process.pid, started: new Date().toISOString() }), { flag: 'wx' }); return true; } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    return false;
  }
}
function lock(file: string): { ok: boolean; held?: Held | null; stale?: Held | null } {
  if (claim(file)) return { ok: true, stale: null };
  const held = holder(file);
  const running = held ? alive(held.pid) : false;
  if (running) return { ok: false, held };
  fs.rmSync(file, { force: true });
  return claim(file) ? { ok: true, stale: held } : { ok: false, held: holder(file) };
}
function unlock(file: string) {
  const held = holder(file);
  const ours = held ? held.pid === process.pid : false;
  if (ours) fs.rmSync(file, { force: true });
  return ours;
}

const above = (dir: string) => { const out: string[] = []; for (let d = dir; d !== path.dirname(d); d = path.dirname(d)) out.push(d); return out; };
function playwrightDir(env: NodeJS.ProcessEnv, cwd: string) {
  const near = above(cwd).concat(above(EXT)).flatMap((d: string) => ['playwright-core', 'playwright'].map((name) => path.join(d, 'node_modules', name)));
  return [env.PRR_PLAYWRIGHT].concat(near).filter(Boolean).find((dir) => fs.existsSync(path.join(dir!, 'package.json'))) ?? '';
}
const BINARIES: [string, string][] = [['chrome-mac-arm64', 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'],
  ['chrome-mac', 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'], ['chrome-mac', 'Chromium.app/Contents/MacOS/Chromium'], ['chrome-linux', 'chrome'], ['chrome-linux64', 'chrome']];
function chromePath(env: NodeJS.ProcessEnv, home: string) {
  if (env.PRR_CHROME) return env.PRR_CHROME;
  const caches = [path.join(home, 'Library', 'Caches', 'ms-playwright'), path.join(home, '.cache', 'ms-playwright')].filter((dir: string) => fs.existsSync(dir));
  const builds = caches.flatMap((dir) => fs.readdirSync(dir).filter((name: string) => /^chromium-\d+$/.test(name)).sort().reverse().map((name: string) => path.join(dir, name)));
  return builds.flatMap((dir) => BINARIES.map(([folder, binary]) => path.join(dir, folder, binary))).find((file) => fs.existsSync(file)) ?? '';
}

function step(name: string, command: string, args: string[], options: import('node:child_process').SpawnSyncOptions) {
  const done = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options });
  const out = String(done.stdout) + String(done.stderr);
  const ok = done.status === 0;
  if (!ok) console.log(out.split('\n').slice(-60).join('\n'));
  return { name, ok, out };
}
const testsIn = (folder: string, pattern: RegExp): string[] => fs.readdirSync(path.join(PLUGIN, 'tests', folder)).filter((f: string) => pattern.test(f)).sort().map((f: string) => path.join(PLUGIN, 'tests', folder, f));
function suites() {
  return { specs: testsIn('browser', /\.spec\.ts$/), unit: testsIn('unit', /\.test\.cts$/),
    python: testsIn('helper', /^test-.*\.py$/) };
}

// a skip means a test did not run, and node still exits 0
function judge(out: string, status: number) {
  const count = (word: string) => Number((new RegExp('^. ' + word + ' (\\d+)$', 'm').exec(out) ?? [0, 0])[1]);
  const passed = count('pass'), failed = count('fail'), skipped = count('skipped');
  const unexpected = skipped;
  const why = /Playwright is not installed|no Chromium found/.exec(out);
  return { ok: status === 0 && passed > 0 && unexpected <= 0,
    line: passed + ' passed, ' + failed + ' failed, ' + skipped + ' skipped' + (unexpected > 0 ? ': ' + unexpected + ' did not run' + (why ? ' (' + why[0] + ')' : '') : '') };
}
function nodeTests(name: string, files: string[], env: NodeJS.ProcessEnv) {
  const ran = step(name, process.execPath, ['--test', '--test-reporter=spec', '--test-timeout=600000', '--test-force-exit', '--test-concurrency=' + (process.env.CI ? 2 : 6)].concat(files), { cwd: EXT, env });
  const verdict = judge(ran.out, ran.ok ? 0 : 1);
  console.log(name + ': ' + verdict.line);
  return { ...ran, ok: verdict.ok };
}
// the helper's tests run on Bun; packaging is checked in Python
function helper(env: NodeJS.ProcessEnv) {
  const bun = step('helper tests', path.join(PLUGIN, 'node_modules', '.bin', 'bun'), ['test', '--timeout', '30000', './tests/helper', './helper/adapters/claude/tests'], { cwd: PLUGIN, env });
  console.log('helper tests: ' + (bun.ok ? 'passed' : 'failed'));
  const ran = suites().python.map((f) => step('python ' + path.basename(f), 'python3', ['-W', 'ignore', '-I', f], { cwd: PLUGIN, env }));
  console.log('python tests: ' + ran.filter((r) => r.ok).length + ' of ' + ran.length + ' files passed');
  return [bun, ...ran];
}

// the README and docs show only the pictures npm run pictures makes, and all of them
function pictures(env: NodeJS.ProcessEnv) {
  const ran = step('docs pictures', process.execPath, [path.join(PLUGIN, 'scripts', 'docs-pictures.ts'), '--check'], { cwd: PLUGIN, env });
  console.log('docs pictures: ' + (ran.ok ? ran.out.trim() : 'failed'));
  return ran;
}

function main(argv: string[]) {
  const file = path.join(os.tmpdir(), LOCK_NAME);
  const got = lock(file);
  if (!got.ok) {
    console.log('another test run holds ' + file + ': pid ' + got.held!.pid + ', started ' + got.held!.started + '. Wait for it, or remove the file when that pid is not a test run.');
    return REFUSED;
  }
  if (got.stale) console.log('removed a stale lock: pid ' + String(got.stale.pid) + ' is not running');
  process.on('exit', () => unlock(file));
  const built = spawnSync(process.execPath, [path.join(PLUGIN, 'scripts', 'build.mjs')], { stdio: 'inherit' });
  if (built.status !== 0) return 1;
  if (spawnSync('python3', [path.join(PLUGIN, 'scripts', 'make-pages.py')], { stdio: 'inherit' }).status !== 0) return 1;
  ['SIGINT', 'SIGTERM'].forEach((signal) => process.on(signal, () => process.exit(130)));
  const scratch = tmp.mk('prr-run-');
  const env = { ...process.env, PRR_RUNNER: '1', TMPDIR: scratch, PR_REVIEW_NO_CLIPBOARD: '1',
    PRR_PLAYWRIGHT: playwrightDir(process.env, process.cwd()), PRR_CHROME: chromePath(process.env, os.homedir()) };
  console.log('Playwright: ' + (env.PRR_PLAYWRIGHT ? env.PRR_PLAYWRIGHT : 'not found, set PRR_PLAYWRIGHT') + '\nChromium: ' + (env.PRR_CHROME ? env.PRR_CHROME : 'not found, set PRR_CHROME'));
  const files = suites(), only = (name: string) => argv.includes('--' + name + '-only');
  const ran: { name: string; ok: boolean; out: string }[] = [];
  if (!only('helper') && !argv.includes('--unit-and-helper')) ran.push(nodeTests('browser specs', files.specs, env));
  if (!only('helper') && !only('specs')) ran.push(nodeTests('unit tests', files.unit, env));
  if (!only('specs')) ran.push(...helper(env), pictures(env));
  const failed = ran.filter((r) => !r.ok).map((r) => r.name);
  console.log(failed.length ? 'FAILED: ' + failed.join(', ') : 'all passed');
  return failed.length ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { playwrightDir, chromePath };
