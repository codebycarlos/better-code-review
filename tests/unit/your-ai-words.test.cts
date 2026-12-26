'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('Preferences names every job a button sends to Your AI, and leaves only reviews to set up separately', () => {
  const read = (file: any) => require('node:fs').readFileSync(require('node:path').join(__dirname, '../../extension/options', file), 'utf8');
  const does = read('your-ai.js').match(/const DOES\s*=\s*\{[^}]*\}/)[0];
  for (const job of ['improve', 'ask', 'reply', 'check', 'walkthrough']) assert.ok(does.includes(job + ':'), job);
  assert.ok(read('options.html').includes('Only AI reviews are'));
});
