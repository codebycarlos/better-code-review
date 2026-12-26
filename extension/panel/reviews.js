// The side panel's cards: one for each pull request with something unfinished. Everything on a card is shown as text.
(function () {
  'use strict';
  const PRR = self.PRR;
  const UI = (self.PRRUI = self.PRRUI || {});
  const LINK = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d{0,8})(?:[/?#].*)?$/i;

  const keyOf = (owner, repo, pr) => (owner + '/' + repo + '#' + pr).toLowerCase();
  const address = (p) => 'https://github.com/' + encodeURIComponent(p.owner) + '/' + encodeURIComponent(p.repo) + '/pull/' + Number(p.pr);
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);

  // Each line is a list of parts, and a part (a count with its label) never wraps in the middle
  function unfinished(c) {
    const lines = [];
    if (c.pending) {
      const marks = [c.improve && c.improve + ' marked Needs work', c.ready && c.ready + ' marked Ready'].filter(Boolean);
      lines.push([many(c.pending, 'pending comment', 'pending comments'), ...marks]);
    }
    const kept = [c.notes && many(c.notes, 'private note', 'private notes'), c.drafts && many(c.drafts, 'unsent reply', 'unsent replies')].filter(Boolean);
    if (kept.length) lines.push(kept);
    return lines;
  }

  // ctx: load() gives the cards, remove(card) takes one off the list, restore(card) puts it back, watch(fn) says when storage changed. `inbox` is
  // panel/inbox.js, when the panel has one: a pull request in both lists is shown here, with its section named.
  function mount(host, ctx) {
    const el = PRR.el;
    let cards = null, failed = false, current = '', asked = 0;

    const inbox = ctx.inbox;
    const heading = el('h2', 'prrv-h1', 'Your unfinished reviews');
    heading.tabIndex = -1;
    const said = el('p', 'prrv-said');
    said.setAttribute('role', 'status');
    said.setAttribute('aria-live', 'polite');
    const body = el('div', 'prrv-body');
    // what was just removed, with the way back
    const gone = el('p', 'prrv-undo');
    gone.hidden = true;
    host.replaceChildren(heading, said, gone, body);

    function offerUndo(c, name) {
      const undo = el('button', 'prrui-btn', 'Undo');
      undo.type = 'button';
      undo.setAttribute('aria-label', 'Undo removing ' + name);
      undo.addEventListener('click', async () => {
        try { await ctx.restore(c); } catch (e) { tell('Could not put it back. Try again.', true); return; }
        gone.hidden = true;
        await load();
        tell('Put ' + name + ' back.');
        const link = body.querySelector('[data-key="' + CSS.escape(keyOf(c.owner, c.repo, c.pr)) + '"]');
        if (link) link.focus();
      });
      gone.replaceChildren(el('span', '', 'Removed ' + name + '. Your notes and replies are kept.'), undo);
      gone.hidden = false;
    }

    // read out only, unless it is a failure, which is also shown
    function tell(text, failure) {
      said.className = failure ? 'prrv-failed' : 'prrv-said';
      said.textContent = text;
    }

    function card(c) {
      const li = el('li', 'prrv-row');
      const link = el('a', 'prrv-link');
      const key = keyOf(c.owner, c.repo, c.pr);
      const name = PRR.clean(c.owner + '/' + c.repo, 120) + ' #' + Number(c.pr);
      link.href = address(c);
      link.dataset.key = key;
      if (key === current) link.setAttribute('aria-current', 'page');
      link.appendChild(el('span', 'prrv-where', name));
      const title = PRR.clean(c.title, 200);
      if (title) link.appendChild(el('span', 'prrv-title', title));
      unfinished(c).forEach((parts) => {
        const line = el('span', 'prrv-what');
        parts.forEach((part, i) => line.append(i ? ', ' : '', el('span', 'prrv-pair', part)));
        link.appendChild(line);
      });
      const listed = inbox ? inbox.sectionOf(key) : null;
      if (listed) {
        link.appendChild(el('span', 'prrui-pill prrv-listed', listed.name));
        if (listed.reason) link.appendChild(el('span', 'prrv-what', listed.reason));
      }
      link.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        ctx.open(address(c));
      });
      const remove = el('button', 'prrv-remove', '×');
      remove.type = 'button';
      remove.dataset.key = 'remove ' + key;
      remove.title = 'Remove from this list. Notes and replies are kept.';
      remove.setAttribute('aria-label', 'Remove ' + name + ' from this list');
      remove.addEventListener('click', async () => {
        const at = cards.indexOf(c);
        try { await ctx.remove(c); } catch (e) { tell('Could not remove it. Try again.', true); return; }
        await load();
        tell('Removed ' + name + ' from the list.');
        if (ctx.restore) offerUndo(c, name);
        const links = body.querySelectorAll('.prrv-link');
        const next = links[Math.min(at, links.length - 1)];
        if (next) next.focus();
        else if (!heading.hidden) heading.focus();
        else if (ctx.emptied) ctx.emptied();
      });
      li.append(link, remove);
      return li;
    }

    function render() {
      const focused = body.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      const row = focused ? document.activeElement.closest('.prrv-row') : null;
      const at = row ? [...row.parentNode.children].indexOf(row) : -1;
      const parts = [];
      if (failed) {
        const again = el('button', 'prrui-btn', 'Try again');
        again.type = 'button';
        again.dataset.key = 'again';
        again.addEventListener('click', load);
        parts.push(el('p', 'prrv-failed', 'Could not read your unfinished reviews.'), again);
      }
      // with an inbox under it, its own loading line is enough
      else if (!cards && !inbox) {
        const loading = el('p', 'prrv-empty', 'Loading…');
        loading.setAttribute('role', 'status');
        parts.push(loading);
      } else if (cards && cards.length) {
        const list = el('ul', 'prrv-list');
        cards.forEach((c) => list.appendChild(card(c)));
        parts.push(el('p', 'prrv-hint', 'Not yet sent, from pull requests opened in this browser.'), list);
      }
      else if (cards && !inbox) parts.push(el('p', 'prrv-empty', 'Nothing unfinished in this browser.'));
      // with an inbox under it, an empty list is not drawn at all
      heading.hidden = !!inbox && !failed && (!cards || !cards.length);
      body.replaceChildren(...parts);
      if (focused) {
        const again = body.querySelector('[data-key="' + CSS.escape(focused) + '"]');
        const rows = body.querySelectorAll('.prrv-row');
        // the card with focus went away: the next one takes it
        const next = again || (at >= 0 && rows.length ? rows[Math.min(at, rows.length - 1)].querySelector('.prrv-link') : null);
        if (next) next.focus({ preventScroll: true });
        else if (!heading.hidden) heading.focus({ preventScroll: true });
        else if (ctx.emptied) ctx.emptied();
      }
      if (inbox) inbox.sync((cards || []).map((c) => keyOf(c.owner, c.repo, c.pr)), current);
    }

    async function seeTab() {
      const p = LINK.exec(ctx.currentUrl ? await ctx.currentUrl() : '');
      current = p ? keyOf(p[1], p[2], p[3]) : '';
    }

    async function load() {
      const mine = ++asked;
      let next = null;
      try { [next] = await Promise.all([ctx.load(), seeTab()]); } catch (e) { next = null; }
      if (mine !== asked) return;
      failed = !next;
      // a review sent or dropped changes what GitHub's inbox says
      const gone = inbox && cards && next ? cards.filter((was) => {
        const is = next.find((c) => keyOf(c.owner, c.repo, c.pr) === keyOf(was.owner, was.repo, was.pr));
        return !is || is.pending < was.pending;
      }).map((c) => keyOf(c.owner, c.repo, c.pr)) : [];
      cards = next;
      if (gone.length) inbox.reread(gone);
      render();
    }

    if (ctx.watch) ctx.watch(() => { tell(''); load(); });
    if (ctx.onTab) ctx.onTab(async () => { const was = current; await seeTab(); if (was !== current && cards) render(); });
    render();
    load();
    return { redraw: render };
  }

  UI.reviews = { mount };
})();
