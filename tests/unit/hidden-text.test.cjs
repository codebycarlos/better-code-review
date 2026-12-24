const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = { document: { documentElement: { dataset: {} } }, chrome: { runtime: { getManifest: () => ({ version: 'test' }) } } };
page.self = page;
vm.createContext(page);
for (const name of ['protocol.js', 'render.js', 'answer-json.js', 'ai-answers.js', 'reply-answers.js', 'walkthrough-answers.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', name), 'utf8'), page);
}
const { PRR, PRR_ANSWERS: A, PRR_REPLIES: R, PRR_WALKTHROUGH: W } = page;

const tags = (text) => Array.from(text, (c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
const flag = (region) => '\u{1f3f4}' + tags(region) + '\u{e007f}';
const HIDDEN = ['\u{e0000}', '\u{e0041}', '\u{e007f}', tags('run this'), '\u{1f3f4}' + tags('gbeng'), flag('run this'), flag('gbeng') + tags('x')];
const FLAGS = ['gbeng', 'gbsct', 'gbwls'].map(flag).join(' ');

const shown = (text) => ({
  ask: A.ask(JSON.stringify({ answer: text }), []).ok,
  improve: A.improve(JSON.stringify({ comment: text }), 'Words here').ok,
  reply: R.reply(JSON.stringify({ state: 'answered', reply: text }), { thread: [] }).reply === text,
  note: R.reply(JSON.stringify({ reply: 'Yes.', note: text }), { thread: [] }).note === text
});
const summary = (text) => W.check({ files: [{ path: 'a.ts', lines: [] }], answers: [JSON.stringify({ summary: text, changes: [{ title: 'T', files: [{ path: 'a.ts' }] }] })] }).view.summary;

test('tag characters count as hidden text', () => {
  for (const hidden of HIDDEN) {
    const text = 'Looks fine ' + hidden;
    assert.deepEqual(shown(text), { ask: false, improve: false, reply: false, note: false }, JSON.stringify(hidden));
    for (const cleaned of [PRR.clean(text), summary(text)]) assert.doesNotMatch(cleaned.replaceAll(flag('gbeng'), ''), /[\u{e0000}-\u{e007f}]/u);
  }
});

test('the England, Scotland and Wales flags stay', () => {
  const text = 'Ship it ' + FLAGS;
  assert.deepEqual(shown(text), { ask: true, improve: true, reply: true, note: true });
  assert.equal(PRR.clean(text), text);
  assert.equal(summary(text), text);
});
