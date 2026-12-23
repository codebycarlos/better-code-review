// Every modal is extension/ui/confirm.js, on the browser's native <dialog>. No other file may make its own, and no file may use
// window.alert, confirm or prompt. A selector such as [role="dialog"], which finds GitHub's dialog, is not making one.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', 'extension');
const OWN = path.join('ui', 'confirm.js');
const MAKES = /aria-modal|(?<!\[)\brole=["']dialog|setAttribute\(\s*["']role["']\s*,\s*["']dialog|\brole:\s*["']dialog|createElement\(\s*["']dialog|\bshowModal\(/;
const BOXES = /(?<![\w.])(window\.)?(alert|confirm|prompt)\(/;

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== 'node_modules').flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(js|html)$/.test(e.name) ? [path.join(dir, e.name)] : []));
const code = (file) => fs.readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '');
const named = (pattern) => files(ROOT).map((f) => path.relative(ROOT, f)).filter((f) => f !== OWN && pattern.test(code(path.join(ROOT, f))));

test('only ui/confirm.js makes a modal', () => assert.deepStrictEqual(named(MAKES), []));
test('nothing uses the browser\'s own alert, confirm or prompt', () => assert.deepStrictEqual(named(BOXES), []));
