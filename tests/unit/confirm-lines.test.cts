'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
(globalThis as any).self = globalThis;
require(path.join(__dirname, '..', '..', 'extension', 'ui', 'reviewer-state.js'));

test('reviewing new commits says so before it starts', () => {
  const lines = globalThis.PRRUI.reviewerState.confirmLines({}, { since: true });
  assert.ok(lines.includes('It reviews only the commits since the last review.'));
});
