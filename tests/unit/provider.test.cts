// The extension's copy of the adapter schema must match interface/schema.json, apart from the text only people read.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const bare = (value: any): any => {
  if (Array.isArray(value)) return value.map(bare);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key, v]) => !(['$id', '$schema', 'title', 'description'].includes(key) && typeof v === 'string'))
    .map(([key, v]) => [key, bare(v)]));
};

test('extension/lib/provider-schema.ts matches interface/schema.json', () => {
  const page: any = {};
  page.self = page;
  vm.createContext(page);
  // the file has types around one plain assignment, so only that line is run
  vm.runInContext(read('extension/lib/provider-schema.ts').split('\n').find((line: string) => line.trim().startsWith('root.PRR_SCHEMA =')).replace('root.', 'self.'), page);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(page.PRR_SCHEMA)), bare(JSON.parse(read('interface/schema.json'))));
});
