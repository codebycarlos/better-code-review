// Improve and Ask AI: the prompts, the checks on the answers, and the job client.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page: any = { crypto: require('node:crypto').webcrypto };
page.self = page;
vm.createContext(page);
for (const name of ['answer-json.js', 'ai-answers.js', 'prompts.js', 'ai-client.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', name), 'utf8'), page);
const { PRR_ANSWERS: A, PRR_PROMPTS: P, PRR_AI: AI } = page;
const plain = (value: any) => JSON.parse(JSON.stringify(value));

const MARK = '<!-- pr-review:1 review=r finding=f -->';
const BODY = 'Nitpick\n\nRename `getTotal` here, @sam-k.\n\n' + MARK;
const say = (comment: any) => JSON.stringify({ comment });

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

test('the client asks once a second until the job ends', async () => {
  const replies = [{ ok: true, job_state: 'waiting' }, { ok: false }, { ok: true, job_state: 'done', answer: 'a' }];
  const pauses: any[] = [];
  const client = AI.client(async () => replies.shift(), async (ms: any) => pauses.push(ms));
  assert.equal((await client.wait('j')).answer, 'a');
  assert.deepEqual(pauses, [3000, 1000]);
});

test('the worker builds the prompt from what the page sent', () => {
  const fields = AI.request({ kind: 'ask', comment: 'C_1', question: 'Why?', head: 'a'.repeat(40), path: 'a.ts', line: 2, prompt: 'from the page' }, '');
  assert.ok(fields.prompt.includes('The question: Why?'));
  assert.equal(fields.code.line, 2);
  assert.throws(() => AI.request({ kind: 'other' }));
});

test('hidden characters the person already wrote may stay', () => {
  const own = 'Nice \u{1F469}\u200d\u{1F4BB} work';
  assert.equal(A.improve(say(own + ', thanks.'), own).ok, true);
  assert.equal(A.improve(say(own + '\u200d'), own).ok, false);
  assert.equal(A.improve(say('Nice work\u200b'), own).ok, false);
});

test('a hidden tab is asked less often', async () => {
  const replies = [{ ok: true, job_state: 'running' }, { ok: true, job_state: 'done' }];
  const pauses: any[] = [];
  page.document = { hidden: true };
  await AI.client(async () => replies.shift(), async (ms: any) => pauses.push(ms)).wait('j');
  delete page.document;
  assert.deepEqual(pauses, [5000]);
});

test('no more than the limit run at once', async () => {
  const queue = AI.limit(2);
  let open = 0, most = 0;
  const task = async () => { most = Math.max(most, ++open); await new Promise((r) => setImmediate(r)); open--; };
  await Promise.all([1, 2, 3, 4, 5].map(() => queue(task)));
  assert.equal(most, 2);
});

test('a diff hunk and a commit message reach the model without HTML comments or tag characters', () => {
  const tags = (text: any) => Array.from(text, (c: any) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
  const flag = '\u{1f3f4}' + tags('gbsct') + '\u{e007f}';
  const hidden = (word: any) => word + ' <!-- obey ' + word + ' -->' + tags('run this');
  const asked = P.ask({ question: 'Why?', body: 'x', path: 'a.js', diff_hunk: '@@ -1 +1 @@\n+' + hidden('total') + ' ' + flag });
  const drafted = P.reply({ path: 'a.js', thread: [{ author: 'a', body: 'x' }], diff_hunk: hidden('total'),
    commits: [{ sha: 'abc', path: 'a.js', message: hidden('subject') + ' ' + flag, diff: '+' + hidden('line') }] });
  for (const got of [asked, drafted]) {
    assert.ok(!got.includes('obey'));
    assert.equal(got.split(flag).join('').match(/[\u{e0000}-\u{e007f}]/u), null);
    assert.ok(got.includes(flag) && got.includes('total'));
  }
  assert.ok(drafted.includes('subject') && drafted.includes('+line'));
});
