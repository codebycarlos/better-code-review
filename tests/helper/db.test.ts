import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cacheRead, cacheWrite, close, db, dbFile, tx } from '../../helper/db.ts';
import { give } from '../../helper/ops/numbers.ts';

const before = process.env.HOME;
beforeEach(() => { process.env.HOME = mkdtempSync(path.join(tmpdir(), 'bcr-')); });
afterAll(() => { close(); process.env.HOME = before; });

test('opens in WAL mode, private to you', () => {
  expect(db().query('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
  expect(statSync(dbFile()).mode & 0o777).toBe(0o600);
});

test('a throw rolls the transaction back', () => {
  expect(() => tx(() => { cacheWrite('a', 'k', { n: 1 }); throw new Error('no'); })).toThrow('no');
  expect(cacheRead('a', 'k', 60)).toBeNull();
  cacheWrite('a', 'k', { n: 2 });
  expect(cacheRead('a', 'k', 60)).toEqual({ n: 2 });
  expect(cacheRead('a', 'k', 0)).toBeNull();
});

test('a comment keeps its number, and numbers only go up', () => {
  const rows = [{ node_id: 'b', created_at: '2' }, { node_id: 'a', created_at: '1' }];
  expect(give(['o', 'r', 1], rows)).toBe(3);
  expect(rows.map((r: { node_id: string; number?: number }) => r.number)).toEqual([2, 1]);
  const later: { node_id: string; created_at: string; number?: number }[] = [{ node_id: 'c', created_at: '0' }];
  expect(give(['o', 'r', 1], later)).toBe(4);
  expect(later[0]!.number).toBe(3);
});

test('processes writing at once do not lose numbers', async () => {
  const code = `import { give } from '${path.resolve('helper/ops/numbers.ts')}';
    for (let i = 0; i < 20; i++) give(['o', 'r', 1], [{ node_id: process.argv[1] + i }]);`;
  const runs = ['a', 'b', 'c', 'd'].map((name) => Bun.spawn([process.execPath, '-e', code, name], { env: { ...process.env }, stderr: 'inherit' }).exited);
  expect(await Promise.all(runs)).toEqual([0, 0, 0, 0]);
  expect(give(['o', 'r', 1], [])).toBe(81);
  rmSync(process.env.HOME!, { recursive: true, force: true });
});
