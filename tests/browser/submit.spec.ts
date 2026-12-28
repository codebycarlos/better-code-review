// GitHub's Submit review dialog: the extension only reads it. Nothing it does there may submit or press anything.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./actions-support.ts');

test('submit.js is written with textContent and never presses GitHub\'s own button', () => {
  const code = fs.readFileSync(path.join(S.EXT, 'content', 'submit.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function/.test(code));
  assert.ok(!/real-submit|\.submit\(|requestSubmit/.test(code));
  assert.ok(!/review-button|submit-review-button.*click\(/.test(code));
  // it holds no call that clicks, checks or sends a pointer event to anything
  assert.ok(!/\.click\(|\.checked\s*=|\.check\(|MouseEvent|PointerEvent/.test(code));
});
