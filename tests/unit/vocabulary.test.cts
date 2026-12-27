// One vocabulary for spacing, corners and buttons: gaps, margins, padding and radii come from Primer's size tokens, and a
// button is made by PRRUI.kit.button. What did not fit when this began is listed in vocabulary-baseline.json; the list
// only shrinks. PRR_BASELINE=1 rewrites it, after you have decided an exception is meant.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXT = path.resolve(__dirname, '..', '..', 'extension');
const BASELINE = path.join(__dirname, 'vocabulary-baseline.json');
const sources: string[] = fs.readdirSync(EXT, { recursive: true })
  .filter((f: string) => /\.(ts|css|html)$/.test(f) && !f.endsWith('.d.ts') && !f.startsWith('vendor')).sort();

const SPACING = /(?<![\w-])(?:(?:row-|column-)?gap|(?:margin|padding)(?:-[a-z-]+)?|border(?:-[a-z]+-[a-z]+)?-radius)\s*:\s*[^;{}"'`]*|\.style\.(?:gap|margin|padding|borderRadius)\w*\s*=\s*[^;]*/g;
const raw = (decl: string) => /[1-9]\d*(\.\d+)?px|\.\d+px/.test(decl.replace(/var\([^()]*\)/g, ''));
const BUTTON = /\bel\(\s*'button'|createElement\(\s*['"]button['"]|<button\b/g;

function found() {
  const spacing: string[] = [], buttons: Record<string, number> = {};
  for (const f of sources) {
    const text = fs.readFileSync(path.join(EXT, f), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const decl of text.match(SPACING) || []) if (raw(decl)) spacing.push(f + ': ' + decl.trim());
    const made = (text.match(BUTTON) || []).length;
    if (made && f !== 'ui/kit.ts') buttons[f] = made;
  }
  return { spacing: spacing.sort(), buttons };
}
const now = found();
if (process.env.PRR_BASELINE) fs.writeFileSync(BASELINE, JSON.stringify(now, null, 1) + '\n');
const was = JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as ReturnType<typeof found>;

test('no new raw pixel gap, margin, padding or radius', () => {
  const left = [...was.spacing];
  const added = now.spacing.filter((s) => { const at = left.indexOf(s); if (at < 0) return true; left.splice(at, 1); return false; });
  assert.deepEqual(added, [], 'use var(--base-size-N, Npx) or var(--borderRadius-medium, 6px)');
  assert.deepEqual(left, [], 'fixed: take these out of vocabulary-baseline.json');
});
test('no new button built outside PRRUI.kit.button', () => {
  assert.deepEqual(now.buttons, was.buttons, 'make it with PRRUI.kit.button; lower the count in vocabulary-baseline.json when one goes');
});
