// The AI review row: drawn like one of GitHub's own reviewer rows, on the Conversation page.
// Contract: PRRUI.reviewerRow = { mount(parent, ctx) -> { update(data), destroy(), element } }; ctx has pr and call, and may have words, copy, open, head, pageUser, pollMs, newCommits, changes. The returned row also has reread() and redraw().
type PrrRowReply = PrrStatus & PrrStartReply & {
  total?: number;
  unavailable?: unknown;
  cancelled?: boolean;
  latest?: string;                              // the id of the agent's newest run
  findings?: PrrRowFinding[];
  next?: number | null;
};
interface PrrRowFinding { not_added?: unknown; path?: string | null; line?: number | null; body?: string | null; headline?: string | null }
interface PrrRowContext {
  pr: { owner: string; repo: string; pr: number | string };
  call(op: string, fields: Record<string, unknown>): Promise<PrrRowReply>;
  words?: ((reply: PrrStartReply) => string) | null;
  copy?: ((text: string) => boolean | Promise<boolean>) | null;
  open?: ((address: string) => void) | null;
  head?: unknown;
  pageUser?: unknown;
  pollMs?: number | null;
  newCommits?: (() => { forced?: boolean } | null) | null;
  changes?: PrrStateInput['changes'];
  ended?: (() => void) | null;
}
interface PrrRowState {
  status: PrrRowReply | null;
  info: PrrRowReply | null;
  started: boolean;
  startedIso: string;
  startedId: string;
  busy: boolean;
  error: string;
  needDetail: boolean;
  infoAsked: boolean;
  infoMisses: number;
  ticking: boolean;
  gone: boolean;
  timer: number | ReturnType<typeof setTimeout>;
  signature: string;
  said: string;
  pending: { count: number | null; unavailable: string };
  pendingFor: string;
  asked: number;
  paced: boolean;
  reading: boolean;
  readAt: number;
  copied: string;
  fix?: string;                                 // why it did not work, when Preferences can put it right
  misses: number;
  drawn: string;
  had?: string;
}
interface PrrRow { element: HTMLDivElement; reread(): Promise<void>; redraw(): void; update(data?: unknown): void; destroy(): void }
interface PrrReviewerRow { mount(parent: Element, ctx: PrrRowContext): PrrRow }
interface PrrUi { reviewerRow: PrrReviewerRow }

(function (root: typeof globalThis) {
  'use strict';
  const PRR = root.PRR;
  const UI = (root.PRRUI = root.PRRUI || {});
  const STYLE_ID = 'prr-rr-style';
  const POLL_MS = 5000;
  const SOON_MS = 4000;
  const IDLE_TIMES = 12;   // with nothing running, ask a twelfth as often
  const FRESH_MS = 2000;
  const LIGHT = '--prr-rr-fg:#1f2328;--prr-rr-muted:#59636e;--prr-rr-border:#d1d9e0;--prr-rr-btn:#f6f8fa;--prr-rr-btn-hover:#eff2f5;--prr-rr-btn-active:#e6eaef;--prr-rr-danger:#d1242f;--prr-rr-focus:#0969da;--prr-rr-warn:#bc4c00;--prr-rr-neutral-bg:#818b981f;--prr-rr-link:#0969da;';
  const DARK = '--prr-rr-fg:#f0f6fc;--prr-rr-muted:#9198a1;--prr-rr-border:#3d444d;--prr-rr-btn:#212830;--prr-rr-btn-hover:#262c36;--prr-rr-btn-active:#2a313c;--prr-rr-danger:#f85149;--prr-rr-focus:#4493f8;--prr-rr-warn:#f0883e;--prr-rr-neutral-bg:#656c7633;--prr-rr-link:#4493f8;';
  const CSS = [
    ':root{' + LIGHT + '}',
    ':root[data-color-mode="dark"]{' + DARK + '}',
    '@media (prefers-color-scheme:dark){:root[data-color-mode="auto"],:root:not([data-color-mode]){' + DARK + '}}',
    '.prr-rr[hidden]{display:none}',
    '.prr-rr{box-sizing:border-box;margin:var(--base-size-8, 8px) 0 0;font:12px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;color:var(--fgColor-default,var(--prr-rr-fg))}',
    '.prr-rr *{box-sizing:border-box}',
    '.prr-rr-main{display:grid;grid-template-columns:20px minmax(0,1fr) auto;column-gap:var(--base-size-8, 8px);align-items:start}',
    '.prr-rr-avatar{grid-column:1;grid-row:1;width:20px;height:20px;border-radius:50%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:var(--bgColor-success-emphasis,#1f883d);color:var(--fgColor-onEmphasis,#fff)}',
    '.prr-rr-avatar svg{width:14px;height:14px;fill:currentColor}',
    // the buttons sit level with the name, so the words below have the whole width
    '.prr-rr-text{display:contents}.prr-rr-text>*{grid-column:2/-1;min-width:0}',
    '.prr-rr-text>.prr-rr-name{grid-column:2;grid-row:1;display:block;font-weight:600;line-height:20px;white-space:nowrap}',
    '.prr-rr-state{color:var(--fgColor-muted,var(--prr-rr-muted));overflow-wrap:anywhere}',
    '.prr-rr-state>svg{vertical-align:-3px;fill:currentColor}',
    '.prr-rr[data-prr-state="failed"] .prr-rr-state,.prr-rr[data-prr-state="unreadable"] .prr-rr-state{color:var(--fgColor-danger,var(--prr-rr-danger))}',
    '.prr-rr[data-prr-state="partial"] .prr-rr-state{color:var(--fgColor-severe,var(--prr-rr-warn))}',
    '.prr-rr-pill{display:inline-block;padding:0 7px;border:1px solid var(--borderColor-default,var(--prr-rr-border));border-radius:2em;font-weight:500;line-height:18px;white-space:nowrap}',
    '.prr-rr-pill[data-tone="neutral"]{background:var(--bgColor-neutral-muted,var(--prr-rr-neutral-bg));border-color:transparent}',
    '.prr-rr-controls{grid-column:3;grid-row:1;display:flex;gap:var(--base-size-8, 8px);margin:-4px 0 0}.prr-rr-controls:empty{display:none}',
    // a verdict pill is a box under the buttons, so it keeps the 8px between boxes
    '.prr-rr-main:has(.prr-rr-pill)>.prr-rr-controls{margin-bottom:var(--base-size-8, 8px)}',
    '.prr-rr-btn{appearance:none;min-height:28px;padding:0 var(--base-size-12, 12px);border:1px solid var(--button-default-borderColor-rest,var(--prr-rr-border));border-radius:var(--borderRadius-medium, 6px);background:var(--button-default-bgColor-rest,var(--prr-rr-btn));color:var(--fgColor-default,var(--prr-rr-fg));font:inherit;font-weight:500;cursor:pointer;white-space:nowrap}',
    '.prr-rr-btn:where(:not([aria-disabled="true"])):hover{background:var(--button-default-bgColor-hover,var(--prr-rr-btn-hover))}',
    '.prr-rr-btn:where(:not([aria-disabled="true"])):active{background:var(--button-default-bgColor-active,var(--prr-rr-btn-active))}',
    '.prr-rr-btn[aria-disabled="true"]{opacity:.6;cursor:default}',
    '.prr-rr-btn:focus-visible,.prr-rr-link:focus-visible{outline:2px solid var(--focus-outlineColor,var(--prr-rr-focus));outline-offset:1px}',
    '.prr-rr-controls>.prr-rr-btn{padding-inline:var(--base-size-8, 8px)}',
    '.prr-rr-extra>:first-child{margin-top:var(--base-size-8, 8px)}',
    '.prr-rr-links{display:flex;flex-wrap:wrap;gap:var(--base-size-4, 4px) var(--base-size-12, 12px);margin:var(--base-size-4, 4px) 0 0 var(--base-size-28, 28px);padding:0;list-style:none}',
    '.prr-rr-count{display:inline-block;padding:var(--base-size-4, 4px) 0;color:var(--prr-rr-muted)}',
    '.prr-rr-link{display:inline-block;padding:var(--base-size-4, 4px) 0;color:var(--fgColor-accent,var(--prr-rr-link));text-decoration:none}.prr-rr-link:hover{text-decoration:underline}.prr-rr-link:active{color:var(--fgColor-default,var(--prr-rr-fg))}',
    '.prr-rr-line{margin:var(--base-size-4, 4px) 0 0 var(--base-size-28, 28px);color:var(--fgColor-muted,var(--prr-rr-muted));overflow-wrap:anywhere}',
    '.prr-rr-text .prr-rr-line{margin:var(--base-size-2, 2px) 0 0}',
    '.prr-rr-line.prr-rr-error{color:var(--fgColor-danger,var(--prr-rr-danger))}',
    '.prr-rr code{padding:.2em .4em;font:11px ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;background:var(--bgColor-neutral-muted,var(--prr-rr-neutral-bg));border-radius:var(--borderRadius-medium, 6px)}',
    '.prr-rr-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}'
  ].join('');

  function addStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head ?? document.documentElement).appendChild(style);
  }

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: unknown) => PRR.el(tag, className, text);
  const asValue = (value: unknown) => (typeof value === 'function' ? value() : value);

  async function copyText(text: string) {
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

  function mount(parent: Element, ctx: PrrRowContext) {
    addStyle();
    const pr = ctx.pr;
    const state: PrrRowState = { status: null, info: null, started: false, startedIso: '', startedId: '', busy: false, error: '', needDetail: true, infoAsked: false, infoMisses: 0, ticking: false, gone: false, timer: 0, signature: '', said: '', pending: { count: null, unavailable: '' }, pendingFor: '', asked: 0, paced: false, reading: false, readAt: 0, misses: 0, copied: '', drawn: '' };
    const root = el('div', 'prr-rr');
    root.setAttribute('data-prr-row', 'claude');
    root.hidden = true;
    const main = el('div', 'prr-rr-main');
    const avatar = el('span', 'prr-rr-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    avatar.append(UI.kit.icon('hubot'));
    const text = el('div', 'prr-rr-text');
    const line = el('div', 'prr-rr-state');
    const why = el('div');   // the grey line: under the state, above the button when a narrow column wraps it
    const title = el('span', 'prr-rr-name', 'Agent review');
    text.append(title, line, why);
    const controls = el('div', 'prr-rr-controls');
    main.append(avatar, text, controls);
    const extra = el('div', 'prr-rr-extra');
    const live = el('div', 'prr-rr-sr');
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    root.append(main, extra, live);
    parent.appendChild(root);

    const words = ctx.words ?? ((reply: PrrStartReply) => PRR.clean(reply.detail, 200));
    const pollMs = ctx.pollMs ?? POLL_MS;
    const headNow = () => String(asValue(ctx.head) ?? '');
    const userNow = () => String(asValue(ctx.pageUser) ?? '');
    const target = () => ({ owner: pr.owner, repo: pr.repo, pr: pr.pr });
    const input = () => ({ newCommits: ctx.newCommits ? ctx.newCommits() : null, status: state.status, info: state.info, pageUser: userNow(), head: headNow(), changes: ctx.changes, pr, started: state.started, pending: state.pending });
    const view = () => UI.reviewerState.compute(input());

    function button(spec: PrrControl, onClick: (button: HTMLButtonElement) => void) {
      const b = el('button', 'prr-rr-btn', spec.label);
      b.type = 'button';
      b.setAttribute('aria-label', spec.aria!);
      b.dataset.prrAction = spec.id;
      if (state.busy) b.setAttribute('aria-disabled', 'true');
      b.addEventListener('click', (event) => { if (event.isTrusted && b.getAttribute('aria-disabled') !== 'true') onClick(b); });
      return b;
    }

    // a count with nowhere to go is plain text
    function link(item: PrrViewLink) {
      if (!item.href) return el('span', 'prr-rr-count', item.text);
      const a = el('a', 'prr-rr-link', item.text);
      a.href = item.href;
      if (typeof ctx.open === 'function') a.addEventListener('click', (event) => { event.preventDefault(); ctx.open!('https://github.com' + item.href); });
      return a;
    }

    // when the review ran and the commit it read, linked to GitHub
    function stamped(into: HTMLElement, stamp: PrrViewStamp, lead: string) {
      const when = new Date(stamp.at);
      into.appendChild(document.createTextNode(lead));
      if (!Number.isNaN(when.getTime())) {
        const time = el('time', '', UI.kit.age(stamp.at));
        time.dateTime = when.toISOString();
        time.title = when.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });
        into.append(' ', time);
      }
      const hash = stamp.sha.slice(0, 7);
      const a = link({ text: hash, href: '/' + pr.owner + '/' + pr.repo + '/commit/' + stamp.sha }) as HTMLAnchorElement;
      a.target = '_blank';
      a.rel = 'noopener';
      a.setAttribute('aria-label', 'Commit ' + hash + ', opens in a new tab');
      into.append(' \u00b7 ', a);
    }

    function stateLine(v: PrrView) {
      line.replaceChildren();
      // each state that is not a plain "nothing yet" has its own icon, so none looks like Not reviewed
      const mark = ({ failed: 'alert', unreadable: 'alert', partial: 'alert', 'no-review': 'alert', unavailable: 'alert', 'no-helper': 'alert', stopped: 'x', cancelled: 'x' } as Record<string, string>)[v.key];
      if (mark && UI.kit) line.appendChild(UI.kit.icon(mark)).style.marginRight = '4px';
      const own = v.stamp && v.text === 'Reviewed' ? v.stamp : null;
      if (own) stamped(line, own, v.text);
      if (v.key !== 'reviewed') { if (!own) PRR.inline(line, v.text); return; }
      if (!own) line.appendChild(document.createTextNode(v.text));
      if (!v.pill) return;
      line.appendChild(document.createTextNode(': '));
      const pill = el('span', 'prr-rr-pill', v.pill.text);
      pill.dataset.tone = v.pill.tone;
      line.appendChild(pill);
    }

    function details(v: PrrView) {
      extra.replaceChildren();
      why.replaceChildren();
      // the words already say something else, so the stamp has its own line
      if (v.stamp && v.text !== 'Reviewed') stamped(why.appendChild(el('p', 'prr-rr-line')), v.stamp, 'Reviewed');
      if (v.reason && v.reason !== state.error) why.appendChild(PRR.inline(el('p', 'prr-rr-line'), v.reason));
      v.written.forEach((words) => why.appendChild(el('p', 'prr-rr-line', words)));
      // under the words: beside the name it would not fit a narrow sidebar
      const since = v.direct.find((spec) => spec.id === 'since');
      if (since) why.appendChild(el('p', 'prr-rr-line')).appendChild(button(since, (b) => act(since.id, b)));
      if (v.unread) {
        const unread = el('p', 'prr-rr-line', 'Could not read your comments from GitHub ');
        unread.appendChild(button({ id: 'reread', label: 'Try again', aria: 'Try again: read your comments from GitHub' }, () => readPending()));
        extra.appendChild(unread);
      }
      if (state.copied) extra.appendChild(el('p', 'prr-rr-line', state.copied));
      if (state.error) {
        const err = PRR.inline(el('p', 'prr-rr-line prr-rr-error'), state.error);
        err.setAttribute('role', 'alert');
        if (UI.errors) UI.errors.link(err, state.error);
        extra.appendChild(err);
        if (state.fix && UI.errors && UI.errors.inPreferences(state.fix)) extra.appendChild(button({ id: 'preferences', label: 'Open Preferences', aria: 'Open Preferences' }, () => act('preferences')));
      }
      if (v.links.length) {
        const list = el('ul', 'prr-rr-links');
        v.links.forEach((item) => { const li = el('li'); li.appendChild(link(item)); list.appendChild(li); });
        extra.appendChild(list);
      }
      v.notes.forEach((note) => extra.appendChild(PRR.inline(el('p', 'prr-rr-line'), note)));
      if (v.key === 'no-helper' && UI.errors) {
        const help = el('p', 'prr-rr-line', 'The helper is a small program on this computer. It has no agent of its own.');
        UI.errors.link(help, 'setup guide');
        extra.appendChild(help);
      }
      if (v.reload) extra.appendChild(el('p', 'prr-rr-line')).appendChild(button({ id: 'reload', label: 'Reload page', aria: 'Reload page' }, () => location.reload()));
    }

    let menu: PrrMenuHandle | null = null;
    let rerun: HTMLButtonElement | null = null;

    // Drawn again only when its own content changes: a poll must not close an open menu.
    function actions(v: PrrView) {
      const drawn = JSON.stringify([v.direct, v.menu, state.busy]);
      if (drawn === state.drawn) return;
      state.drawn = drawn;
      if (menu) menu.close(false);
      menu = null;
      rerun = null;
      controls.replaceChildren(...v.direct.filter((spec) => spec.id !== 'since').map((spec) => button(spec, (b) => act(spec.id, b))));
      // running it again is a button of its own, like GitHub's re-request beside a human reviewer
      const again = v.menu.find((item) => item.id === 'rereview'), rest = v.menu.filter((item) => item !== again);
      if (again) {
        const press = UI.kit.button(UI.kit.icon('sync'), { 'aria-label': 'Re-run agent review', 'data-act': 'rereview' }, 'small', 'icon', 'quiet');
        press.style.width = '28px';
        UI.kit.off(press, state.busy);
        press.addEventListener('click', (event) => { if (event.isTrusted && press.getAttribute('aria-disabled') !== 'true') act('rereview', press); });
        // the focus goes back to it after a redraw, as it does to the menu
        const holds = UI.shadow('span', 'prr-rr-again', UI.kit.tip(press, 'Re-run agent review'));
        controls.appendChild(holds.host);
        rerun = press;
      }
      if (!rest.length) return;
      const made: PrrMenuHandle = UI.menu.build({ kind: 'icon', icon: 'kebab', name: 'Agent review options', groups: [{ items: rest.map((item) => ({ label: item.label, hint: item.hint, onSelect: () => act(item.id, made.button) })) }] });
      made.button.classList.add('prr-button-small');
      made.button.style.width = '28px';
      UI.kit.off(made.button, state.busy);
      controls.appendChild(UI.shadow('span', 'prr-rr-menu', made.root).host);
      menu = made;
    }

    // What has the focus, so a redraw gives it back to the same thing and never to another.
    // the row may sit inside a shadow root, where the document's focused element is only the host
    const holder = () => (root.getRootNode() as Document | ShadowRoot).activeElement;

    function focused() {
      const at = holder() as HTMLElement;
      if (!root.contains(at)) return '';
      if (at.dataset.prrAction) return '[data-prr-action="' + at.dataset.prrAction + '"]';
      if (at.matches('a.prr-rr-link')) return 'a.prr-rr-link[href="' + window.CSS.escape(at.getAttribute('href')!) + '"]';
      return at.matches('.prr-rr-menu, .prr-rr-again') ? '.' + at.className : '';
    }

    function render() {
      const v = view();
      const signature = JSON.stringify([v, state.busy, state.error, state.copied]);
      if (signature === state.signature) return;
      state.signature = signature;
      // what had the focus is remembered until something can take it
      const had = focused() || ((!holder() || holder() === document.body) && state.had) || '';
      root.dataset.prrState = v.key;
      // nothing is drawn before the first answer: with no AI connected there may be nothing to draw at all
      root.hidden = !state.status || Boolean(v.hidden);
      const named = state.status && state.status.using ? 'Agent review (' + state.status.using.name + ')' : 'Agent review';
      if (title.textContent !== named) title.textContent = named;
      stateLine(v);
      details(v);
      actions(v);
      // a pressed button that is gone hands the focus to the button that took its place
      const back = had && !root.contains(holder()) ? root.querySelector<HTMLElement>(had) || root.querySelector<HTMLElement>('[data-prr-action], .prr-rr-menu, .prr-rr-again') : null;
      if (back) { if (back.matches('.prr-rr-menu')) menu!.button.focus(); else if (back.matches('.prr-rr-again')) rerun!.focus(); else back.focus(); }
      state.had = had && !root.contains(holder()) ? had : '';
      const said = [v.text, v.reason].concat(v.written).filter(Boolean).join('. ');
      if (said !== state.said) { state.said = said; live.textContent = said; }
    }

    function fetchStatus(wantDetail: boolean) {
      const fields: ReturnType<typeof target> & { head: string; detail?: boolean } = Object.assign(target(), { head: headNow() });
      if (wantDetail) fields.detail = true;
      return ctx.call('review_status', fields);
    }

    function keepDetail(next: PrrRowReply) {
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
      // without it there is no wrong-account warning, so a failed read is asked again, a few times
      if (reply.ok) state.infoMisses = 0;
      else if (++state.infoMisses < 3) state.infoAsked = false;
      render();
    }

    function settle(next: PrrRowReply) {
      const wasRunning = state.status ? Boolean(state.status.running) : false;
      if (next.running) state.started = false;
      // a review started elsewhere makes an old start error wrong
      if (next.running && !wasRunning) { state.error = ''; state.fix = ''; }
      // a whole review leaves no `last`, so the run started here is also known by its id
      const finishedSince = (next.last ? next.last.started_at! >= state.startedIso : false) || Boolean(state.startedId && next.latest === state.startedId);
      if (ctx.ended && !next.running && (wasRunning || (state.started && finishedSince))) ctx.ended();
      if (state.started) { if (finishedSince) state.started = false; }
      if (wasRunning) { if (!next.running) { state.needDetail = true; state.infoAsked = false; } }
    }

    async function tick(force: boolean) {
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
          state.misses = 0;
          if (wantDetail) state.needDetail = false;
          if (!state.infoAsked) loadInfo();
          if (state.needDetail) setTimeout(() => tick(true), 0);
          // Read GitHub again when the review shown or what adding came to changes.
          const review = reply.review;
          const key = review ? JSON.stringify([review.id, reply.comments]) : '';
          if (key !== state.pendingFor) {
            if (!review || state.pendingFor.split(',')[0] !== key.split(',')[0]) { state.pending = { count: null, unavailable: '' }; state.copied = ''; }
            const first = !state.pendingFor;   // the cards are reading it too
            state.pendingFor = key;
            readPending(!first);
          }
        } else if (++state.misses >= 3 || !state.status || /extension was reloaded/i.test(reply.detail || '')) state.status = reply;   // one failed check says nothing about a run
        render();
        if (busy() !== state.paced) schedule();
      } finally { state.ticking = false; }
    }

    const busy = () => state.started || Boolean(state.status && state.status.running);

    function schedule() {
      clearTimeout(state.timer);
      state.paced = busy();
      state.timer = setTimeout(() => { tick(false).finally(() => { if (!state.gone) schedule(); }); }, state.paced ? pollMs : pollMs * IDLE_TIMES);
    }

    // Review new commits starts at once, as it does from Actions.
    async function startReview(opener?: Element | null, since?: boolean) {
      const going = () => { state.busy = true; state.error = ''; state.fix = ''; state.copied = ''; render(); };
      const fields = since ? Object.assign(target(), { since_review: true }) : target();
      let id = '';
      const call = async () => { const reply = await ctx.call('start_review', fields); id = String((reply as { id?: unknown }).id ?? ''); return reply; };
      const done = await UI.startReview({ call, info: state.info, using: state.status && state.status.using, view: since ? Object.assign({}, view(), { since: true }) : view(), opener, words, going, ai: state.status?.ai, connect: () => openPreferences('h-ai') });
      if (!done) return;
      state.busy = false;
      if (!done.started) { state.error = done.words; state.fix = done.reason; }
      else {
        state.started = true;
        state.startedId = id;
        state.startedIso = new Date(Date.now() - SOON_MS).toISOString().slice(0, 19) + 'Z';
        state.needDetail = true;
        schedule();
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
      state.fix = reply.ok ? '' : String(reply.state);
      state.error = !reply.ok ? words(reply) : reply.cancelled === false ? 'Nothing was stopped. The review has already ended or was not started from here.' : '';
      state.needDetail = true;
      render();
      tick(true);
    }

    // Every comment in the pending review now, read from GitHub. Only the first read of a page may use a kept answer.
    async function readPending(fresh = true) {
      const review = state.status ? state.status.review : null;
      if (!review) return;
      const mine = ++state.asked;
      state.reading = true;
      const reply = await ctx.call('pending_comments', Object.assign(target(), { review_id: review.id, ...(fresh ? { fresh: true } : {}) }));
      if (state.gone || mine !== state.asked) return;
      state.reading = false;
      state.readAt = Date.now();
      const unavailable = reply.ok ? String(reply.unavailable || '') : String(reply.state);
      state.pending = { count: !unavailable && Number.isInteger(reply.total) ? reply.total! : null, unavailable };
      render();
    }

    const copy = (text: string) => (ctx.copy ? ctx.copy(text) : copyText(text));

    // The comments GitHub refused are nowhere on the page, so their place and full text can be copied.
    async function copyRefused() {
      const review = state.status ? state.status.review : null;
      if (!review) return;
      state.error = '';
      state.copied = '';
      const found = [];
      let offset: number | null | undefined = 0;
      for (let pages = 0; pages < 50 && offset != null; pages++) {
        const page = await ctx.call('get_review', Object.assign(target(), { review_id: review.id, offset }));
        if (!page.ok) { state.error = words(page); render(); return; }
        found.push(...page.findings!.filter((f) => f.not_added));
        offset = page.next;
      }
      const block = (f: PrrRowFinding) => [f.path ? f.path + (f.line ? ':' + f.line : '') : '', String(f.body || f.headline || '').replace(/<!--[\s\S]*?-->/g, '').trim()].filter(Boolean).join('\n');
      if (!found.length) state.error = 'The review holds no text for those comments.';
      else state.copied = (await copy(found.map(block).join('\n\n'))) ? 'Copied ' + (found.length === 1 ? '1 comment' : found.length + ' comments') : 'Copying was blocked.';
      render();
      if (state.copied) live.textContent = state.copied;
    }

    async function copyDetails() {
      const last = state.status ? state.status.last : null;
      const v = view();
      const lines = [v.text, v.reason].concat(v.written, last ? last.log_tail as string : []).filter(Boolean);
      const done = await copy(lines.join('\n'));
      state.copied = done ? 'Copied the details.' : 'Copying was blocked.';
      render();
      live.textContent = state.copied;
    }

    const openPreferences = (section: string) => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS, section });

    function act(id: string, opener?: Element | null): unknown {
      if (id === 'cancel') return cancelReview();
      if (id === 'copy-refused') return copyRefused();
      if (id === 'since') return startReview(opener, true);
      if (id === 'copy') return copyDetails();
      if (id === 'preferences') return openPreferences(UI.errors.section(state.fix || (state.status && (state.status.fix || state.status.state))));
      return startReview(opener);
    }

    // Coming back to a tab fires two events: one read of the pending review is enough.
    function onVisible() {
      if (document.hidden) return;
      tick(false).finally(() => { if (!state.gone) schedule(); });
      if (!state.reading && Date.now() - state.readAt > FRESH_MS) readPending();
    }
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    render();
    tick(true);
    schedule();

    return {
      element: root,
      reread: () => readPending(),
      redraw: render,
      update() { state.error = ''; state.fix = ''; state.needDetail = true; render(); tick(true); },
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
