// The side panel's cards: one for each pull request with something unfinished. Everything on a card is shown as text.
interface PanelReviewsCtx {
  load(): Promise<PrrSeenCard[]>;
  open(url: string): void;
  remove(card: PrrSeenCard): unknown;
  restore?(card: PrrSeenCard): unknown;
  watch?(changed: () => void): void;
  onTab?(changed: () => void): void;
  currentUrl?(): Promise<string>;
  emptied?(): void;
  inbox?: PanelInbox;
}
interface PrrUi { reason(text: string): HTMLElement; reviews: { mount(host: HTMLElement, ctx: PanelReviewsCtx): { redraw(): void } } }
(function () {
  'use strict';
  const PRR = self.PRR;
  const UI = (self.PRRUI = self.PRRUI || {} as PrrUi);
  const LINK = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d{0,8})(?:[/?#].*)?$/i;

  const keyOf = (owner: string, repo: string, pr: number | string) => (owner + '/' + repo + '#' + pr).toLowerCase();
  const address = (p: PrrSeenCard) => 'https://github.com/' + encodeURIComponent(p.owner) + '/' + encodeURIComponent(p.repo) + '/pull/' + Number(p.pr);
  const many = (n: number, one: string, more: string) => n + ' ' + (n === 1 ? one : more);

  // pending comments are on Files changed
  const target = (c: PrrSeenCard) => address(c) + (c.pending > 0 ? '/files' : '');
  const SHOWN = 5;

  // a 16px Octicon: x, or the attention circle
  function icon(d: string) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    Object.entries({ viewBox: '0 0 16 16', width: '16', height: '16', fill: 'currentColor', 'aria-hidden': 'true' }).forEach(([k, v]) => svg.setAttribute(k, v));
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    return svg;
  }
  const X = 'M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z';
  const ALERT = 'M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z';
  // why GitHub lists a pull request
  UI.reason = (text: string) => {
    const line = PRR.el('span', 'prrv-reason');
    line.append(icon(ALERT), text);
    return line;
  };

  const aiLine = (ai: PrrSeenReview) => 'Agent review: ' + (ai.state === 'running' ? 'running' : ai.state === 'failed' ? 'failed' : ai.state === 'stopped' ? 'stopped'
    : ai.findings ? many(ai.findings, 'finding', 'findings') : 'no findings');

  // Each line is a list of parts, and a part (a count with its label) never wraps in the middle
  function unfinished(c: PrrSeenCard) {
    const lines: (string | false | 0 | undefined)[][] = [];
    if (c.pending) {
      const marks = [c.improve && c.improve + ' marked Needs rewording', c.ready && c.ready + ' marked Ready'].filter(Boolean);
      lines.push([many(c.pending, 'pending comment', 'pending comments'), ...marks]);
    }
    const kept = [c.drafts && many(c.drafts, 'unsent reply', 'unsent replies')].filter(Boolean);
    if (kept.length) lines.push(kept);
    if (c.ai) lines.push([aiLine(c.ai)]);
    return lines;
  }

  // ctx: load() gives the cards, remove(card) takes one off the list, restore(card) puts it back, watch(fn) says when storage changed. `inbox` is
  // panel/inbox.js, when the panel has one: a pull request in both lists is shown here, with its section named.
  function mount(host: HTMLElement, ctx: PanelReviewsCtx) {
    const el = PRR.el;
    let cards: PrrSeenCard[] | null = null, failed = false, current = '', asked = 0, all = false;

    const inbox = ctx.inbox;
    const heading = el('h2', 'prrv-h1', 'Not submitted yet');
    const count = el('span', 'prrv-count');
    heading.tabIndex = -1;
    const said = el('p', 'prrv-said');
    said.setAttribute('role', 'status');
    said.setAttribute('aria-live', 'polite');
    const body = el('div', 'prrv-body');
    // what was just removed, with the way back
    const gone = el('p', 'prrv-undo');
    gone.hidden = true;
    // where a failure is shown, above the list
    const problems = el('div', 'prrv-problems');
    host.replaceChildren(problems, heading, said, gone, body);

    function offerUndo(c: PrrSeenCard, name: string) {
      const undo = el('button', 'prrui-btn', 'Undo');
      undo.type = 'button';
      undo.setAttribute('aria-label', 'Undo removing ' + name);
      undo.addEventListener('click', async () => {
        try { await ctx.restore!(c); } catch (e) { fail('Could not put it back. Try again.'); return; }
        self.PRRUI.banner.clear(problems);
        gone.hidden = true;
        all = true;
        await load();
        tell('Put ' + name + ' back.');
        const link = body.querySelector<HTMLElement>('[data-key="' + CSS.escape(keyOf(c.owner, c.repo, c.pr)) + '"]');
        if (link) link.focus();
      });
      gone.replaceChildren(el('span', '', 'Removed ' + name + '. Your unsent replies are kept.'), undo);
      gone.hidden = false;
    }

    // read out only: the undo line and the list show it
    function tell(text: string) { said.textContent = text; }
    const fail = (text: string) => { self.PRRUI.banner.show(text, 'error', problems); };

    function card(c: PrrSeenCard) {
      const li = el('li', 'prrv-row');
      const link = el('a', 'prrv-link');
      const key = keyOf(c.owner, c.repo, c.pr);
      const name = PRR.clean(c.owner + '/' + c.repo, 120) + ' #' + Number(c.pr);
      link.href = target(c);
      link.dataset.key = key;
      if (key === current) link.setAttribute('aria-current', 'page');
      link.appendChild(el('span', 'prrv-where', name));
      const title = PRR.clean(c.title, 200);
      if (title) link.appendChild(el('span', 'prrv-title', title));
      unfinished(c).forEach((parts) => {
        const line = el('span', 'prrv-what');
        parts.forEach((part, i) => line.append(i ? ', ' : '', el('span', 'prrv-pair', part as string)));
        link.appendChild(line);
      });
      const listed = inbox ? inbox.sectionOf(key) : null;
      if (listed) {
        link.appendChild(el('span', 'prrui-pill prrv-listed', listed.name));
        if (listed.reason) link.appendChild(UI.reason(listed.reason));
      }
      link.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        ctx.open(target(c));
      });
      const remove = el('button', 'prrv-remove');
      remove.appendChild(icon(X));
      remove.type = 'button';
      remove.dataset.key = 'remove ' + key;
      remove.title = 'Remove from this list. It comes back when you open the pull request again.';
      remove.setAttribute('aria-label', 'Remove ' + name + ' from this list');
      remove.addEventListener('click', async () => {
        const at = cards!.findIndex((one) => keyOf(one.owner, one.repo, one.pr) === key);
        try { await ctx.remove(c); } catch (e) { fail('Could not remove it. Try again.'); return; }
        self.PRRUI.banner.clear(problems);
        await load();
        tell('Removed ' + name + ' from the list.');
        if (ctx.restore) offerUndo(c, name);
        const links = body.querySelectorAll<HTMLElement>('.prrv-link');
        const next = links[Math.min(at, links.length - 1)];
        if (next) next.focus();
        else if (!heading.hidden) heading.focus();
        else if (ctx.emptied) ctx.emptied();
      });
      li.append(link, remove);
      return li;
    }

    function render() {
      const focused = body.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : null;
      const row = focused ? document.activeElement!.closest('.prrv-row') : null;
      const at = row ? [...row.parentNode!.children].indexOf(row) : -1;
      const parts: HTMLElement[] = [];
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
        (all ? cards : cards.slice(0, SHOWN)).forEach((c) => list.appendChild(card(c)));
        parts.push(el('p', 'prrv-hint', 'From pull requests opened in this browser.'), list);
        if (!all && cards.length > SHOWN) {
          const more = el('button', 'prrui-btn', 'Show all ' + cards.length);
          more.type = 'button';
          more.addEventListener('click', () => {
            all = true;
            render();
            body.querySelectorAll<HTMLElement>('.prrv-link')[SHOWN].focus();
          });
          parts.push(more);
        }
      }
      else if (cards && !inbox) parts.push(el('p', 'prrv-empty', 'Nothing unfinished in this browser.'));
      // with an inbox under it, an empty list is not drawn at all
      heading.hidden = !!inbox && !failed && (!cards || !cards.length);
      count.textContent = cards && cards.length ? String(cards.length) : '';
      count.hidden = !count.textContent;
      if (count.parentNode !== heading) heading.append(' ', count);
      // the same cards are left in place: nothing to lay out again, and hover and focus stay
      if (parts.length !== body.children.length || !parts.every((part, i) => part.isEqualNode(body.children[i]))) body.replaceChildren(...parts);
      if (focused) {
        const again = body.querySelector<HTMLElement>('[data-key="' + CSS.escape(focused) + '"]');
        const rows = body.querySelectorAll('.prrv-row');
        // the card with focus went away: the next one takes it
        const next = again || (at >= 0 && rows.length ? rows[Math.min(at, rows.length - 1)].querySelector<HTMLElement>('.prrv-link') : null);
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
      let next: PrrSeenCard[] | null = null;
      try { [next] = await Promise.all([ctx.load(), seeTab()]); } catch (e) { next = null; }
      if (mine !== asked) return;
      failed = !next;
      // a review sent or dropped changes what GitHub's inbox says
      const gone = inbox && cards && next ? cards.filter((was) => {
        const is = next.find((c) => keyOf(c.owner, c.repo, c.pr) === keyOf(was.owner, was.repo, was.pr));
        return !is || is.pending < was.pending;
      }).map((c) => keyOf(c.owner, c.repo, c.pr)) : [];
      cards = next;
      if (gone.length) inbox!.reread(gone);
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
