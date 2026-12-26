// Every button of the comment, pull request and Checks tab controls is named in docs/feature-matrix.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = ['comment-block', 'set-status', 'copy-prompt', 'pr-actions', 'progress-strip', 'checks-list'];
const NAMED = [/label: '([A-Z][^']*?) ?'/g, /step\('[a-z-]+', '([A-Z][^']*)'/g, /el\('button', \{[^}]*\}, '([A-Z][^']*)'\)/g];
const missing = (names: any, matrix: any) => names.filter((name: any) => !matrix.includes(name));

test('every button is in the feature matrix', () => {
  const names = FILES.flatMap((file) => {
    const source = fs.readFileSync(path.join(ROOT, 'extension', 'ui', file + '.js'), 'utf8');
    return NAMED.flatMap((pattern) => Array.from(source.matchAll(pattern), (m: any) => m[1]));
  });
  assert.ok(names.includes('Delete all AI comments') && names.includes('Next comment'), 'the buttons are found: ' + names.join(', '));
  assert.deepEqual(missing(names, fs.readFileSync(path.join(ROOT, 'docs', 'feature-matrix.md'), 'utf8')), []);
});

test('a button the matrix lacks is reported', () => {
  assert.deepEqual(missing(['Set status', 'Launch rocket'], 'Set status'), ['Launch rocket']);
});
