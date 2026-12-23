// The side panel's list of saved reviews, mounted once by the panel
// Text from a review is untrusted and reaches the page by textContent
(function () {
  'use strict';
  const PRR = self.PRR;
  const UI = (self.PRRUI = self.PRRUI || {});
  const PAGE = 20;                 // rows drawn at a time
  const BATCH = 20;                // reviews asked about per pr_state request: the helper's limit
  const MAX_CHECKED = 200;         // the newest reviews whose pull request is read from GitHub
  const REFRESH_MS = 5000;
  const ENDED = ['merged', 'closed'];
  const FILTERS = [['active', 'Active'], ['attention', 'Needs attention'], ['archived', 'Archived']];
  const EMPTY = {
    active: "There aren't any active reviews.",
    attention: "You're all caught up.",
    archived: "There aren't any archived reviews.",
    search: 'No results matched your search.',
    none: 'No saved reviews yet.'
  };
  const TEXT = {
    reading: 'Reading your reviews…',
    checking: 'Checking GitHub for merged and closed pull requests…',
    unread: 'GitHub could not be read, so merged, closed and changed pull requests are not shown. ',
    start: 'Ask for an AI review on a pull request.',
    hintOne: '1 review is for a pull request that is merged or closed.',
    hintMany: ' reviews are for pull requests that are merged or closed.',
    bulk: 'Archive all merged or closed',
    moved: 'New commits since this review'
  };
  const STYLE = [
    '.prrv-filters{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 8px}',
    '.prrv-filter{appearance:none;display:inline-flex;align-items:center;gap:6px;min-height:28px;padding:3px 10px;font:inherit;font-size:12px;font-weight:500;color:var(--prr-fg);background:var(--prr-btn-bg);border:1px solid var(--prr-border);border-radius:2em;cursor:pointer}',
    '.prrv-filter:hover{background:var(--prr-btn-hover)}',
    '.prrv-filter[aria-pressed="true"]{color:var(--prr-accent);background:var(--prr-accent-bg);border-color:var(--prr-accent)}',
    '.prrv-count{font-weight:400;color:var(--prr-fg-muted)}',
    '.prrv-filter[aria-pressed="true"] .prrv-count{color:inherit}',
    '.prrv-search{display:block;width:100%;min-height:32px;margin:0 0 8px;padding:5px 12px;font:inherit;font-size:14px;color:var(--prr-fg);background:var(--prr-bg);border:1px solid var(--prr-border);border-radius:var(--prr-radius)}',
    '.prrv-search::placeholder{color:var(--prr-fg-muted)}',
    '.prrv-note{margin:0 0 8px;font-size:12px;color:var(--prr-fg-muted);overflow-wrap:anywhere}',
    '.prrv-note:empty{display:none}',
    '.prrv-hint{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px;padding:8px 12px;font-size:12px;border:1px solid var(--prr-border);border-radius:var(--prr-radius);background:var(--prr-bg-subtle)}',
    '.prrv-hint[hidden]{display:none}',
    '.prrv-hint p{margin:0;overflow-wrap:anywhere}',
    '.prrv-list{margin:0;padding:0;list-style:none;border:1px solid var(--prr-border);border-radius:var(--prr-radius)}',
    '.prrv-row{display:flex;flex-direction:column;gap:4px;padding:12px;border-top:1px solid var(--prr-border-muted)}',
    '.prrv-row:first-child{border-top:0}',
    '.prrv-link{display:block;color:var(--prr-fg);overflow-wrap:anywhere}',
    '.prrv-link:hover{text-decoration:none}',
    '.prrv-link:hover .prrv-title{color:var(--prr-accent);text-decoration:underline}',
    '.prrv-repo{display:block;font-size:12px;color:var(--prr-fg-muted)}',
    '.prrv-title{display:block;font-weight:600}',
    '.prrv-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:12px;color:var(--prr-fg-muted)}',
    '.prrv-meta code{padding:0 4px;background:var(--prr-bg-inset);border-radius:4px;color:var(--prr-fg)}',
    '.prrv-actions{display:flex;justify-content:flex-end;margin-top:4px}',
    '.prrv-empty{margin:0;padding:24px 12px;text-align:center;color:var(--prr-fg-muted);border:1px solid var(--prr-border);border-radius:var(--prr-radius)}',
    '.prrv-empty small{display:block;margin-top:4px}',
    '.prrv-more{margin-top:12px}',
    '.prrv-error{margin:0 0 12px;color:var(--prr-danger);overflow-wrap:anywhere}'
  ].join('\n');

  function addStyles() {
    if (document.getElementById('prrv-style')) return;
    const style = document.createElement('style');
    style.id = 'prrv-style';
    style.textContent = STYLE;
    document.head.appendChild(style);
  }

  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const label = (r) => r.owner + '/' + r.repo + ' #' + r.pr;
  const prUrl = (r) => 'https://github.com/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/pull/' + r.pr;
  const escapeId = (text) => String(text).replace(/["\\]/g, '\\$&');
  const filterName = (key) => FILTERS.filter((f) => f[0] === key)[0][1];
  const failed = (reply) => (reply ? !reply.ok : true);
  const isPlainClick = (e) => (e.button === 0 ? ![e.metaKey, e.ctrlKey, e.shiftKey, e.altKey].some(Boolean) : false);

  function ago(iso) {
    const t = Date.parse(iso);
    if (!isFinite(t)) return '';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'just now';
    const units = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
    const unit = units.filter((u) => s >= u[0])[0];
    return plural(Math.floor(s / unit[0]), unit[1], unit[1] + 's') + ' ago';
  }

  // Why a review needs attention, from what GitHub says now: its head moved
  function movedHead(s, r) {
    if (!s.head_sha) return false;
    if (!r.head_sha) return false;
    return s.head_sha !== r.head_sha;
  }

  function mount(parent, ctx) {
    addStyles();
    const S = { rows: [], states: {}, filter: 'active', query: '', shown: PAGE, loaded: false, checking: false, checkError: '', error: '', gen: 0, lastLoad: 0, dead: false };
    const root = PRR.el('div', 'prrv');
    const heading = PRR.el('h1', 'prr-h1', 'Saved reviews');
    const group = PRR.el('div', 'prrv-filters');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Filter reviews');
    const search = PRR.el('input', 'prrv-search');
    search.type = 'search';
    search.placeholder = 'Search reviews';
    search.setAttribute('aria-label', 'Search reviews');
    search.autocomplete = 'off';
    search.spellcheck = false;
    const note = PRR.el('p', 'prrv-note');
    const live = PRR.el('p', 'prrui-sr');
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    const hint = PRR.el('div', 'prrv-hint');
    const body = PRR.el('div', 'prrv-body');
    root.append(heading, group, search, note, live, hint, body);
    parent.appendChild(root);

    const buttons = {};
    FILTERS.forEach(([key, name]) => {
      const b = PRR.el('button', 'prrv-filter');
      b.type = 'button';
      b.dataset.filter = key;
      b.appendChild(document.createTextNode(name));
      b.appendChild(PRR.el('span', 'prrv-count'));
      b.addEventListener('click', () => { S.filter = key; S.shown = PAGE; render(); say(summary()); });
      buttons[key] = b;
      group.appendChild(b);
    });

    const stale = (gen) => (S.dead ? true : gen !== S.gen);
    const stateOf = (r) => S.states[r.id] || null;
    const stateName = (r) => (stateOf(r) ? stateOf(r).state : '');
    const ended = (r) => ENDED.indexOf(stateName(r)) >= 0;
    const endedActive = (r) => (r.archived ? false : ended(r));
    function reasons(r) {
      const out = [];
      if (stateName(r) !== 'open') return out;
      if (r.archived) return out;
      if (movedHead(stateOf(r), r)) out.push(TEXT.moved);
      return out;
    }
    const needs = (r) => reasons(r).length > 0;
    function inFilter(r) {
      if (S.filter === 'archived') return r.archived;
      if (r.archived) return false;
      return S.filter === 'attention' ? needs(r) : true;
    }
    function matches(r) {
      const words = S.query.toLowerCase().split(/\s+/).filter(Boolean);
      const hay = [label(r), r.title, r.verdict, r.head_sha].join(' ').toLowerCase();
      return words.every((w) => hay.indexOf(w) >= 0);
    }
    const visible = () => S.rows.filter((r) => inFilter(r)).filter((r) => matches(r));
    const counts = () => ({
      active: S.rows.filter((r) => !r.archived).length,
      archived: S.rows.filter((r) => r.archived).length,
      attention: S.checking ? null : S.rows.filter((r) => needs(r)).length
    });
    function summary() {
      return plural(visible().length, 'review', 'reviews') + ' in ' + filterName(S.filter) + (S.query ? ' matching your search' : '') + '.';
    }
    function say(text) {
      live.textContent = '';
      setTimeout(() => { if (!S.dead) live.textContent = text; }, 30);
    }

    // The list is drawn again on every change, so the focused control is found again by what it is
    function focusKey() {
      const a = document.activeElement;
      const inside = a ? root.contains(a) : false;
      if (!inside) return null;
      const li = a.closest('li[data-id]');
      return li ? { id: li.dataset.id, kind: a.dataset.kind || '' } : { filter: a.dataset.filter || '', kind: a.dataset.kind || '' };
    }
    function restoreFocus(key) {
      if (!key) return;
      let target = null;
      if (key.id) target = body.querySelector('li[data-id="' + escapeId(key.id) + '"] [data-kind="' + key.kind + '"]');
      else if (key.filter) target = buttons[key.filter];
      else if (key.kind) target = root.querySelector('[data-kind="' + key.kind + '"]');
      if (target) target.focus();
    }

    function drawMeta(r) {
      const meta = PRR.el('div', 'prrv-meta');
      const verdict = PRR.clean(r.verdict, 40);
      if (verdict) {
        const pill = PRR.el('span', 'prrui-pill', verdict);
        if (/approve/i.test(verdict)) pill.dataset.tone = 'success';
        else if (/request/i.test(verdict)) pill.dataset.tone = 'danger';
        meta.appendChild(pill);
      }
      meta.appendChild(PRR.el('span', '', plural(r.findings, 'finding', 'findings')));
      if (r.head_sha) {
        const code = PRR.el('code', '', r.head_sha.slice(0, 7));
        code.title = 'Head commit ' + r.head_sha;
        meta.appendChild(code);
      }
      const when = ago(r.created_at);
      if (when) {
        const time = PRR.el('time', '', when);
        time.dateTime = r.created_at;
        time.title = r.created_at;
        meta.appendChild(time);
      }
      return meta;
    }

    function drawFlags(r) {
      const flags = PRR.el('div', 'prrv-meta');
      const tags = [];
      if (stateName(r) === 'merged') tags.push(['Merged', 'accent']);
      if (stateName(r) === 'closed') tags.push(['Closed', 'danger']);
      reasons(r).forEach((text) => tags.push([text, 'attention']));
      tags.forEach(([text, tone]) => { const p = PRR.el('span', 'prrui-pill', text); p.dataset.tone = tone; flags.appendChild(p); });
      return tags.length ? flags : null;
    }

    function drawRow(r) {
      const li = PRR.el('li', 'prrv-row');
      li.dataset.id = r.id;
      const link = PRR.el('a', 'prrv-link');
      link.href = prUrl(r);
      link.dataset.kind = 'link';
      link.appendChild(PRR.el('span', 'prrv-repo', label(r)));
      link.appendChild(PRR.el('span', 'prrv-title', PRR.clean(r.title, 300) || 'Untitled pull request'));
      link.addEventListener('click', (e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        ctx.open(link.href);
      });
      li.appendChild(link);
      li.appendChild(drawMeta(r));
      const flags = drawFlags(r);
      if (flags) li.appendChild(flags);
      const actions = PRR.el('div', 'prrv-actions');
      const button = PRR.el('button', 'prrui-btn', r.archived ? 'Restore' : 'Archive');
      button.type = 'button';
      button.dataset.kind = 'action';
      button.setAttribute('aria-label', (r.archived ? 'Restore the review of ' : 'Archive the review of ') + label(r));
      button.addEventListener('click', () => setArchived([r.id], !r.archived));
      actions.appendChild(button);
      li.appendChild(actions);
      return li;
    }

    function drawHint() {
      hint.replaceChildren();
      const ids = S.rows.filter((r) => endedActive(r));
      const show = S.filter === 'active' ? ids.length > 0 : false;
      hint.hidden = !show;
      if (!show) return;
      const said = ids.length === 1 ? TEXT.hintOne : ids.length + TEXT.hintMany;
      hint.appendChild(PRR.el('p', '', said));
      const b = PRR.el('button', 'prrui-btn', TEXT.bulk);
      b.type = 'button';
      b.dataset.kind = 'bulk';
      b.addEventListener('click', () => setArchived(ids.map((r) => r.id), true));
      hint.appendChild(b);
    }

    function drawEmpty() {
      const text = S.query ? EMPTY.search : (S.rows.length ? EMPTY[S.filter] : EMPTY.none);
      const empty = PRR.el('p', 'prrv-empty', text);
      if (!S.rows.length) empty.appendChild(PRR.el('small', '', TEXT.start));
      body.appendChild(empty);
    }

    function drawBody() {
      body.replaceChildren();
      if (!S.loaded) { body.appendChild(PRR.el('p', 'prrv-note', TEXT.reading)); return; }
      if (S.error) {
        body.appendChild(PRR.el('p', 'prrv-error', S.error));
        const retry = PRR.el('button', 'prrui-btn', 'Try again');
        retry.type = 'button';
        retry.dataset.kind = 'retry';
        retry.addEventListener('click', () => load(true));
        body.appendChild(retry);
        return;
      }
      const list = visible();
      if (!list.length) { drawEmpty(); return; }
      const ul = PRR.el('ul', 'prrv-list');
      ul.setAttribute('role', 'list');
      ul.setAttribute('aria-label', filterName(S.filter) + ' reviews');
      list.slice(0, S.shown).forEach((r) => ul.appendChild(drawRow(r)));
      body.appendChild(ul);
      if (list.length <= S.shown) return;
      const more = PRR.el('button', 'prrui-btn prrv-more', 'Show more');
      more.type = 'button';
      more.dataset.kind = 'more';
      more.title = plural(list.length - S.shown, 'more review', 'more reviews');
      more.addEventListener('click', () => {
        const first = S.shown;
        S.shown += PAGE;
        render();
        const rows = body.querySelectorAll('li .prrv-link');
        if (rows[first]) rows[first].focus();
      });
      body.appendChild(more);
    }

    function render() {
      const key = focusKey();
      const c = counts();
      FILTERS.forEach(([name]) => {
        buttons[name].setAttribute('aria-pressed', String(S.filter === name));
        buttons[name].lastChild.textContent = c[name] == null ? '' : String(c[name]);
      });
      note.textContent = S.checking ? TEXT.checking : S.checkError;
      drawHint();
      drawBody();
      restoreFocus(key);
    }

    // Talking to the helper
    async function checkStates(gen) {
      const ids = S.rows.filter((r) => !r.archived).slice(0, MAX_CHECKED).map((r) => r.id);
      S.checking = ids.length > 0;
      S.checkError = '';
      render();
      for (let i = 0; i < ids.length; i += BATCH) {
        const reply = await ctx.call('pr_state', { review_ids: ids.slice(i, i + BATCH) });
        if (stale(gen)) return;
        if (failed(reply)) { S.checkError = TEXT.unread + ctx.words(reply); break; }
        Object.assign(S.states, reply.states || {});
        if (i + BATCH < ids.length) render();
      }
      S.checking = false;
      render();
    }

    async function load(force) {
      const recent = Date.now() - S.lastLoad < REFRESH_MS;
      if (force ? false : recent) return;
      S.lastLoad = Date.now();
      const gen = ++S.gen;
      const reply = await ctx.call('all_reviews', {});
      if (stale(gen)) return;
      S.loaded = true;
      S.checking = false;
      if (failed(reply)) {
        S.error = ctx.words(reply);
        render();
        return;
      }
      S.error = '';
      S.rows = Array.isArray(reply.reviews) ? reply.reviews : [];
      render();
      checkStates(gen);
    }

    async function setArchived(ids, flag) {
      const key = focusKey();
      const before = Array.from(body.querySelectorAll('li[data-id]')).map((li) => li.dataset.id);
      const at = key ? before.indexOf(key.id || '') : -1;
      const reply = await ctx.call('archive', { review_ids: ids, archived: flag });
      if (S.dead) return;
      if (failed(reply)) { note.textContent = ctx.words(reply); return; }
      const done = new Set(reply.done || []);
      S.rows.forEach((r) => { if (done.has(r.id)) r.archived = flag; });
      const missed = (reply.failed || []).length;
      note.textContent = missed ? plural(missed, 'review', 'reviews') + ' could not be ' + (flag ? 'archived' : 'restored') + '.' : '';
      render();
      say((flag ? 'Archived ' : 'Restored ') + (done.size === 1 ? 'the review' : plural(done.size, 'review', 'reviews')) + '. ' + summary());
      // The row the person was on has left this filter: focus its neighbour so the keyboard stays in the list
      const actions = Array.from(body.querySelectorAll('li[data-id] [data-kind="action"]'));
      const next = at >= 0 ? actions[Math.min(at, actions.length - 1)] : actions[0];
      (next || buttons[S.filter]).focus();
    }

    search.addEventListener('input', () => { S.query = search.value; S.shown = PAGE; render(); say(summary()); });
    search.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!search.value) return;
      search.value = '';
      S.query = '';
      S.shown = PAGE;
      render();
    });

    // Read again when the person comes back to this window or opens the panel again
    function again() {
      if (S.dead) return;
      if (document.hidden) return;
      load(false);
    }
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);

    render();
    load(true);
    return {
      update() { load(true); },
      destroy() {
        S.dead = true;
        window.removeEventListener('focus', again);
        document.removeEventListener('visibilitychange', again);
        root.remove();
      }
    };
  }

  UI.reviews = { mount };
})();
