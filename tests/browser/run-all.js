#!/usr/bin/env node
// Runs every test of the plugin, one run at a time on this machine: the extension specs, then the Python tests.
// Usage: node tests/run-all.js [--specs-only | --python-only]. The extension README says what it locks and removes.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const tmp = require('./tmp.js');

const EXT = path.resolve(__dirname, '..', '..', 'extension');
const PLUGIN = path.resolve(EXT, '..');
const LOCK_NAME = 'prr-tests.lock';
const REFUSED = 3;

function alive(pid) {
  if (!Number.isInteger(pid)) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
function holder(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}
function claim(file) {
  try { fs.writeFileSync(file, JSON.stringify({ pid: process.pid, started: new Date().toISOString() }), { flag: 'wx' }); return true; } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    return false;
  }
}
function lock(file) {
  if (claim(file)) return { ok: true, stale: null };
  const held = holder(file);
  const running = held ? alive(held.pid) : false;
  if (running) return { ok: false, held };
  fs.rmSync(file, { force: true });
  return claim(file) ? { ok: true, stale: held } : { ok: false, held: holder(file) };
}
function unlock(file) {
  const held = holder(file);
  const ours = held ? held.pid === process.pid : false;
  if (ours) fs.rmSync(file, { force: true });
  return ours;
}

const above = (dir) => { const out = []; for (let d = dir; d !== path.dirname(d); d = path.dirname(d)) out.push(d); return out; };
function playwrightDir(env, cwd) {
  const near = above(cwd).concat(above(EXT)).flatMap((d) => ['playwright-core', 'playwright'].map((name) => path.join(d, 'node_modules', name)));
  return [env.PRR_PLAYWRIGHT].concat(near).filter(Boolean).find((dir) => fs.existsSync(path.join(dir, 'package.json'))) ?? '';
}
const BINARIES = [['chrome-mac-arm64', 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'],
  ['chrome-mac', 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'], ['chrome-mac', 'Chromium.app/Contents/MacOS/Chromium'], ['chrome-linux', 'chrome']];
function chromePath(env, home) {
  if (env.PRR_CHROME) return env.PRR_CHROME;
  const caches = [path.join(home, 'Library', 'Caches', 'ms-playwright'), path.join(home, '.cache', 'ms-playwright')].filter((dir) => fs.existsSync(dir));
  const builds = caches.flatMap((dir) => fs.readdirSync(dir).filter((name) => /^chromium-\d+$/.test(name)).sort().reverse().map((name) => path.join(dir, name)));
  return builds.flatMap((dir) => BINARIES.map(([folder, binary]) => path.join(dir, folder, binary))).find((file) => fs.existsSync(file)) ?? '';
}

function step(name, command, args, options) {
  const done = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options });
  const out = String(done.stdout) + String(done.stderr);
  const ok = done.status === 0;
  if (!ok) console.log(out.split('\n').slice(-60).join('\n'));
  return { name, ok, out };
}
function specs(env) {
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.spec.js')).sort().map((f) => path.join(__dirname, f));
  const ran = step('extension specs', process.execPath, ['--test', '--test-concurrency=2'].concat(files), { cwd: EXT, env });
  const count = (word) => Number((new RegExp('^. ' + word + ' (\\d+)$', 'm').exec(ran.out) ?? [0, 0])[1]);
  const skipped = /Playwright is not installed|no Chromium found/.exec(ran.out);
  console.log('extension specs: ' + count('pass') + ' passed, ' + count('fail') + ' failed, ' + count('skipped') + ' skipped' + (skipped ? ' (' + skipped[0] + ')' : ''));
  return [ran];
}
function python(env) {
  const files = fs.readdirSync(path.join(PLUGIN, 'tests', 'helper')).filter((f) => /^test-.*\.py$/.test(f)).filter((f) => f !== 'test-ext-browser.py').sort();
  const ran = files.map((f) => step('python ' + f, 'python3', ['-W', 'ignore', '-I', path.join(PLUGIN, 'tests', 'helper', f)], { cwd: PLUGIN, env }));
  console.log('python tests: ' + ran.filter((r) => r.ok).length + ' of ' + ran.length + ' files passed (test-ext-browser.py left out: the specs ran above)');
  return ran;
}

function main(argv) {
  const file = path.join(os.tmpdir(), LOCK_NAME);
  const got = lock(file);
  if (!got.ok) {
    console.log('another test run holds ' + file + ': pid ' + got.held.pid + ', started ' + got.held.started + '. Wait for it, or remove the file when that pid is not a test run.');
    return REFUSED;
  }
  if (got.stale) console.log('removed a stale lock: pid ' + String(got.stale.pid) + ' is not running');
  process.on('exit', () => unlock(file));
  ['SIGINT', 'SIGTERM'].forEach((signal) => process.on(signal, () => process.exit(130)));
  const scratch = tmp.mk('prr-run-');
  const env = { ...process.env, TMPDIR: scratch, PR_REVIEW_NO_CLIPBOARD: '1', REVIEW_SETTINGS_FILE: path.join(scratch, 'review-settings.json'),
    PRR_PLAYWRIGHT: playwrightDir(process.env, process.cwd()), PRR_CHROME: chromePath(process.env, os.homedir()) };
  console.log('Playwright: ' + (env.PRR_PLAYWRIGHT ? env.PRR_PLAYWRIGHT : 'not found, set PRR_PLAYWRIGHT') + '\nChromium: ' + (env.PRR_CHROME ? env.PRR_CHROME : 'not found, set PRR_CHROME'));
  const ran = (argv.includes('--python-only') ? [] : specs(env)).concat(argv.includes('--specs-only') ? [] : python(env));
  const failed = ran.filter((r) => !r.ok).map((r) => r.name);
  console.log(failed.length ? 'FAILED: ' + failed.join(', ') : 'all passed');
  return failed.length ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { LOCK_NAME, REFUSED, alive, lock, unlock, playwrightDir, chromePath };
