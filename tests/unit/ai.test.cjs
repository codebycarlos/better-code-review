// Improve and Ask AI: the prompts, the checks on the answers, and the job client.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = { crypto: require('node:crypto').webcrypto };
page.self = page;
vm.createContext(page);
for (const name of ['ai-answers.js', 'prompts.js', 'ai-client.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', name), 'utf8'), page);
const { PRR_ANSWERS: A, PRR_PROMPTS: P, PRR_AI: AI } = page;
const plain = (value) => JSON.parse(JSON.stringify(value));

const MARK = '<!-- pr-review:1 review=r finding=f -->';
const BODY = 'Nitpick\n\nRename `getTotal` here, @sam-k.\n\n' + MARK;
const say = (comment) => JSON.stringify({ comment });

test('prompts keep data inside a random tag and never send the mark', () => {
  const one = P.improve({ body: BODY, instruction: 'shorter', sounds_like: 'calm' });
  const key = one.match(/<(data-[0-9a-f]{16})-comment>/)[1];
  assert.ok(!one.includes('pr-review'));
  assert.ok(one.includes('<' + key + '-style>\ncalm'));
  assert.notEqual(P.improve({ body: BODY }).match(/data-[0-9a-f]{16}/)[0], key);
  const two = P.ask({ question: 'Right?', path: 'a.ts', line: 3, body: BODY, diff_hunk: '@@' });
  assert.ok(two.includes('a.ts:3') && two.includes('-diff>') && !two.includes('pr-review'));
  assert.ok(!/claude/i.test(one + two));
});

test('a good improvement gets the mark back', () => {
  const got = A.improve(say('Nitpick\n\nPlease rename `getTotal`, @sam-k.'), BODY);
  assert.equal(got.ok, true);
  assert.ok(got.comment.endsWith(MARK));
});

test('a bad improvement gives a reason and no text', () => {
  const good = 'Nitpick\n\nRename `getTotal`.';
  for (const raw of ['nope', say(''), say(good.replace('`getTotal`', 'getTotal')), say('Rename `getTotal`.'), say(good + ' See https://github.com/x'),
    say(good + ' [here](x)'), say(good + ' @alex'), say(good + 'x'.repeat(2000)), say(good + ' <!-- x -->')]) {
    const got = A.improve(raw, BODY);
    assert.equal(got.ok, false, raw);
    assert.deepEqual(Object.keys(got), ['ok', 'reason']);
  }
});

test('an answer may point only at supplied lines', () => {
  const supplied = [{ path: 'src/a.ts', from: 10, to: 20 }];
  const run = (answer) => A.ask(JSON.stringify({ answer }), supplied);
  assert.deepEqual(plain(run('Yes. `src/a.ts:12-14` at 10:30.').links), [{ text: 'src/a.ts:12-14', path: 'src/a.ts', line: 12, end: 14 }]);
  assert.equal(run('See a.ts:10').ok, true);
  for (const bad of ['src/a.ts:21', 'src/b.ts:12', 'src/a.ts:15-30', 'see https://github.com', '[x](y)']) assert.equal(run(bad).ok, false, bad);
});

test('the client asks once a second until the job ends', async () => {
  const replies = [{ ok: true, job_state: 'waiting' }, { ok: false }, { ok: true, job_state: 'done', answer: 'a' }];
  const pauses = [];
  const client = AI.client(async () => replies.shift(), async (ms) => pauses.push(ms));
  assert.equal((await client.wait('j')).answer, 'a');
  assert.deepEqual(pauses, [1000, 1000]);
});

test('the worker builds the prompt from what the page sent', () => {
  const fields = AI.request({ kind: 'ask', comment: 'C_1', question: 'Why?', head: 'a'.repeat(40), path: 'a.ts', line: 2, prompt: 'from the page' }, '');
  assert.ok(fields.prompt.includes('The question: Why?'));
  assert.equal(fields.code.line, 2);
  assert.throws(() => AI.request({ kind: 'other' }));
});
