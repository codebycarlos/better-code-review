'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('Preferences names every job a button sends to Your AI, AI reviews included', () => {
  const read = (file: any) => require('node:fs').readFileSync(require('node:path').join(__dirname, '../../extension/options', file), 'utf8');
  const does = read('your-ai.ts').match(/const DOES[^=]*=\s*\{[^}]*\}/)[0];
  for (const job of ['improve', 'ask', 'reply', 'check', 'walkthrough', 'review']) assert.ok(does.includes(job + ':'), job);
  assert.ok(read('options.html').includes('runs AI reviews'));
  assert.ok(!read('options.html').includes('set up separately'), 'a connected AI runs AI reviews too');
});
