// Reads a pull request with gh, and understands its diff.
import { Failure, gh, PR_URL } from './common.ts';

export const DIFF_LIMIT = 150_000;
const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export type Line = [side: 'LEFT' | 'RIGHT', number: number, mark: string, text: string];
export type File = { path: string; status: string; hunks: string[]; lines: Line[] };
export type Commit = { sha: string; title: string; files: File[] };

export function target(url: unknown): [slug: string, number: number] {
  const hit = PR_URL.exec(typeof url === 'string' ? url : '');
  if (!hit) throw new Failure('That is not the address of a pull request.');
  return [`${hit[1]}/${hit[2]}`, Number(hit[3])];
}

export async function view(url: string): Promise<{ headRefOid: string }> {
  const [slug, number] = target(url);
  return JSON.parse(await gh(['pr', 'view', String(number), '--repo', slug, '--json', 'headRefOid,baseRefOid,title,body,state,id'], undefined, 20));
}

export async function diff(url: string): Promise<string> {
  const [slug, number] = target(url);
  return gh(['pr', 'diff', String(number), '--repo', slug]);
}

/** One entry per file: path, status, hunks (as GitHub wrote them) and lines as (side, number, mark, text). */
export function parse(text: string): File[] {
  const files: File[] = [];
  let one: File | null = null, old = 0, fresh = 0, left = 0, right = 0;
  for (const line of text.split('\n')) {
    let hit: RegExpExecArray | null;
    if (left > 0 || right > 0 || (one && one.hunks.length && line.startsWith('\\'))) {
      const mark = line.slice(0, 1) || ' ';
      one!.hunks.push(line);
      if (mark === '+') {
        one!.lines.push(['RIGHT', fresh, '+', line.slice(1)]);
        fresh++; right--;
      } else if (mark === '-') {
        one!.lines.push(['LEFT', old, '-', line.slice(1)]);
        old++; left--;
      } else if (mark === ' ') {
        one!.lines.push(['RIGHT', fresh, ' ', line.slice(1)]);
        old++; fresh++; left--; right--;
      }
    } else if (line.startsWith('diff --git ')) {
      const path = line.slice(line.lastIndexOf(' b/') < 0 ? 0 : line.lastIndexOf(' b/') + 3).replace(/^"+|"+$/g, '');
      one = { path, status: 'changed', hunks: [], lines: [] };
      files.push(one);
    } else if (!one) {
      continue;
    } else if ((hit = HUNK.exec(line))) {
      old = Number(hit[1]);
      fresh = Number(hit[3]);
      left = Number(hit[2] ?? 1);
      right = Number(hit[4] ?? 1);
      one.hunks.push(line);
    } else if (line.startsWith('new file')) {
      one.status = 'added';
    } else if (line.startsWith('deleted file')) {
      one.status = 'removed';
    } else if (line.startsWith('rename to ')) {
      one.status = 'renamed';
      one.path = line.slice(10);
    }
  }
  return files;
}

/** Whole files up to the limit, and the files left out. */
export function within(files: File[], limit = DIFF_LIMIT): [kept: File[], dropped: string[]] {
  let used = 0;
  const kept: File[] = [], dropped: string[] = [];
  for (const one of files) {
    const size = one.hunks.reduce((sum, h) => sum + h.length + 1, 0);
    if (used + size > limit) dropped.push(one.path);
    else {
      used += size;
      kept.push(one);
    }
  }
  return [kept, dropped];
}

export const asText = (files: File[]): string => files.map((f) => `### ${f.path} (${f.status})\n${f.hunks.join('\n')}`).join('\n');

/** [the newest commits, oldest first, each with its parsed diff; how many older ones are left out]. */
export async function commits(url: string, limit = 20): Promise<[Commit[], number]> {
  const [slug, number] = target(url);
  const listed = await gh(['api', '--paginate', `repos/${slug}/pulls/${number}/commits`, '--jq',
    '.[] | {sha: .sha, title: (.commit.message | split("\\n")[0])}']);
  // GitHub lists no more than 250
  const every: Commit[] = listed.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).slice(-250);
  const found = every.slice(-limit);
  for (const one of found) {
    one.files = parse(await gh(['api', `repos/${slug}/commits/${one.sha}`, '-H', 'Accept: application/vnd.github.diff']));
  }
  return [found, every.length - found.length];
}

/** Where the quoted changed lines stand together in this file's diff, as [first line, last line], or null. */
export function locate(files: File[], path: unknown, quote: string): [number | null, number | null] | null {
  const wanted = quote.replace(/\n+$/, '').split('\n');
  if (!wanted.every((w) => w.startsWith('+') || w.startsWith('-'))) return null;
  for (const one of files) {
    if (one.path !== path) continue;
    const have = one.lines.map(([, , mark, text]) => mark + text);
    for (let start = 0; start <= have.length - wanted.length; start++) {
      if (wanted.every((w, i) => have[start + i] === w)) {
        const fresh = one.lines.slice(start, start + wanted.length).filter((l) => l[0] === 'RIGHT').map((l) => l[1]);
        return fresh.length ? [fresh[0]!, fresh.at(-1)!] : [null, null];
      }
    }
  }
  return null;
}
