// Every relative link and picture in the README, the guides and the examples leads to a file, and every picture is used.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const LINKS = [/\]\(([^)\s]+)\)/g, /(?:src|srcset|href)="([^"]+)"/g];
const markdown = (folder: any) => fs.readdirSync(path.join(ROOT, folder), { recursive: true })
  .filter((name: any) => name.endsWith('.md')).map((name: any) => path.join(folder, name));

// Code blocks hold examples, not links of the page.
const targets = (file: any) => {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^(`{3,})[\s\S]*?^\1$/gm, '');
  return LINKS.flatMap((pattern) => Array.from(text.matchAll(pattern), (m: any) => m[1]))
    .filter((link) => !/^([a-z]+:|#)/i.test(link))
    .map((link) => path.join(path.dirname(file), link.split('#')[0]));
};

const FILES = ['README.md', ...markdown('docs'), ...markdown('examples')];
const ALL = FILES.flatMap((file) => targets(file).map((target) => ({ file, target })));

test('every relative link and picture points at a file', () => {
  assert.ok(ALL.length > 40, 'the links are found: ' + ALL.length);
  assert.deepEqual(ALL.filter((l) => !fs.existsSync(path.join(ROOT, l.target))), []);
});

test('every picture in docs/images is used', () => {
  const used = new Set(ALL.map((l) => l.target));
  const unused = fs.readdirSync(path.join(ROOT, 'docs', 'images')).filter((name: any) => !used.has(path.join('docs', 'images', name)));
  assert.deepEqual(unused, []);
});

test('the Preferences picture is the whole page, not a fixed height that cuts a card off', () => {
  const script = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../scripts/docs-pictures.ts'), 'utf8');
  assert.match(script, /'preferences', 'Preferences', 'Ready', \{ whole: true \}/);
});
