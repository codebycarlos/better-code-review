'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', '..', 'extension', 'vendor', 'dagre');

test('the copied dagre file is the one its source note names', () => {
  const noted = fs.readFileSync(path.join(DIR, 'SOURCE.txt'), 'utf8').match(/sha256 ([0-9a-f]{64})/)[1];
  assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, 'dagre.min.js'))).digest('hex'), noted);
});
