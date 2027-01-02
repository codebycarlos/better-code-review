import { expect, test } from 'bun:test';
import { parse, shown, Unreadable } from '../../helper/ops/review_format.ts';
import positions from './positions.json' with { type: 'json' };

function finding(over: object) {
  return { id: 'f1', body: 'Fix it.', title: null, path: null, line: null, start_line: null, side: null, convention: null, comment: null, ...over };
}
const good = {
  version: 1, message: null, progress: null, since_sha: null, summary: null, verdict: null, checks: null, conventions: null,
  files: null, ticket: null, updated_at: null, details: null, id: 'r1', pr: 'https://github.com/o/r/pull/1', head_sha: 'a'.repeat(40), created_at: '2026-01-01T00:00:00Z', state: 'done',
  findings: [finding({})],
};
const read = (value: unknown) => shown(parse(new TextEncoder().encode(JSON.stringify(value))));

test('a good file is shown whole', () => {
  expect(read(good)).toEqual([good, []]);
});

test('a bad finding and a bad optional part are left out, long text is cut', () => {
  const [review, left] = read({ ...good, verdict: 'maybe', findings: [finding({ body: 'x'.repeat(65535) + '\u{1F600}\u{1F600}' }), finding({ body: 'again' })] });
  expect(review.findings!.length).toBe(1);
  expect([...review.findings![0]!.body].length).toBe(65536);
  expect(review.findings![0]!.body.endsWith('\u{1F600}')).toBe(true);
  expect(review.verdict).toBeNull();
  expect(left.length).toBe(2);
});

test('a bad or missing value shows as null, and version 0 is not read', () => {
  const [review, left] = read({ ...good, summary: '', checks: [], findings: [finding({ title: 7 })], details: undefined });
  expect([review.summary, review.checks, review.details, review.findings![0]!.title]).toEqual([null, null, null, null]);
  expect(left.length).toBe(4);
  expect(read({ ...good, findings: [] })[0].findings).toBeNull();
  expect(read({ ...good, pr: null })).toEqual([{ ...good, pr: null }, []]);
  expect(() => read({ ...good, pr: 'x' })).toThrow(Unreadable);
  expect(() => read({ ...good, version: 0 })).toThrow('version must be 1');
});

test('a bad required field, a newer version or a broken file is unreadable', () => {
  expect(() => read({ ...good, state: 'odd' })).toThrow(Unreadable);
  expect(() => read({ ...good, version: 9 })).toThrow('newer');
  expect(() => read({ ...good, extra: '\ud800' })).toThrow('half of an emoji');
  expect(() => parse(new TextEncoder().encode('[1]'))).toThrow('one object');
});

// one list of cases for both readers of a finding's place: the helper and the extension
test('a mistake in a place keeps the finding, the same way in the helper and the extension', async () => {
  // by a built path, so the typecheck of the tests does not take in the browser files
  for (const file of ['provider-schema', 'provider-rules']) await import(`../../extension/lib/${file}.ts`);
  const rules = (globalThis as any).PRR_RULES;
  for (const { name, given, shown: want } of positions) {
    const file = { ...good, findings: [{ id: 'f1', body: 'Fix it.', title: null, convention: null, comment: null, ...given }] };
    const extension = rules.output('reviews', { reviews: [file] }, { pr: { url: good.pr } }).reviews[0];
    for (const review of [read(file)[0], extension]) {
      const f = review.findings[0];
      expect([name, f.body, f.path, f.line, f.start_line, f.side]).toEqual([name, 'Fix it.', ...want]);
    }
  }
  expect(rules.output('reviews', { reviews: [{ ...good, pr: null }] }, { pr: { url: good.pr } })).toEqual({ reviews: [], unread: [] });
});

test('a comment answer with "error": null is read', async () => {
  for (const file of ['provider-schema', 'provider-rules']) await import(`../../extension/lib/${file}.ts`);
  for (const job of ['explain', 'reply', 'improve', 'check']) {
    const given = { key: 'a', text: 'hi', error: null, ...(job === 'check' ? { answer: 'addressed' } : {}) };
    const out = (globalThis as any).PRR_RULES.output(job, { results: [given] }, { comments: [{ key: 'a' }] });
    const { error, ...kept } = given;
    expect(out.results).toEqual([kept]);
  }
});
