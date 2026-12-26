// lib/inbox.js against made-up answers: what counts as a list, what each refusal means, and when GitHub is asked.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FILE = path.join(__dirname, '..', '..', 'extension', 'lib', 'inbox.js');
const plain = (value: any) => JSON.parse(JSON.stringify(value));

// a fresh module with its own storage
function load(login = 'ada', agreed = true) {
  const local = { 'prr.login': login }, session = {};
  const area = (held: any) => ({ get: async (key: any) => (key in held ? { [key]: held[key] } : {}), set: async (changes: any) => { Object.assign(held, plain(changes)); }, remove: async (key: any) => { delete held[key]; } });
  const context: any = { chrome: { storage: { local: area(local), session: area(session) } }, AbortSignal };
  context.self = context;
  if (agreed !== null) context.PRR_SWITCH = { agreed: async () => agreed };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), context);
  return { inbox: context.PRR_INBOX, local, session };
}

const raw = (number: any, category: any, more?: any) => ({ number, category, title: 'Change ' + number, repoNameWithOwner: 'acme/widgets', author: { displayLogin: 'sam' }, ...more });
const listed = (results: any, error = null, totalCount = results.length) => json(200, { payload: { pullsInboxSurfaceContentRoute: { results, error, pageInfo: { totalCount } } } });
const CATEGORY = { 'review-requested': 'REVIEW_REQUESTED', 'needs-action': 'MERGE_CONFLICTS', 'ready-to-merge': 'READY_TO_MERGE' };
const json = (status: any, body: any) => ({ status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
// `answers` by filter; a filter with none answers an empty list
function github(answers: any = {}) {
  const asked: any[] = [];
  const fetcher = async (url: any, options: any) => {
    asked.push({ url, options });
    const query = new URL(url).searchParams;
    let made = answers[query.get('filter') as string];
    // a list of answers is one for each page
    if (Array.isArray(made)) made = made[Number(query.get('page') || 1) - 1] || made[made.length - 1];
    if (made === 'offline') throw new TypeError('Failed to fetch');
    return made || listed([]);
  };
  return { asked, fetcher };
}
const all = (make: any) => Object.fromEntries(Object.keys(CATEGORY).map((key) => [key, make(key)]));
const numbers = (result: any) => plain(result.sections.map((s: any) => s.rows.map((r: any) => r.pr)));

test('three requests with the sign-in and the header GitHub needs', async () => {
  const { inbox } = load();
  const gh = github();
  const result = await inbox.read({ fetcher: gh.fetcher });
  assert.deepEqual(gh.asked.map((a) => a.url), ['review-requested', 'needs-action', 'ready-to-merge'].map((f) => 'https://github.com/pulls/inbox/queries?filter=' + f + '&max_pr_age=1m'));
  assert.ok(gh.asked.every((a) => a.options.credentials === 'include' && a.options.headers.Accept === 'application/json'));
  assert.equal(result.state, 'ok');
  assert.deepEqual(numbers(result), [[], [], []]);
});

test('a row is cut down to text, and a pull request in two sections is listed once', async () => {
  const { inbox } = load();
  const gh = github({ 'review-requested': listed([raw(51, 'REVIEW_REQUESTED', { title: '<img src=x>', titleHtml: '<b>no</b>' })]),
    'needs-action': listed([raw(51, 'MERGE_CONFLICTS'), raw(39, 'OUTDATED_BRANCH', { author: { displayLogin: 'alex' } })]) });
  const result = await inbox.read({ fetcher: gh.fetcher });
  assert.deepEqual(numbers(result), [[51], [39], []]);
  assert.deepEqual(plain(result.sections[0].rows[0]), { owner: 'acme', repo: 'widgets', pr: 51, title: '<img src=x>', author: 'sam', reason: '' });
  assert.equal(result.sections[1].rows[0].reason, 'Outdated branch');
});

test('an unknown filter answers unrelated rows with no category: the section is unreadable', async () => {
  const { inbox } = load();
  const gh = github({ 'needs-action': listed([raw(1, 'MERGE_CONFLICTS'), raw(2, undefined)]) });
  const result = await inbox.read({ fetcher: gh.fetcher });
  assert.equal(result.state, 'ok');
  assert.deepEqual(plain(result.sections[1]), { key: 'needs-action', rows: [], failed: true });
});

test('a category with no words of its own is still a row', async () => {
  const { inbox } = load();
  const got = await inbox.readSection(inbox.SECTIONS[2], github({ 'ready-to-merge': listed([raw(1, 'SOMETHING_NEW')]) }).fetcher);
  assert.deepEqual(plain([got.state, got.rows[0].reason]), ['ok', '']);
  for (const category of ['STATE_2', 'some-new-state', 'toString']) {
    const odd = await inbox.readSection(inbox.SECTIONS[1], github({ 'needs-action': listed([raw(1, category)]) }).fetcher);
    assert.deepEqual(plain([odd.state, odd.rows[0].reason]), ['ok', ''], category);
  }
});

test('GitHub\'s names for a stuck pull request have words', async () => {
  const { inbox } = load();
  const names = ['MERGE_CONFLICTS', 'OUTDATED_BRANCH', 'CI_FAILING', 'CHANGES_REQUESTED'];
  const got = await inbox.readSection(inbox.SECTIONS[1], github({ 'needs-action': listed(names.map((name, i) => raw(i + 1, name))) }).fetcher);
  assert.deepEqual(plain(got.rows.map((r: any) => r.reason)), ['Merge conflicts', 'Outdated branch', 'Checks failing', 'Changes requested']);
});

const page = (from: any, count: any, total: any) => listed(Array.from({ length: count }, (_, i) => raw(from + i, 'REVIEW_REQUESTED')), null, total);
const paged = async (pages: any) => {
  const { inbox } = load();
  const gh = github({ 'review-requested': pages });
  const got = await inbox.readSection(inbox.SECTIONS[0], gh.fetcher);
  return { got, asked: gh.asked.map((a) => new URL(a.url).searchParams.get('page')) };
};

test('every page is read until GitHub\'s count is reached', async () => {
  const { got, asked } = await paged([page(1, 25, 30), page(26, 5, 30)]);
  assert.deepEqual([got.rows.length, got.short, asked], [30, false, [null, '2']]);
});

test('reading stops at a repeated page, at the cap and at a failed page, and says the list is short', async () => {
  const same = await paged([page(1, 25, 60)]);
  assert.deepEqual([same.got.rows.length, same.got.short, same.got.total, same.asked.length], [25, true, 60, 2]);
  const capped = await paged([page(1, 25, 500), page(26, 25, 500), page(51, 25, 500), page(76, 25, 500), page(101, 25, 500)]);
  assert.deepEqual([capped.got.rows.length, capped.got.short, capped.asked.length], [100, true, 4]);
  const refused = await paged([page(1, 25, 60), json(429, '')]);
  assert.deepEqual([refused.got.state, refused.got.rows.length, refused.got.short, refused.got.refused], ['ok', 25, true, true]);
});

test('a list with no count is unreadable', async () => {
  const { inbox } = load();
  const reply = json(200, { payload: { pullsInboxSurfaceContentRoute: { results: [], error: null } } });
  assert.equal((await inbox.readSection(inbox.SECTIONS[0], github({ 'review-requested': reply }).fetcher)).state, 'changed');
});

test('a row that could build a wrong link is refused', async () => {
  const { inbox } = load();
  const section = inbox.SECTIONS[0];
  for (const bad of [{ repoNameWithOwner: 'acme' }, { repoNameWithOwner: 'acme/widgets/x' }, { repoNameWithOwner: 'acme/..' }, { number: '5' }, { number: 0 }, { title: null }, { category: '' }, { category: null }]) {
    const got = await inbox.readSection(section, github({ 'review-requested': listed([raw(1, 'REVIEW_REQUESTED', bad)]) }).fetcher);
    assert.equal(got.state, 'changed', JSON.stringify(bad));
  }
});

test('each refusal has its own meaning', async () => {
  const cases = [['signed-out', json(404, { error: 'Couldn’t authenticate you' })], ['changed', json(404, { error: 'Not Found' })], ['changed', json(404, '<html>')],
    ['changed', json(200, '<html>')], ['changed', json(200, { rows: [] })], ['changed', json(200, [])], ['changed', listed([], 'timeout' as any)], ['offline', json(502, '')], ['offline', 'offline'], ['refused', json(429, '')], ['refused', json(403, '')]];
  const { inbox } = load();
  for (const [state, reply] of cases) {
    assert.equal((await inbox.readSection(inbox.SECTIONS[0], github({ 'review-requested': reply }).fetcher)).state, state);
  }
});

test('offline keeps the last list, a changed page and a sign-out do not', async () => {
  const { inbox } = load();
  await inbox.read({ fetcher: github({ 'review-requested': listed([raw(51, 'REVIEW_REQUESTED')]) }).fetcher });
  const offline = await inbox.read({ force: true, fetcher: github(all(() => 'offline')).fetcher });
  assert.equal(offline.state, 'offline');
  assert.deepEqual(numbers(offline), [[51], [], []]);
  const changed = await inbox.read({ force: true, fetcher: github(all(() => json(404, {}))).fetcher });
  assert.deepEqual([changed.state, changed.sections], ['changed', null]);
  const out = await inbox.read({ force: true, fetcher: github(all(() => json(404, { error: "Couldn't authenticate you" }))).fetcher });
  assert.deepEqual([out.state, out.sections], ['signed-out', null]);
});

test('a result is kept 2 minutes, Refresh always reads, and requests made together share one read', async () => {
  const { inbox, session }: any = load();
  const gh = github();
  await Promise.all([inbox.read({ fetcher: gh.fetcher }), inbox.read({ fetcher: gh.fetcher }), inbox.read({ force: true, fetcher: gh.fetcher })]);
  assert.equal(gh.asked.length, 3);
  await inbox.read({ fetcher: gh.fetcher });
  assert.equal(gh.asked.length, 3);
  await inbox.read({ force: true, fetcher: gh.fetcher });
  assert.equal(gh.asked.length, 6);
  session[inbox.KEY].at -= inbox.FRESH_MS + 1;
  await inbox.read({ fetcher: gh.fetcher });
  assert.equal(gh.asked.length, 9);
});

test('after a 429 it waits 10 minutes before reading by itself', async () => {
  const { inbox, session }: any = load();
  const gh = github(all(() => json(429, '')));
  await inbox.read({ fetcher: gh.fetcher });
  session[inbox.KEY].at -= inbox.FRESH_MS + 1;
  await inbox.read({ fetcher: gh.fetcher });
  assert.equal(gh.asked.length, 3);
  session[inbox.KEY].waitUntil = Date.now() - 1;
  await inbox.read({ fetcher: gh.fetcher });
  assert.equal(gh.asked.length, 6);
});

test('another account never sees the last list, even when GitHub cannot be read', async () => {
  const { inbox, local } = load();
  await inbox.read({ fetcher: github({ 'review-requested': listed([raw(51, 'REVIEW_REQUESTED')]) }).fetcher });
  local['prr.login'] = 'linus';
  const result = await inbox.read({ fetcher: github(all(() => 'offline')).fetcher });
  assert.deepEqual([result.state, result.sections], ['offline', null]);
});

test('nothing is asked of GitHub before the person agrees, or when that cannot be read', async () => {
  for (const agreed of [false, null]) {
    const { inbox, session } = load('ada', agreed as any);
    const gh = github();
    const result = await inbox.read({ force: true, fetcher: gh.fetcher });
    assert.equal(result.state, 'not-agreed');
    assert.equal(gh.asked.length, 0);
    assert.deepEqual(session, {});
  }
});
