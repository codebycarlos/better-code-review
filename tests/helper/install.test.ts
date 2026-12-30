// The installer and the release script. Every install goes to a temporary HOME, with a shell script standing in for the program.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import manifest from '../../extension/manifest.json' with { type: 'json' };
import * as reviews from '../../helper/adapters/claude/reviews.ts';
import * as release from '../../scripts/helper-release.ts';
import { close, db } from '../../helper/db.ts';
import { install, uninstall } from '../../helper/install.ts';

const before = process.env.HOME;
let folder: string, home: string;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'bcr-install-'));
  home = path.join(folder, 'home');
  mkdirSync(home);
  process.env.HOME = home;
});
afterEach(() => {
  close();
  process.env.HOME = before;
  rmSync(folder, { recursive: true, force: true });
});

/** A program that answers hello, and passes install and uninstall on to the real installer. */
function program(version: string = manifest.version): string {
  const reply = JSON.stringify({ ok: true, host_version: version });
  const length = '\\' + reply.length.toString(8).padStart(3, '0') + '\\0\\0\\0';
  const file = path.join(folder, 'program');
  const installer = path.join(import.meta.dirname, '..', '..', 'helper', 'install.ts');
  writeFileSync(file, `#!/bin/sh
case $1 in
  host) cat >/dev/null; printf '${length}'; printf '%s' '${reply}' ;;
  install | uninstall) exec '${process.execPath}' -e 'const m = await import("${installer}"); const [c, ...a] = process.argv.slice(1); process.exit(c === "install" ? m.install(a, "${file}") : m.uninstall(a))' -- "$@" ;;
esac
`);
  chmodSync(file, 0o755);
  return file;
}

const chrome = () => path.join(home, process.platform === 'darwin' ? 'Library/Application Support/Google/Chrome' : '.config/google-chrome',
  'NativeMessagingHosts', 'com.better_code_review.helper.json');
const installed = () => path.join(home, '.local/share/ai-pr-review/helper', manifest.version);

test('installs, keeps your adapters through an update, and uninstalls', () => {
  const own = path.join(home, '.local/share/better-code-review/adapters/mine/adapter');
  mkdirSync(path.dirname(own), { recursive: true });
  writeFileSync(own, 'mine');
  expect(install(['--extension-id', 'p'.repeat(32)], program())).toBe(0);
  expect(install([], program())).toBe(0);
  expect(JSON.parse(readFileSync(chrome(), 'utf8')).allowed_origins).toContain(`chrome-extension://${'p'.repeat(32)}/`);
  const launcher = readFileSync(path.join(installed(), 'launcher'), 'utf8');
  expect(launcher).toContain('PATH=');
  expect(launcher).not.toContain(process.execPath);
  expect(readFileSync(own, 'utf8')).toBe('mine');
  expect(uninstall()).toBe(0);
  expect(existsSync(chrome())).toBe(false);
  expect(existsSync(installed())).toBe(false);
  expect(existsSync(own)).toBe(true);
});

test('a helper that answers wrongly is not installed', () => {
  expect(install([], program('0.0.0'))).toBe(1);
  expect(existsSync(installed())).toBe(false);
  expect(existsSync(chrome())).toBe(false);
});

test('nothing changes while a review is running', () => {
  db().query('INSERT INTO adapter_job (id, pr, state, data, updated_at) VALUES (?, ?, ?, ?, ?)').run('a', 'pr', 'running', '{}', '');
  reviews.remember('a', process.pid);
  expect(install([], program())).toBe(1);
  expect(uninstall()).toBe(1);
});

test('the install script checks the download before using it', () => {
  const out = path.join(folder, 'release');
  const platform = `${process.platform}-${process.arch}`;
  release.pack(out, { [platform]: program() });
  const run = (archive: string, ...args: string[]) => spawnSync('sh', [path.join(out, release.SCRIPT), ...args],
    { encoding: 'utf8', env: { HOME: home, PATH: process.env.PATH, TMPDIR: folder, BETTER_CODE_REVIEW_ARCHIVE: archive } });
  const good = path.join(out, release.archiveName(platform));
  const bad = path.join(folder, 'bad.gz');
  writeFileSync(bad, Buffer.concat([readFileSync(good), Buffer.from('x')]));
  expect(run(bad).stderr).toContain('does not match this release');
  expect(existsSync(installed())).toBe(false);
  expect(run(good).status).toBe(0);
  expect(existsSync(chrome())).toBe(true);
  expect(run(good, '--uninstall').status).toBe(0);
  expect(existsSync(installed())).toBe(false);
});
