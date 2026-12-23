// The rows pass: self-check, load the saved review once and mark each matching pending comment. lib/loop.js runs it again when the page changes.
// It runs on a pull request's Files changed page and on its Conversation tab, where the same pending comments are drawn as thread cards.
(function (PRR) {
  'use strict';
  if (PRR.started) return;
  PRR.started = true;
  const buildFromInstall = String(chrome.runtime.getManifest().version_name ?? '');
  document.documentElement.dataset.prrBuild = /^[\w.+-]{1,40}$/.test(buildFromInstall) ? buildFromInstall : 'dev';
  const A = PRR.anchors;
  const OFF = 'The extra actions are off on this page: GitHub changed its layout. Your comments are unaffected.';
  const OLDER = 'The PR has new commits since this review.';
  const AGAIN_MS = 20000;   // a review is read again at most this often while a pending comment has no finding
  let loadedAt = 0, key = '', review = null, loading = null, running = false, again = false;
  const asked = new Set();   // the review keys of the page's markers already sent with a load: a new one is asked for once

  function notice(text) {
    let node = document.querySelector('.prr-notice');
    if (!text) { if (node) node.remove(); return; }
    if (!node) { node = PRR.el('div', 'prr-notice'); node.setAttribute('role', 'status'); document.body.appendChild(node); }
    node.textContent = text;
  }

  function reset() { review = null; loading = null; asked.clear(); PRR.decorate.remove(); notice(''); A.restartClock(); }

  function switchedOff() {
    key = '';
    reset();
  }

  async function load(ctx, named) {
    try {
      return await chrome.runtime.sendMessage(PRR.decorate.request(ctx, named));
    } catch (e) { return { ok: false, state: 'host-error', detail: 'The extension was reloaded. Reload this page.' }; }
  }

  // Which page flavour and how many comment containers were found: "react page, 13 comment containers".
  function where(kind, found) {
    const list = Array.isArray(found) ? found : null;
    const flavour = list ? A.comments.kinds(list) : found.kind;
    const count = list ? list.length : found.comments;
    return (flavour === 'none' ? kind : flavour) + ' page, ' + count + ' comment container' + (count === 1 ? '' : 's');
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      PRR.selfcheck.clear();
      if (PRR.isOff()) { switchedOff(); return; }
      const ctx = A.pageContext();
      const here = ctx ? (ctx.onFiles || ctx.onConversation) : false;
      if (!here) { if (key) { key = ''; reset(); } PRR.setState('idle'); return; }
      const now = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
      if (now !== key) { reset(); key = now; }

      const kind = A.pageKind();
      // The Conversation tab has no diff to wait for: without a thread card it has nothing for this loop, and that is not a changed layout.
      const quiet = ctx.onConversation && (kind === 'unknown' || !A.comments.all().length);
      if (quiet) { PRR.decorate.remove(); document.documentElement.dataset.prrDecorated = '0'; notice(''); PRR.setState('no-comments', 'conversation, no review comments'); return; }
      if (A.waiting()) { PRR.setState('loading'); return; }
      const failed = kind === 'unknown' ? ['page'] : PRR.selfcheck.rows(kind);
      if (failed.length) {
        PRR.decorate.remove();
        notice(OFF);
        PRR.setState('off', failed.join(','));
        return;
      }
      const pending = PRR.decorate.pending();
      if (!pending.length) { document.documentElement.dataset.prrDecorated = '0'; notice(''); PRR.setState('no-comments', where(kind, A.comments.all())); return; }
      // A marker that names a review not asked for yet (a comment drawn late, or one whose edit box just opened) is one more load.
      const named = PRR.decorate.named(pending);
      if (review && named.keys.some((k) => !asked.has(k))) { review = null; loading = null; }
      if (!review) {
        if (!loading) {
          named.keys.forEach((k) => asked.add(k));
          loading = load(ctx, named);
        }
        const reply = await loading;
        if (key !== now) return;
        if (!reply.ok) { loading = null; notice(''); PRR.setState('message', reply.state + (reply.detail ? ': ' + reply.detail : '')); return; }
        review = reply;
        loadedAt = Date.now();
        await A.comments.learnPaths(PRR.decorate.paths(reply));
        document.documentElement.dataset.prrReview = reply.review.id;
      }
      const result = PRR.decorate.all(review);
      notice(review.stale ? OLDER : '');
      document.documentElement.dataset.prrDecorated = JSON.stringify(result);
      PRR.hooks.counter.forEach((fn) => fn({ findings: review.findings, decorated: result.findings }));
      PRR.setState(result.matched ? 'decorated ' + result.matched + ' of ' + result.pending : 'no-match', where(kind, result));
      PRR.menu.refresh();
      // a three-dot menu that could not take the actions stays reported until one takes them
      if (PRR.menu.problem) PRR.setState('menu-miss', PRR.menu.problem);
      if (result.matched < result.pending && Date.now() - loadedAt > AGAIN_MS) { review = null; loading = null; }
    } catch (e) {
      PRR.setState('message', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();
  PRR.loop.register('rows', apply, { surfaces: ['rows', 'menus', 'pending'] });
  PRR.loop.start();
})(self.PRR);
