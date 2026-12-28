// The rules of interface/INTERFACE.md, as interface/rules.py has them. A reply is untrusted: what passes holds only known
// fields, and what has a mistake is left out. Needs lib/provider-schema.js.
declare var PRR_RULES: {
  output(job: string, value: unknown, given?: any): any;
  input(job: string, value: unknown): boolean;
  invisible(text: unknown): boolean;
  visible(text: unknown): string;
  UNREADABLE: string;
};
(function (root: typeof globalThis) {
  'use strict';
  const SCHEMA = root.PRR_SCHEMA;
  const DEFS = SCHEMA.definitions;

  const FLAGS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu;
  const INVISIBLE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/gu;
  const CODE = /(?<!(?<!\\)\\)(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]+`)/;
  const LINK = /(?:https?:\/\/|www\.)[^\s<>()\]]+|\]\([^)\n]*\)|^\s*\[[^\]\n]+\]:\s*\S+|<\/?[a-z][^>\n]*>/gim;
  const MENTION = /(?<![\w.])@[a-z0-9][a-z0-9-]*(?:\/[a-z0-9_-]+)?/gi;
  const NITPICK = /^\s*(?:\*\*|__|\*|_)?nit(?:pick)?\b(?:\*\*|__|\*|_)?:?/i;
  const PICTURE = /!\[|<!--|<img\b/i;
  const SHA = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi;
  const CLAIM = /\b(?:i|we)(?:['\u2019]ve)?(?: have)?(?: now| already| just| also)? (?:addressed|fixed|changed|updated|removed|added|renamed|moved|replaced|resolved)\b/i;

  const has = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
  const isObject = (value: unknown): value is Record<string, any> => value !== null && typeof value === 'object' && !Array.isArray(value);
  const deref = (schema: PrrSchemaNode): PrrSchemaNode => (schema.$ref ? DEFS[schema.$ref.split('/').pop()!] : schema);
  const size = (text: string) => Array.from(text).length;

  // Whether a value has no mistake against a schema. Unknown fields are ignored.
  function fits(given: PrrSchemaNode, value: any): boolean {
    const schema = deref(given);
    if (value === null || value === undefined) return false;
    const kind = schema.type;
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
      if (Object.entries(schema.dependencies || {}).some(([name, needs]) => has(value, name) && needs.some((other) => !has(value, other)))) return false;
      return Object.entries(schema.properties || {}).every(([name, one]) => !has(value, name) || fits(one, value[name]));
    }
    return true;
  }

  // A copy with the known fields only, and only the first part of what is over its limit.
  function trim(given: PrrSchemaNode, value: any): any {
    const schema = deref(given);
    if (schema.type === 'string' && typeof value === 'string' && !schema.pattern && has(schema, 'maxLength') && size(value) > schema.maxLength!) {
      return Array.from(value).slice(0, schema.maxLength).join('');
    }
    if (schema.type === 'array' && Array.isArray(value)) return value.slice(0, schema.maxItems).map((item) => trim(schema.items!, item));
    if (schema.type === 'object' && isObject(value) && schema.properties) {
      return Object.fromEntries(Object.entries(schema.properties).filter(([name]) => has(value, name)).map(([name, one]) => [name, trim(one, value[name])]));
    }
    return value;
  }

  // a file name is GitHub's own text, like a diff: the joiners a real one may hold are not counted
  const JOINERS = /[\u200B-\u200D\u2060\uFEFF]/g;
  const hidden = (text: unknown): string[] => String(text).replace(FLAGS, '').match(INVISIBLE) || [];
  // Invisible characters anywhere in a value, apart from the ones in `own`. A walkthrough's copied diff and quotes are left alone.
  function invisible(value: unknown, own?: string[] | null): boolean {
    if (typeof value === 'string') {
      const left = (own || []).slice();
      return hidden(value).some((c) => { const at = left.indexOf(c); if (at < 0) return true; left.splice(at, 1); return false; });
    }
    if (Array.isArray(value)) return value.some((one) => invisible(one, own));
    if (isObject(value)) return Object.entries(value).some(([name, one]) => name !== 'diff' && name !== 'quote' && (invisible(name) || invisible(name === 'path' && typeof one === 'string' ? one.replace(JOINERS, '') : one, own)));
    return false;
  }

  const prose = (text: unknown) => String(text).split(CODE).filter((_, i) => !(i % 2)).join(' ');
  const codes = (text: unknown) => String(text).split(CODE).filter((_, i) => i % 2);
  const found = (pattern: RegExp, text: unknown): string[] => ((prose(text).match(pattern) || []) as string[]).map((m) => m.trim().replace(/[.,;:!?]+$/, '').toLowerCase());
  const added = (now: string[], before: string[]) => now.some((one) => !before.includes(one));
  function lostCode(text: string, original: string) {
    const left = codes(text);
    return codes(original).some((one) => { const at = left.indexOf(one); if (at < 0) return true; left.splice(at, 1); return false; });
  }

  function improveFits(text: string, original: string) {
    const opening = original.match(NITPICK);
    return size(text) <= size(original) * 3 + 600 && !lostCode(text, original)
      && (!opening || text.toLowerCase().startsWith(opening[0].trim().toLowerCase()))
      && !added(found(LINK, text), found(LINK, original)) && !added(found(MENTION, text), found(MENTION, original));
  }

  function replyFits(result: any, comment: any) {
    const text = result.text, proof = result.proof || [];
    const known = comment.thread.map((m: any) => m.body).concat(comment.diff_hunk || '', proof.map((p: any) => p.sha)).join('\n').toLowerCase();
    return (text !== '' || !!result.note) && found(LINK, text).every((one) => known.includes(one))
      && !added(found(MENTION, text), found(MENTION, known)) && ((text.match(SHA) || []) as string[]).every((one) => known.includes(one.toLowerCase()))
      && (proof.length > 0 || !CLAIM.test(prose(text)));
  }

  const UNREADABLE = 'The AI answered in a form the extension cannot read.';

  // One result of a comment job: the result itself, or {key, error} when it has a mistake.
  function result(job: string, given: any, comment: any): any {
    const bad = { key: comment.key, error: UNREADABLE };
    if (has(given, 'error')) {
      const one = trim(DEFS.result_error, given);
      return fits(DEFS.result_error, one) && !invisible(one.error) ? one : bad;
    }
    const schema = DEFS['result_' + job];
    // a rewrite is never cut short: an over-long one is refused
    const one: any = job === 'improve' ? Object.fromEntries(['key', 'text'].filter((k) => has(given, k)).map((k) => [k, given[k]])) : trim(schema, given);
    const original = comment.thread[comment.thread.length - 1].body;
    if (!fits(schema, one) || invisible(one, job === 'improve' ? hidden(original) : null)) return bad;
    if ((one.proof || []).some((p: any) => has(p, 'quote') && p.quote.split('\n').some((line: string) => !/^[+-]/.test(line)))) return bad;
    for (const name of ['text', 'note']) {
      const picture = prose(one[name] || '').match(PICTURE);
      if (picture && !(job === 'improve' && original.includes(picture[0]))) return bad;
    }
    if (job === 'improve' && !improveFits(one.text, original)) return bad;
    if ((job === 'ask' || job === 'check') && found(LINK, one.text).length) return bad;
    if (job === 'reply' && !replyFits(one, comment)) return bad;
    if (job === 'check' && (one.answer === 'addressed' || one.answer === 'partly') && !(one.proof || []).some((p: any) => has(p, 'quote'))) one.answer = 'unsure';
    return one;
  }

  // Exactly one result for each comment asked about.
  function comments(job: string, output: any, given: any) {
    if (!fits(DEFS.comments_output, output)) return null;
    return { results: given.comments.map((comment: any) => {
      const mine = output.results.filter((r: any) => r.key === comment.key);
      return mine.length === 1 ? result(job, mine[0], comment) : { key: comment.key, error: mine.length ? UNREADABLE : 'The AI did not answer for this comment.' };
    }) };
  }

  function finding(given: object, seen: Set<string>) {
    const one = trim(DEFS.finding, given);
    if (!fits(DEFS.finding, one) || invisible(one) || one.id === '_summary' || seen.has(one.id)) return null;
    if (has(one, 'start_line') && one.start_line >= one.line) return null;
    if (PICTURE.test(prose(one.body))) return null;
    seen.add(one.id);
    return one;
  }

  // One review: {review}, or {why} when a required field has a mistake.
  function review(given: any, url: string): { why: string; review?: undefined } | { why?: undefined; review: any } {
    const schema = DEFS.review;
    const one = trim(Object.assign({}, schema, { properties: Object.assign({}, schema.properties, { findings: { type: 'array', maxItems: 1000, items: {} } }) }), given);
    const wrong: string[] = schema.required.filter((name: string) => !has(one, name) || (name !== 'findings' && (!fits(schema.properties[name], one[name]) || invisible(one[name]))));
    if (!Array.isArray(one.findings) && !wrong.includes('findings')) wrong.push('findings');
    if (wrong.length) return { why: 'A review could not be read: its ' + wrong.join(', ') + ' is missing or wrong.' };
    if (one.pr.toLowerCase() !== url.toLowerCase()) return { why: 'A review of another pull request was left out.' };
    const seen = new Set<string>();
    one.findings = one.findings.map((f: unknown) => (isObject(f) ? finding(f, seen) : null)).filter(Boolean);
    for (const name of Object.keys(one)) {
      if (!schema.required.includes(name) && (!fits(schema.properties[name], one[name]) || invisible(one[name]))) delete one[name];
    }
    const rows = (one.checks || []).concat((one.conventions && one.conventions.list) || []);
    for (const row of rows) if (row.findings) row.findings = row.findings.filter((id: string) => seen.has(id));
    return { review: one };
  }

  function reviews(output: any, given: any) {
    if (!fits(DEFS.reviews_output, output)) return null;
    const out: any[] = [], unread: string[] = [], ids = new Set();
    for (const raw of output.reviews) {
      const got = review(raw, given.pr.url);
      if (got.why) { unread.push(got.why); continue; }
      if (ids.has(got.review.id)) continue;
      ids.add(got.review.id);
      out.push(got.review);
    }
    out.sort((a, b) => b.created_at.slice(0, 19).localeCompare(a.created_at.slice(0, 19)));
    return { reviews: out, unread: unread.slice(0, 20) };
  }

  const diffLines = (files: any[], paths: string[]) => files.filter((f) => paths.includes(f.path)).flatMap((f) => (f.diff || '').split('\n').filter((l: string) => /^[+\- ]/.test(l)).map((l: string) => l.slice(1).trim()));

  function pictureFits(picture: any) {
    const { nodes, edges } = picture;
    const ids = new Set(nodes.map((n: any) => n.id));
    if (ids.size !== nodes.length || edges.some((e: any) => !ids.has(e.from) || !ids.has(e.to))) return false;
    if (nodes.some((n: any) => n.changed && !(n.path && n.line))) return false;
    const reached = new Set([nodes[0].id]);
    for (let i = 0; i < nodes.length; i++) {
      for (const e of edges) if (reached.has(e.from) || reached.has(e.to)) reached.add(e.from).add(e.to);
    }
    return reached.size === ids.size;
  }

  function walkthrough(output: unknown, given: any) {
    const schema = DEFS.walkthrough_output;
    if (!isObject(output)) return null;
    const out = trim(schema, output);
    if (out.picture !== undefined && (!fits(schema.properties.picture, out.picture) || !pictureFits(out.picture))) delete out.picture;
    if (!fits(schema, out) || invisible(out)) return null;
    for (const f of out.files) if (f.diff && !f.diff.startsWith('@@')) delete f.diff;
    const known = out.files.map((f: any) => f.path);
    for (const change of out.changes) {
      change.files = change.files.filter((f: any) => known.includes(f.path));
      const lines = diffLines(out.files, change.files.map((f: any) => f.path));
      const quoted = (side: string) => { const want = change[side].quote.trim().replace(/^[+-]+/, '').trim(); return lines.some((line) => line.includes(want)); };
      if (change.before && !(quoted('before') && quoted('after'))) { delete change.before; delete change.after; }
    }
    if (out.changes.some((change: any) => !change.files.length)) return null;
    const ticket = ((given.ticket && given.ticket.points) || []).length;
    if (out.points) out.points = out.points.filter((p: any) => p.change <= out.changes.length && (!ticket || p.point <= ticket));
    return out;
  }

  function hello(output: unknown) {
    const out = trim(DEFS.hello_output, output);
    return fits(DEFS.hello_output, out) && !invisible(out) ? out : null;
  }

  // The output of one job against the input it was asked with: the output to use, or null when none of it can be.
  function output(job: string, value: unknown, given?: any): any {
    if (!isObject(value)) return null;
    if (job === 'hello') return hello(value);
    if (job === 'reviews') return reviews(value, given);
    if (job === 'walkthrough') return walkthrough(value, given);
    if (job === 'improve' || job === 'ask' || job === 'reply' || job === 'check') return comments(job, value, given);
    const schema = DEFS[SCHEMA.jobs[job].output];
    const out = trim(schema, value);
    return fits(schema, out) && !invisible(out) ? out : null;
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

  root.PRR_RULES = { output, input, invisible: (text: unknown) => invisible(text), visible, UNREADABLE };
})(typeof self === 'undefined' ? globalThis : self);
