// A chip on each of your own submitted review comments on the Conversation tab, showing what GitHub says happened since.
// The helper decides the state from facts and the comment's data-prr-addressed attribute holds it.
(function (PRR) {
  'use strict';
  if (PRR.addressed) return;
  const A = PRR.anchors;
  const html = document.documentElement;
  const CONVERSATION = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/;
  const ROW_OP = PRR.contract.message.ROW_OP ?? 'row.op';
  const OP = 'addressed';
  const KEEP_MS = 60000;
  const ROW_CLASS = 'prr-addr-row';
  const COMMENT_ID = /^(?:discussion_)?r(\d+)$/;
  const INNER = '[id^="discussion_r"], [id^="r"]';
  const LOCAL_TONES = { Resolved: 'success', Outdated: 'secondary', 'Code changed nearby': 'accent', Replied: 'secondary', 'No change': 'attention', 'Not known': 'secondary' };
  const LOCAL_REASONS = {
    Resolved: 'The thread is marked resolved on GitHub.',
    Outdated: 'GitHub no longer shows this comment on the diff.',
    'Code changed nearby': 'The lines at or near this comment differ in the newest commit. This does not say the comment was fixed.',
    Replied: 'Someone replied after this comment.',
    'No change': 'The lines are the same and nobody replied.',
    'Not known': 'GitHub could not say whether the lines changed.'
  };
  const UI = () => self.PRRUI?.addressed;
  const tones = () => UI()?.TONES ?? LOCAL_TONES;
  const reasons = () => UI()?.REASONS ?? LOCAL_REASONS;
  const isGithub = (url) => (typeof url === 'string' ? url.startsWith('https://github.com/') : false);
  let cache = { key: '', at: 0, rows: new Map() };
  let running = false, again = false;
  PRR.addressed = { rows: () => cache.rows };

  // The state on html is shown, no-comments, message, off or idle
  function stamp(state, detail) {
    html.dataset.prrAddressedState = state;
    if (detail) html.dataset.prrAddressedDetail = String(detail).slice(0, 200);
    else delete html.dataset.prrAddressedDetail;
  }

  async function ask(fields) {
    const failure = { ok: false, state: 'host-error' };
    try {
      return (await chrome.runtime.sendMessage({ v: PRR.contract.version, type: ROW_OP, op: OP, fields })) ?? failure;
    } catch (e) { return failure; }
  }

  function idOf(node) {
    const own = COMMENT_ID.exec(node.id);
    if (own) return own[1];
    const inner = node.querySelector(INNER);
    const found = inner ? COMMENT_ID.exec(inner.id) : null;
    return found ? found[1] : '';
  }

  // GitHub's own anchors first, then any review-comment or discussion_r element they missed
  function comments() {
    const found = A.comments.all().filter((c) => c.id);
    document.querySelectorAll('.review-comment, [id^="discussion_r"]').forEach((node) => {
      const id = idOf(node);
      if (!id) return;
      if (found.some((c) => c.id === id)) return;
      const target = COMMENT_ID.test(node.id) ? node : node.querySelector(INNER);
      found.push(A.comments.describe(target));
    });
    return found.filter((c) => !A.comments.isPending(c));
  }

  function clearRows() {
    document.querySelectorAll('.' + ROW_CLASS).forEach((n) => n.remove());
    document.querySelectorAll('[data-prr-addressed]').forEach((n) => { delete n.dataset.prrAddressed; });
  }

  function openCompare(url) {
    return (e) => { if (e.isTrusted) window.open(url, '_blank', 'noopener'); };
  }

  function chipFor(row) {
    const changed = row.state === 'Code changed nearby';
    const link = changed ? isGithub(row.compare_url) : false;
    const title = (reasons()[row.state] ?? '') + (link ? ' Click to see what changed on GitHub.' : '');
    const options = { text: row.state, tone: tones()[row.state] ?? 'secondary', title, kind: 'addressed' };
    if (link) options.onClick = openCompare(row.compare_url);
    return PRR.chip(options);
  }

  function place(c, row) {
    const box = c.container;
    if (box.dataset.prrAddressed === row.state) return;
    box.querySelectorAll('.' + ROW_CLASS).forEach((n) => n.remove());
    const holder = PRR.el('div', ROW_CLASS);
    holder.appendChild(chipFor(row));
    const after = A.comments.after(c);
    if (after?.parentNode) after.parentNode.insertBefore(holder, after.nextSibling);
    else box.appendChild(holder);
    box.dataset.prrAddressed = row.state;
  }

  async function load(page, key) {
    const reply = await ask({ owner: page.owner, repo: page.repo, pr: page.pr });
    if (!reply.ok) return { failed: reply.state };
    if (reply.unavailable) return { failed: 'unavailable', detail: reply.unavailable };
    const rows = new Map();
    (Array.isArray(reply.comments) ? reply.comments : []).forEach((r) => { if (!r.pending) rows.set(String(r.id), r); });
    return { key, at: Date.now(), rows };
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      const match = PRR.isOff() ? null : CONVERSATION.exec(location.pathname);
      if (!match) { clearRows(); cache = { key: '', at: 0, rows: new Map() }; stamp('idle'); return; }
      const page = { owner: match[1], repo: match[2], pr: match[3] };
      const key = page.owner + '/' + page.repo + '#' + page.pr;
      const here = comments();
      if (!here.length) { stamp('no-comments'); return; }
      const fresh = cache.key === key ? Date.now() - cache.at < KEEP_MS : false;
      if (!fresh) {
        const got = await load(page, key);
        if (got.failed) { stamp('message', got.failed + (got.detail ? ': ' + got.detail : '')); return; }
        cache = got;
      }
      let shown = 0;
      here.forEach((c) => {
        const row = cache.rows.get(c.id);
        if (!row) return;
        place(c, row);
        shown += 1;
      });
      stamp(shown ? 'shown' : 'no-comments', shown ? String(shown) : '');
    } catch (e) {
      stamp('off', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();
  PRR.loop.register('addressed', apply, { surfaces: ['addressed rows'], stamp: 'prrAddressed' });
})(self.PRR);
