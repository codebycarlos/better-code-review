// The side panel's pull requests: one card for each, grouped Your turn, Waiting and Done. Everything on a card is shown as text.
(function () {
  'use strict';
  const PRR = self.PRR;
  const UI = (self.PRRUI = self.PRRUI || {});
  const GROUPS = [['turn', 'Your turn'], ['waiting', 'Waiting'], ['done', 'Done']];
  const LINK = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d{0,8})(?:[/?#].*)?$/i;
  const NOT_READ = {
    offline: ['Could not reach GitHub.', 'Check your connection, then press Refresh.'],
    'signed-out': ['gh is signed out.', 'Run gh auth login in a terminal, then press Refresh.'],
    'no-gh': ['gh is not installed.', 'Install the GitHub CLI, run gh auth login, then press Refresh.']
  };
  const REFRESH = 'M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.7h-2.7';
  const DOWN = 'M4 6l4 4 4-4';
  const RIGHT = 'M6 4l4 4-4 4';
  const WARN = 'M8 2.5l6 11H2zM8 6.5v3M8 11.6v.1';
  const POLL = 30000;

  function icon(path) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('class', 'prrv-icon');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', path);
    svg.appendChild(line);
    return svg;
  }

  function ago(iso) {
    const then = Date.parse(iso);
    if (!then) return '';
    const min = Math.floor(Math.max(0, Date.now() - then) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min + ' min ago';
    const hours = Math.floor(min / 60);
    if (hours < 24) return hours === 1 ? '1 hour ago' : hours + ' hours ago';
    const days = Math.floor(hours / 24);
    return days === 1 ? '1 day ago' : days + ' days ago';
  }

  function keyOf(owner, repo, pr) { return (owner + '/' + repo + '#' + pr).toLowerCase(); }

  function parse(text) {
    const found = LINK.exec(String(text || '').trim());
    return found ? { owner: found[1], repo: found[2], pr: found[3] } : null;
  }

  function address(p) {
    return 'https://github.com/' + encodeURIComponent(p.owner) + '/' + encodeURIComponent(p.repo) + '/pull/' + Number(p.pr);
  }

  function mount(host, ctx) {
    const el = PRR.el;
    const state = { board: null, failed: '', busy: false, current: '', closed: { done: true }, asked: 0 };

    const head = el('div', 'prrv-head');
    const when = el('span', 'prrv-when');
    const refresh = el('button', 'prrui-btn prrv-refresh');
    refresh.type = 'button';
    refresh.title = 'Refresh pull requests';
    refresh.setAttribute('aria-label', 'Refresh pull requests');
    refresh.appendChild(icon(REFRESH));
    head.append(el('h1', 'prrv-h1', 'Pull requests'), when, refresh);

    const notice = el('div', 'prrv-notice');
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    const body = el('div', 'prrv-body');

    const form = el('form', 'prrv-open');
    form.noValidate = true;
    const input = el('input', 'prrv-input');
    input.type = 'url';
    input.autocomplete = 'off';
    input.placeholder = 'Paste a pull request link';
    input.setAttribute('aria-label', 'Pull request link');
    const go = el('button', 'prrui-btn', 'Open');
    go.type = 'submit';
    const wrong = el('p', 'prrv-wrong');
    wrong.id = 'prrv-wrong';
    wrong.setAttribute('role', 'alert');
    form.append(input, go, wrong);

    host.replaceChildren(head, notice, body, form);

    function warning(node, title, rest) {
      const text = el('span', null, title);
      if (rest) text.append(' ' + rest);
      node.replaceChildren(icon(WARN), text);
    }

    function card(c) {
      const li = el('li', 'prrv-row');
      const link = el('a', 'prrv-link');
      const key = keyOf(c.owner, c.repo, c.pr);
      link.href = address(c);
      link.dataset.key = key;
      const top = el('span', 'prrv-top');
      top.appendChild(el('span', 'prrv-where', PRR.clean(c.owner + '/' + c.repo, 120) + ' #' + Number(c.pr)));
      const open = key === state.current;
      if (open) link.setAttribute('aria-current', 'page');
      const tag = open ? 'Open now' : c.own ? 'Yours' : '';
      if (tag) top.appendChild(el('span', 'prrv-tag', tag));
      link.appendChild(top);
      const title = PRR.clean(c.title, 200);
      if (title) link.appendChild(el('span', 'prrv-title', title));
      link.appendChild(el('span', 'prrv-headline', PRR.clean(c.headline, 120)));
      const sub = [PRR.clean(c.detail, 200), ago(c.at)].filter(Boolean).join(' ');
      if (sub) link.appendChild(el('span', 'prrv-sub', sub));
      link.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        ctx.open(address(c));
      });
      li.appendChild(link);
      return li;
    }

    function group(id, name, cards) {
      const section = el('section', 'prrv-group');
      const h = el('h2', 'prrv-h2');
      const button = el('button', 'prrv-toggle');
      button.type = 'button';
      button.dataset.key = 'group-' + id;
      const list = el('ul', 'prrv-list');
      list.id = 'prrv-' + id;
      cards.forEach((c) => list.appendChild(card(c)));
      const paint = () => {
        const shut = !!state.closed[id];
        list.hidden = shut;
        button.setAttribute('aria-expanded', String(!shut));
        button.replaceChildren(icon(shut ? RIGHT : DOWN), el('span', null, name), el('span', 'prrv-count', String(cards.length)));
      };
      button.setAttribute('aria-controls', list.id);
      button.addEventListener('click', () => { state.closed[id] = !state.closed[id]; paint(); });
      paint();
      h.appendChild(button);
      section.append(h, list);
      return section;
    }

    function render() {
      const focused = body.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      const board = state.board;
      const cards = (board && board.cards) || [];
      const error = board && NOT_READ[board.error];
      when.textContent = !board || error || !board.checked_at ? '' : 'Checked ' + ago(board.checked_at);
      refresh.setAttribute('aria-disabled', String(state.busy));
      refresh.dataset.busy = String(state.busy);

      let title = '';
      let rest = '';
      if (state.failed) title = state.failed;
      else if (error) {
        title = error[0];
        rest = board.checked_at ? 'Last checked ' + ago(board.checked_at) + '.' + (board.error === 'offline' ? '' : ' ' + error[1]) : error[1];
      }
      const said = title + ' ' + rest;
      if (notice.dataset.said !== said) {
        notice.dataset.said = said;
        if (title) warning(notice, title, rest);
        else notice.replaceChildren();
      }

      const parts = [];
      if (!board && !state.failed) {
        const loading = el('p', 'prrv-loading');
        loading.setAttribute('role', 'status');
        loading.append(el('span', 'prrv-spinner'), el('span', null, 'Checking GitHub'));
        parts.push(loading);
      } else if (board) {
        if (!error && !state.failed && !cards.some((c) => c.group === 'turn')) {
          parts.push(el('p', 'prrv-empty', 'Nothing needs you.'));
          if (!cards.length) parts.push(el('p', 'prrv-hint', 'Pull requests you have reviewed show here.'));
        }
        GROUPS.forEach(([id, name]) => {
          const mine = cards.filter((c) => c.group === id);
          if (mine.length) parts.push(group(id, name, mine));
        });
      }
      body.replaceChildren(...parts);
      if (focused) {
        const again = body.querySelector('[data-key="' + CSS.escape(focused) + '"]');
        if (again) again.focus({ preventScroll: true });
      }
    }

    async function seeTab() {
      const p = parse(ctx.currentUrl ? await ctx.currentUrl() : '');
      state.current = p ? keyOf(p.owner, p.repo, p.pr) : '';
    }

    async function load(fresh) {
      if (state.busy) return;
      state.busy = true;
      state.asked = Date.now();
      render();
      let reply;
      try {
        [reply] = await Promise.all([ctx.call('list_reviews', fresh ? { board: true, fresh: true } : { board: true }), seeTab()]);
      } catch (e) { reply = null; }
      state.busy = false;
      if (reply && reply.ok && Array.isArray(reply.cards)) {
        state.board = reply;
        state.failed = '';
      } else state.failed = ctx.words(reply);
      render();
    }

    refresh.addEventListener('click', () => load(true));
    input.addEventListener('input', () => { wrong.replaceChildren(); input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const p = parse(input.value);
      if (!p) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', wrong.id);
        warning(wrong, 'That is not a pull request link.');
        input.focus();
        return;
      }
      input.value = '';
      ctx.open(address(p));
    });

    const back = () => { if (document.visibilityState === 'visible' && Date.now() - state.asked > 5000) load(false); };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    setInterval(() => { if (document.visibilityState === 'visible') load(false); }, POLL);
    if (ctx.onTab) ctx.onTab(async () => { const was = state.current; await seeTab(); if (was !== state.current) render(); });
    load(false);
  }

  UI.reviews = { mount };
})();
