// The shared reader of the JSON in an AI's answer.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page: any = {};
page.self = page;
vm.createContext(page);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', 'answer-json.js'), 'utf8'), page);
const read = (text: any) => JSON.parse(JSON.stringify(page.PRR_JSON.read(text)));

test('an answer is read with a fence or a sentence around it', () => {
  const want = { comment: 'Use `a`.' };
  const json = JSON.stringify(want);
  for (const raw of [json, '```json\n' + json + '\n```', '```json ' + json + ' ```', 'Here is the new comment:\n' + json,
    json + '\n\nI kept the code names.', 'Here it is:\n```json\n' + json + '\n```\nI kept `{x}`.']) assert.deepEqual(read(raw), want, raw);
  assert.deepEqual(read('[1]'), [1]);
  const fenced = { comment: 'Try:\n```js\nf({})\n```' };
  assert.deepEqual(read('Sure.\n```json\n' + JSON.stringify(fenced) + '\n```'), fenced);
});

test('a piece of a broken answer is never the answer', () => {
  for (const raw of ['', 'no json', '"text"', '5', '{"changes":[]', '{"changes":[],"summary":"cut', '{"a":{"b":1}', '[{"a":1}, {"b":', 'Here: [{"a":1},{"a":2}',
    '{"comment":"```json\n[]\n```', '{"a":1}{"b":2}']) assert.equal(read(raw), null, raw);
});
