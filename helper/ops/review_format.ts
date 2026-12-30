// The shared review format: what a saved review file must hold, and how one with mistakes is shown.
import schema from '../../format/review.schema.json' with { type: 'json' };

type Schema = {
  type?: string; const?: unknown; enum?: string[]; minimum?: number; minLength?: number; maxLength?: number; maxItems?: number;
  pattern?: string; description?: string; items?: Schema; properties?: Record<string, Schema>; required?: string[];
  dependencies?: Record<string, string[]>;
};
export const SCHEMA = schema as unknown as Schema;
export const MAX_BYTES = 5 * 1024 * 1024;
const NAMES: Record<string, string> = { object: 'an object', array: 'a list', string: 'text', integer: 'a whole number' };
const FORMAT = SCHEMA.properties!.format!.const as number;

export type Place = (string | number)[];
export type Problem = [at: Place, kind: 'wrong' | 'long' | 'unknown', message: string];
type Obj = Record<string, unknown>;

/** The file cannot be shown at all. The message says why. */
export class Unreadable extends Error {}

const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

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
  const kind = s.type;
  if (kind && !fits(kind, value)) {
    yield [at, 'wrong', 'must be ' + NAMES[kind]];
    return;
  }
  if (s.const !== undefined && value !== s.const) yield [at, 'wrong', 'must be ' + JSON.stringify(s.const)];
  if (s.enum && !s.enum.includes(value as string)) yield [at, 'wrong', 'must be one of: ' + s.enum.join(', ')];
  if (kind === 'integer' && s.minimum !== undefined && (value as number) < s.minimum) yield [at, 'wrong', `must be ${s.minimum} or more`];
  if (kind === 'string') {
    const text = value as string;
    if (lengthOf(text) < (s.minLength ?? 0)) yield [at, 'wrong', 'is empty. Leave it out instead'];
    else if (s.pattern && !new RegExp(s.pattern).test(text)) yield [at, 'wrong', 'is not in the right form. ' + (s.description ?? '')];
    if (s.maxLength !== undefined && lengthOf(text) > s.maxLength) yield [at, 'long', `is longer than ${s.maxLength} characters`];
  }
  if (kind === 'array') {
    const list = value as unknown[];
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
        if (Object.hasOwn(object, name) && !Object.hasOwn(object, other)) yield [at, 'wrong', `has ${name} but no ${other}`];
      }
    }
    for (const [name, item] of Object.entries(object)) {
      if (Object.hasOwn(known, name)) yield* walk(known[name]!, item, [...at, name]);
      else yield [[...at, name], 'unknown', `is not a field of format ${FORMAT}`];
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
      yield [['findings', n, 'start_line'], 'wrong', 'must be before line. Leave it out for one line'];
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

/** [review, left out] from a parsed file, changed in place to the way it is shown. Throws Unreadable.
 *
 *  Text and lists that are too long are cut. A finding with a mistake is left out, and so is an optional part with one.
 *  A mistake in a required field makes the whole file unreadable. */
export function shown(review: Obj): [ReviewFile, string[]] {
  const version = review.format;
  if (fits('integer', version) && (version as number) > FORMAT) throw new Unreadable('newer');
  const bad = new Set<number>(), parts = new Set<string>(), leftOut: string[] = [];
  for (const [at, kind, message] of problems(review)) {
    if (kind === 'unknown') continue;
    if (kind === 'long') {
      let holder: any = review;
      for (const step of at.slice(0, -1)) holder = holder?.[step];
      const last = at[at.length - 1]!;
      if (holder?.[last] === undefined) continue;     // inside a part of a list that has already been cut off
      const limit = Number(/\d+/.exec(message)![0]);
      const value = holder[last];
      holder[last] = typeof value === 'string' ? [...value].slice(0, limit).join('') : value.slice(0, limit);
      continue;
    }
    if (at[0] === 'findings' && at.length > 1) bad.add(at[1] as number);
    else if (!at.length || SCHEMA.required!.includes(at[0] as string)) throw new Unreadable(`${place(at)} ${message}`);
    else parts.add(at[0] as string);
    leftOut.push(`${place(at)} ${message}`);
  }
  review.findings = (review.findings as unknown[]).filter((_, n) => !bad.has(n));
  for (const name of parts) delete review[name];
  return [review as ReviewFile, leftOut];
}
