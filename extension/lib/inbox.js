// The side panel's Inbox: everything that reads GitHub's own inbox is in this file. The service worker loads it to read and
// keep the list; the panel loads it for the section names.
//
// GitHub does not document the address. It is the one its own page at github.com/pulls/inbox reads, so it can change without
// notice. Anything that does not look as expected is reported as unreadable, never shown as an empty or a part list.
(function (root) {
  'use strict';
  const KEY = 'prr.inbox';
  const LOGIN = 'prr.login';
  const FRESH_MS = 120000;
  const WAIT_MS = 600000;      // after GitHub says no with 403 or 429
  const TIMEOUT_MS = 15000;
  const PAGE = 'https://github.com/pulls/inbox';
  const address = (filter) => PAGE + '/queries?filter=' + filter + '&max_pr_age=1m';

  // `reasons` holds the categories a row of the section may carry, with the words the panel shows. An unknown filter answers
  // with unrelated pull requests, so a row without one of these drops its whole section.
  // Seen on GitHub: MERGE_CONFLICTS and OUTDATED_BRANCH. The other names are guesses until a signed-in reading shows them.
  const SECTIONS = [
    { key: 'review-requested', name: 'Needs your review', reasons: { REVIEW_REQUESTED: '' } },
    { key: 'needs-action', name: 'Needs action', reasons: { MERGE_CONFLICTS: 'Merge conflicts', OUTDATED_BRANCH: 'Branch is out of date',
      FAILING_CHECKS: 'Checks are failing', CHANGES_REQUESTED: 'Changes requested' } },
    { key: 'ready-to-merge', name: 'Ready to merge', reasons: { READY_TO_MERGE: '' } }
  ];

  const OWNER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
  const REPO = /^(?!\.\.?$)[A-Za-z0-9_.-]{1,100}$/;
  const keyOf = (row) => (row.owner + '/' + row.repo + '#' + row.pr).toLowerCase();

  // The list of rows, wherever the answer keeps it, or null
  function rowsIn(body) {
    if (Array.isArray(body)) return body;
    for (const holder of [body, body && body.payload]) {
      for (const name of ['pullRequests', 'results', 'items']) {
        if (holder && Array.isArray(holder[name])) return holder[name];
      }
    }
    return null;
  }

  // One row checked and cut down to what the panel draws, or null. `titleHtml` is never read.
  function rowOf(raw, section) {
    if (!raw || typeof raw !== 'object' || !Object.prototype.hasOwnProperty.call(section.reasons, raw.category)) return null;
    const [owner, repo, more] = String(raw.repoNameWithOwner).split('/');
    if (more !== undefined || !OWNER.test(owner) || !REPO.test(repo || '')) return null;
    if (!Number.isInteger(raw.number) || raw.number < 1 || raw.number > 999999999 || typeof raw.title !== 'string') return null;
    const author = raw.author && typeof raw.author === 'object' ? raw.author.login : raw.author;
    return { owner, repo, pr: raw.number, title: raw.title.slice(0, 300), author: typeof author === 'string' ? author.slice(0, 60) : '', reason: section.reasons[raw.category] };
  }

  // {state: 'ok', rows} or {state: 'signed-out' | 'refused' | 'offline' | 'changed'}
  async function readSection(section, fetcher) {
    let reply, text;
    try {
      reply = await fetcher(address(section.key), { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      text = await reply.text();
    } catch (e) { return { state: 'offline' }; }
    if (reply.status === 403 || reply.status === 429) return { state: 'refused' };
    if (reply.status >= 500) return { state: 'offline' };
    let body = null;
    try { body = JSON.parse(text); } catch (e) { /* not JSON */ }
    // only this error means signed out: any other 404 means the address moved
    if (reply.status === 404 && body && /Couldn.t authenticate you/.test(String(body.error))) return { state: 'signed-out' };
    const raw = reply.status === 200 ? rowsIn(body) : null;
    const rows = raw && raw.map((one) => rowOf(one, section));
    return rows && rows.every(Boolean) ? { state: 'ok', rows } : { state: 'changed' };
  }

  // A pull request is listed once, in the first section that has it
  function once(sections) {
    const seen = new Set();
    return sections.map((s) => Object.assign({}, s, { rows: s.rows.filter((row) => !seen.has(keyOf(row)) && !!seen.add(keyOf(row))) }));
  }

  // The three answers as one: state 'ok' (a section may be `failed`), 'signed-out', 'offline' or 'changed'.
  // When nothing could be read, the last list stays.
  function combine(answers, last) {
    const sections = (rows) => once(SECTIONS.map((s, i) => Object.assign({ key: s.key }, rows(i))));
    if (answers.some((a) => a.state === 'signed-out')) return { state: 'signed-out', sections: null };
    if (answers.some((a) => a.state === 'ok')) {
      return { state: 'ok', sections: sections((i) => (answers[i].state === 'ok' ? { rows: answers[i].rows } : { rows: [], failed: true })) };
    }
    const state = answers.some((a) => a.state === 'changed') ? 'changed' : 'offline';
    return { state, sections: state === 'offline' && last ? last.sections : null };
  }

  let reading = null;

  const loginNow = async () => String((await chrome.storage.local.get(LOGIN))[LOGIN] || '');
  // The saved result, unless it was read while another GitHub account was in use
  async function held(login) {
    const saved = (await chrome.storage.session.get(KEY))[KEY];
    return saved && saved.login === login ? saved : null;
  }

  async function fetchAll(fetcher, login, last) {
    const answers = await Promise.all(SECTIONS.map((s) => readSection(s, fetcher)));
    const now = Date.now();
    const result = Object.assign(combine(answers, last), { login, at: now, waitUntil: answers.some((a) => a.state === 'refused') ? now + WAIT_MS : 0 });
    // the account changed while GitHub was answering: this list is the other account's
    if (await loginNow() === login) await chrome.storage.session.set({ [KEY]: result });
    return result;
  }

  // The result for the panel. `force` is the Refresh button: it reads whatever the age. Requests made together share one read.
  async function read({ force = false, fetcher = (url, options) => fetch(url, options) } = {}) {
    const login = await loginNow();
    const last = await held(login);
    if (!force && last && (Date.now() - last.at < FRESH_MS || Date.now() < last.waitUntil)) return last;
    if (!reading || reading.login !== login) {
      const mine = { login };
      mine.done = fetchAll(fetcher, login, last).finally(() => { if (reading === mine) reading = null; });
      reading = mine;
    }
    return reading.done;
  }

  const forget = () => chrome.storage.session.remove(KEY);

  root.PRR_INBOX = { KEY, LOGIN, FRESH_MS, WAIT_MS, PAGE, SECTIONS, address, keyOf, readSection, combine, read, held, loginNow, forget };
})(self);
