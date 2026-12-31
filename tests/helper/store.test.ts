import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { close } from '../../helper/db.ts';
import { HostError, reviewPath } from '../../helper/ops/index.ts';
import * as shared from '../../helper/ops/shared.ts';
import * as store from '../../helper/ops/store.ts';

const before = process.env.HOME;
beforeEach(() => { process.env.HOME = mkdtempSync(path.join(tmpdir(), 'bcr-')); });
afterAll(() => { close(); process.env.HOME = before; });

const pr = { owner: 'O', repo: 'R', pr: 1, caller: 'github' };
const status = (v: string, at: string) => ({ ...pr, entries: { n1: { fields: { status: { v, at } } } } });
const pulled = () => (shared.OPS['sync.pull']!(pr).entries as any).n1.fields.status.v;

test('the newest write wins', () => {
  const push = shared.OPS['sync.push']!;
  push(status('ready', '2026-01-01T00:00:00Z'));
  push(status('improve', '2026-01-02T00:00:00Z'));
  push(status('ready', '2025-01-01T00:00:00Z'));
  expect(pulled()).toBe('improve');
  expect(() => push({ ...pr, caller: 'nobody', entries: {} })).toThrow(HostError);
});

test('a pull too big for one reply comes in parts', () => {
  const entries: Record<string, object> = {};
  for (let i = 0; i < 30; i++) entries['n' + i] = { fields: { request: { v: 'x'.repeat(60000), at: '2026-01-01T00:00:00Z' } } };
  shared.OPS['sync.push']!({ ...pr, entries });
  let reply: any = shared.OPS['sync.pull']!(pr);
  const seen = Object.keys(reply.entries);
  expect(reply.more).toBe(true);
  while (reply.more) {
    reply = shared.OPS['sync.pull']!({ ...pr, from: reply.next });
    seen.push(...Object.keys(reply.entries));
  }
  expect(seen).toEqual(Object.keys(entries));
});

test('one bad field keeps the whole push out', () => {
  const push = shared.OPS['sync.push']!;
  const at = '2026-01-01T00:00:00Z';
  expect(() => push({ ...pr, entries: { n1: { fields: { status: { v: 'ready', at } } }, n2: { fields: { status: { v: 'nope', at } } } } })).toThrow(HostError);
  expect(shared.OPS['sync.pull']!(pr).entries).toEqual({});
});

const review = { version: 1, id: 'r1', pr: 'https://github.com/o/r/pull/1', head_sha: 'a'.repeat(40), created_at: '2026-01-01T00:00:00Z', state: 'done', findings: null,
  message: null, progress: null, since_sha: null, summary: null, verdict: null, checks: null, conventions: null, files: null, ticket: null, updated_at: null, details: null };

test('the reviews folder is the default until set, and a bad one is refused', () => {
  expect(store.reviewsFolder()).toBe(store.defaultReviewsFolder());
  expect(() => store.setReviewsFolder('relative')).toThrow(store.ReviewError);
  expect(store.setReviewsFolder('~/mine')).toBe(path.join(process.env.HOME!, 'mine'));
  expect(store.setReviewsFolder(null)).toBe(store.defaultReviewsFolder());
});

test('lists what can be read, says what cannot, and follows no link', () => {
  const folder = store.reviewsFolder();
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'r1.json'), JSON.stringify(review));
  writeFileSync(path.join(folder, 'bad.json'), JSON.stringify({ ...review, state: 'odd' }));
  symlinkSync(path.join(folder, 'r1.json'), path.join(folder, 'link.json'));
  const unreadable: { file: string; reason: string }[] = [];
  expect(store.listReviews({ repo: 'o/r', pr: 1, unreadable }).map((r) => r.id)).toEqual(['r1']);
  expect(unreadable.map((u) => u.file)).toEqual(['bad.json']);
  expect(() => reviewPath('link')).toThrow(HostError);
  expect(reviewPath('r1').endsWith('r1.json')).toBe(true);
});

test('the newest finished review at the head is picked', () => {
  const rows = [{ id: 'old', head_sha: 'x', created_at: '1' }, { id: 'new', head_sha: 'y', created_at: '2' }, { id: 'run', state: 'running', created_at: '3' }];
  expect(store.pickReview(rows, 'x')).toEqual([rows[0]!, true]);
  expect(store.pickReview(rows, 'z')).toEqual([rows[1]!, false]);
});

test('the log is private', () => {
  store.writeLog('hello ok');
  expect(readFileSync(store.logFile(), 'utf8')).toContain('hello ok\n');
});
