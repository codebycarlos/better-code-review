// Every failure the helper can answer with, and every state of the Reviewers row, has a story that shows it.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..', '..');
globalThis.self = globalThis;
require(path.join(ROOT, 'extension/lib/protocol.js'));
require(path.join(ROOT, 'extension/ui/reviewer-state.js'));

const stories = async (file) => {
  const loaded = await import(pathToFileURL(path.join(ROOT, 'stories', file)).href);
  return Object.entries(loaded).filter(([name]) => name !== 'default').map(([, story]) => story);
};

test('every failure in lib/protocol.js has a story', async () => {
  const shown = (await stories('failures.stories.js')).map((story) => story.parameters.failure);
  assert.deepStrictEqual(self.PRR_CONTRACT.state.filter((state) => !shown.includes(state)), []);
});

test('every state of the Reviewers row has a story that reaches it', async () => {
  const source = fs.readFileSync(path.join(ROOT, 'extension/ui/reviewer-state.js'), 'utf8');
  const states = new Set([...source.matchAll(/\bbase\('([a-z-]+)'/g)].map((match) => match[1]));
  const shown = new Set();
  for (const { parameters: { row } } of await stories('reviewer-row.stories.js')) {
    const view = self.PRRUI.reviewerState.compute({ status: row.status, info: row.info, pageUser: 'sam', head: '', pr: { owner: 'acme', repo: 'widgets', pr: 42 }, pending: { count: 2 } });
    assert.strictEqual(view.key, row.state);
    shown.add(view.key);
  }
  assert.deepStrictEqual([...states].filter((state) => !shown.has(state)), []);
});
