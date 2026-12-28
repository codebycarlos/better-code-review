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

const OLDER = 'This needs a newer helper. To update it, open Preferences, then Helper.';
const NEWER = 'Your helper is newer than this extension. Open chrome://extensions, turn on Developer mode, press Update, then reload this page.';

test('a mismatch names the side to update', () => {
  for (const reply of [seen(1, 2), { helper: 1 }, {}, null, { detail: 'anything' }]) assert.equal(words(reply), OLDER);
  for (const reply of [seen(3, 2), { helper: 3 }]) assert.equal(words(reply), NEWER);
});

// The first raise of the number, played on a copy: the extension reaches the store before the helper is updated.
test('after the number is raised, a helper one behind is asked again in its own number', () => {
  const sent: number[] = [];
  const next = { self: {} as any };
  next.self.chrome = { runtime: { sendNativeMessage(_: string, msg: any, done: any) { sent.push(msg.v); done(msg.v === 2 ? { v: 2, ok: true } : { v: 2, ok: false, state: 'protocol' }); } } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'lib', 'protocol.js'), 'utf8').replace('version: 2', 'version: 3'), next);
  let got: any;
  next.self.PRR_CONTRACT.ask({ op: 'hello' }, (reply: any) => { got = reply; });
  assert.deepEqual(sent, [3, 2]);
  assert.equal(got.ok && next.self.PRR_CONTRACT.speaks(got.v), true);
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
