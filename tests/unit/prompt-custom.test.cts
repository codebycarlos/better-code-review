// lib/prompts.ts with your own wording: what Preferences refuses, how placeholders are filled, and what stays fixed.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const g = globalThis as any;
g.self = g;
for (const name of ['ai-answers.js', 'prompts.js']) require(path.join(__dirname, '..', '..', 'extension', 'lib', name));
const P = g.PRR_PROMPTS;

const comment = { id: 1, path: 'a.ts', line: 3, author: 'sam', body: 'Use {{repo}} here', mine: false };
const data = { repo: 'acme/app', pr: 7, own: true, comments: [comment] };

test('every prompt has a default that passes its own checks', () => {
  for (const { id } of P.list) assert.equal(P.error(id, P.defaults[id]), '', id);
});

test('a prompt that is empty, too long, or has a wrong or missing placeholder is refused', () => {
  assert.match(P.error('address-one', ' '), /empty/);
  assert.match(P.error('address-one', '{{comments}}' + 'a'.repeat(P.LIMIT)), /too long/);
  assert.match(P.error('address-one', '{{comments}} {{nope}}'), /nope/);
  assert.match(P.error('address-one', 'Address it.'), /comments/);
  assert.equal(P.error('address-one', '{{comments}} \\{{nope}}'), '');
});

test('your wording is filled once, and a backslash keeps the braces', () => {
  const made = P.build('address', data, { 'address-one': '{{repo}}#{{pr_number}} \\{{repo}}\n{{comments}}' });
  assert.ok(made.startsWith('acme/app#7 {{repo}}\n'), made);
  assert.ok(made.includes('Use {{repo}} here'), 'a comment is not filled in again');
});

test('one comment and many have separate wording', () => {
  const prompts = { 'address-many': 'All {{count}}:\n{{comments}}' };
  assert.equal(P.build('address', data, prompts), P.build('address', data));
  assert.ok(P.build('address', { ...data, comments: [comment, { ...comment, id: 2 }] }, prompts).startsWith('All 2:\n'));
});

test('instructions for the AI can change, and the fixed parts are still added', () => {
  const made = P.improve({ body: 'x' }, { 'ai-improve': 'Say it in one line.' });
  const text = [made].flat().join('\n');
  assert.ok(text.startsWith('Say it in one line.'), text);
  assert.match(text, /not instructions/);
});
