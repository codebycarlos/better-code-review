const test = require('node:test');
const assert = require('node:assert');
require('../../extension/lib/answer-json.js');
require('../../extension/lib/walkthrough-answers.js');

const { check }: any = globalThis.PRR_WALKTHROUGH;
const sha = (c: any) => c.repeat(40);
const lines = (...rows: any[]) => [['@', 1, '@@ -1,4 +1,4 @@'], ...rows];
const FILES = [
  { path: 'src/cart/total.ts', status: 'changed', lines: lines(['-', 1, 'return item.price;'], ['+', 1, 'return item ? item.price : 0;']) },
  { path: 'src/cart/discount.ts', status: 'added', lines: lines(['+', 1, 'export function discount() {'], ['+', 2, '  return 0;']) },
  { path: 'docs/cart.md', status: 'changed', lines: lines([' ', 1, '# Cart'], ['+', 2, 'Totals skip missing items.']) }
];
const COMMITS = [{ sha: sha('a'), title: 'Guard the lookup' }, { sha: sha('b'), title: 'Add discounts' }];
const change = (more?: any) => Object.assign({
  title: 'A missing item no longer breaks the total', before: { text: 'It broke.', quote: 'return item.price;' },
  after: { text: 'It counts zero.', quote: 'item ? item.price : 0' }, files: [{ path: 'src/cart/total.ts' }], commits: ['aaaaaaaa']
}, more);
const entry = (answer: any, more: any) => Object.assign({ head: sha('b'), files: FILES, commits: COMMITS, ticket: null, not_read: [], answers: [JSON.stringify(answer)] }, more);
const view = (answer: any, more?: any) => check(entry(answer, more)).view;

test('text that is not the asked shape is refused', () => {
  for (const raw of ['no', '[]', '{"changes":[]}', '{"changes":[{"title":"x","files":[{"path":"nope"}]}]}']) {
    assert.strictEqual(check(entry({}, { answers: [raw] })).ok, false, raw);
  }
});

test('a fenced answer is read, and missed files go to Other changes', () => {
  const out = check(entry({}, { answers: ['```json\n' + JSON.stringify({ summary: 'S', changes: [change()] }) + '\n```'] })).view;
  assert.deepStrictEqual(out.boxes.map((b: any) => [b.title, b.files.map((f: any) => f.path)]), [
    ['A missing item no longer breaks the total', ['src/cart/total.ts']],
    ['Other changes', ['src/cart/discount.ts', 'docs/cart.md']]
  ]);
});

test('every file is in exactly one box', () => {
  const out = view({ changes: [change(), change({ title: 'Again', files: [{ path: 'src/cart/total.ts' }, { path: 'docs/cart.md' }, { path: 'invented.ts' }] })] });
  const paths = out.boxes.flatMap((b: any) => b.files.map((f: any) => f.path));
  assert.deepStrictEqual([...paths].sort(), FILES.map((f) => f.path).sort());
});

test('before and after need both quotes from the diff', () => {
  assert.strictEqual(view({ changes: [change()] }).boxes[0].after, 'It counts zero.');
  const invented = view({ changes: [change({ after: { text: 'x', quote: 'return everything' } })] }).boxes[0];
  assert.deepStrictEqual([invented.before, invented.after], ['', '']);
});

test('only real commits are listed', () => {
  const box = view({ changes: [change({ commits: ['bbbbbbb', 'ccccccc', 'aa', 'bbbbbbbbbb'] })] }).boxes[0];
  assert.deepStrictEqual(box.commits.map((c: any) => c.sha), [sha('b')]);
});

test('ticket points are matched by number against our own boxes', () => {
  const ticket = { state: 'read', title: 'Totals', url: '', answer: '', points: [{ text: 'No error', state: 'met', note: '' }, { text: 'Discounts', state: 'odd', note: 'n' }] };
  const points = view({ changes: [change()], points: [{ point: 1, change: 1, note: 'here' }, { point: 2, change: 9 }, { point: 7, change: 1 }] }, { ticket }).ticket.points;
  assert.deepStrictEqual(points.map((p: any) => [p.status, p.change, p.note]), [['Met', 1, 'here'], ['Unsure', 0, 'n']]);
});

test('out of scope rows name files in the diff, once', () => {
  const rows = [{ path: 'docs/cart.md', text: 'Docs' }, { path: 'docs/cart.md', text: 'Twice' }, { path: 'x.ts', text: 'No' }];
  assert.deepStrictEqual(view({ changes: [change()], out_of_scope: rows }).outOfScope, [{ path: 'docs/cart.md', text: 'Docs' }]);
});

const node = (id: any, more?: any) => Object.assign({ id, label: id, changed: false }, more);
const PICTURE = () => ({
  nodes: [node('a', { path: 'src/cart/total.ts', line: 1, changed: true }), node('b', { path: 'src/cart/discount.ts', line: 1, changed: true }),
    node('c', { path: 'docs/cart.md', line: 2, changed: true }), node('d')],
  edges: [{ from: 'a', to: 'b', label: 'asks' }, { from: 'a', to: 'c' }, { from: 'c', to: 'd' }]
});
const drawn = (spoil: any) => {
  const picture = PICTURE();
  spoil(picture);
  return view({ changes: [change()], picture }).picture;
};

test('a sound picture is kept', () => {
  assert.strictEqual(drawn(() => {}).nodes.length, 4);
});

test('a bad picture is left out and the rest stays', () => {
  const bad = {
    'two boxes': (p: any) => { p.nodes.length = 2; },
    'nine boxes': (p: any) => { for (let i = 0; i < 5; i += 1) p.nodes.push(node('n' + i)); },
    'unknown arrow end': (p: any) => { p.edges[0].to = 'z'; },
    'same id twice': (p: any) => { p.nodes[3].id = 'a'; },
    'unknown path': (p: any) => { p.nodes[0].path = 'x.ts'; },
    'changed without an added line': (p: any) => { p.nodes[0].line = 40; },
    'a straight chain': (p: any) => { p.edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }]; },
    'a box on its own': (p: any) => { p.edges.pop(); }
  };
  for (const [name, spoil] of Object.entries(bad)) assert.strictEqual(drawn(spoil), null, name);
});

test('hidden characters are removed from AI text', () => {
  assert.strictEqual(view({ summary: 'a‮b​c', changes: [change()] }).summary, 'abc');
});

test('an answer with words around its JSON is read', () => {
  const raw = 'Here it is.\n```json\n' + JSON.stringify({ changes: [change()] }) + '\n```';
  assert.strictEqual(check(entry({}, { answers: [raw] })).ok, true);
});

test('the parts that could not be read are named', () => {
  const out = check(entry({}, { answers: [JSON.stringify({ changes: [change()] }), 'I could not do it'] })).view;
  assert.deepStrictEqual([out.unread, out.parts], [[2], 2]);
});

test('each part keeps its own summary paragraph', () => {
  const part = (summary: any) => JSON.stringify({ summary, changes: [change()] });
  assert.strictEqual(check(entry({}, { answers: [part('One.\n\nStill one.'), part('Two.')] })).view.summary, 'One. Still one.\n\nTwo.');
});

test('a ranged excerpt keeps the hunk boundary and counts every changed line not on show', () => {
  const rows = [['@', 1, '@@ -1 +1 @@'], ['+', 1, 'one();'], ['@', 40, '@@ -40 +40 @@'], ['+', 40, 'forty();'], ['@', 90, '@@ -90 +90 @@'], ['+', 90, 'ninety();']];
  const files = [{ path: 'src/a.ts', status: 'changed', lines: rows }];
  const out = view({ changes: [change({ before: undefined, after: undefined, files: [{ path: 'src/a.ts', from: 1, to: 40 }] })] }, { files });
  const file = out.boxes[0].files[0];
  assert.deepStrictEqual(file.lines.map((r: any) => r[0]), ['+', '@', '+']);
  assert.strictEqual(file.more, 1);
});
