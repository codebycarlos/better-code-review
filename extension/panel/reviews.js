// The side panel's cards: one for each pull request with something unfinished. Everything on a card is shown as text.
(function () {
  'use strict';
  const PRR = self.PRR;
  const UI = (self.PRRUI = self.PRRUI || {});
  const LINK = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d{0,8})(?:[/?#].*)?$/i;

  const keyOf = (owner, repo, pr) => (owner + '/' + repo + '#' + pr).toLowerCase();
  const address = (p) => 'https://github.com/' + encodeURIComponent(p.owner) + '/' + encodeURIComponent(p.repo) + '/pull/' + Number(p.pr);
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);

  function unfinished(c) {
    const lines = [];
    if (c.pending) {
      const marks = [c.improve && c.improve + ' marked Improve', c.ready && c.ready + ' marked Ready'].filter(Boolean);
      lines.push(many(c.pending, 'pending comment', 'pending comments') + (marks.length ? ', ' + marks.join(', ') : ''));
    }
    const kept = [c.notes && many(c.notes, 'private note', 'private notes'), c.drafts && many(c.drafts, 'unsent reply', 'unsent replies')].filter(Boolean);
    if (kept.length) lines.push(kept.join(', '));
    return lines;
  }

  // ctx: load() gives the cards, remove(card) takes one off the list, watch(fn) says when storage changed.
  function mount(host, ctx) {
    const el = PRR.el;
    let cards = null, failed = false, current = '', asked = 0;

    const heading = el('h1', 'prrv-h1', 'Unfinished pull requests');
    heading.tabIndex = -1;
    const said = el('p', 'prrv-said');
    said.setAttribute('role', 'status');
    said.setAttribute('aria-live', 'polite');
    const body = el('div', 'prrv-body');
    host.replaceChildren(heading, said, body);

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
      unfinished(c).forEach((line) => link.appendChild(el('span', 'prrv-what', line)));
      link.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        ctx.open(address(c));
      });
      const remove = el('button', 'prrv-remove', '×');
      remove.type = 'button';
      remove.dataset.key = 'remove ' + key;
      remove.title = 'Remove from this list';
      remove.setAttribute('aria-label', 'Remove ' + name + ' from this list');
      remove.addEventListener('click', async () => {
        const at = cards.indexOf(c);
        try { await ctx.remove(c); } catch (e) { said.textContent = 'Could not remove it. Try again.'; return; }
        await load();
        said.textContent = 'Removed ' + name + ' from the list.';
        const links = body.querySelectorAll('.prrv-link');
        (links[Math.min(at, links.length - 1)] || heading).focus();
      });
      li.append(link, remove);
      return li;
    }

    function render() {
      const focused = body.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      const parts = [];
      if (failed) parts.push(el('p', 'prrv-empty', 'Could not read the list. Close the panel and open it again.'));
      else if (!cards) {
        const loading = el('p', 'prrv-empty', 'Loading…');
        loading.setAttribute('role', 'status');
        parts.push(loading);
      } else if (!cards.length) parts.push(el('p', 'prrv-empty', 'Nothing unfinished in this browser.'));
      else {
        const list = el('ul', 'prrv-list');
        cards.forEach((c) => list.appendChild(card(c)));
        parts.push(el('p', 'prrv-hint', 'From pull requests opened in this browser.'), list);
      }
      body.replaceChildren(...parts);
      if (focused) {
        const again = body.querySelector('[data-key="' + CSS.escape(focused) + '"]');
        if (again) again.focus({ preventScroll: true });
      }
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
      cards = next;
      render();
    }

    if (ctx.watch) ctx.watch(() => { said.textContent = ''; load(); });
    if (ctx.onTab) ctx.onTab(async () => { const was = current; await seeTab(); if (was !== current && cards) render(); });
    render();
    load();
  }

  UI.reviews = { mount };
})();
