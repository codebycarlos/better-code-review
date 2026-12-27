// The states a comment has to be looked at in. A state with no story fails here; layout-walk.spec.ts then measures each one.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const text = fs.readFileSync(path.resolve(__dirname, '..', '..', 'stories', 'comments.stories.ts'), 'utf8');
const MATRIX: Record<string, string[]> = {
  'someone else’s comment': ['OthersComment', 'OthersCommentWithReply', 'OthersCommentWithReplyAndResolve'],
  'your own comment in a thread': ['ThreadWithResolveConversation', 'ThreadWithoutResolveConversation', 'YourPostedComment'],
  pending: ['YourPendingAiComment', 'YourPendingCommentInAThread'],
  resolved: ['OthersCommentResolved', 'ResolvedThread'],
  narrow: ['OthersCommentNarrow', 'ThreadNarrow'],
  dark: ['OthersCommentDark', 'ThreadDark']
};

for (const [state, names] of Object.entries(MATRIX)) {
  test('there is a story for ' + state, () => {
    assert.deepEqual(names.filter((name) => !new RegExp('^export const ' + name + ' =', 'm').test(text)), []);
  });
}
test('the narrow and dark stories say so', () => {
  for (const name of MATRIX.narrow!) assert.match(text, new RegExp('const ' + name + ' = \\{ \\.\\.\\.narrow,'));
  for (const name of MATRIX.dark!) assert.match(text, new RegExp('const ' + name + " = \\{ globals: \\{ theme: 'dark' \\}"));
});
