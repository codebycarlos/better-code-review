// The hidden mark of a comment: the shared examples, the time a near-match takes, and that no shown text keeps it.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'tests', 'fixtures', 'shared', 'hidden-marks.json'), 'utf8'));
function load() {
  const self = { PRR_CONTRACT: { version: 2 } };
  const context = vm.createContext({ self, window: self, document: { documentElement: { dataset: {} } }, chrome: { runtime: { getManifest: () => ({}) } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', 'render.js'), 'utf8'), context);
  return (self as any).PRR;
}
const PRR = load();
const plain = (value: any) => JSON.parse(JSON.stringify(value));

for (const one of CASES) {
  test('shared example: ' + one.name, () => {
    assert.deepEqual(plain(PRR.marks.parse(one.text)), one.marks);
    assert.equal(PRR.marks.parse(PRR.marks.strip(one.text)).length, 0);
  });
}

test('60,000 characters of near-match take under 50 ms', () => {
  const nears = ['<!-- pr-review:1' + ' a=b'.repeat(15000), '<!-- pr-review:1 a=' + 'b'.repeat(60000), '<!-- pr-review:1'.repeat(3750), '<!-- pr-review:1 a=b' + ' '.repeat(60000)];
  for (const near of nears) {
    const from = performance.now();
    PRR.marks.parse(near.slice(0, 60000));
    PRR.marks.strip(near.slice(0, 60000));
    const took = performance.now() - from;
    assert.ok(took < 50, took + ' ms for ' + near.slice(0, 30));
  }
});

test('shown text never holds a mark', () => {
  assert.doesNotMatch(PRR.clean('Words <!-- pr-review:7 review=r finding=f --> after', 200), /pr-review/);
});
