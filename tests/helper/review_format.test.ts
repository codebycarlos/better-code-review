import { expect, test } from 'bun:test';
import { parse, shown, Unreadable } from '../../helper/ops/review_format.ts';

const good = {
  format: 1, id: 'r1', pr: 'https://github.com/o/r/pull/1', head_sha: 'a'.repeat(40), created_at: '2026-01-01T00:00:00Z', state: 'done',
  findings: [{ id: 'f1', body: 'Fix it.' }],
};
const read = (value: unknown) => shown(parse(new TextEncoder().encode(JSON.stringify(value))));

test('a good file is shown whole', () => {
  expect(read(good)).toEqual([good, []]);
});

test('a bad finding and a bad optional part are left out, long text is cut', () => {
  const [review, left] = read({ ...good, verdict: 'maybe', findings: [{ id: 'f1', body: 'x'.repeat(65535) + '\u{1F600}\u{1F600}' }, { id: 'f1', body: 'again' }] });
  expect(review.findings.length).toBe(1);
  expect([...review.findings[0]!.body].length).toBe(65536);
  expect(review.findings[0]!.body.endsWith('\u{1F600}')).toBe(true);
  expect(review.verdict).toBeUndefined();
  expect(left.length).toBe(2);
});

test('a bad required field, a newer format or a broken file is unreadable', () => {
  expect(() => read({ ...good, state: 'odd' })).toThrow(Unreadable);
  expect(() => read({ ...good, format: 9 })).toThrow('newer');
  expect(() => read({ ...good, extra: '\ud800' })).toThrow('half of an emoji');
  expect(() => parse(new TextEncoder().encode('[1]'))).toThrow('one object');
});
