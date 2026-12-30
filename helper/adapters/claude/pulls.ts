// Reads a pull request with gh, and understands its diff.
import { Failure, gh, PR_URL } from './common.ts';

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export type Line = [side: 'LEFT' | 'RIGHT', number: number, mark: string, text: string];
export type File = { path: string; status: string; hunks: string[]; lines: Line[] };

export function target(url: unknown): [slug: string, number: number] {
  const hit = PR_URL.exec(typeof url === 'string' ? url : '');
  if (!hit) throw new Failure('That is not the address of a pull request.');
  return [`${hit[1]}/${hit[2]}`, Number(hit[3])];
}

export async function view(url: string): Promise<{ headRefOid: string }> {
  const [slug, number] = target(url);
  return JSON.parse(await gh(['pr', 'view', String(number), '--repo', slug, '--json', 'headRefOid,baseRefOid,title,body,state,id']));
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
