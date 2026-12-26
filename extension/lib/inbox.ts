// The side panel's Inbox: everything that reads GitHub's own inbox is in this file. The service worker loads it to read and
// keep the list; the panel loads it for the section names.
//
// GitHub does not document the address. It is the one its own page at github.com/pulls/inbox reads, so it can change without
// notice. Anything that does not look as expected is reported as unreadable, never shown as an empty or a part list.
interface PrrInboxSection { key: string; name: string; reasons: Record<string, string> }
interface PrrInboxRow { owner: string; repo: string; pr: number; title: string; author: string; reason: string }
interface PrrInboxPage { state: string; rows?: PrrInboxRow[]; total?: number; short?: boolean; refused?: boolean }
interface PrrInboxList { key: string; rows: PrrInboxRow[]; total?: number; failed?: boolean }
interface PrrInboxResult { state: string; sections: PrrInboxList[] | null; login: string; at: number; listAt?: number; waitUntil: number }
interface PrrInboxResponse { status: number; text(): Promise<string> }
type PrrInboxFetcher = (url: string, options: RequestInit) => Promise<PrrInboxResponse>;
declare var PRR_INBOX: {
  KEY: string; LOGIN: string; FRESH_MS: number; WAIT_MS: number; PAGE: string;
  SECTIONS: PrrInboxSection[];
  address(filter: string, page?: number): string;
  keyOf(row: { owner: string; repo: string; pr: number | string }): string;
  readSection(section: PrrInboxSection, fetcher: PrrInboxFetcher): Promise<PrrInboxPage>;
  combine(answers: PrrInboxPage[], last?: PrrInboxResult | null): { state: string; sections: PrrInboxList[] | null };
  read(options?: { force?: boolean; fetcher?: PrrInboxFetcher }): Promise<PrrInboxResult>;
  held(login: string): Promise<PrrInboxResult | null>;
  loginNow(): Promise<string>;
  forget(): Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  const KEY = 'prr.inbox';
  const LOGIN = 'prr.login';
  const FRESH_MS = 120000;
  const WAIT_MS = 600000;      // after GitHub says no with 403 or 429
  const TIMEOUT_MS = 15000;
  const PAGE = 'https://github.com/pulls/inbox';
  const MAX_PAGES = 4;         // the most requests for one section
  const MAX_ROWS = 100;        // and the most rows kept from them
  const address = (filter: string, page = 1) => PAGE + '/queries?filter=' + filter + '&max_pr_age=1m' + (page > 1 ? '&page=' + page : '');

  // `reasons` holds the words the panel shows for a row's category, as GitHub's page labels it. An unknown filter answers with
  // unrelated pull requests that have no category, so a row without one drops its whole section. A category with no words
  // here, including one GitHub adds later, shows none.
  // The names are the ones in the scripts github.com/pulls/inbox loads (github.githubassets.com, read December 2026).
  const SECTIONS: PrrInboxSection[] = [
    { key: 'review-requested', name: 'Needs your review', reasons: {} },
    { key: 'needs-action', name: 'Needs action', reasons: { MERGE_CONFLICTS: 'Merge conflicts', OUTDATED_BRANCH: 'Outdated branch',
      CI_FAILING: 'Checks failing', CHANGES_REQUESTED: 'Changes requested' } },
    { key: 'ready-to-merge', name: 'Ready to merge', reasons: {} }
  ];
  const OWNER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
  const REPO = /^(?!\.\.?$)[A-Za-z0-9_.-]{1,100}$/;
  const keyOf = (row: { owner: string; repo: string; pr: number | string }) => (row.owner + '/' + row.repo + '#' + row.pr).toLowerCase();

  // The rows and how many GitHub counts in all, or null
  function listIn(body: any) {
    const route = body && body.payload && body.payload.pullsInboxSurfaceContentRoute;
    const total = route && route.pageInfo && route.pageInfo.totalCount;
    return route && !route.error && Array.isArray(route.results) && Number.isInteger(total) && total >= 0 ? { results: route.results as any[], total } as { results: any[]; total: number } : null;
  }

  // One row checked and cut down to what the panel draws, or null. `titleHtml` is never read.
  function rowOf(raw: any, section: PrrInboxSection): PrrInboxRow | null {
    if (!raw || typeof raw !== 'object' || typeof raw.category !== 'string' || !raw.category) return null;
    const [owner, repo, more] = String(raw.repoNameWithOwner).split('/');
    if (more !== undefined || !OWNER.test(owner) || !REPO.test(repo || '')) return null;
    if (!Number.isInteger(raw.number) || raw.number < 1 || raw.number > 999999999 || typeof raw.title !== 'string') return null;
    const author = raw.author && raw.author.displayLogin;
    return { owner, repo, pr: raw.number, title: raw.title.slice(0, 300), author: typeof author === 'string' ? author.slice(0, 60) : '', reason: Object.prototype.hasOwnProperty.call(section.reasons, raw.category) ? section.reasons[raw.category] : '' };
  }

  // One page: {state: 'ok', rows, total} or {state: 'signed-out' | 'refused' | 'offline' | 'changed'}
  async function readPage(section: PrrInboxSection, page: number, fetcher: PrrInboxFetcher): Promise<PrrInboxPage> {
    let reply: PrrInboxResponse, text: string;
    try {
      reply = await fetcher(address(section.key, page), { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      text = await reply.text();
    } catch (e) { return { state: 'offline' }; }
    if (reply.status === 403 || reply.status === 429) return { state: 'refused' };
    if (reply.status >= 500) return { state: 'offline' };
    let body = null;
    try { body = JSON.parse(text); } catch (e) { /* not JSON */ }
    // only this error means signed out: any other 404 means the address moved
    if (reply.status === 404 && body && /Couldn.t authenticate you/.test(String(body.error))) return { state: 'signed-out' };
    const list = reply.status === 200 ? listIn(body) : null;
    const rows = list && list.results.map((one) => rowOf(one, section));
    return rows && rows.every(Boolean) ? { state: 'ok', rows, total: list!.total } as PrrInboxPage : { state: 'changed' };
  }

  // Every page, up to the caps: the first page's state, or {state: 'ok', rows, short, total, refused}. `short` says GitHub
  // counts more than were read: a cap, a later page that failed, or one that added nothing. GitHub's own page never asks
  // for a second page, so whether `page` is honoured is unknown.
  async function readSection(section: PrrInboxSection, fetcher: PrrInboxFetcher): Promise<PrrInboxPage> {
    const first = await readPage(section, 1, fetcher);
    if (first.state !== 'ok') return first;
    const found = new Map<string, PrrInboxRow>();
    let next: PrrInboxPage = first, total = first.total!;
    for (let page = 1; next.state === 'ok'; next = await readPage(section, ++page, fetcher)) {
      const before = found.size;
      next.rows!.forEach((row) => found.set(keyOf(row), row));
      total = next.total!;
      if (found.size === before || found.size >= total || found.size >= MAX_ROWS || page >= MAX_PAGES) break;
    }
    const rows = [...found.values()].slice(0, MAX_ROWS);
    return { state: 'ok', rows, total, short: rows.length < total, refused: next.state === 'refused' };
  }

  // A pull request is listed once, in the first section that has it
  function once(sections: PrrInboxList[]) {
    const seen = new Set();
    return sections.map((s) => Object.assign({}, s, { rows: s.rows.filter((row) => !seen.has(keyOf(row)) && !!seen.add(keyOf(row))) }));
  }

  // The three answers as one: state 'ok' (a section may be `failed`), 'signed-out', 'offline' or 'changed'.
  // When nothing could be read, the last list stays.
  function combine(answers: PrrInboxPage[], last?: PrrInboxResult | null): { state: string; sections: PrrInboxList[] | null } {
    const sections = (rows: (i: number) => Omit<PrrInboxList, 'key'>) => once(SECTIONS.map((s, i) => Object.assign({ key: s.key }, rows(i))));
    if (answers.some((a) => a.state === 'signed-out')) return { state: 'signed-out', sections: null };
    if (answers.some((a) => a.state === 'ok')) {
      return { state: 'ok', sections: sections((i) => (answers[i].state === 'ok' ? Object.assign({ rows: answers[i].rows! }, answers[i].short && { total: answers[i].total }) : { rows: [], failed: true })) };
    }
    const state = answers.some((a) => a.state === 'changed') ? 'changed' : 'offline';
    return { state, sections: state === 'offline' && last ? last.sections : null };
  }

  let reading: { login: string; done?: Promise<PrrInboxResult> } | null = null;

  const loginNow = async () => String((await chrome.storage.local.get(LOGIN))[LOGIN] || '');
  // The saved result, unless it was read while another GitHub account was in use
  async function held(login: string): Promise<PrrInboxResult | null> {
    const saved = (await chrome.storage.session.get(KEY))[KEY] as PrrInboxResult | undefined;
    return saved && saved.login === login ? saved : null;
  }

  async function fetchAll(fetcher: PrrInboxFetcher, login: string, last: PrrInboxResult | null): Promise<PrrInboxResult> {
    const answers = await Promise.all(SECTIONS.map((s) => readSection(s, fetcher)));
    const now = Date.now();
    const combined = combine(answers, last);
    // when the list shown was read: an earlier time when the last one is kept
    const listAt = combined.state === 'offline' && last ? last.listAt || last.at : now;
    const result = Object.assign(combined, { login, at: now, listAt, waitUntil: answers.some((a) => a.state === 'refused' || a.refused) ? now + WAIT_MS : 0 });
    // the account changed while GitHub was answering: this list is the other account's
    if (await loginNow() === login) await chrome.storage.session.set({ [KEY]: result });
    return result;
  }

  // The result for the panel. `force` is the Refresh button: it reads whatever the age. Requests made together share one read.
  async function read({ force = false, fetcher = (url: string, options: RequestInit) => fetch(url, options) }: { force?: boolean; fetcher?: PrrInboxFetcher } = {}): Promise<PrrInboxResult> {
    // nothing is asked of GitHub until the person agrees; without the switch to ask, the answer is no
    if (!(root.PRR_SWITCH && await root.PRR_SWITCH.agreed())) return { state: 'not-agreed', sections: null, login: '', at: Date.now(), waitUntil: 0 };
    const login = await loginNow();
    const last = await held(login);
    // a failed read is not reused, so signing in or getting back online shows at once; a wait GitHub asked for still holds
    const good = !!last && last.state === 'ok' && !last.sections!.some((s) => s.failed);
    if (!force && last && ((good && Date.now() - last.at < FRESH_MS) || Date.now() < last.waitUntil)) return last;
    if (!reading || reading.login !== login) {
      const mine: { login: string; done?: Promise<PrrInboxResult> } = { login };
      mine.done = fetchAll(fetcher, login, last).finally(() => { if (reading === mine) reading = null; });
      reading = mine;
    }
    return reading.done!;
  }

  const forget = () => chrome.storage.session.remove(KEY);

  root.PRR_INBOX = { KEY, LOGIN, FRESH_MS, WAIT_MS, PAGE, SECTIONS, address, keyOf, readSection, combine, read, held, loginNow, forget };
})(self);
