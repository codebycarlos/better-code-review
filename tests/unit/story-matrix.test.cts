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

// A story that is renamed or removed must not leave a link or a picture's name behind.
const STORIES = path.resolve(__dirname, '..', '..', 'stories');
const kebab = (words: string) => words.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '');
const known: string[] = fs.readdirSync(STORIES).filter((f: string) => f.endsWith('.stories.ts')).flatMap((f: string) => {
  const source = fs.readFileSync(path.join(STORIES, f), 'utf8'), title = /title: '([^']+)'/.exec(source)![1]!;
  return [...source.matchAll(/^export const (\w+)/gm)].map((m) => kebab(title) + '--' + kebab(m[1]!));
});
test('every story named in To approve and in the docs pictures exists', () => {
  const approve = [...fs.readFileSync(path.join(STORIES, 'to-approve.stories.ts'), 'utf8').matchAll(/^ {2}\["([^"]+)"/gm)].map((m) => m[1]!);
  const pictures = [...fs.readFileSync(path.resolve(STORIES, '..', 'scripts', 'docs-pictures.ts'), 'utf8').matchAll(/^ {2}\['[^']+', '([^']+)', '(\w+)'/gm)].map((m) => kebab(m[1]!) + '--' + kebab(m[2]!));
  assert.ok(approve.length > 10 && pictures.length > 10);
  assert.deepEqual([...approve, ...pictures].filter((id) => !known.includes(id)), []);
});
