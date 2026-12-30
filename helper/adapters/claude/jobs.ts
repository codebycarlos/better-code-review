// The three comment jobs: one call each, for one comment or many.
import { ask, Failure, NAME, VERSION } from './common.ts';
import * as pulls from './pulls.ts';

const ANSWERS = ['addressed', 'partly', 'not_addressed', 'unsure'];
type Obj = Record<string, any>;
const text = () => ({ type: 'string' });
const shape = (required: string[], properties: Obj) => ({ type: 'object', properties, required, additionalProperties: false });
const rows = (items: object, more: Obj = {}) => ({ type: 'array', items, ...more });
const PROOF = shape(['sha', 'path', 'quote'], { sha: text(), path: text(), quote: text() });

function commentsSchema(job: string, keys: string[]) {
  const fields: Obj = { key: { enum: keys }, text: text() };
  const required = ['key', 'text'];
  if (job === 'reply') {
    Object.assign(fields, { view: { enum: ['agrees', 'disagrees', 'unsure'] }, note: text(), proof: rows(PROOF, { maxItems: 10 }) });
    required.push('view', 'proof');
  }
  if (job === 'check') {
    Object.assign(fields, { answer: { enum: ANSWERS }, proof: rows(PROOF, { maxItems: 10 }) });
    required.push('answer', 'proof');
  }
  return shape(['results'], { results: rows(shape(required, fields), { minItems: keys.length, maxItems: keys.length }) });
}

/** The proof with its line numbers, where the quote is found in that commit. */
function placed(proof: Obj, commits: pulls.Commit[]): Obj {
  const out = { ...proof };
  const commit = commits.find((c) => c.sha === proof.sha);
  const where = commit && typeof proof.quote === 'string' ? pulls.locate(commit.files, proof.path, proof.quote) : null;
  if (where?.[0]) {
    out.line = where[0];
    if (where[1] !== where[0]) out.end_line = where[1];
  }
  return out;
}

/** One result for each comment asked about, as the agent wrote it. A missing or unknown key fails the whole job. */
function commentResults(raw: Obj, comments: Obj[], commits: pulls.Commit[], name: string): Obj[] {
  const asked: string[] = comments.map((c) => c.key);
  if (!Array.isArray(raw.results)) throw new Failure(`${name}: results is missing.`);
  const seen = new Map<string, Obj>();
  raw.results.forEach((result: Obj, n: number) => {
    const key = result?.key;
    if (!asked.includes(key) || seen.has(key)) throw new Failure(`${name}: results[${n}].key is missing, unknown or repeated.`);
    seen.set(key, result);
  });
  if (seen.size !== asked.length) throw new Failure(`${name}: results is missing a key that was asked for.`);
  return asked.map((key) => {
    const given = seen.get(key)!;
    const one: Obj = Object.fromEntries(Object.entries(given).filter(([k, v]) => ['key', 'text', 'note', 'view', 'answer'].includes(k) && v !== ''));
    one.text = String(given.text ?? '').trim();
    const proof = (given.proof || []).map((p: Obj) => placed(p, commits));
    if (proof.length) one.proof = proof;
    return one;
  });
}

export async function comments(job: string, given: Obj): Promise<Obj> {
  const url = given.pr.url;
  const asked: Obj[] = given.comments;
  const sent: Obj = Object.fromEntries(['comments', 'request', 'style'].filter((k) => k in given).map((k) => [k, given[k]]));
  let files = pulls.parse(await pulls.diff(url));
  const paths = new Set(asked.map((c) => c.path ?? null));
  if (job === 'improve' && !paths.has(null)) files = files.filter((f) => paths.has(f.path));
  const [kept, leftOut] = pulls.within(files);
  sent.diff = pulls.asText(kept);
  if (leftOut.length) sent.files_left_out = leftOut;
  let commits: pulls.Commit[] = [];
  if (job === 'reply' || job === 'check') {
    let older: number;
    [commits, older] = await pulls.commits(url);
    if (older) sent.older_commits_not_shown = older;
    let room = pulls.DIFF_LIMIT;
    sent.commits = [...commits].reverse().map((one) => {
      const body = pulls.asText(one.files);
      room -= body.length;
      return { sha: one.sha, title: one.title, diff: room >= 0 ? body : '(too large to show)' };
    }).reverse();
  }
  // the prompt is the one in Preferences; the input holds only data
  const raw = await ask(JSON.stringify(sent), commentsSchema(job, asked.map((c) => c.key)), ['--system-prompt', given.instructions]);
  return { results: commentResults(raw, asked, commits, `${NAME} ${VERSION}, ${job}`) };
}
