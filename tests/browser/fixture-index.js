// Reads tests/browser/fixtures/INDEX.md, the table of every fixture and its kind, for the specs.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const FIXTURES = path.join(__dirname, 'fixtures');
const cell = (s) => s.trim().replace(/^`|`$/g, '');
const listOf = (s) => (s === '-' ? [] : s.split(',').map((part) => part.trim()));

function rows() {
  const text = fs.readFileSync(path.join(FIXTURES, 'INDEX.md'), 'utf8');
  return text.split('\n').filter((line) => /^\| `[^`]+\.[a-z]+` \|/.test(line)).map((line) => {
    const [file, kind, captured, url, layout, surfaces] = line.split('|').slice(1, -1).map(cell);
    return { file, kind, captured, url, layout, surfaces: listOf(String(surfaces)) };
  });
}
const captures = () => rows().filter((row) => row.kind === 'capture');

module.exports = { FIXTURES, rows, captures };
