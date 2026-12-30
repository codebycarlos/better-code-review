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

/** The files the pull request changes. GitHub refuses the whole diff of a very large one, so then it is read file by file. */
export async function files(url: string): Promise<File[]> {
  const [slug, number] = target(url);
  try {
    return parse(await gh(['pr', 'diff', String(number), '--repo', slug]));
  } catch {
    const out = await gh(['api', '--paginate', `repos/${slug}/pulls/${number}/files?per_page=100`, '--jq', '.[] | {filename, patch}']);
    return out.split('\n').filter(Boolean).flatMap((row) => {
      const { filename, patch } = JSON.parse(row);
      const text = String(patch ?? '').replaceAll('\r\n', '\n');
      return parse('diff --git a/file b/file\n' + text).map((one) => ({ ...one, path: String(filename) }));
    });
  }
}

const ESCAPES: Record<string, number> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13 };

/** A path as Git writes it: in quotes, with C escapes and the bytes of other letters in octal, when it is not plain ASCII. */
function unquote(path: string): string {
  if (path.length < 2 || !path.startsWith('"') || !path.endsWith('"')) return path;
  const bytes: number[] = [];
  for (const [part, escape] of path.slice(1, -1).matchAll(/\\([0-7]{3}|.)|[^\\]+/g)) {
    if (!escape) bytes.push(...Buffer.from(part));
    else if (escape.length === 3) bytes.push(parseInt(escape, 8));
    else bytes.push(ESCAPES[escape] ?? escape.charCodeAt(0));
  }
  return Buffer.from(bytes).toString('utf8');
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
      const at = line.lastIndexOf(line.endsWith('"') ? ' "b/' : ' b/');
      const path = at < 0 ? line : unquote(line.slice(at + 1)).slice(2);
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
      one.path = unquote(line.slice(10));
    }
  }
  return files;
}
