// The extension, the helper and the installer agree on versions: hello reports the extension's version, and a contract
// mismatch says what to do.
import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PROTOCOL } from '../../helper/ops/index.ts';

const ROOT = path.join(import.meta.dirname, '..', '..');
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), 'utf8');

function talk(message: object): any {
  const data = Buffer.from(JSON.stringify(message));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(data.length);
  const home = mkdtempSync(path.join(tmpdir(), 'bcr-contract-'));
  try {
    const done = spawnSync(process.execPath, [path.join(ROOT, 'helper', 'main.ts')],
      { input: Buffer.concat([head, data]), env: { ...process.env, HOME: home }, timeout: 30_000 });
    return JSON.parse(done.stdout.subarray(4, 4 + done.stdout.readUInt32LE()).toString('utf8'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test('hello reports the version of the extension', () => {
  const want = JSON.parse(read('extension', 'manifest.json')).version;
  const reply = talk({ v: 2, op: 'hello' });
  expect(want).toBeTruthy();
  expect([reply.extension_version, reply.host_version]).toEqual([want, want]);
});

test('the install check reads that field', () => {
  expect(read('helper', 'install.ts')).toContain('host_version');
});

test('all three places name the same contract version', () => {
  const extension = Number(/version:\s*(\d+)/.exec(read('extension', 'lib', 'protocol.ts'))![1]);
  const title = Number(/contract, version (\d+)/.exec(read('extension', 'CONTRACT.md'))![1]);
  expect([extension, PROTOCOL]).toEqual([title, title]);
  expect(read('helper', 'install.ts')).not.toMatch(/\bv: 2\b/);
});

test('a newer extension is told to update the helper', () => {
  const reply = talk({ v: 3, op: 'hello' });
  expect([reply.ok, reply.state, reply.v]).toEqual([false, 'protocol', 2]);
  expect(reply.detail).toBe('This needs a newer helper. To update it, open Preferences, then Helper.');
});
