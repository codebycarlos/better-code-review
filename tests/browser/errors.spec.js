'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..', 'extension');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sandbox = { self: {} };
vm.runInNewContext(read('lib/protocol.js'), sandbox);
const CONTRACT = sandbox.self.PRR_CONTRACT;
sandbox.self.PRR = { contract: CONTRACT };
vm.runInNewContext(read('ui/errors.js'), sandbox);
vm.runInNewContext(read('ui/reason.js'), sandbox);
const E = sandbox.self.PRRUI.errors;
const R = sandbox.self.PRRUI.reason;
const UNKNOWN = 'Could not do that. Reload the page and try again.';

test('every state the helper can answer with has words that end in a full stop and never the old "That did not work"', () => {
  for (const state of CONTRACT.state) {
    const words = E.words({ ok: false, state, detail: '' });
    assert.match(words, /\.$/, state);
    assert.ok(words.split('. ').length >= 2, state + ' says what to do next: ' + words);
    assert.doesNotMatch(words, /That did not work|undefined/, state);
  }
});

test('the words for the failures a reviewer meets', () => {
  const words = (state, detail) => E.words({ ok: false, state, detail });
  assert.equal(words('host-missing'), 'The helper is not installed. Run ./install in the extension folder.');
  assert.equal(words('no-checkout', 'No local clone of acme/widgets was found on this computer.'), 'No local clone of acme/widgets was found on this computer. Clone it, or set your code folder in Preferences.');
  assert.equal(words('no-checkout', ''), 'No local clone of this repository was found on this computer. Clone it, or set your code folder in Preferences.');
  assert.equal(words('not-allowed', 'Review pull requests is switched off.'), 'Review pull requests is switched off. Switch it on from the toolbar icon.');
  assert.equal(words('not-allowed', 'note is not open to this caller.'), UNKNOWN);
  assert.equal(words('protocol', 'The helper speaks contract 1, this extension speaks 2.'), 'The extension and its helper are different versions. Run ./install in the extension folder, then reload this extension on chrome://extensions.');
  assert.equal(words('host-error', 'The extension was reloaded. Reload this page.'), 'Reload this page to finish the update.');
  assert.equal(words('host-error', 'Traceback (most recent call last)'), 'The helper did not answer. Reload the page and try again.');
  assert.equal(words('review-missing'), 'That review is no longer saved. Reload the page to load the newest one.');
  assert.equal(words('editor-missing', 'zed is not installed. Change Editor in the settings.'), 'zed is not installed. Change Editor in the settings.');
  assert.equal(words('editor-missing', ''), 'Your editor could not start. Change Editor in Preferences.');
});

test('a state nobody knows, and no reply at all, get the general words', () => {
  for (const reply of [{ state: 'something-new', detail: 'secret detail' }, { state: 'constructor' }, {}, null, undefined]) assert.equal(E.words(reply), UNKNOWN);
});

const RULE = { rule_id: '3.8', section: 'TypeScript', rule_title: 'Explicit return types', convention: 'Annotate the return type of callbacks', convention_text: 'Every function states its return type.' };

test('the first line of the reason says what the finding rests on', () => {
  const line = (f, ctx) => R.model(f, ctx).line;
  assert.equal(line(RULE), 'Team convention 3.8: Explicit return types');
  assert.equal(line({ convention: 'Annotate the return type of callbacks' }), 'Team convention: Annotate the return type of callbacks');
  assert.equal(line({ rule_id: 'Annotate the return type of callbacks', convention: 'Annotate the return type of callbacks' }), 'Team convention: Annotate the return type of callbacks', 'a restored review keeps the name where the number goes');
  assert.equal(line({ kind: 'ticket' }, { title: 'ABC-12: Count page views' }), 'Ticket: ABC-12');
  assert.equal(line({ basis: 'ticket' }, { title: 'Count page views' }), 'Ticket');
  assert.equal(line({ convention: 'General', kind: 'observation' }), 'Reviewer\'s judgement');
  assert.equal(line({ convention: 'General', rule_id: '3.8', rule_title: 'Explicit return types' }), 'Reviewer\'s judgement', 'General means no written rule');
  assert.equal(line({ basis: 'reviewer_judgement', convention: 'Naming' }), 'Reviewer\'s judgement', 'the review\'s own basis decides');
  assert.equal(line({}), 'Reviewer\'s judgement');
});

test('a part with no text is left out, and a finding with nothing to show has no panel', () => {
  const keys = (f, ctx) => R.model(f, ctx).parts.map((p) => p.key).join(' ');
  assert.equal(keys(RULE), 'rule');
  assert.equal(keys(Object.assign({ convention_why: 'So a reader knows.', quote: 'const a = 1', verifier_outcome: 'confirmed' }, RULE), { anchored: 'something else' }), 'rule why code second');
  assert.equal(keys({ quote: 'const  a = 1' }, { anchored: 'export const a = 1;' }), '', 'the flagged code is the commented line');
  assert.equal(R.model({ convention: 'General' }).show, false);
  assert.equal(R.model({}).show, false);
  assert.equal(R.model({ convention: 'General', verifier_reason: 'Checked against the caller.' }).show, true);
  assert.equal(R.model({ convention: 'Naming' }).show, true, 'a rule with only a name still opens');
});

test('the second look is said in words', () => {
  const second = (f) => (R.model(f).parts.find((p) => p.key === 'second') || { text: '' }).text;
  assert.equal(second({ verifier_outcome: 'confirmed' }), 'Confirmed by the Final check.');
  assert.equal(second({ verifier_outcome: 'downgraded', verifier_reason: 'One caller only.' }), 'Lowered by the Final check. One caller only.');
  assert.equal(second({ verifier_outcome: 'not_checked' }), 'Not checked.');
  assert.equal(second({ verifier_outcome: 'something-else', verifier_reason: 'It fits.' }), 'It fits.');
  assert.equal(second({ reason: 'Same words.', verifier_reason: 'Same  words.' }), '', 'a sentence already shown is not said twice');
  assert.equal(second({}), '');
});

test('no view says General or Convention:', () => {
  const all = [RULE, { convention: 'General' }, { convention: 'general', kind: 'ticket' }, { convention: 'General', section: 'General', reason: 'r' }].map((f) => JSON.stringify(R.model(f, { title: 'ABC-1: x' })));
  all.forEach((text) => assert.doesNotMatch(text, /General|Convention:/i, text));
});
