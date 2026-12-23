// The AI review row: drawn like one of GitHub's own reviewer rows, on the Conversation page and at the top of the side panel.
// Contract: PRRUI.reviewerRow = { mount(parent, ctx) -> { update(data), destroy(), element } }; ctx has pr and call, and may have words, copy, open, head, pageUser, pollMs. The returned row also has reread().
(function (root) {
  'use strict';
  const PRR = root.PRR;
  const UI = (root.PRRUI = root.PRRUI || {});
  const STYLE_ID = 'prr-rr-style';
  const POLL_MS = 5000;
  const SOON_MS = 4000;
  const ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAABmJLR0QA/wD/AP+gvaeTAAADjklEQVRYhcWXX2hbVRzHP+f+2V1I0xbr4jrRKal1qOBWR/cyHVKf7AIW6oqyIkb8U7XdHiYVH/awp8k2FqijimxKFbESnCNTfNgeRgvOQluUPbSpYaxg13UTTNLQ3twkx4csWWmS5V6bbt+ny/n97vl+z+/8zu93jmAFfIfmvemU1oeQ7cATgJvqIAlEQPys6emB6PHNC3mDyH88emDhVYE4DXiqRFoOCSlkYDboDRUE3CYfXilonSGlkPtmg96Q8B2a96Yt9S/Wf+WrEdez6SYlndL67gM5QK2lar0aityLLLa+sG0DTz+sVoXpyt9pRqasYoNkr4bEt3r8+W06Q+/VVoU8j+7BGCPTRSKaNKBm9WjLVh2AJz/6B9MqER4HMHTB9LEGWh7TSwnwKKV+ErfPwlrJV84hypyvkgLuBiGgY6dBY/2dXxvrFTp2GmVJ7gZHAlQFjnbVcHK/h1afXhjf5dM5ud/D0a4aVIdL0uw66ioEuz20bzcYvLjEuXGzYPtp3KSxXqHf7+YBt8KHQwnb22dLr9sQfPVuHS8/a3DkbJJPw8kin8GLSxw5m+SlZzZw+u1a3Ia9/bAlwL/DYHezTmhsmTOXlsr6nbm0RGhsmd3NOv4dRvUEhCdNRiMWna0bCexxlfUL7HHR2bqR0YhFeNIs6+dYQNKUvPlFjF/+MDnc4abfX9yle9pcHO5wc+FKire+jJM07eWA7SS0MtA3lGBxWdLT5mJqLl1IxFeeM+j3uxm+vMwnPyySydqd1YEAgEwWPh5e5LcZi7Honar2e9Ti4DcJzk2YSIe1y5EAAClzx24lrv+bLRqzi5I5kF+Foa/9fpKfo1xkSkZg4louvNPHGoBc6A9+myA8kVul7yGVr9+p5ZEG++16/GqJdlxOwMiURfdgjF1NOqoi6Glz4fOqBfLvP6hDkis+lZDJSi7PWIxGHAgAGJm2Cu2zpy139h/fpPLd+3UIAa+fijEzn6kooBJsJ6HPqzLcWwdA12cxojfWTg42C9HVmxn8LQYCeO1U9cghF4EEFS6lb3we58WndH79M8WNmIMqUxlxsfXAzUlgezVndYBJBcT5+0SOgLCi6ekBcttwrxFLadaAEj2+eUEKGYBSr4N1g0SIwNyJLbcUgNmgNySF3AfE7wF5DCE6rwUf/BFWPUabeq9vslStF0k70EyJN8P/xCIQEXA+pVkDcye23Mob/gOjTTXpPz3SUQAAAABJRU5ErkJggg==';
  const REFUSED = {
    'busy-pr': 'A review of this pull request is already running.',
    'busy-total': 'Three reviews are already running. Wait for one to finish.',
    'no-claude': 'The AI reviewer could not be started on this machine.',
    'no-command': 'No AI reviewer is set up. See Preferences.',
    'no-clone': 'No local copy of this repository was found. Clone it, then try again.'
  };
  const LIGHT = '--prr-rr-fg:#1f2328;--prr-rr-muted:#59636e;--prr-rr-border:#d1d9e0;--prr-rr-btn:#f6f8fa;--prr-rr-btn-hover:#eff2f5;--prr-rr-danger:#d1242f;--prr-rr-focus:#0969da;--prr-rr-warn:#bc4c00;--prr-rr-warn-bg:#fff1e5;--prr-rr-ok:#1a7f37;--prr-rr-ok-bg:#dafbe1;--prr-rr-neutral-bg:#818b981f;--prr-rr-link:#0969da;';
  const DARK = '--prr-rr-fg:#f0f6fc;--prr-rr-muted:#9198a1;--prr-rr-border:#3d444d;--prr-rr-btn:#212830;--prr-rr-btn-hover:#262c36;--prr-rr-danger:#f85149;--prr-rr-focus:#4493f8;--prr-rr-warn:#f0883e;--prr-rr-warn-bg:#db6d281a;--prr-rr-ok:#3fb950;--prr-rr-ok-bg:#2ea04326;--prr-rr-neutral-bg:#656c7633;--prr-rr-link:#4493f8;';
  const CSS = [
    '.prr-rr-answer{white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto;font-family:inherit}',
    ':root{' + LIGHT + '}',
    ':root[data-color-mode="dark"]{' + DARK + '}',
    '@media (prefers-color-scheme:dark){:root[data-color-mode="auto"],:root:not([data-color-mode]){' + DARK + '}}',
    '.prr-rr{box-sizing:border-box;margin:8px 0 0;font:12px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;color:var(--fgColor-default,var(--prr-rr-fg))}',
    '.prr-rr *{box-sizing:border-box}',
    '.prr-rr-main{display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
    '.prr-rr-avatar{flex:none;width:20px;height:20px;border-radius:50%;box-shadow:0 0 0 1px var(--borderColor-default,var(--prr-rr-border))}',
    '.prr-rr-text{flex:1 1 140px;min-width:0}',
    '.prr-rr-name{display:block;font-weight:600}',
    '.prr-rr-state{color:var(--fgColor-muted,var(--prr-rr-muted));overflow-wrap:anywhere}',
    '.prr-rr-pill{display:inline-block;padding:0 7px;border:1px solid var(--borderColor-default,var(--prr-rr-border));border-radius:2em;font-weight:500;line-height:18px;white-space:nowrap}',
    '.prr-rr-pill[data-tone="warn"]{color:var(--fgColor-severe,var(--prr-rr-warn));background:var(--bgColor-severe-muted,var(--prr-rr-warn-bg));border-color:var(--borderColor-severe-muted,var(--prr-rr-warn))}',
    '.prr-rr-pill[data-tone="ok"]{color:var(--fgColor-success,var(--prr-rr-ok));background:var(--bgColor-success-muted,var(--prr-rr-ok-bg));border-color:transparent}',
    '.prr-rr-pill[data-tone="neutral"]{background:var(--bgColor-neutral-muted,var(--prr-rr-neutral-bg));border-color:transparent}',
    '.prr-rr-controls{display:flex;flex:none;gap:4px}',
    '.prr-rr-btn{appearance:none;min-height:28px;padding:0 12px;border:1px solid var(--button-default-borderColor-rest,var(--prr-rr-border));border-radius:6px;background:var(--button-default-bgColor-rest,var(--prr-rr-btn));color:var(--fgColor-default,var(--prr-rr-fg));font:inherit;font-weight:500;cursor:pointer;white-space:nowrap}',
    '.prr-rr-btn:hover{background:var(--button-default-bgColor-hover,var(--prr-rr-btn-hover))}',
    '.prr-rr-btn[disabled]{opacity:.6;cursor:default}',
    '.prr-rr-btn:focus-visible,.prr-rr-link:focus-visible{outline:2px solid var(--focus-outlineColor,var(--prr-rr-focus));outline-offset:1px}',
    '.prr-rr-icon{width:28px;padding:0;font-size:14px;line-height:1}',
    '.prr-rr-links{display:flex;flex-wrap:wrap;gap:4px 12px;margin:4px 0 0 28px;padding:0;list-style:none}',
    '.prr-rr-link{display:inline-block;padding:4px 0;color:var(--fgColor-accent,var(--prr-rr-link));text-decoration:none}.prr-rr-link:hover{text-decoration:underline}',
    '.prr-rr-line{margin:4px 0 0 28px;color:var(--fgColor-muted,var(--prr-rr-muted));overflow-wrap:anywhere}',
    '.prr-rr-text .prr-rr-line{margin:2px 0 0}',
    '.prr-rr-line.prr-rr-error{color:var(--fgColor-danger,var(--prr-rr-danger))}',
    '.prr-rr code{padding:.2em .4em;font:11px ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;background:var(--bgColor-neutral-muted,var(--prr-rr-neutral-bg));border-radius:6px}',
    '.prr-rr-findings{margin:4px 0 0 28px;padding:0;list-style:none;overflow-wrap:anywhere}.prr-rr-findings li{padding:6px 0;border-top:1px solid var(--borderColor-default,var(--prr-rr-border))}.prr-rr-findings p{margin:4px 0 0}',
    '.prr-rr-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}'
  ].join('');

  function addStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head ?? document.documentElement).appendChild(style);
  }

  const el = (tag, className, text) => PRR.el(tag, className, text);
  const asValue = (value) => (typeof value === 'function' ? value() : value);

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* the page may not have focus */ }
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch (e) { done = false; }
    area.remove();
    return done;
  }

  function mount(parent, ctx) {
    addStyle();
    const pr = ctx.pr;
    const state = { status: null, info: null, started: false, startedIso: '', busy: false, error: '', needDetail: true, infoAsked: false, ticking: false, gone: false, timer: 0, signature: '', said: '', pending: { count: null, unavailable: '' }, pendingFor: '', asked: 0, open: false, findings: null };
    const root = el('div', 'prr-rr');
    root.setAttribute('data-prr-row', 'claude');
    const main = el('div', 'prr-rr-main');
    const avatar = el('img', 'prr-rr-avatar');
    avatar.src = ICON;
    avatar.alt = '';
    avatar.width = 20;
    avatar.height = 20;
    const text = el('div', 'prr-rr-text');
    const line = el('div', 'prr-rr-state');
    const why = el('div');   // the grey line: under the state, above the button when a narrow column wraps it
    text.append(el('span', 'prr-rr-name', 'AI review'), line, why);
    const controls = el('div', 'prr-rr-controls');
    main.append(avatar, text, controls);
    const extra = el('div', 'prr-rr-extra');
    const live = el('div', 'prr-rr-sr');
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    root.append(main, extra, live);
    parent.appendChild(root);

    const words = ctx.words ?? ((reply) => PRR.clean(reply.detail, 200));
    const pollMs = ctx.pollMs ?? POLL_MS;
    const headNow = () => String(asValue(ctx.head) ?? '');
    const userNow = () => String(asValue(ctx.pageUser) ?? '');
    const target = () => ({ owner: pr.owner, repo: pr.repo, pr: pr.pr });
    const input = () => ({ status: state.status, info: state.info, pageUser: userNow(), head: headNow(), pr, started: state.started, pending: state.pending });
    const view = () => UI.reviewerState.compute(input());

    function button(spec, onClick) {
      const isIcon = spec.kind === 'icon';
      const b = el('button', isIcon ? 'prr-rr-btn prr-rr-icon' : 'prr-rr-btn', isIcon ? '↻' : spec.label);
      b.type = 'button';
      b.setAttribute('aria-label', spec.aria);
      b.dataset.prrAction = spec.id;
      if (state.busy) b.disabled = true;
      b.addEventListener('click', (event) => { if (event.isTrusted) onClick(b); });
      return b;
    }

    function link(item) {
      const a = el('a', 'prr-rr-link', item.text);
      a.href = item.href;
      if (typeof ctx.open === 'function') a.addEventListener('click', (event) => { event.preventDefault(); ctx.open('https://github.com' + item.href); });
      return a;
    }

    function stateLine(v) {
      line.replaceChildren();
      if (v.key !== 'reviewed') { PRR.inline(line, v.text); return; }
      line.appendChild(document.createTextNode(v.pill ? 'Reviewed: ' : 'Reviewed'));
      if (!v.pill) return;
      const pill = el('span', 'prr-rr-pill', v.pill.text);
      pill.dataset.tone = v.pill.tone;
      line.appendChild(pill);
    }

    function details(v) {
      extra.replaceChildren();
      why.replaceChildren();
      if (v.reason && v.reason !== state.error) why.appendChild(PRR.inline(el('p', 'prr-rr-line'), v.reason));
      if (v.unread) {
        const unread = el('p', 'prr-rr-line', 'Could not read your comments from GitHub ');
        unread.appendChild(button({ id: 'reread', label: 'Try again', aria: 'Try again: read your comments from GitHub' }, () => readPending()));
        extra.appendChild(unread);
      }
      if (state.open && v.control && v.control.id === 'findings') extra.appendChild(findingList());
      // The reviewer's own words, as text and never as markup.
      if (state.answerOpen && v.answer) extra.appendChild(el('pre', 'prr-rr-line prr-rr-answer', v.answer));
      if (state.error) {
        const err = PRR.inline(el('p', 'prr-rr-line prr-rr-error'), state.error);
        err.setAttribute('role', 'alert');
        extra.appendChild(err);
      }
      if (v.links.length) {
        const list = el('ul', 'prr-rr-links');
        v.links.forEach((item) => { const li = el('li'); li.appendChild(link(item)); list.appendChild(li); });
        extra.appendChild(list);
      }
      v.notes.forEach((note) => extra.appendChild(el('p', 'prr-rr-line', note)));
    }

    function actions(v) {
      controls.replaceChildren();
      if (v.control) controls.appendChild(button(v.control, (b) => act(v.control.id, b)));
      if (v.second) controls.appendChild(button(v.second, (b) => act(v.second.id, b)));
    }

    function render() {
      const v = view();
      const signature = JSON.stringify([v, state.busy, state.error, state.open, state.findings, state.answerOpen]);
      if (signature === state.signature) return;
      state.signature = signature;
      const hadFocus = root.contains(document.activeElement);
      root.dataset.prrState = v.key;
      stateLine(v);
      details(v);
      actions(v);
      const first = controls.querySelector('button');
      if (hadFocus) { if (first) first.focus(); }
      const said = v.reason ? v.text + '. ' + v.reason : v.text;
      if (said !== state.said) { state.said = said; live.textContent = said; }
    }

    function fetchStatus(wantDetail) {
      const fields = Object.assign(target(), { head: headNow() });
      if (wantDetail) fields.detail = true;
      return ctx.call('review_status', fields);
    }

    function keepDetail(next) {
      const before = state.status ? state.status.review : null;
      const now = next.review;
      if (!before) return next;
      if (!now) return next;
      if (before.id !== now.id) return next;
      if (now.decision === undefined) { now.decision = before.decision; now.rules = before.rules; }
      return next;
    }

    async function loadInfo() {
      state.infoAsked = true;
      const reply = await ctx.call('github_info', target());
      if (state.gone) return;
      state.info = reply;
      render();
    }

    function settle(next) {
      const wasRunning = state.status ? Boolean(state.status.running) : false;
      if (next.running) state.started = false;
      const finishedSince = next.last ? next.last.started_at >= state.startedIso : false;
      if (state.started) { if (finishedSince) state.started = false; }
      if (wasRunning) { if (!next.running) { state.needDetail = true; state.infoAsked = false; } }
    }

    async function tick(force) {
      if (state.gone) return;
      if (state.ticking) return;
      if (document.hidden) { if (!force) return; }
      state.ticking = true;
      try {
        const wantDetail = state.needDetail;
        const reply = await fetchStatus(wantDetail);
        if (state.gone) return;
        if (reply.ok) {
          settle(reply);
          state.status = keepDetail(reply);
          if (wantDetail) state.needDetail = false;
          if (!state.infoAsked) loadInfo();
          if (state.needDetail) setTimeout(() => tick(true), 0);
          // Read GitHub again when the review shown or what adding came to changes.
          const review = reply.review;
          const key = review ? JSON.stringify([review.id, reply.comments]) : '';
          if (key !== state.pendingFor) {
            if (!review || state.pendingFor.split(',')[0] !== key.split(',')[0]) { state.pending = { count: null, unavailable: '' }; state.open = false; state.findings = null; }
            state.pendingFor = key;
            readPending();
          }
        } else state.status = reply;
        render();
      } finally { state.ticking = false; }
    }

    function schedule() {
      clearTimeout(state.timer);
      state.timer = setTimeout(() => { tick(false).finally(() => { if (!state.gone) schedule(); }); }, pollMs);
    }

    async function startReview(opener) {
      const lines = UI.reviewerState.confirmLines(input(), view());
      const yes = await UI.confirm.ask({ title: 'Start an AI review of this pull request?', lines, confirmLabel: 'Review', opener });
      if (!yes) return;
      state.busy = true;
      state.error = '';
      render();
      const reply = await ctx.call('start_review', target());
      state.busy = false;
      if (!reply.ok) state.error = words(reply);
      else if (reply.started === false) state.error = (['prompt', 'no-clone', 'moved'].includes(reply.reason) && reply.message ? PRR.clean(reply.message, 300) : REFUSED[reply.reason]) ?? 'The review did not start.';
      else {
        state.started = true;
        state.startedIso = new Date(Date.now() - SOON_MS).toISOString().slice(0, 19) + 'Z';
        state.needDetail = true;
      }
      render();
      tick(true);
    }

    async function cancelReview() {
      state.busy = true;
      render();
      const reply = await ctx.call('cancel_review', target());
      state.busy = false;
      state.started = false;
      state.error = reply.ok ? '' : words(reply);
      state.needDetail = true;
      render();
      tick(true);
    }

    // Every comment in the pending review now, read from GitHub without the helper's 20-second keep.
    async function readPending() {
      const review = state.status ? state.status.review : null;
      if (!review) return;
      const mine = ++state.asked;
      const reply = await ctx.call('pending_comments', Object.assign(target(), { review_id: review.id, fresh: true }));
      if (state.gone || mine !== state.asked) return;
      const unavailable = reply.ok ? String(reply.unavailable || '') : String(reply.state);
      state.pending = { count: !unavailable && Number.isInteger(reply.total) ? reply.total : null, unavailable };
      render();
    }

    async function readFindings() {
      const review = state.status ? state.status.review : null;
      if (!review) return;
      state.open = !state.open;
      state.error = '';
      render();
      if (!state.open || state.findings) return;
      const found = [];
      let offset = 0;
      for (let pages = 0; pages < 50 && offset != null; pages++) {
        const page = await ctx.call('get_review', { review_id: review.id, offset });
        if (!page.ok) { state.error = words(page); state.open = false; render(); return; }
        found.push(...page.findings);
        state.leftOut = page.left_out || 0;
        offset = page.next;
      }
      state.findings = found;
      render();
    }

    function findingList() {
      const list = el('ul', 'prr-rr-findings');
      if (!state.findings) list.appendChild(el('li', '', 'Reading the findings…'));
      else if (!state.findings.length) list.appendChild(el('li', '', 'No findings.'));
      (state.findings ?? []).forEach((f) => {
        const li = el('li');
        if (f.path) li.appendChild(el('code', '', PRR.clean(f.line ? f.path + ':' + f.line : String(f.path), 200)));
        li.appendChild(PRR.paragraphs(el('div'), f.body || f.headline || f.summary || ''));
        list.appendChild(li);
      });
      if (state.findings && state.leftOut) {
        const count = state.leftOut === 1 ? '1 finding is' : state.leftOut + ' findings are';
        list.appendChild(el('li', '', count + ' not shown: the review file has a mistake there.'));
      }
      return list;
    }

    async function copyDetails() {
      const last = state.status ? state.status.last : null;
      const v = view();
      const lines = [v.text, v.reason].concat(last ? last.log_tail : []).filter(Boolean);
      const done = await (ctx.copy ? ctx.copy(lines.join('\n')) : copyText(lines.join('\n')));
      live.textContent = done ? 'Copied the details.' : 'Copying was blocked.';
    }

    function act(id, opener) {
      if (id === 'cancel') return cancelReview();
      if (id === 'findings') return readFindings();
      if (id === 'copy') return copyDetails();
      if (id === 'answer') { state.answerOpen = !state.answerOpen; return render(); }
      if (id === 'prompt') return chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS });
      return startReview(opener);
    }

    function onVisible() { if (!document.hidden) { tick(false); readPending(); } }
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    render();
    tick(true);
    schedule();

    return {
      element: root,
      reread: readPending,
      update() { state.needDetail = true; tick(true); },
      destroy() {
        state.gone = true;
        clearTimeout(state.timer);
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('focus', onVisible);
        root.remove();
      }
    };
  }

  UI.reviewerRow = { mount };
})(self);
