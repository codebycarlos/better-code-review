// The saved reviews, as the helper reads them: the shared review format, checked by review_format.ts. Also the helper's
// folders, its one setting (the reviews folder) and its log.
//
// Only the reviewer writes the reviews folder. What the helper itself keeps is apart from it (db.ts). A review is handed
// on in the shape the requests work with: meta, verdict, findings, comments, coverage.
import { randomBytes } from 'node:crypto';
import {
  accessSync, appendFileSync, chmodSync, closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync,
  renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { home } from '../db.ts';
import * as reviewFormat from './review_format.ts';

export const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,119}$/;
const URL_OF_PR = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)$/i;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const UNREADABLE_MAX = 20;
const LOG_MAX = 1024 * 1024;

export class ReviewError extends Error {}

export const dataFolder = (): string => path.join(home(), '.local', 'share', 'ai-pr-review');
export const stateFolder = (): string => path.join(home(), '.local', 'state', 'ai-pr-review');
export const configFile = (): string => path.join(home(), '.config', 'better-code-review', 'config.json');
export const defaultReviewsFolder = (): string => path.join(home(), '.local', 'share', 'better-code-review', 'reviews');
export const logFile = (): string => path.join(stateFolder(), 'helper.log');

export function readJson<T = unknown>(file: string, fallback: T | null = null): T | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** Whole or not at all. The file is 0600. Each write has its own temporary file, so two writers cannot clash. */
export function writeBytes(file: string, data: string | Uint8Array): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), '.tmp-' + randomBytes(8).toString('hex'));
  try {
    writeFileSync(tmp, data, { mode: 0o600, flag: 'wx' });
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
}

export const writeAtomic = (file: string, data: unknown): void => writeBytes(file, JSON.stringify(data));

const expand = (value: string): string => (value.startsWith('~/') ? path.join(home(), value.slice(2)) : value);
const usable = (value: unknown): value is string => typeof value === 'string' && (path.isAbsolute(value) || value.startsWith('~/'));

/** The one place the reviews folder is read from. */
export function reviewsFolder(): string {
  const set = readJson<{ reviews_folder?: unknown }>(configFile())?.reviews_folder;
  return usable(set) ? path.normalize(expand(set)) : defaultReviewsFolder();
}

/** Sets the reviews folder, or goes back to the default with null. On failure (ReviewError) the old one stays. Moves nothing.
 *  The caller refuses while a review runs. */
export function setReviewsFolder(value: unknown): string {
  if (value !== null) {
    if (!usable(value)) throw new ReviewError('Give a full path, or one that starts with ~/.');
    try {
      const folder = expand(value);
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      if (!statSync(folder).isDirectory()) throw new Error('not a folder');
      accessSync(folder, constants.W_OK | constants.X_OK);
    } catch {
      throw new ReviewError('That folder cannot be created or written to.');
    }
  }
  const config = readJson<Record<string, unknown>>(configFile()) ?? {};
  if (value === null) delete config.reviews_folder;
  else config.reviews_folder = value;
  writeAtomic(configFile(), config);
  return reviewsFolder();
}

/** Adds to the helper's log, readable by you only, rotated at 1 MB. Never give it comment text, prompts, code or tokens.
 *  A log that cannot be written does not fail the request. */
export function writeLog(text: string): void {
  try {
    const file = logFile();
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    try {
      if (lstatSync(file).size > LOG_MAX) renameSync(file, file + '.1');
    } catch { /* no log yet */ }
    appendFileSync(file, `${new Date().toISOString()} ${text}\n`, { mode: 0o600 });
    chmodSync(file, 0o600);
  } catch { /* nowhere to say so */ }
}

/** The extension's own log, as it hands it over. One older file is kept. */
export const extensionLogFile = (): string => path.join(stateFolder(), 'extension.log');
export function writeExtensionLog(lines: string[]): void {
  try {
    const file = extensionLogFile();
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    try {
      if (lstatSync(file).size > LOG_MAX) renameSync(file, file + '.1');
    } catch { /* no log yet */ }
    appendFileSync(file, lines.map((line) => line.replace(/\s+/g, ' ').slice(0, 700)).join('\n') + '\n', { mode: 0o600 });
    chmodSync(file, 0o600);
  } catch { /* nowhere to say so */ }
}

function readHead(file: string, most: number): Buffer {
  const fd = openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(Math.min(most, statSync(file).size));
    let used = 0;
    for (let got = 1; got > 0 && used < buffer.length; used += got) got = readSync(fd, buffer, used, buffer.length - used, null);
    return buffer.subarray(0, used);
  } finally {
    closeSync(fd);
  }
}

/** The review as the format has it, checked. Throws ReviewError with why it cannot be read. */
export const load = (file: string): ReviewFile => loadCounted(file)[0];

/** [review, how many of the file's findings could not be shown]. */
export function loadCounted(file: string): [ReviewFile, number] {
  let raw: Buffer;
  try {
    raw = readHead(file, MAX_FILE_BYTES + 1);
  } catch {
    throw new ReviewError('the file could not be opened');
  }
  try {
    const parsed = reviewFormat.parse(raw);
    const written = reviewFormat.items(parsed, 'findings').length;
    const [review] = reviewFormat.shown(parsed);
    return [review, written - (review.findings?.length ?? 0)];
  } catch (err) {
    if (err instanceof reviewFormat.Unreadable) {
      if (err.message === 'newer') throw new ReviewError('This review was saved by a newer version. Update the extension to see it.');
      throw new ReviewError(err.message);
    }
    throw new ReviewError('the file could not be read');
  }
}

/** The match of URL_OF_PR on the pull request a file that cannot be read says it is of, or null. */
function namedPr(file: string): RegExpExecArray | null {
  let raw: string;
  try {
    raw = readHead(file, MAX_FILE_BYTES).toString('utf8');
  } catch {
    return null;
  }
  try {
    const pr = JSON.parse(raw).pr;
    if (typeof pr === 'string') return URL_OF_PR.exec(pr);
  } catch { /* look in the text */ }
  const hit = /"pr"\s*:\s*"(https:\/\/github\.com\/[^"\\]+)"/.exec(raw);
  return hit ? URL_OF_PR.exec(hit[1]!) : null;
}

const VERDICTS: Record<string, string> = { approve: 'Approve', comment: 'Comment', request_changes: 'Request changes' };

/** A checked review in the shape the requests read. */
export function shaped(data: ReviewFile): Report {
  const [, owner = '', repo = '', pr = 0] = URL_OF_PR.exec(data.pr ?? '') ?? [];
  const findings: ReportFinding[] = [];
  const comments: Report['comments'] = [];
  for (const found of data.findings ?? []) {
    const convention = found.convention;
    const finding = {
      id: found.id, headline: found.title || '', path: found.path || '', line: found.line ?? null, start_line: found.start_line ?? null,
      convention: convention?.title || '', convention_text: convention?.text || '', convention_url: convention?.url || '',
    };
    findings.push(finding);
    comments.push({
      finding: found.id, body: found.body || '', path: finding.path, line: finding.line, start_line: finding.start_line,
      side: found.side ?? '', comment: found.comment ?? null,
    });
  }
  const report: Report = {
    meta: { owner, repo, pr: Number(pr), head_sha: data.head_sha.toLowerCase(), base_sha: '', title: '' },
    review_key: data.id, created_at: data.created_at, state: data.state,
    verdict: { decision: VERDICTS[data.verdict ?? ''] ?? '', counts: {} },
    findings, comments, summary: { text: data.summary || '' }, shared: data,
  };
  if (data.files && Object.keys(data.files).length) {
    const unread = (data.files.not_read ?? []).map((f) => ({ path: f.path, read: false, reason_not_read: f.why || '' }));
    report.coverage = { files: unread, total: data.files.total ?? undefined };
  }
  return report;
}

export function readReview(file: string): Report {
  const [data, leftOut] = loadCounted(file);
  return { ...shaped(data), left_out: leftOut };
}

export function files(folder: string, namePattern: RegExp = NAME): string[] {
  let names: string[];
  try {
    names = readdirSync(folder).sort();
  } catch {
    return [];
  }
  return names.filter((name) => name.endsWith('.json') && namePattern.test(name.slice(0, -5)))
    .map((name) => path.join(folder, name))
    .filter((file) => {
      try {
        return lstatSync(file).isFile();
      } catch {
        return false;
      }
    });
}

const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** One row per review that can be read, newest first. A file that cannot be read has no row: given a list as `unreadable`,
 *  those of this pull request are added to it as {file, reason}. */
export function listReviews({ repo, pr, folder, unreadable }:
  { repo?: string; pr?: number | string; folder?: string; unreadable?: { file: string; reason: string }[] } = {}): ReviewRow[] {
  const wanted = (hit: RegExpExecArray): boolean =>
    (!repo || `${hit[1]}/${hit[2]}`.toLowerCase() === repo.toLowerCase()) && (pr === undefined || Number(hit[3]) === Number(pr || 0));
  const rows: ReviewRow[] = [];
  for (const file of files(folder || reviewsFolder())) {
    let data: ReviewFile;
    try {
      data = load(file);
    } catch (err) {
      if (!(err instanceof ReviewError)) throw err;
      if (unreadable && unreadable.length < UNREADABLE_MAX) {
        const hit = namedPr(file);
        if (hit && wanted(hit)) unreadable.push({ file: path.basename(file), reason: err.message.slice(0, 200) });
      }
      continue;
    }
    const hit = data.pr === null ? null : URL_OF_PR.exec(data.pr)!;
    if (!hit || !wanted(hit)) continue;     // a branch that is not pushed is under no pull request
    rows.push({
      id: path.basename(file).slice(0, -5), repo: `${hit[1]}/${hit[2]}`, pr: Number(hit[3]), head_sha: data.head_sha.toLowerCase(),
      created_at: data.created_at, state: data.state, key: data.id, verdict: VERDICTS[data.verdict ?? ''] ?? '',
      findings: (data.findings ?? []).length,
    });
  }
  return rows.sort((a, b) => order(b.created_at, a.created_at) || order(b.id, a.id));
}

type Ranked = { state?: string; created_at?: string; id?: string; head_sha?: string };

/** Ranks the reviews of one commit: a finished one first, then the newest. Positive when a ranks above b. */
export const fullness = (a: Ranked, b: Ranked): number =>
  Number((a.state ?? 'done') === 'done') - Number((b.state ?? 'done') === 'done')
  || order(String(a.created_at || ''), String(b.created_at || '')) || order(String(a.id || ''), String(b.id || ''));

/** [row, matchesHead]: the newest finished review made at headSha, else the newest finished one. */
export function pickReview<T extends Ranked>(rows: T[], headSha = ''): [T | null, boolean] {
  const done = rows.filter((r) => (r.state ?? 'done') === 'done');
  if (!done.length) return [null, false];
  const same = headSha ? done.filter((r) => r.head_sha === headSha) : [];
  const best = (same.length ? same : done).reduce((top, r) => (fullness(r, top) > 0 ? r : top));
  return [best, same.length > 0];
}

export const now = (): string => new Date().toISOString().slice(0, 19) + 'Z';
