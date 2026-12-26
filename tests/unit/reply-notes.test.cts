// What you type in a draft reply, and the code it is about, reach the AI's prompt.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page: any = { crypto: require('node:crypto').webcrypto, Uint8Array };
page.self = page;
for (const name of ['prompts', 'answer-json', 'ai-answers', 'reply-answers', 'ai-client']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', name + '.js'), 'utf8'), page);
}
const facts = (more?: any) => Object.assign({ id: 1, path: 'src/a.ts', line: 12, thread: [{ author: 'sam-k', body: 'Can this be null?' }], code: '12 return price;', commits: [] }, more);
const prompt = (input: any) => page.PRR_AI.request(Object.assign({ comment: 'N', owner: 'acme', repo: 'widgets', pr: 7 }, input), '').prompt;

test('the reply prompt holds your notes', () => {
  assert.match(prompt({ kind: 'reply', facts: facts({ notes: 'the caller checks it' }) }), /-notes>\nthe caller checks it\n/);
  assert.doesNotMatch(prompt({ kind: 'reply', facts: facts() }), /notes block/);
});

test('Improve on a reply is given the thread and the code', () => {
  const text = prompt({ kind: 'improve', body: 'no', facts: facts() });
  assert.match(text, /Can this be null\?/);
  assert.match(text, /12 return price;/);
});

test('a claim that comes from your notes is not thrown away', () => {
  const answer = JSON.stringify({ view: 'agrees', state: 'answered', reply: "I'll fix it in a follow-up.", proof: [], note: '' });
  assert.strictEqual(page.PRR_REPLIES.reply(answer, facts()).reply, '');
  const kept = page.PRR_REPLIES.reply(answer, facts({ notes: 'will fix in a follow-up' }));
  assert.strictEqual(kept.reply, "I'll fix it in a follow-up.");
  assert.ok(kept.why);
});
