// Storybook is complete: whatever the extension draws has a story. The lists are read from the source, so something new
// in extension/ui, in the side panel or Preferences, or in a list of states fails here until a story shows it.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { register } = require('node:module');
const { pathToFileURL } = require('node:url');

// a story may import a style sheet or a file's text, which Node cannot read: a stand-in loads here
register('data:text/javascript,' + encodeURIComponent('export async function load(url, context, next) {' +
  'return /\\.css|\\?raw/.test(url) ? { format: "module", source: "export default \'var dagre\'", shortCircuit: true } : next(url, context); }'));

const ROOT = path.join(__dirname, '..', '..');
const read = (file: any) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const UI_FILES = fs.readdirSync(path.join(ROOT, 'extension/ui')).filter((name: any) => name.endsWith('.ts'));
// these draw nothing of their own: words for errors, the row's state, element helpers and the style sheet
const DRAW_NOTHING = ['errors', 'kit', 'reviewer-state', 'styles'];

(globalThis as any).self = globalThis;
require(path.join(ROOT, 'extension/lib/protocol.js'));
require(path.join(ROOT, 'extension/lib/editor-link.js'));
// story files read the parts' words as they load
['kit', 'notice', 'reviewer-state'].forEach((name) => require(path.join(ROOT, 'extension/ui', name + '.js')));

const stories = async (file: any) => {
  const loaded = await import(pathToFileURL(path.join(ROOT, 'stories', file)).href);
  // a story has its file's parameters and its own
  return Object.entries(loaded).filter(([name]) => name !== 'default')
    .map(([, story]: any) => ({ ...story, parameters: { ...loaded.default.parameters, ...story.parameters } }));
};
let loaded: any = null;
const all = () => {
  loaded = loaded || Promise.all(fs.readdirSync(path.join(ROOT, 'stories')).filter((name: any) => name.endsWith('.stories.ts')).map(stories)).then((lists) => lists.flat());
  return loaded;
};
const listed = async (name: any) => (await all()).flatMap((story: any) => (story.parameters && story.parameters[name]) || []);
const missing = (wanted: any, shown: any) => [...new Set(wanted)].filter((one) => !shown.includes(one));

test('every part in extension/ui that draws something has a story', async () => {
  const parts = UI_FILES.map((name: any) => name.slice(0, -3)).filter((name: any) => !DRAW_NOTHING.includes(name));
  assert.deepStrictEqual(missing(parts, await listed('ui')), []);
});

test('every section of the side panel has a story', async () => {
  const main = (/<main[^>]*>([\s\S]*)<\/main>/ as any).exec(read('extension/panel/panel.html'))[1];
  // the main element's own children, by their indent
  const parts = [...main.matchAll(/^ {4}<\w+([^>]*)>/gm)].map(([, attrs]) => ((/\bid="([^"]+)"/.exec(attrs) || /\bclass="([^" ]+)/.exec(attrs)) as any)[1]);
  assert.ok(parts.length > 3);
  assert.deepStrictEqual(missing(parts, await listed('sections')), []);
});

test('every section of Preferences has a story', async () => {
  const page = read('extension/options/options.html');
  const parts = [
    ...[...page.matchAll(/<section[^>]*aria-labelledby="([^"]+)"/g)].map(([, heading]) => heading).map((heading) => {
      const card = new RegExp('<section id="([^"]+)"[^>]*aria-labelledby="' + heading + '"').exec(page);
      return card ? card[1] : heading;
    }),
    ...[...page.matchAll(/<p id="([^"]+)"[^>]*opt-banner/g)].map(([, id]) => id),
    ...[...page.matchAll(/<p class="(opt-feedback)"/g)].map(([, name]) => name)
  ];
  assert.ok(parts.length > 10);
  assert.deepStrictEqual(missing(parts, await listed('sections')), []);
});

test('every failure in lib/protocol.js has a story', async () => {
  const shown = (await stories('failures.stories.ts')).map((story) => story.parameters.failure);
  assert.deepStrictEqual(missing(self.PRR_CONTRACT.state, shown), []);
});

test('every message of ui/notice.js has a story', () => {
  const source = read('stories/errors.stories.ts');
  const shown = Object.keys(self.PRRUI.notice.WORDS).filter((name) => new RegExp('\\bW\\.' + name + '\\b').test(source));
  assert.deepStrictEqual(missing(Object.keys(self.PRRUI.notice.WORDS), shown), []);
});

test('every error of the editor setup window has a story', async () => {
  const link = read('extension/lib/editor-link.js');
  const checks = link.slice(link.indexOf('function patternProblem'), link.indexOf('const isInside'));
  const wanted = [...checks.matchAll(/return '((?:[^'\\]|\\.)+)'/g)].map(([, words]) => words.replace(/\\'/g, '\''));
  assert.ok(wanted.length > 4);
  assert.deepStrictEqual(missing(wanted, await listed('says')), []);
});

test('every refusal of an import has a story', async () => {
  const source = read('extension/lib/backup.js') + read('extension/options/options.js');
  const wanted = [...source.matchAll(/(?:NOT_OURS = |new Error\()'([^']+)'/g)].map(([, words]) => words);
  assert.ok(wanted.length > 1);
  assert.deepStrictEqual(missing(wanted, await listed('says')), []);
});

test('every state of the Reviewers row has a story that reaches it', async () => {
  const source = read('extension/ui/reviewer-state.js');
  const states = [...source.matchAll(/\bbase\('([a-z-]+)'/g)].map((match) => match[1]);
  const shown = [];
  for (const { parameters: { row } } of await stories('reviewer-row.stories.ts')) {
    const view = self.PRRUI.reviewerState.compute({ status: row.status, info: row.info, pageUser: 'sam', head: '', pr: { owner: 'acme', repo: 'widgets', pr: 42 }, pending: { count: 2 } });
    assert.strictEqual(view.key, row.state);
    shown.push(view.key);
  }
  assert.deepStrictEqual(missing(states, shown), []);
});
