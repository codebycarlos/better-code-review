// The line in GitHub's Submit review box while pending comments are not marked Ready.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const el = (_tag: string, _attrs: object, ...children: unknown[]) => children.join('');
const page: any = { PRRUI: { kit: { el, icon: () => '', plural: (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many) } } };
page.self = page;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'ui', 'submit-check.js'), 'utf8'), page);
const said = (data: object) => page.PRRUI.submitCheck.build(data)?.root ?? null;

test('counts what is not marked Ready, and drops a zero part', () => {
  assert.equal(said({ pending: 20, ready: 1, improve: 1 }), '19 of 20 pending comments aren\u2019t marked Ready. 1 needs work. You can still submit.');
  assert.equal(said({ pending: 1, ready: 0, improve: 0 }), '1 of 1 pending comment isn\u2019t marked Ready. You can still submit.');
  assert.equal(said({ pending: 3, ready: 3, improve: 0 }), null);
});
