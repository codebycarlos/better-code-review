// The rows pass: self-check, then draw the block under each comment. lib/loop.js runs it again when the page changes.
// It runs on a pull request's Files changed page and on its Conversation tab, where the same pending comments are drawn as thread cards.
interface Prr { started?: boolean }
(function (PRR) {
  'use strict';
  if (PRR.started) return;
  PRR.started = true;
  const buildFromInstall = String(chrome.runtime.getManifest().version_name ?? '');
  document.documentElement.dataset.prrBuild = /^[\w.+-]{1,40}$/.test(buildFromInstall) ? buildFromInstall : 'dev';
  const A = PRR.anchors;
  const OFF = 'The extra actions are off on this page: GitHub changed its layout. Your comments are unaffected.';
  let key = '', running = false, again = false;

  let dismissed = '';
  // Under the pull request's header, or at the top of the main content when GitHub's header is not found
  function place(node: Element) {
    const header = document.querySelector('#partial-discussion-header, [data-component="PageHeader"], .gh-header');
    if (header) { header.after(node); return; }
    (document.querySelector('main, [role="main"]') || document.body).prepend(node);
  }
  function warning() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    Object.entries({ viewBox: '0 0 16 16', width: '16', height: '16', fill: 'currentColor', 'aria-hidden': 'true' }).forEach(([k, v]) => svg.setAttribute(k, v));
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z');
    svg.appendChild(path);
    return svg;
  }

  function notice(text: string, failed?: string[]) {
    let node = document.querySelector<HTMLElement>('.prr-notice');
    if (!text || dismissed === key) { if (node) node.remove(); return; }
    if (!node) { node = PRR.el('div', 'prr-notice'); node.setAttribute('role', 'status'); place(node); }
    if (node.dataset.said === text) return;
    node.dataset.said = text;
    const link = PRR.el('a', '', 'Report this');
    link.href = self.PRR_FEEDBACK.bug(failed);
    link.target = '_blank';
    link.rel = 'noopener';
    const close = PRR.el('button', 'prr-notice-close', '\u00d7');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss');
    const tip = PRR.el('span', 'prr-notice-tip', 'Dismiss'), anchor = PRR.el('span', 'prr-notice-anchor');
    tip.setAttribute('aria-hidden', 'true');
    anchor.append(close, tip);
    close.addEventListener('click', () => { dismissed = key; node!.remove(); });
    const words = PRR.el('span', '', text + ' ');
    words.appendChild(link);
    node.replaceChildren(warning(), words, anchor);
  }

  function reset() { PRR.block.reset(); notice(''); A.restartClock(); }

  function switchedOff() {
    key = '';
    reset();
  }

  function where(kind: string) {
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
      if (A.waiting() && !ctx!.onConversation) { PRR.setState('loading'); return; }
      const failed = kind === 'unknown' ? (ctx!.onConversation ? [] : ['page']) : PRR.selfcheck.rows(kind);
      if (failed.length) {
        PRR.block.remove();
        notice(OFF, failed);
        PRR.setState('off', failed.join(','));
        return;
      }
      notice('');
      const result = await PRR.block.apply(ctx!);
      if (key !== now) return;
      PRR.seen.read(ctx!);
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
