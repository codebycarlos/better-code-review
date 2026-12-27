// Each action is drawn by one shared part, so its label and icon are the same everywhere. Reads the source; needs no browser.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXT = path.resolve(__dirname, '..', '..', 'extension');
const sources = ['ui', 'content'].flatMap((folder) => fs.readdirSync(path.join(EXT, folder), { recursive: true })
  .filter((f: string) => f.endsWith('.ts') && !f.endsWith('.d.ts')).map((f: string) => folder + '/' + f));
// what draws the action, and the only file that may
const OWNERS: [string, RegExp, string, string?][] = [
  ['Copy prompt, as a label', /(?<![\w])(['"`])Copy prompt\1(?!\s*\))/, 'ui/copy-prompt.ts'],
  ['the copy icon', /(icon\(\s*|icon:\s*)['"]copy['"]/, 'ui/copy-prompt.ts', 'ui/ai-panel.ts']   // ai-panel: Copy answer, another action
];

for (const [what, pattern, owner, also] of OWNERS) {
  test(what + ' is drawn only by ' + owner, () => {
    const found = sources.filter((f: string) => f !== owner && f !== also).flatMap((f: string) => fs.readFileSync(path.join(EXT, f), 'utf8').split('\n')
      // an accessible name may repeat the label
      .filter((line: string) => !/^\s*\/\//.test(line) && pattern.test(line.replace(/setAttribute\('aria-label'[^)]*\)|'aria-label':[^,}]*/g, ''))).map((line: string) => f + ': ' + line.trim()));
    assert.deepEqual(found, []);
  });
}
