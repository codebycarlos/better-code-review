// The one helper that says which side to update when the helper and the extension speak different contract versions.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..', 'extension');
const sandbox = { self: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'lib', 'protocol.js'), 'utf8'), sandbox);
const CONTRACT = (sandbox.self as any).PRR_CONTRACT;
const words = CONTRACT.protocolWords;
const seen = (helper: any, ext: any) => ({ state: 'protocol', detail: 'The helper speaks contract ' + helper + ', this extension speaks ' + ext + '.' });

test('every mismatch says one thing: update the helper, then reload', () => {
  for (const reply of [seen(3, 2), seen(1, 2), {}, null, { detail: 'anything' }]) assert.equal(words(reply), 'The extension and its helper are different versions. To update, run git pull and ./install in the Better Code Review folder, then reload the GitHub page.');
});

test('no surface still says Update both', () => {
  for (const f of ['sw.js', 'options/options.js', 'panel/panel.js', 'ui/reviewer-state.js', 'content/actions-menu.js', 'content/reviewers.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /Update both/, f);
  }
});

test('the contract is version 2 and names no removed request', () => {
  assert.equal(CONTRACT.version, 2);
  const ops = Object.values(CONTRACT.op);
  for (const gone of ['delete_kind', 'since', 'decisions']) assert.equal(ops.includes(gone), false, gone);
});
