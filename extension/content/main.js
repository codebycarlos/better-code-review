// The rows pass: self-check, then draw the block under each comment. lib/loop.js runs it again when the page changes.
// It runs on a pull request's Files changed page and on its Conversation tab, where the same pending comments are drawn as thread cards.
(function (PRR) {
  'use strict';
  if (PRR.started) return;
  PRR.started = true;
  const buildFromInstall = String(chrome.runtime.getManifest().version_name ?? '');
  document.documentElement.dataset.prrBuild = /^[\w.+-]{1,40}$/.test(buildFromInstall) ? buildFromInstall : 'dev';
  const A = PRR.anchors;
  const OFF = 'The extra actions are off on this page: GitHub changed its layout. Your comments are unaffected.';
  let key = '', running = false, again = false;

  function notice(text, failed) {
    let node = document.querySelector('.prr-notice');
    if (!text) { if (node) node.remove(); return; }
    if (!node) { node = PRR.el('div', 'prr-notice'); node.setAttribute('role', 'status'); document.body.appendChild(node); }
    if (node.dataset.said === text) return;
    node.dataset.said = text;
    const link = PRR.el('a', '', 'Report this');
    link.href = self.PRR_FEEDBACK.bug(failed);
    link.target = '_blank';
    link.rel = 'noopener';
    node.replaceChildren(text + ' ', link);
  }

  function reset() { PRR.block.reset(); notice(''); A.restartClock(); }

  function switchedOff() {
    key = '';
    reset();
  }

  function where(kind) {
    const found = PRR.block.onPage();
    return kind + ' page, ' + found.length + ' comment container' + (found.length === 1 ? '' : 's');
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      PRR.selfcheck.clear();
      if (PRR.isOff()) { switchedOff(); return; }
      const ctx = A.pageContext();
      const here = ctx ? (ctx.onFiles || ctx.onConversation) : false;
      const now = ctx ? ctx.owner + '/' + ctx.repo + '#' + ctx.pr : '';
      if (!here) {
        // another tab of the same pull request, or a page that is not one (the list), keeps what was typed
        if (key && (key === now || !now)) { PRR.block.remove(); notice(''); A.restartClock(); }
        else if (key) { key = ''; reset(); }
        PRR.setState('idle');
        return;
      }
      if (now !== key) { reset(); key = now; }

      const kind = A.pageKind();
      // the Conversation tab has no diff to wait for, and needs none
      if (A.waiting() && !ctx.onConversation) { PRR.setState('loading'); return; }
      const failed = kind === 'unknown' ? (ctx.onConversation ? [] : ['page']) : PRR.selfcheck.rows(kind);
      if (failed.length) {
        PRR.block.remove();
        notice(OFF, failed);
        PRR.setState('off', failed.join(','));
        return;
      }
      notice('');
      const result = await PRR.block.apply(ctx);
      if (key !== now) return;
      PRR.seen.read(ctx);
      if (!result.loading) document.documentElement.dataset.prrDecorated = JSON.stringify(result);
      if (result.loading) PRR.setState('loading', where(kind));
      else PRR.setState(result.blocks ? 'decorated ' + result.blocks + ' of ' + result.comments : 'no-comments', where(kind));
      PRR.menu.refresh();
      // a three-dot menu that could not take the actions stays reported until one takes them
      if (PRR.menu.problem) PRR.setState('menu-miss', PRR.menu.problem);
      else if (PRR.pageActions.problem) PRR.setState('actions-miss', PRR.pageActions.problem);
    } catch (e) {
      PRR.setState('message', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();
  PRR.loop.register('rows', apply, { surfaces: ['pending'] });
  PRR.loop.start();
})(self.PRR);
