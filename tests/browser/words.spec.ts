// The words on screen are "AI review", "convention", "address" and "Final check". Never Claude, rule, fix or verifier.
// Reads string literals and HTML text from the source. Needs no browser.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const BANNED = /\b(claude|rules?|verifiers?|fix(es|ed)?)\b/i;
// the allowed places: setup help that names Claude Code, model names, the line in Preferences saying what conventions are, and CSS
const ALLOWED = /Claude (Code|Opus|Sonnet|Haiku|Fable)|position: fixed|team’s written rules for code/g;
// files a later release deletes
const GOING = ['ui/bar.js', 'ui/addressed.js', 'content/bar.js', 'content/addressed.js', 'content/anchors/bar.js'];

function walk(dir: any) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry: any) => {
    if (/^(node_modules|__pycache__|icons|vendor)$/.test(entry.name)) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

// comments are matched first, which keeps a quote inside one from starting a string
const JS = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|\/(?![*/\s])(?:\\.|\[(?:\\.|[^\]\n])*\]|[^/\\\n])+\/[dgimsuy]*(?=\s*[.,;:)\]}])|'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g;
const PY = /#[^\n]*|"""[\s\S]*?"""|'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"/g;
const strings = (text: string, pattern: any) => Array.from(text.matchAll(pattern), (m) => (m as any)[1] ?? (m as any)[2] ?? (m as any)[3]).filter((s) => s !== undefined);
// a lower-case key, a selector, a path or the source of a pattern is code, not words
const isCode = (s: any) => /^(\\\\b|\^?\(\?:)/.test(s) || /^[a-z0-9_.\-:/]*$/.test(s) || /^[.#[]/.test(s);

// the prompts sent to the AI are not on screen; the Copy prompt texts above them are pasted and read, so they stay checked
const AI_PROMPTS = /\/\/ ---- sent to the AI[\s\S]*?\/\/ ---- checking and filling|\/\/ Improve and Ask AI\.[\s\S]*/g;

function shown(file: any) {
  let text = fs.readFileSync(file, 'utf8');
  if (file.endsWith(path.join('lib', 'prompts.js'))) text = text.replace(AI_PROMPTS, '');
  if (file.endsWith('.js')) return strings(text, JS).filter((s) => !isCode(s));
  if (file.endsWith('.py')) return strings(text, PY).filter((s) => !isCode(s));
  const body = text.replace(/<!--[\s\S]*?-->|<(script|style|code)\b[\s\S]*?<\/\1>/g, ' ');
  const attributes = Array.from(body.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]*)"/g), (m) => (m as any)[1]);
  return attributes.concat(body.split(/<[^>]*>/).map((s: any) => s.trim()).filter(Boolean));
}

const banned = (s: any) => BANNED.test(s.replace(ALLOWED, ''));

test('no banned word is on screen', () => {
  const extension = path.join(ROOT, 'extension');
  const files = walk(extension).concat(walk(path.join(ROOT, 'helper')))
    .filter((f: any) => /\.(js|py|html)$/.test(f) && !GOING.includes(path.relative(extension, f)));
  const found = files.flatMap((f: any) => shown(f).filter(banned).map((s) => path.relative(ROOT, f) + ': ' + s.slice(0, 120)));
  assert.deepEqual(found, []);
});

test('the check catches a banned word, and allows Claude Code', () => {
  for (const s of ['Ask Claude', 'Team rule', 'Fix this', 'the verifier']) assert.equal(banned(s), true, s);
  for (const s of ['Install Claude Code', 'AI review', 'prefix', 'Final check']) assert.equal(banned(s), false, s);
});
