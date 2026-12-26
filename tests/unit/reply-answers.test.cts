const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page: any = { crypto: require('node:crypto').webcrypto };
page.self = page;
vm.createContext(page);
for (const name of ['answer-json.js', 'ai-answers.js', 'prompts.js', 'reply-answers.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', name), 'utf8'), page);
const { PRR_PROMPTS: P, PRR_REPLIES: R } = page;

const SHA = '4a00f6d' + 'b'.repeat(33);
const OTHER = 'c1' + 'd'.repeat(38);
const facts = {
  id: 10, path: 'src/a.ts', line: 11, start_line: 11, made_at: 'a1'.repeat(20), file_comment: false,
  thread: [{ author: 'bo', body: 'Why ten? <!-- pr-review:1 review=r finding=f -->' }],
  code: '11| const n = 10;',
  commits: [
    { sha: SHA, path: 'src/a.ts', start: 11, end: 12, touches: 'line', merge: false, message: 'use ten', diff: '@@ -10 +11 @@\n-const n = 1;\n+const n = 10;' },
    { sha: OTHER, path: 'src/a.ts', start: 0, end: 0, touches: 'file', merge: false, message: 'other', diff: '' }
  ]
};
const answer = (more?: any) => JSON.stringify(Object.assign({ view: 'agrees', state: 'changed', reply: 'Ten matches the limit.', proof: [{ sha: SHA, path: 'src/a.ts', start: 11, end: 11 }], note: '' }, more));
const read = (more?: any) => R.reply(answer(more), facts, { repo: 'acme/widgets' });

test('code writes the sentence, only from a commit that changes the line', () => {
  const good = read();
  assert.equal(good.reply, 'It was addressed in 4a00f6d. Ten matches the limit.');
  assert.equal(good.proof[0].url, 'https://github.com/acme/widgets/blob/' + SHA + '/src/a.ts#L11-L12');
  for (const proof of [[], [{ sha: OTHER, path: 'src/a.ts' }], [{ sha: 'e'.repeat(40), path: 'src/a.ts' }], [{ sha: SHA, path: 'b.ts' }]]) {
    const bad = read({ proof });
    assert.equal(bad.reply, '');
    assert.equal(bad.proof.length, 0);
    assert.ok(bad.why);
  }
});

test('a claim with no proof, a new mention, a new link or an unknown commit empties the box', () => {
  const plain = { state: 'answered', proof: [] };
  assert.equal(read(Object.assign({ reply: 'Ten is the limit of the service.' }, plain)).reply, 'Ten is the limit of the service.');
  for (const reply of ['Fixed, thanks.', 'Addressed in 9f9f9f9.', "I'll change it.", 'I changed this.', 'We have renamed it.', 'Ask @cy about it.', 'See https://example.com/x', 'Look at 9f9f9f9a.']) {
    assert.equal(read(Object.assign({ reply }, plain)).reply, '', reply);
  }
  assert.equal(read({ state: 'needs_you', proof: [], reply: '', note: 'Say why you chose ten.' }).why, 'Say why you chose ten.');
  assert.equal(R.reply('no', facts).ok, false);
});

test('a missing id fails alone', () => {
  const got = R.replies(JSON.stringify({ replies: { 10: JSON.parse(answer()) } }), { 10: facts, 12: facts }, { repo: 'acme/widgets' });
  assert.equal(got.replies['10'].ok, true);
  assert.equal(got.replies['12'].ok, false);
});

test('addressed needs a quote of changed lines', () => {
  const ask = (more?: any) => R.addressed(JSON.stringify(Object.assign({ answer: 'addressed', why: 'It is ten now.', quote: '+const n = 10;' }, more)), facts, { head: SHA });
  assert.deepEqual([ask().answer, ask().sha], ['addressed', SHA]);
  for (const quote of ['', 'const n = 99;', '11| const n = 10;']) assert.equal(ask({ quote }).answer, 'unsure', quote);
  assert.equal(ask({ answer: 'partly', quote: '' }).answer, 'unsure');
  assert.equal(ask({ answer: 'not_addressed', quote: '' }).answer, 'not_addressed');
});

test('prompts keep GitHub text in a random tag, list every id and fit the helper', () => {
  const one = P.reply(facts, { sounds_like: 'calm' });
  const key = one.match(/<(data-[0-9a-f]{16})-thread>/)[1];
  assert.ok(one.includes('<' + key + '-style>\ncalm') && one.includes(SHA) && !one.includes('pr-review'));
  const long = 'x'.repeat(60000);
  const big = (id: any) => Object.assign({}, facts, { id, thread: [{ author: 'bo', body: long }], code: long, commits: Array(30).fill(Object.assign({}, facts.commits[0], { diff: long })) });
  const ten = P.replies([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(big), { sounds_like: long });
  assert.ok(ten.length < 60000, String(ten.length));
  assert.ok(ten.includes('required: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10.'));
  assert.ok(P.reply(big(1), { sounds_like: long }).length < 60000);
  assert.ok(P.addressed(big(1)).length < 60000);
  assert.throws(() => P.replies(Array(11).fill(facts)));
  assert.deepEqual(Array.from(P.repliesSchema([10, 12]).properties.replies.required), ['10', '12']);
  assert.ok(P.addressed(facts).startsWith('Say whether the change since a1a1a1a does what this comment asks.'));
  assert.ok(!/claude/i.test(one + ten + P.addressed(facts)));
});

test('words that only sound like a change keep the draft, with a note', () => {
  for (const reply of ['This is addressed now.', 'The name is already handled by the caller.', 'The limit was changed in the service last year.']) {
    const got = read({ state: 'answered', proof: [], reply });
    assert.equal(got.reply, reply);
    assert.equal(got.why, 'Check this: no commit changes this line.');
  }
});
