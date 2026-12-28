// Checks tab entry: row "AI review" in a suite "AI review" at the end of GitHub's list, and a pane beside GitHub's own.
// #ai-review selects it. The suite and the row carry the class names of one of GitHub's own suites, so GitHub's stylesheet
// draws them; the extension adds only its text, its icon and a focus ring.
// List or a suite to copy not found: nothing is added and data-prr-checks-state is no-anchor.
interface PrrPageRef { owner: string; repo: string; pr: string }
interface PrrPaneView { node: HTMLElement; title: HTMLElement; status: HTMLElement; newer: HTMLElement; warn: HTMLElement; slot: HTMLElement; list: PrrChecksElement | null; tab: PrrTabData | null | undefined; map: Map<string, unknown> | null; again?: (since: boolean) => unknown; said_newer?: string; polled?: boolean }
interface PrrUnmarked { n: Element; attr?: string; value?: string; cls?: string }
interface Prr { checks: { selected(): boolean } }
interface PrrPaneData { failed?: boolean; stale?: boolean; review?: { id: string; head_sha: string; created_at?: string }; verdict?: { decision: string } | null }
interface PrrLoadedReview extends PrrPaneData { ok: boolean; state?: string; message?: string; review: { id: string; head_sha: string; created_at?: string } }
interface PrrTabData extends PrrChecksData { created_at?: string; conventions?: PrrConventions | null }
type PrrPartData = PrrTabData & Record<string, unknown>;
interface PrrPartReply { ok: boolean; rows_key?: string; data: PrrPartData; next?: number | null }
interface PrrCommentsReply { ok: boolean; unavailable?: unknown; comments?: { finding?: string; id?: unknown }[] }
interface PrrFindingsReply { ok: boolean; findings?: { id: string; body?: string; headline?: string }[]; next?: number | null }
interface PrrRunReply { ok: boolean; running?: boolean; last?: { state: string; finished_at?: string; reason?: string } | null; review?: { id: string } | null }
(function (PRR: Prr) {
  'use strict';
  if (PRR.checks) return;
  const A = PRR.anchors, K = A.checks;
  const HASH = '#ai-review';
  const PART_MESSAGE = 'review.part';
  const PARTS = ['tab', 'conventions'];
  const MAX_PAGES = 200;
  const html = document.documentElement;
  const OURS = 'data-prr-checks';
  const NS = 'http://www.w3.org/2000/svg';
  const ICON = {
    success: 'M8 16A8 8 0 1 1 8 0a8 8 0 0 1 0 16Zm3.78-9.72a.751.751 0 0 0-.018-1.042.751.751 0 0 0-1.042-.018L6.75 9.19 5.28 7.72a.751.751 0 0 0-1.042.018.751.751 0 0 0-.018 1.042l2 2a.75.75 0 0 0 1.06 0Z',
    neutral: 'M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm9.78-2.22-5.5 5.5a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734l5.5-5.5a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042Z',
    alert: 'M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z'
  };
  const PHRASE = { 'Request changes': 'AI suggests changes', Approve: 'AI suggests approving', Comment: 'AI left comments' };
  const DOC_CSS = '[data-prr-checks="group"] summary:focus-visible,[data-prr-checks="row"]:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:-2px}'
    + '[data-prr-checks="group"] svg.prr-checks-icon{fill:currentColor}';
  const LIGHT = '--c-fg:var(--fgColor-default,#1f2328);--c-muted:var(--fgColor-muted,#59636e);--c-bg:var(--bgColor-default,#fff);--c-line:var(--borderColor-default,#d1d9e0);'
    + '--c-attn:var(--fgColor-attention,#9a6700);--c-attnbg:var(--bgColor-attention-muted,#fff8c5);--c-attnline:var(--borderColor-attention-muted,#d4a72c66);--c-link:var(--fgColor-accent,#0969da);--c-ok:var(--fgColor-success,#1a7f37);--c-bad:var(--fgColor-danger,#d1242f);--c-subtle:#f6f8fa';
  const DARK = '--c-fg:var(--fgColor-default,#f0f6fc);--c-muted:var(--fgColor-muted,#9198a1);--c-bg:var(--bgColor-default,#0d1117);--c-line:var(--borderColor-default,#3d444d);'
    + '--c-attn:var(--fgColor-attention,#d29922);--c-attnbg:var(--bgColor-attention-muted,#bb800926);--c-attnline:var(--borderColor-attention-muted,#bb800966);--c-link:var(--fgColor-accent,#4493f8);--c-ok:var(--fgColor-success,#3fb950);--c-bad:var(--fgColor-danger,#f85149);--c-subtle:#151b23';
  const PANE_CSS = ':host{display:block}.wrap{' + LIGHT + ';color:var(--c-fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:break-word;padding:var(--base-size-16, 16px)}'
    + '@media (prefers-color-scheme:dark){.wrap{' + DARK + '}}:host-context([data-color-mode=dark]) .wrap{' + DARK + '}:host-context([data-color-mode=light]) .wrap{' + LIGHT + '}'
    + '.wrap *{box-sizing:border-box}h1{margin:0;font-size:16px;font-weight:600;line-height:1.5}.status{margin:var(--base-size-2, 2px) 0 0;font-size:12px;color:var(--c-muted)}'
    + '.newer{margin:var(--base-size-8, 8px) 0 0;font-size:12px;color:var(--c-muted)}.newer:empty{margin:0}.newer .prr-again{display:block}.failed{margin:var(--base-size-16, 16px) 0 0}'
    + 'code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--bgColor-neutral-muted,#818b981f);padding:.2em .4em;border-radius:var(--borderRadius-medium, 6px)}'
    + '.warn{display:flex;gap:var(--base-size-8, 8px);align-items:flex-start;margin:var(--base-size-16, 16px) 0 0;padding:var(--base-size-8, 8px) var(--base-size-16, 16px);color:var(--c-fg);background:var(--c-attnbg);border:1px solid var(--c-attnline);border-radius:var(--borderRadius-medium, 6px)}.warn svg{flex:none;margin-top:3px;fill:var(--c-attn)}.warn .prr-again{display:block}'
    + '.warn.danger{background:var(--bgColor-danger-muted,#f851491a);border-color:var(--borderColor-danger-muted,#f8514966)}.warn.danger svg{fill:var(--c-bad)}'
    + '.muted{color:var(--c-muted)}.more{margin:var(--base-size-16, 16px) 0 0}.more a{color:var(--c-link)}a:focus-visible,input:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:2px}';

  const POLL_MS = 10000;
  // coming back to the tab sooner than this after a read asks for nothing
  const FRESH_MS = 3000;
  let loadedAt = 0;
  let shownPane: PrrPaneView | null = null, polling: number | ReturnType<typeof setTimeout> = 0, refreshing = false;
  let held: HTMLElement | null = null;
  let broken = '';
  let key = '', review: PrrLoadedReview | null = null, loading: Promise<PrrLoadedReview> | null = null, failedAt = 0, running = false, again = false, bare = false;
  const taken: PrrUnmarked[] = [];
  let group: HTMLElement | null = null, host: HTMLElement | null = null, shown = '', parts = new Map<string, Promise<PrrPartData | null>>(), partsFor = '';
  PRR.checks = { selected: () => (host ? host.isConnected : false) };

  const stamp = (state: string, detail?: unknown) => {
    html.dataset.prrChecksState = state;
    if (detail) html.dataset.prrChecksDetail = String(detail).slice(0, 200); else delete html.dataset.prrChecksDetail;
  };
  const short = (sha: unknown) => String(sha).slice(0, 7);
  const decisionOf = (data: PrrPaneData): string => (data.verdict ? data.verdict.decision : '');
  const headOf = (data: PrrPaneData): string => (data.review ? data.review.head_sha : '');
  // GitHub's class names without its behaviour hooks (js-*) and without its selected marker
  const classOf = (node: Element | null) => (node ? Array.from(node.classList).filter((c) => !/^js-/.test(c) && c !== K.SELECTED).join(' ') : '');

  function icon(name: keyof typeof ICON) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', ICON[name]);
    svg.appendChild(path);
    return svg;
  }
  function addDocStyle() {
    if (document.getElementById('prr-checks-style')) return;
    const style = PRR.el('style', '', DOC_CSS);
    style.id = 'prr-checks-style';
    (document.head || document.documentElement).appendChild(style);
  }

  function context() {
    const m = location.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/checks(?:\/|$)/);
    return m ? { owner: m[1], repo: m[2], pr: m[3] } : null;
  }
  const filesUrl = (ctx: PrrPageRef) => '/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr + '/files';

  async function load(ctx: PrrPageRef): Promise<PrrLoadedReview> {
    loadedAt = Date.now();
    try {
      const reply = await self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: K.head() });
      return reply || { ok: false, state: 'host-error' } as PrrLoadedReview;
    } catch (e) { return { ok: false, state: 'host-error' } as PrrLoadedReview; }
  }

  const answered = (reply: PrrPartReply | null): reply is PrrPartReply => (reply ? reply.ok === true : false);
  function addsRows(first: PrrPartReply, reply: PrrPartReply) {
    const a = Array.isArray(first.data[reply.rows_key!]);
    const b = Array.isArray(reply.data[reply.rows_key!]);
    return a ? b : false;
  }

  async function readPart(reviewId: string, name: string) {
    let first: PrrPartReply | null = null, offset = 0;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      let reply: PrrPartReply | null = null;
      try { reply = await self.PRR_SWITCH.send({ v: PRR.contract.version, type: PART_MESSAGE, ...context(), review_id: reviewId, part: name, offset }); } catch (e) { return null; }
      if (!answered(reply)) return null;
      if (!first) first = reply;
      else if (reply.rows_key) { if (addsRows(first, reply)) (first.data[reply.rows_key] as unknown[]).push(...(reply.data[reply.rows_key] as unknown[])); }
      if (reply.next == null) break;
      offset = reply.next;
    }
    return first ? first.data : null;
  }
  function partsOf(reviewId: string) {
    if (partsFor !== reviewId) { parts = new Map(); partsFor = reviewId; }
    const held = parts;
    // a failed read is not kept, so the next look asks again
    PARTS.forEach((name) => { if (!held.has(name)) held.set(name, readPart(reviewId, name).then((data) => { if (!data) held.delete(name); return data; })); });
    return parts;
  }

  // an empty copy of each of GitHub's wrappers in turn, nested as GitHub nests them; returns the outermost and the innermost
  function nest(chain: Element[]) {
    const nodes = chain.map((n) => PRR.el((n.localName === 'a' ? 'span' : n.localName) as keyof HTMLElementTagNameMap, classOf(n)));
    nodes.forEach((n, i) => { if (i) nodes[i - 1]!.appendChild(n); });
    return { top: nodes[0] || null, leaf: nodes[nodes.length - 1] || null };
  }

  // GitHub's two chevrons, copied as they are: icons only, no text of the page
  function chevrons(tpl: PrrRowTemplate) {
    const copy = tpl.chevrons.cloneNode(true) as Element;
    [copy, ...Array.from(copy.querySelectorAll('*'))].forEach((n) => {
      n.removeAttribute('id');
      Array.from(n.attributes).filter((a) => /^data-/.test(a.name)).forEach((a) => n.removeAttribute(a.name));
      if (n.classList) Array.from(n.classList).filter((c) => /^js-/.test(c)).forEach((c) => n.classList.remove(c));
    });
    return copy;
  }

  function buildGroup(tpl: PrrRowTemplate, data: PrrPaneData) {
    const decision = decisionOf(data);
    const tone = decision === 'Approve' ? 'success' : decision === 'Request changes' || data.failed ? 'alert' : 'neutral';
    const phrase = data.failed ? 'Could not load' : PHRASE[decision as keyof typeof PHRASE] || 'Reviewed';
    const wrap = PRR.el('div', '');
    wrap.setAttribute(OURS, 'group');
    const suite = PRR.el('details', classOf(tpl.suite));
    suite.open = true;
    const summary = PRR.el('summary', classOf(tpl.summary));
    const head = PRR.el('div', classOf(tpl.head));
    const title = PRR.el('span', classOf(tpl.title));
    // GitHub's name is a span, or a link to the workflow run: ours is never a link, so the link's colour class is left out
    const name = PRR.el('span', classOf(tpl.name).split(' ').filter((c) => c !== K.NAME_LINK).join(' '), 'AI review');
    name.setAttribute(OURS, 'title');
    title.appendChild(name);
    head.append(chevrons(tpl), title);
    summary.appendChild(head);
    const body = PRR.el('div', classOf(tpl.body));
    const row = PRR.el('div', classOf(tpl.row));
    row.setAttribute(OURS, 'item');
    const mark = icon(tone);
    mark.setAttribute('class', K.ICON.base.concat('prr-checks-icon', K.ICON[tone as 'success' | 'neutral'] || 'color-fg-attention').join(' '));
    mark.removeAttribute('aria-hidden');
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', 'AI review: ' + phrase);
    if (data.failed) wrap.dataset.prrFailed = '1';
    const link = PRR.el('a', classOf(tpl.link));
    link.setAttribute('href', HASH);
    link.setAttribute(OURS, 'row');
    link.appendChild(PRR.el('span', '', data.failed ? 'AI review: Could not load' : 'AI review'));
    // the icon and the link each sit at the end of their own run of wrappers; the wrappers the two share are built once
    const shared = tpl.toIcon.filter((n) => tpl.toLink.includes(n));
    const base = nest(shared);
    const iconPath = nest(tpl.toIcon.filter((n) => !shared.includes(n)));
    const linkPath = nest(tpl.toLink.filter((n) => !shared.includes(n)));
    const into = base.leaf || row;
    if (iconPath.top) { iconPath.leaf!.appendChild(mark); into.appendChild(iconPath.top); } else into.appendChild(mark);
    if (linkPath.top) { linkPath.leaf!.appendChild(link); into.appendChild(linkPath.top); } else into.appendChild(link);
    if (base.top) row.appendChild(base.top);
    body.appendChild(row);
    suite.append(summary, body);
    wrap.appendChild(suite);
    return wrap;
  }

  // The entry is the last thing in GitHub's list. GitHub redraws each of its suites inside that suite's own box, so an
  // addition after them stays.
  const placed = () => (group ? group.isConnected : false);
  function placeGroup(tpl: PrrRowTemplate, data: PrrPaneData) {
    if (placed()) { if (group!.parentElement === tpl.list && !group!.nextElementSibling) return; }
    if (group) group.remove();
    group = buildGroup(tpl, data);
    tpl.list!.appendChild(group);
  }

  function stopKeys(node: Element) { ['keydown', 'keyup', 'keypress'].forEach((type) => node.addEventListener(type, (e) => e.stopPropagation())); }

  // "today", "yesterday", "3 days ago", or the date when it is older
  function when(stamp: string) {
    const then = new Date(stamp);
    if (!stamp || Number.isNaN(then.getTime())) return '';
    const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((midnight(new Date()) - midnight(then)) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    return days <= 30 ? days + ' days ago' : 'on ' + then.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  const createdOf = (data: PrrPaneData, tab: PrrTabData | null | undefined): string => (tab && tab.created_at) || (data.review && data.review.created_at) || '';
  function reviewedAt(node: Element, head: string, created: string) {
    const age = when(created);
    node.appendChild(document.createTextNode('Reviewed ' + (age ? age + ' ' : '') + 'at '));
    node.appendChild(PRR.el('code', '', short(head)));
  }

  // "Changes requested. 15 comments. Reviewed 2 days ago at 1234567". A stale review names its commit in the warning.
  function sayStatus(view: PrrPaneView, data: PrrPaneData) {
    const { status, tab, map } = view;
    const ids = new Set<string>(), checks = (tab && tab.checks) || [];
    checks.forEach((c) => (c.ids || []).forEach((id: string) => ids.add(id)));
    status.textContent = (PHRASE[decisionOf(data) as keyof typeof PHRASE] || 'Reviewed') + '. ';
    if (ids.size) status.appendChild(document.createTextNode(self.PRRUI.checksList.countWords(Array.from(ids), ids.size, map) + '. '));
    if (!data.stale) reviewedAt(status, headOf(data), createdOf(data, tab));
  }
  function sayWarning(view: PrrPaneView, data: PrrPaneData) {
    const strip = data.stale ? warning(headOf(data), createdOf(data, view.tab), view.again) : null;
    // drawn again only when it says something else, so its button keeps the focus
    if ((strip ? strip.textContent : '') === view.warn.textContent) return;
    view.warn.textContent = '';
    if (strip) view.warn.appendChild(strip);
  }
  function againButton(label: string, run: () => unknown) {
    const button = PRR.el('button', 'prr-again', label);
    button.type = 'button';
    button.addEventListener('click', run);
    return button;
  }

  function buildPane(ctx: PrrPageRef, data: PrrPaneData) {
    const node = PRR.el('div', '');
    node.setAttribute(OURS, 'pane');
    node.id = 'prr-checks-pane';
    stopKeys(node);
    // closed: the pane holds review text that is not posted yet, and a script of the page must not read it
    const root = node.attachShadow({ mode: PRR.config.shadowMode });
    root.appendChild(PRR.el('style', '', PANE_CSS + self.PRRUI.checksList.CSS + (self.PRRUI.markdownStyles || '')));
    const wrap = PRR.el('div', 'wrap');
    const title = PRR.el('h1', '', 'AI review');
    title.tabIndex = -1;
    wrap.appendChild(title);
    const view: PrrPaneView = { node, title, status: PRR.el('p', 'status'), newer: PRR.el('p', 'newer'), warn: PRR.el('div', ''), slot: PRR.el('div', ''), list: null, tab: null, map: null };
    view.newer.setAttribute('role', 'status');
    view.slot.dataset.part = 'tab';
    sayStatus(view, data);
    sayWarning(view, data);
    const more = PRR.el('p', 'more');
    const go = PRR.el('a', '', 'View comments on Files changed');
    go.setAttribute('href', filesUrl(ctx));
    more.appendChild(go);
    wrap.append(view.status, view.newer, view.warn, view.slot, more);
    root.appendChild(wrap);
    return view;
  }

  function warning(head: string, created: string, start?: (since: boolean) => unknown) {
    const now = K.head();
    const strip = PRR.el('div', 'warn');
    strip.setAttribute('role', 'status');
    strip.dataset.prrChecks = 'stale';
    strip.appendChild(icon('alert'));
    const text = PRR.el('span');
    reviewedAt(text, head, created);
    text.appendChild(document.createTextNode('. There are new commits since this review' + (now ? ', now at ' : '.')));
    if (now) { text.appendChild(PRR.el('code', '', short(now))); text.appendChild(document.createTextNode('.')); }
    text.appendChild(document.createTextNode(' The findings may no longer match the code.'));
    strip.appendChild(text);
    if (start) text.appendChild(againButton('Review new commits', () => start(true)));
    return strip;
  }

  let starting = false;
  async function tryAgain(ctx: PrrPageRef, box: HTMLElement, since: boolean) {
    if (starting) return;
    starting = true;
    const opener = (box.getRootNode() as ShadowRoot).activeElement;
    const target = { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr };
    const info = await PRR.block.ask(PRR.contract.op.GITHUB_INFO, target);
    const done = await self.PRRUI.startReview({ call: () => PRR.block.ask(PRR.contract.op.START_REVIEW, since ? Object.assign({ since_review: true }, target) : target), info, opener });
    starting = false;
    if (!done) return;
    box.textContent = done.started ? 'AI review started.' : done.words;
    if (!done.started) self.PRRUI.errors.link(box, done.words);
  }
  // GitHub's comments now: finding id -> comment id, or null when GitHub could not be read
  async function commentsNow(ctx: PrrPageRef) {
    let reply: PrrCommentsReply | null = null;
    try { reply = await PRR.block.ask(PRR.contract.op.PR_COMMENTS, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }) as PrrCommentsReply; } catch (e) { return null; }
    if (!reply || !reply.ok || reply.unavailable || !Array.isArray(reply.comments)) return null;
    const map = new Map<string, unknown>();
    reply.comments.forEach((c) => { if (c.finding && c.id && !map.has(c.finding)) map.set(c.finding, c.id); });
    return map;
  }
  // the drafted text of one finding, from the saved review
  async function textOf(ctx: PrrPageRef, reviewId: string, id: string) {
    let offset = 0;
    for (let pages = 0; pages < MAX_PAGES && offset != null; pages++) {
      let page: PrrFindingsReply | null = null;
      try { page = await PRR.block.ask(PRR.contract.op.GET_REVIEW, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, review_id: reviewId, offset }) as PrrFindingsReply; } catch (e) { return ''; }
      if (!page || !page.ok || !Array.isArray(page.findings)) return '';
      const found = page.findings.find((f) => f.id === String(id));
      if (found) return String(found.body || found.headline || '').replace(/<!--[\s\S]*?-->/g, '').trim();
      offset = page.next!;
    }
    return '';
  }
  // a newer run that the saved review does not hold yet
  async function runNow(ctx: PrrPageRef) {
    let reply: PrrRunReply | null = null;
    try { reply = await PRR.block.ask(PRR.contract.op.REVIEW_STATUS, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: K.head() || '' }) as PrrRunReply; } catch (e) { return null; }
    return reply && reply.ok ? reply : null;
  }

  async function update(ctx: PrrPageRef, view: PrrPaneView, data: PrrLoadedReview) {
    const [map, run] = await Promise.all([commentsNow(ctx), runNow(ctx)]);
    if (shownPane !== view || !view.list) return;
    view.map = map;
    view.list.setComments(map);
    sayStatus(view, data);
    sayRun(view, data, run);
    clearTimeout(polling);
    polling = 0;
    if (run ? run.running : view.polled) pollLater();
    else if (run && run.review && run.review.id !== data.review.id && view.polled) refresh();
    if (run) view.polled = !!run.running;
  }
  function sayRun(view: PrrPaneView, data: PrrLoadedReview, run: PrrRunReply | null) {
    const last = run && run.last;
    const newer = !!last && ['failed', 'unreadable'].includes(last.state) && String(last.finished_at || '') > String(createdOf(data, view.tab));
    const words = run && run.running ? 'A new AI review is running.' : newer ? 'A newer AI review failed' + (last.reason ? ': ' + last.reason : '.') : '';
    if (view.said_newer !== words) {
      view.said_newer = words;
      view.newer.textContent = words;
      if (newer && !run.running) view.newer.appendChild(againButton('Run AI review again', () => view.again!(false)));
    }
  }

  // While a run goes on only its state is asked for, and only while the tab is looked at. Its review and GitHub's comments are
  // read once, when it ends. One failed poll does not end the watch.
  function pollLater() { clearTimeout(polling); polling = setTimeout(poll, POLL_MS); }
  async function poll() {
    polling = 0;
    const view = shownPane, ctx = PRR.isOff() ? null : context();
    if (!ctx || !view || !review || document.hidden) return;
    const run = await runNow(ctx);
    if (shownPane !== view || !review || polling) return;
    if (run && !run.running) { refresh(); return; }
    if (run) sayRun(view, review, run);
    pollLater();
  }

  function danger(words: string) {
    const box = PRR.el('div', 'warn danger failed');
    box.append(icon('alert'), PRR.el('span', '', words));
    return box;
  }

  async function fillTab(ctx: PrrPageRef, view: PrrPaneView, data: PrrLoadedReview): Promise<HTMLElement | undefined> {
    const asked = partsOf(data.review.id);
    const wait = PRR.el('p', 'muted failed');
    wait.setAttribute('role', 'status');
    view.slot.append(wait);
    wait.textContent = 'Loading the checks…';
    const [tab, listed] = await Promise.all([asked.get('tab'), asked.get('conventions')]);
    wait.remove();
    if (!tab || !listed) {
      const failed = danger('The checks could not be read.');
      const retry = PRR.el('button', 'prr-again', 'Try again');
      failed.setAttribute('role', 'alert');
      retry.type = 'button';
      retry.addEventListener('click', async () => {
        view.slot.textContent = '';
        ((await fillTab(ctx, view, data)) || view.title).focus();
      });
      view.slot.append(failed, retry);
      return retry;
    }
    if (tab.conventions) tab.conventions.list = listed.conventions as unknown as PrrConvention[];
    view.tab = tab;
    const said = PRR.el('p', 'muted');
    said.setAttribute('role', 'status');
    view.again = (since: boolean) => tryAgain(ctx, said, since);
    view.list = self.PRRUI.checksList.build(Object.assign({ base: filesUrl(ctx) }, tab), { tryAgain: () => view.again!(false), textOf: (id: string) => textOf(ctx, data.review.id, id) });
    view.slot.append(view.list, said);
    sayStatus(view, data);
    sayWarning(view, data);
    update(ctx, view, data);
  }

  // The tab was left and come back to, or a run was going: read again, and draw again only if the review is another one.
  async function refresh() {
    const ctx = PRR.isOff() ? null : context();
    if (!ctx || refreshing) return;
    if (!review) { failedAt = 0; schedule(); return; }
    refreshing = true;
    try {
      const was = key;
      const reply = await load(ctx);
      if (!reply.ok || key !== was || !review) return;
      if (reply.review.id !== review.review.id) { review = null; loading = null; cleanup(); schedule(); return; }
      review = reply;
      if (host && shownPane && shownPane.list) { sayStatus(shownPane, review); sayWarning(shownPane, review); await update(ctx, shownPane, review); }
    } finally {
      refreshing = false;
      if (shownPane && shownPane.polled && !polling) pollLater();
    }
  }
  function comeBack() {
    // after a failure the wait holds for everyone. No review is not one: its failedAt is ahead of now
    const wait = !review && failedAt && failedAt <= Date.now() ? PRR.config.graceMs * 2 : FRESH_MS;
    if (Date.now() - loadedAt >= wait) refresh();
    else if (shownPane && shownPane.polled && !polling) pollLater();
  }
  window.addEventListener('focus', comeBack);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') comeBack(); });

  function render(ctx: PrrPageRef, data: PrrLoadedReview) {
    const view = buildPane(ctx, data);
    shownPane = view;
    host = view.node;
    shown = data.review.id;
    fillTab(ctx, view, data);
  }

  function reveal(pane: HTMLElement, ctx: PrrPageRef, data: PrrLoadedReview) {
    if (held) { held.remove(); held = null; }
    if (pane.hidden !== true) { pane.hidden = true; pane.dataset.prrHid = '1'; }
    const outdated = host ? shown !== data.review.id : true;
    if (outdated) { if (host) host.remove(); render(ctx, data); }
    if (host!.previousElementSibling !== pane) pane.after(host!);
  }
  // GitHub's own row keeps its selected marker while ours is picked, so two rows look selected: take the marker off, remember it, put it back.
  const MARKS = [K.SELECTED];
  function unmark(list: Element) {
    K.rows(list).filter((row: Element) => !(group && group.contains(row))).forEach((row: Element) => {
      [row, ...Array.from(row.querySelectorAll('*'))].forEach((n) => {
        if (group && group.contains(n)) return;
        const cur = n.getAttribute('aria-current');
        if (cur && cur !== 'false') { taken.push({ n, attr: 'aria-current', value: cur }); n.removeAttribute('aria-current'); }
        if (n.getAttribute('aria-selected') === 'true') { taken.push({ n, attr: 'aria-selected', value: 'true' }); n.removeAttribute('aria-selected'); }
        MARKS.filter((c: string) => n.classList.contains(c)).forEach((c: string) => { taken.push({ n, cls: c }); n.classList.remove(c); });
      });
    });
  }
  function remark() {
    taken.splice(0).forEach((t) => { if (t.cls) t.n.classList.add(t.cls); else t.n.setAttribute(t.attr!, t.value!); });
  }
  function conceal() {
    remark();
    clearTimeout(polling);
    polling = 0;
    shownPane = null;
    if (host) { host.remove(); host = null; shown = ''; }
    if (held) { held.remove(); held = null; }
    document.querySelectorAll<HTMLElement>('[data-prr-hid]').forEach((p) => { p.hidden = false; delete p.dataset.prrHid; });
  }
  // #ai-review before the review is read: our pane says so, or why it could not, in place of GitHub's own check
  function hold(pane: HTMLElement, ctx: PrrPageRef, text: string, retry?: () => unknown) {
    if (pane.hidden !== true) { pane.hidden = true; pane.dataset.prrHid = '1'; }
    // focus inside the pane being replaced, such as on Try again, moves to the new one's heading
    const focused = !!held && document.activeElement === held;
    if (held) held.remove();
    held = PRR.el('div', '');
    held.setAttribute(OURS, 'pane');
    held.id = 'prr-checks-pane';
    stopKeys(held);
    const root = held.attachShadow({ mode: PRR.config.shadowMode });
    const wrap = PRR.el('div', 'wrap');
    const said = retry ? danger(text) : PRR.el('p', 'muted failed', text);
    said.setAttribute('role', retry ? 'alert' : 'status');
    const title = PRR.el('h1', '', 'AI review');
    title.tabIndex = -1;
    wrap.append(title, said);
    if (retry) {
      const button = PRR.el('button', 'prr-again', 'Try again');
      button.type = 'button';
      button.addEventListener('click', retry);
      wrap.appendChild(button);
    }
    root.append(PRR.el('style', '', PANE_CSS + self.PRRUI.checksList.CSS), wrap);
    pane.after(held);
    if (focused) title.focus();
  }
  function cleanup() {
    conceal();
    if (group) { group.remove(); group = null; }
  }

  // a review that could not be read keeps its entry, and its pane says why with a way to ask again
  function showBroken(tpl: PrrRowTemplate, pane: HTMLElement, ctx: PrrPageRef) {
    addDocStyle();
    placeGroup(tpl, { failed: true });
    const link = group!.querySelector('[' + OURS + '="row"]')!;
    const item = group!.querySelector('[' + OURS + '="item"]')!;
    const picked = location.hash === HASH;
    if (picked) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
    item.classList.toggle(K.SELECTED, picked);
    if (!picked) return conceal();
    unmark(tpl.list!);
    hold(pane, ctx, broken, () => { failedAt = 0; schedule(); });
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      const ctx = PRR.isOff() ? null : context();
      if (!ctx) { if (key) { key = ''; review = null; loading = null; cleanup(); } stamp('idle'); return; }
      const now = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
      if (now !== key) { key = now; review = null; loading = null; failedAt = loadedAt = 0; broken = ''; cleanup(); }
      const tpl: PrrRowTemplate = K.rowTemplate(K.find().elements[0]);
      if (!tpl.list) { cleanup(); stamp('no-anchor', 'list'); return; }
      const pane = K.pane().elements[0];
      if (!pane) { cleanup(); stamp('no-anchor', 'pane'); return; }
      if (!review) {
        if (location.hash !== HASH) conceal();
        const since = Date.now() - failedAt;
        const waiting = failedAt > 0 ? since < PRR.config.graceMs * 2 : false;
        if (waiting) { if (broken) showBroken(tpl, pane, ctx); return; }
        stamp('loading');
        if (location.hash === HASH) hold(pane, ctx, 'Loading the AI review…');
        loading = loading || load(ctx);
        const reply = await loading;
        loading = null;
        if (key !== now) return;
        if (!reply.ok) {
          // no review is an answer, not a failure: ask again much later, or when the tab is come back to
          failedAt = Date.now() + (reply.state === 'no-review' ? 300000 : 0);
          stamp(reply.state === 'no-review' ? 'no-review' : 'message', reply.state);
          broken = '';
          if (reply.state === 'no-review') { cleanup(); return; }
          // with no helper installed there is nothing to list, so only the address shows why
          if (reply.state === 'host-missing') {
            cleanup();
            if (location.hash === HASH) hold(pane, ctx, reply.message || 'The AI review could not be loaded.', () => { failedAt = 0; schedule(); });
          } else {
            broken = reply.message || 'The AI review could not be loaded.';
            showBroken(tpl, pane, ctx);
          }
          // nothing else may move on the page, so ask again once the wait is over
          setTimeout(schedule, PRR.config.graceMs * 2 + 50);
          return;
        }
        broken = '';
        if (group && group.dataset.prrFailed) { group.remove(); group = null; }
        // the contract: a review that lists no checks has no page here
        const tab = await partsOf(reply.review.id).get('tab');
        if (key !== now) return;
        bare = !!tab && !(tab.checks || []).length && (tab.conventions || {}).state !== 'not_loaded';
        review = reply;
      }
      if (bare) { cleanup(); stamp('no-checks'); return; }
      addDocStyle();
      placeGroup(tpl, review);
      const link = group!.querySelector('[' + OURS + '="row"]')!;
      const item = group!.querySelector('[' + OURS + '="item"]')!;
      if (location.hash === HASH) {
        link.setAttribute('aria-current', 'true');
        item.classList.add(K.SELECTED);
        unmark(tpl.list!);
        reveal(pane, ctx, review);
        stamp('selected');
      } else {
        link.removeAttribute('aria-current');
        item.classList.remove(K.SELECTED);
        conceal();
        stamp('ready');
      }
    } catch (e) {
      stamp('message', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();

  function githubRowClicked(target: EventTarget | null) {
    if (!group) return false;
    if (!(target instanceof Element)) return false;
    const list = K.find().elements[0];
    if (!list) return false;
    // one of GitHub's row links, not a suite's summary: opening or closing a suite picks nothing
    const picks = [list.contains(target), !group.contains(target), !!target.closest('a[href]')];
    return picks.every(Boolean);
  }
  document.addEventListener('click', (e) => {
    if (location.hash !== HASH) return;
    if (!githubRowClicked(e.target)) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    conceal();
    schedule();
  }, true);

  PRR.loop.register('checks', apply, { surfaces: ['checks tab'], stamp: 'prrChecks' });
})(self.PRR);
