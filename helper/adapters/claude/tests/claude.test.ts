// bun test ./helper/adapters/claude/tests. Fake claude and gh, a throwaway HOME, no network.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const HERE = import.meta.dirname;
const URL = 'https://github.com/acme/app/pull/12';
let home: string;
let env: Record<string, string>;

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'bcr-test-'));
  const bin = path.join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const name of ['claude', 'gh']) {
    writeFileSync(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${HERE}/fake_${name}.ts" "$@"\n`, { mode: 0o755 });
  }
  env = { HOME: home, PATH: `${bin}:/usr/bin:/bin` };
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

async function output(job: string, input: object): Promise<any> {
  const data = Buffer.from(JSON.stringify({ interface: 1, job, input }));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(data.length);
  const child = Bun.spawn([process.execPath, path.join(HERE, '..', 'adapter.ts')], { env, stdin: 'pipe', stdout: 'pipe' });
  child.stdin.write(Buffer.concat([head, data]));
  child.stdin.flush();
  const answer = JSON.parse(Buffer.from(await new Response(child.stdout).arrayBuffer()).subarray(4).toString());
  child.stdin.end();
  expect(answer).toMatchObject({ ok: true });
  return answer.output;
}

test('a review shows its results as pending comments and never submits', async () => {
  const { id } = await output('review', { pr: { url: URL }, instructions: 'Review ' + URL });
  let review: any;
  for (let n = 0; n < 200; n++) {
    review = (await output('reviews', { pr: { url: URL } })).reviews[0];
    if (review.state !== 'running') break;
    await Bun.sleep(100);
  }
  expect(review.state).toBe('done');
  expect(review.findings).toHaveLength(1);
  expect(review.findings[0].comment.result).toBe('added');
  expect(readFileSync(path.join(home, 'prompt.txt'), 'utf8')).toBe('Review ' + URL);
  const github = JSON.parse(readFileSync(path.join(home, 'github.json'), 'utf8'));
  expect(github.comments[0]).toContain(`<!-- pr-review:1 review=${id} finding=f1 match=`);
  expect(github.mutations.flat().join(' ').toLowerCase()).not.toContain('event');
}, 30000);
