// The shared review format: what a saved review file must hold, and how one with mistakes is shown.
import schema from '../../format/review.schema.json' with { type: 'json' };

type Schema = {
  type?: string | string[]; const?: unknown; enum?: (string | null)[]; minimum?: number; minLength?: number; maxLength?: number; maxItems?: number;
  pattern?: string; description?: string; items?: Schema; properties?: Record<string, Schema>; required?: string[];
  dependencies?: Record<string, string[]>;
};
export const SCHEMA = schema as unknown as Schema;
export const MAX_BYTES = 5 * 1024 * 1024;
const NAMES: Record<string, string> = { object: 'an object', array: 'a list', string: 'text', integer: 'a whole number' };
const VERSION = SCHEMA.properties!.version!.const as number;

export type Place = (string | number)[];
export type Problem = [at: Place, kind: 'wrong' | 'long' | 'unknown', message: string];
type Obj = Record<string, unknown>;

/** The file cannot be shown at all. The message says why. */
export class Unreadable extends Error {}

const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

const kindOf = (s: Schema): string | undefined => (Array.isArray(s.type) ? s.type[0] : s.type);
const nullable = (s: Schema): boolean => Boolean((Array.isArray(s.type) && s.type.includes('null')) || s.enum?.includes(null));

function fits(kind: string, value: unknown): boolean {
  if (kind === 'integer') return Number.isInteger(value);
  if (kind === 'object') return isObject(value);
  if (kind === 'array') return Array.isArray(value);
  return typeof value === 'string';
}

/** Lengths count characters, not UTF-16 halves, so a cut never splits an emoji. */
const lengthOf = (text: string): number => [...text].length;

/** Each problem with a value: its place (names and positions), wrong, long or unknown, and the message. */
function* walk(s: Schema, value: unknown, at: Place = []): Generator<Problem> {
  if (value === null && nullable(s)) return;
  const kind = kindOf(s);
  if (kind && !fits(kind, value)) {
    yield [at, 'wrong', 'must be ' + NAMES[kind]];
    return;
  }
  if (s.const !== undefined && value !== s.const) yield [at, 'wrong', 'must be ' + JSON.stringify(s.const)];
  if (s.enum && !s.enum.includes(value as string)) yield [at, 'wrong', 'must be one of: ' + s.enum.join(', ')];
  if (kind === 'integer' && s.minimum !== undefined && (value as number) < s.minimum) yield [at, 'wrong', `must be ${s.minimum} or more`];
  if (kind === 'string') {
    const text = value as string;
    if (lengthOf(text) < (s.minLength ?? 0)) yield [at, 'wrong', 'is empty. Write null instead'];
    else if (s.pattern && !new RegExp(s.pattern).test(text)) yield [at, 'wrong', 'is not in the right form. ' + (s.description ?? '')];
    if (s.maxLength !== undefined && lengthOf(text) > s.maxLength) yield [at, 'long', `is longer than ${s.maxLength} characters`];
  }
  if (kind === 'array') {
    const list = value as unknown[];
    if (!list.length && nullable(s)) yield [at, 'wrong', 'is empty. Write null instead'];
    if (s.maxItems !== undefined && list.length > s.maxItems) yield [at, 'long', `has more than ${s.maxItems} entries`];
    for (const [n, item] of list.entries()) yield* walk(s.items!, item, [...at, n]);
  }
  if (kind === 'object') {
    const object = value as Obj;
    const known = s.properties ?? {};
    for (const name of s.required ?? []) {
      if (!Object.hasOwn(object, name)) yield [[...at, name], 'wrong', 'is missing'];
    }
    for (const [name, needs] of Object.entries(s.dependencies ?? {})) {
      for (const other of needs) {
        if ((object[name] ?? null) !== null && (object[other] ?? null) === null) yield [at, 'wrong', `has ${name} but no ${other}`];
      }
    }
    for (const [name, item] of Object.entries(object)) {
      if (Object.hasOwn(known, name)) yield* walk(known[name]!, item, [...at, name]);
      else yield [[...at, name], 'unknown', `is not a field of version ${VERSION}`];
    }
  }
}

/** The [position, entry] pairs of a list some steps down, or nothing when a step is missing or has another type. */
export function items(value: unknown, ...names: string[]): [number, unknown][] {
  for (const name of names) value = isObject(value) ? value[name] : undefined;
  return Array.isArray(value) ? [...value.entries()] : [];
}

/** What a JSON Schema cannot say. */
function* beyondSchema(review: Obj): Generator<Problem> {
  const seen = new Set<string>();
  for (const [n, f] of items(review, 'findings')) {
    if (!isObject(f)) continue;
    const one = f.id;
    if (one === '_summary') yield [['findings', n, 'id'], 'wrong', 'is a reserved name'];
    if (typeof one === 'string') {
      if (seen.has(one)) yield [['findings', n, 'id'], 'wrong', 'is used twice'];
      seen.add(one);
    }
    const first = f.start_line, last = f.line;
    if (fits('integer', first) && fits('integer', last) && (first as number) >= (last as number)) {
      yield [['findings', n, 'start_line'], 'wrong', 'must be before line. Write null for one line'];
    }
    if (typeof f.body === 'string' && f.body.includes('<!-- pr-review:')) {
      yield [['findings', n, 'body'], 'wrong', 'holds the hidden mark. Add the mark only on GitHub'];
    }
  }
  for (const [n, c] of items(review, 'checks')) {
    for (const [m, one] of items(c, 'findings')) {
      if (typeof one === 'string' && !seen.has(one)) yield [['checks', n, 'findings', m], 'wrong', 'names a finding that is not in this file'];
    }
  }
  for (const [n, c] of items(review, 'conventions', 'list')) {
    for (const [m, one] of items(c, 'findings')) {
      if (typeof one === 'string' && !seen.has(one)) {
        yield [['conventions', 'list', n, 'findings', m], 'wrong', 'names a finding that is not in this file'];
      }
    }
  }
}

export function problems(review: unknown): Problem[] {
  const found = [...walk(SCHEMA, review)];
  if (isObject(review)) found.push(...beyondSchema(review));
  return found;
}

export function place(at: Place): string {
  const text = at.map((p) => (typeof p === 'number' ? `[${p}]` : '.' + p)).join('').replace(/^\.+/, '');
  return text || 'the file';
}

function wellFormed(value: unknown): boolean {
  if (typeof value === 'string') return !/\p{Surrogate}/u.test(value);
  if (Array.isArray(value)) return value.every(wellFormed);
  if (isObject(value)) return Object.entries(value).every(([name, one]) => wellFormed(name) && wellFormed(one));
  return true;
}

export function parse(raw: Uint8Array): Obj {
  if (raw.length > MAX_BYTES) throw new Unreadable('the file is larger than 5 MB');
  let review: unknown;
  try {
    review = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw));
  } catch (err) {
    throw new Unreadable(`the file is not JSON in UTF-8 (${(err as Error).message})`);
  }
  if (!isObject(review)) throw new Unreadable('the file must hold one object');
  let whole: boolean;
  try {
    whole = wellFormed(review);
  } catch (err) {
    if (err instanceof RangeError) throw new Unreadable('the file is nested too deeply');
    throw err;
  }
  if (!whole) throw new Unreadable('the file holds half of an emoji or other character pair');
  return review;
}

const POSITION = ['path', 'line', 'start_line', 'side'];

/** The deepest part of a place that may be null, as its length. 0 when there is none; never above a finding. */
function spare(at: Place): number {
  let s: Schema | undefined = SCHEMA, found = 0;
  for (const [n, step] of at.entries()) {
    s = typeof step === 'number' ? s?.items : s?.properties?.[step];
    if (!s) break;
    if (nullable(s) && !(at[0] === 'findings' && at.length > 1 && n < 2)) found = n + 1;
  }
  return found;
}

/** [review, left out] from a parsed file, changed in place to the way it is shown. Throws Unreadable.
 *
 *  Text and lists that are too long are cut. A mistake shows as null where the format allows null. Else a finding with it
 *  is left out, and a mistake in any other required field makes the whole file unreadable. */
export function shown(review: Obj): [ReviewFile, string[]] {
  const version = review.version;
  if (fits('integer', version) && (version as number) > VERSION) throw new Unreadable('newer');
  const bad = new Set<number>(), leftOut: string[] = [], nulls: Place[] = [];
  // the findings whose place in the change has a mistake, each with whether its path does
  const misplaced = new Map<number, boolean>();
  const holderOf = (at: Place): any => at.slice(0, -1).reduce((holder: any, step) => holder?.[step], review);
  for (const [at, kind, message] of problems(review)) {
    if (kind === 'unknown') continue;
    const last = at[at.length - 1]!;
    // a mistake in a finding's place keeps the finding and drops its lines. A path is never cut: it would name another file
    if (at[0] === 'findings' && (at.length === 3 ? POSITION.includes(last as string) : at.length === 2 && /^has \w+ but no /.test(message))) {
      misplaced.set(at[1] as number, misplaced.get(at[1] as number) || last === 'path');
      leftOut.push(`${place(at)} ${message}`);
      continue;
    }
    if (kind === 'long') {
      const holder = holderOf(at), value = holder?.[last];
      if (value === undefined || value === null) continue;     // inside a part of a list that has already been cut off
      const limit = Number(/\d+/.exec(message)![0]);
      holder[last] = typeof value === 'string' ? [...value].slice(0, limit).join('') : value.slice(0, limit);
      continue;
    }
    // null means a branch that is not pushed; a wrong or missing address is still a mistake
    const depth = at[0] === 'pr' ? 0 : spare(at);
    // an empty list of findings means what null means
    if (at.length === 1 && at[0] === 'findings' && !(Array.isArray(review.findings) && !review.findings.length)) {
      throw new Unreadable(`${place(at)} ${message}`);
    }
    if (depth) nulls.push(at.slice(0, depth));
    else if (at[0] === 'findings' && at.length > 1) bad.add(at[1] as number);
    else throw new Unreadable(`${place(at)} ${message}`);
    leftOut.push(`${place(at)} ${message}`);
  }
  // after every check, so that each problem is found in the file as written
  for (const at of nulls) {
    const holder = holderOf(at);
    if (holder) holder[at[at.length - 1]!] = null;
  }
  for (const [n, path] of misplaced) {
    const finding = (review.findings as unknown[])[n];
    if (isObject(finding)) Object.assign(finding, { line: null, start_line: null, side: null }, path ? { path: null } : {});
  }
  if (Array.isArray(review.findings)) {
    const kept = review.findings.filter((_, n) => !bad.has(n));
    review.findings = kept.length ? kept : null;
  }
  return [review as ReviewFile, leftOut];
}
