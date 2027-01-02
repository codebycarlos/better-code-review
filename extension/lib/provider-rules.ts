// The rules of interface/INTERFACE.md. A reply is untrusted: what passes holds only known
// fields, and what has a mistake is left out. Needs lib/provider-schema.js.
declare var PRR_RULES: {
  output(job: string, value: unknown, given?: any): any;
  input(job: string, value: unknown): boolean;
  visible(text: unknown): string;
  UNREADABLE: string;
};
(function (root: typeof globalThis) {
  'use strict';
  const SCHEMA = root.PRR_SCHEMA;
  const DEFS = SCHEMA.definitions;

  const FLAGS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu;
  const INVISIBLE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/gu;
  const has = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
  const isObject = (value: unknown): value is Record<string, any> => value !== null && typeof value === 'object' && !Array.isArray(value);
  const deref = (schema: PrrSchemaNode): PrrSchemaNode => (schema.$ref ? DEFS[schema.$ref.split('/').pop()!] : schema);
  const size = (text: string) => Array.from(text).length;

  const kindOf = (schema: PrrSchemaNode) => (Array.isArray(schema.type) ? schema.type[0] : schema.type);
  const nullable = (schema: PrrSchemaNode) => schema.type === 'null' || (Array.isArray(schema.type) && schema.type.includes('null')) || !!(schema.enum && schema.enum.includes(null));

  // Whether a value has no mistake against a schema. Unknown fields are ignored.
  function fits(given: PrrSchemaNode, value: any): boolean {
    const schema = deref(given);
    if (value === null) return nullable(schema);
    if (value === undefined) return false;
    const kind = kindOf(schema);
    if (kind === 'object' && !isObject(value)) return false;
    if (kind === 'array' && !Array.isArray(value)) return false;
    if (kind === 'string' && typeof value !== 'string') return false;
    if (kind === 'integer' && !Number.isInteger(value)) return false;
    if (kind === 'boolean' && typeof value !== 'boolean') return false;
    if (has(schema, 'const') && value !== schema.const) return false;
    if (schema.enum && !schema.enum.includes(value)) return false;
    if (kind === 'integer' && has(schema, 'minimum') && value < schema.minimum!) return false;
    if (kind === 'string') {
      if (size(value) < (schema.minLength || 0) || (has(schema, 'maxLength') && size(value) > schema.maxLength!)) return false;
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) return false;
    }
    if (kind === 'array') {
      if (value.length < (schema.minItems || 0) || (has(schema, 'maxItems') && value.length > schema.maxItems!)) return false;
      return value.every((item: unknown) => fits(schema.items!, item));
    }
    if (kind === 'object') {
      if ((schema.required || []).some((name) => !has(value, name))) return false;
      if (Object.entries(schema.dependencies || {}).some(([name, needs]) => (value[name] ?? null) !== null && needs.some((other) => (value[other] ?? null) === null))) return false;
      return Object.entries(schema.properties || {}).every(([name, one]) => !has(value, name) || fits(one, value[name]));
    }
    return true;
  }

  // A copy with the known fields only, and only the first part of what is over its limit.
  function trim(given: PrrSchemaNode, value: any): any {
    const schema = deref(given);
    const kind = kindOf(schema);
    if (kind === 'string' && typeof value === 'string' && !schema.pattern && has(schema, 'maxLength') && size(value) > schema.maxLength!) {
      return Array.from(value).slice(0, schema.maxLength).join('');
    }
    if (kind === 'array' && Array.isArray(value)) return value.slice(0, schema.maxItems).map((item) => trim(schema.items!, item));
    if (kind === 'object' && isObject(value) && schema.properties) {
      return Object.fromEntries(Object.entries(schema.properties).filter(([name]) => has(value, name)).map(([name, one]) => [name, trim(one, value[name])]));
    }
    return value;
  }

  const UNREADABLE = 'The agent answered in a form the extension cannot read.';

  // One result of a comment job: the result itself, or {key, error} when it has a mistake.
  function result(job: string, given: any, comment: any): any {
    const bad = { key: comment.key, error: UNREADABLE };
    if ((given.error ?? null) !== null) {
      const one = trim(DEFS.result_error, given);
      return fits(DEFS.result_error, one) ? one : bad;
    }
    const schema = DEFS['result_' + job];
    // a rewrite is never cut short: an over-long one is refused
    const one: any = job === 'improve' ? Object.fromEntries(['key', 'text', 'error'].filter((k) => has(given, k)).map((k) => [k, given[k]])) : trim(schema, given);
    if (!fits(schema, one)) return bad;
    const { error, ...kept } = one;
    return kept;
  }

  // Exactly one result for each comment asked about.
  function comments(job: string, output: any, given: any) {
    if (!fits(DEFS.comments_output, output)) return null;
    return { results: given.comments.map((comment: any) => {
      const mine = output.results.filter((r: any) => r.key === comment.key);
      return mine.length === 1 ? result(job, mine[0], comment) : { key: comment.key, error: mine.length ? UNREADABLE : 'The agent did not answer for this comment.' };
    }) };
  }

  // A copy where each field that may be null is there, and is null when it is missing or has a mistake.
  function nulled(given: PrrSchemaNode, value: any): any {
    const schema = deref(given);
    if (Array.isArray(value)) return value.map((item) => nulled(schema.items!, item));
    if (!isObject(value) || !schema.properties) return value;
    const out: Record<string, any> = Object.assign({}, value);
    for (const [name, one] of Object.entries(schema.properties)) {
      if (has(out, name)) out[name] = nulled(one, out[name]);
      if (nullable(deref(one)) && !fits(one, out[name])) out[name] = null;
    }
    return out;
  }

  // A mistake in a finding's place in the change keeps the finding and drops its lines, as the helper does.
  function placed(one: any) {
    const right = (name: string) => has(one, name) && fits(DEFS.finding.properties![name], one[name]);
    const bad = !['path', 'line', 'start_line', 'side'].every(right)
      || (one.line !== null && (one.path === null || one.side === null))
      || (one.line === null && (one.start_line !== null || one.side !== null))
      || (one.start_line !== null && one.start_line >= one.line);
    return bad ? Object.assign({}, one, { path: right('path') ? one.path : null, line: null, start_line: null, side: null }) : one;
  }

  function finding(given: object, seen: Set<string>) {
    const one = nulled(DEFS.finding, placed(trim(DEFS.finding, given)));
    if (!fits(DEFS.finding, one) || one.id === '_summary' || seen.has(one.id)) return null;
    seen.add(one.id);
    return one;
  }

  // One review: {review}, or {why} when a field that cannot be null has a mistake.
  function review(given: any, url: string): { why: string; review?: undefined } | { why?: undefined; review: any } {
    const schema = DEFS.review;
    // the findings are held to their shape one by one, after the rest
    const whole = Object.assign({}, schema, { properties: Object.assign({}, schema.properties, { findings: { type: ['array', 'null'], maxItems: 1000, items: {} } }) });
    const trimmed = trim(whole, given);
    const list = isObject(trimmed) && Array.isArray(trimmed.findings) ? trimmed.findings : null;
    const one = nulled(whole, trimmed);
    // null is a branch that is not pushed; anything else that is not an address is a mistake
    const unaddressed = !isObject(trimmed) || !fits(schema.properties.pr, trimmed.pr);
    const wrong: string[] = schema.required.filter((name: string) => name !== 'findings' && !nullable(deref(schema.properties[name])) && !fits(schema.properties[name], one[name]));
    if (unaddressed) wrong.push('pr');
    if (!list && !(isObject(given) && given.findings === null)) wrong.push('findings');
    if (wrong.length) return { why: 'A review could not be read: its ' + wrong.join(', ') + ' is missing or wrong.' };
    if (one.pr === null) return { review: null };
    if (one.pr.toLowerCase() !== url.toLowerCase()) return { why: 'A review of another pull request was left out.' };
    const seen = new Set<string>();
    const kept = (list || []).map((f: unknown) => (isObject(f) ? finding(f, seen) : null)).filter(Boolean);
    one.findings = kept.length ? kept : null;
    if (has(one, 'can_stop') && !fits(schema.properties.can_stop, one.can_stop)) delete one.can_stop;
    const rows = (one.checks || []).concat((one.conventions && one.conventions.list) || []);
    for (const row of rows) {
      const ids = (row.findings || []).filter((id: string) => seen.has(id));
      row.findings = ids.length ? ids : null;
    }
    return { review: one };
  }

  function reviews(output: any, given: any) {
    if (!fits(DEFS.reviews_output, output)) return null;
    const out: any[] = [], unread: string[] = [], ids = new Set();
    for (const raw of output.reviews) {
      const got = review(raw, given.pr.url);
      if (got.why) { unread.push(got.why); continue; }
      if (!got.review) continue;
      if (ids.has(got.review.id)) continue;
      ids.add(got.review.id);
      out.push(got.review);
    }
    out.sort((a, b) => b.created_at.slice(0, 19).localeCompare(a.created_at.slice(0, 19)));
    return { reviews: out, unread: unread.slice(0, 20) };
  }

  function hello(output: unknown) {
    const out = trim(DEFS.hello_output, output);
    return fits(DEFS.hello_output, out) ? out : null;
  }

  // The output of one job against the input it was asked with: the output to use, or null when none of it can be.
  function output(job: string, value: unknown, given?: any): any {
    if (!isObject(value)) return null;
    if (job === 'hello') return hello(value);
    if (job === 'reviews') return reviews(value, given);
    if (job === 'improve' || job === 'reply' || job === 'check' || job === 'explain') return comments(job, value, given);
    const schema = DEFS[SCHEMA.jobs[job].output];
    const out = trim(schema, value);
    return fits(schema, out) ? out : null;
  }

  // What the extension sends is held to the same shapes.
  const input = (job: string, value: unknown) => fits(DEFS[SCHEMA.jobs[job].input], value);
  // Text without what GitHub does not show. Joiners stay: emoji are made with them.
  function visible(text: unknown) {
    const flags: string[] = [];
    return String(text).replace(FLAGS, (flag: string) => '\ue000' + (flags.push(flag) - 1) + '\ue001')
      .replace(INVISIBLE, (c: string) => (c === '\u200c' || c === '\u200d' ? c : ''))
      .replace(/\ue000(\d+)\ue001/g, (_: string, n: string) => flags[n as unknown as number] || '');
  }

  root.PRR_RULES = { output, input, visible, UNREADABLE };
})(typeof self === 'undefined' ? globalThis : self);
