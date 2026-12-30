// The page-level parts: the agent button for every marked comment, and on Files changed the progress tracker in GitHub's bar and moving between comments.
interface PrrPageActions {
  say(tone: string, text: string, action?: PrrNoticeData['action'], quiet?: boolean): HTMLDivElement;
  unsay(box: Node | null): void;
  focus(): void;
  problem?: string;
  draw(ctx: PrrPageCtx | null, data: PrrPageData | null): void;
  /** draws the tracker alone, for when only your place on the page has changed */
  track(): void;
  /** what the row under Reviewers last heard of the AI review */
  reviewStatus(ctx: Pick<PrrPageCtx, 'owner' | 'repo' | 'pr'>, reply: PrrBlockReply): void;
  remove(): void;
}
interface Prr { pageActions: PrrPageActions }
type PrrPageRow = PrrBlockRow;
type PrrPageData = PrrBlockData;
interface PrrBlockRow { outdated?: boolean; created_at?: string }
interface PrrBlockReply { running?: unknown }
type PrrPageItem = PrrTrackingItem<PrrBlockRow>;
interface PrrPageDrawn { nodeId?: string; id?: string; container: HTMLElement }
interface PrrPageShown { container: HTMLElement; folded?: boolean }
interface PrrPageHand { moved: boolean; stop?: () => void }
interface PrrPageBar {
  /** drawn before the comments were read */
  early: boolean;
  host: HTMLElement; root: ShadowRoot; parts: HTMLElement[]; extra: HTMLElement | null;
  copy: HTMLElement | null;
}
interface PrrPageTrack { made: PrrTrackerHandle; host: HTMLElement; key: string }
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).pageActions) return;
  const A = PRR.anchors, H = A.header, F = A.files, UI = self.PRRUI;
  const { el } = UI.kit;
  const P = (PRR.pageActions = {} as PrrPageActions);
  let bar: PrrPageBar | null = null, copyButton: HTMLButtonElement | null = null, signature = '';
  let track: PrrPageTrack | null = null, watched: (() => void) | null = null, sized: { bar: Element; seen: ResizeObserver } | null = null, offset: { key: string; style: HTMLStyleElement; tree: Element | null } | null = null;
  let at = '', atIndex = -1, latest = 0;
  // what the comments side holds now, the set it is, and what the reader chose to follow: undefined until that has been read
  let tracked: PrrPageItem[] = [], drawnSet: PrrTrackSet | null = null, chosen: PrrTrackerMode | null | undefined;
  // for this pull request: what the bar opened on, so it does not swap as you work
  let opened: PrrTrackerMode | null = null, keptFor = '';
  const onPullRequest = () => { const [, owner, repo, kind, pr] = location.pathname.split('/'); return kind === 'pull' && owner + '/' + repo + '#' + pr === keptFor; };
  let choosing = false;
  const said = el('div', { class: 'prr-page-said' });
  const heard = UI.kit.announcer();
  heard.node.classList.add('prr-announce');
  let saidHost: HTMLElement | null = null, earHost: HTMLElement | null = null;
  // the warning that not every comment was read, while it is the message shown
  let unreadBox: HTMLDivElement | null = null, warned = false;
  // the AI review of this pull request, so Files changed can say it is running
  const review: { key: string; running: boolean; watched?: boolean; due?: PrrPageCtx | null; timer: number | ReturnType<typeof setTimeout> } = { key: '', running: false, timer: 0 };
  const waitToWatch = (ctx: PrrPageCtx) => { clearTimeout(review.timer); review.timer = setTimeout(() => watchReview(ctx), (PRR.config as Prr['config'] & { rowPollMs?: number }).rowPollMs || 5000); };
  document.addEventListener('visibilitychange', () => { const { due } = review; if (!document.hidden && due) watchReview(due); });

  function unsay() {
    said.replaceChildren();
    if (saidHost) saidHost.remove();
    // the headers come back up
    if (offset) show();
  }
  // The one message area of the page. A message stays until it is dismissed or something else is said: some are instructions.
  function say(tone: string, text: string, action?: PrrNoticeData['action']) {
    const calm = tone === 'success' || tone === 'muted';
    const box = UI.notice.build({ tone, text, action }).root;
    // a box that arrives already filled may not be read out, so the announcer says the calm ones
    if (calm) box.removeAttribute('role');
    const close = el('button', { type: 'button', class: 'prr-button prr-button-small prr-button-icon prr-button-quiet prr-dismiss', 'aria-label': 'Dismiss' }, UI.kit.icon('x'));
    close.addEventListener('click', () => { unsay(); P.focus(); });
    box.append(UI.kit.tip(close, 'Dismiss'));
    if ((UI as Partial<PrrUi>).errors) UI.errors.link(box, text);
    said.replaceChildren(box);
    show();
    if (calm) heard.say(text);
    return box;
  }
  P.say = say;
  // takes back a message, unless something else has been said since
  P.unsay = (box: Node | null) => { if (said.contains(box)) unsay(); };
  // after GitHub's sticky bar, staying there with it, else after its whole header: never inside the title row
  function placeSaid() {
    const slot = H.actions();
    if (!slot || !said.childElementCount) { if (saidHost) saidHost.remove(); return; }
    const sticky = H.stickyBar();
    const after = sticky || (slot.parent as Element).closest('.gh-header') || (slot.parent as Element).closest('[data-component="PageHeader"]')
      || (H.overviewBar(slot.parent as Element) && document.querySelector('[data-component="PageHeader"]')) || slot.parent;
    if (!saidHost) saidHost = UI.shadow('div', 'prr-said-host', said).host;
    if (saidHost.previousSibling !== after) (after as Element).after(saidHost);
    saidHost.toggleAttribute('data-prr-sticks', !!sticky);
    const top = sticky ? foot(sticky) + 'px' : '';
    if (saidHost.style.top !== top) saidHost.style.top = top;
  }
  // a live region has to be on the page before its words are
  function listen() {
    if (!earHost) earHost = UI.shadow('div', 'prr-announce-host', heard.node).host;
    if (!earHost.isConnected) document.body.append(earHost);
  }
  const keyOf = (ctx: Pick<PrrPageCtx, 'owner' | 'repo' | 'pr'>) => ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
  const fields = (ctx: PrrPageCtx, more?: object) => Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }, more);
  const comments = (n: number) => UI.kit.plural(n, 'comment', 'comments');

  const UNFINISHED: Record<string, string> = { failed: 'The agent review did not finish.', stopped: 'The agent review stopped.' };
  async function watchReview(ctx: PrrPageCtx): Promise<void> {
    const key = review.key;
    clearTimeout(review.timer);
    // nobody is looking: asked once when they come back
    review.due = document.hidden ? ctx : null;
    if (review.due) return;
    // the row under Reviewers is asking already, and passes on what it hears
    if (PRR.reviewers?.row()) { if (review.running) waitToWatch(ctx); return; }
    const reply = await PRR.block.ask(PRR.contract.op.REVIEW_STATUS, fields(ctx));
    if (key !== review.key) return;
    told(ctx, reply);
    if (review.running) waitToWatch(ctx);
  }
  P.reviewStatus = (ctx, reply) => { if (keyOf(ctx) === review.key) { const now = PRR.block.ctx(); if (now) told(now, reply); }; };
  function told(ctx: PrrPageCtx, reply: PrrBlockReply) {
    const was = review.running;
    // an answer that failed says nothing about the review: ask again
    if (reply.ok) review.running = !!reply.running;
    if (review.running === was) return;
    PRR.block.redrawBar();
    if (!ctx.onFiles) return;
    if (review.running) sayRunning(ctx);
    else if (reply.last && UNFINISHED[reply.last.state]) say('danger', UNFINISHED[reply.last.state] + ' See Reviewers on the Conversation tab.');
    else if (reply.last && reply.last.state === 'partial') say('warning', 'Reviewed, but not every check ran.', { label: 'Reload page', onSelect: () => location.reload() });
    else say('success', 'Agent review finished.', { label: 'Reload page', onSelect: () => location.reload() });
  }
  // Files changed has no Reviewers row, so the message leads to the one that can stop the review
  function sayRunning(ctx: PrrPageCtx, note?: string) {
    say('muted', 'Agent review running.' + (note ? ' ' + note : ''), { label: 'See Conversation', onSelect: () => location.assign('/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr) });
  }
  P.focus = () => { if (copyButton && copyButton.isConnected) copyButton.focus(); };
  const pendingRows = (data: PrrPageData) => data.comments.filter((r) => r.pending && r.mine);
  // every comment on the page by both its names, read once for a whole list of rows
  function onPage() {
    const found = new Map<string, PrrPageDrawn>();
    PRR.block.onPage().forEach((p: PrrPageDrawn) => [p.nodeId, p.id].forEach((name) => { if (name && !found.has(name)) found.set(name, p); }));
    return found;
  }
  const elementOf = (row: PrrPageRow, found: Map<string, PrrPageDrawn>) => found.get(row.node_id) || found.get(String(row.id));

  // the file tree names a file by the hash of its path
  const hashes = new Map<string, string>();
  async function hash(path: string) {
    if (!hashes.has(path)) {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path));
      hashes.set(path, Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join(''));
    }
    return hashes.get(path);
  }
  const statusOf = (data: PrrPageData, row: PrrPageRow) => PRR.block.statusOf(data, row);

  const drawnNow = (node: Element | null) => !!node && node.getClientRects().length > 0;
  // the comment if it can be seen, else the nearest thread card around it that can: a folded or resolved thread
  function shown(row: PrrPageRow, comments = onPage()): PrrPageShown | null {
    const found = elementOf(row, comments);
    if (!found) return null;
    if (drawnNow(found.container)) return found;
    let card = found.container.closest<HTMLElement>(CARD);
    while (card && !drawnNow(card)) card = card.parentElement!.closest<HTMLElement>(CARD);
    return card ? { container: card, folded: true } : null;
  }
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  async function until<T>(look: () => T, ms: number) {
    for (let waited = 0; !look() && waited < ms; waited += 100) await pause(100);
    return look();
  }

  const MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  function watchHand() {
    const hand: PrrPageHand = { moved: false };
    const note = () => { hand.moved = true; };
    MOVES.forEach((type) => window.addEventListener(type, note, { capture: true, passive: true }));
    hand.stop = () => MOVES.forEach((type) => window.removeEventListener(type, note, { capture: true }));
    return hand as Required<PrrPageHand>;
  }

  const SEEK_MS = 6000, STUCK = 6;
  const nameOf = (file: Element) => PRR.anchors.header.fileName(file);
  // With no file tree to press, scrolls the way the file lies so GitHub draws it. false: the reader took over.
  async function seek(row: PrrPageRow, mine: number) {
    const first = H.files()[0];
    const way = first && String(row.path).localeCompare(nameOf(first)) < 0 ? -1 : 1;
    const from = window.scrollY, hand = watchHand(), end = Date.now() + SEEK_MS;
    let stuck = 0;
    while (!hand.moved && mine === latest && !H.file(row.path) && stuck < STUCK && Date.now() < end) {
      const before = window.scrollY;
      window.scrollBy({ top: way * window.innerHeight * 0.8, behavior: 'instant' });
      await pause(150);
      stuck = Math.abs(window.scrollY - before) < 1 ? stuck + 1 : 0;
    }
    hand.stop();
    if (hand.moved || mine !== latest) return false;
    if (!H.file(row.path)) window.scrollTo({ top: from, behavior: 'instant' });
    return true;
  }

  // Opens a closed file and asks GitHub for one it has not drawn. Presses nothing else. null: the reader took over.
  async function reach(row: PrrPageRow, mine: number): Promise<PrrPageShown | false | null> {
    if (shown(row)) return shown(row);
    let file = H.file(row.path);
    if (!file && row.path) {
      const link = F.treeLinks().get((await hash(row.path))!);
      if (link) { link.click(); await until(() => H.file(row.path) || shown(row), 5000); }
      else if (!row.outdated && !(await seek(row, mine))) return null;
      file = H.file(row.path);
    }
    if (mine !== latest || !file) return shown(row) || false;
    const toggle = !shown(row) && H.expander(file);
    if (toggle) toggle.click();
    else if (!shown(row)) file.scrollIntoView({ behavior: 'instant' });
    await until(() => shown(row) || H.loader(file), 1000);
    const load = !shown(row) && H.loader(file);
    if (load) load.click();
    return (await until(() => shown(row), load ? 5000 : 1000)) || false;
  }

  // the height the sticky bar, a message under it and the file's header take from the top of the window
  function under(node: Element | null) {
    const sticky = H.stickyBar(), head = node && H.fileHeader(node);
    return (sticky ? sticky.getBoundingClientRect().height : 0) + messageHeight() + (head ? head.getBoundingClientRect().height : 0) + 16;
  }
  const CARD = '[data-testid="review-thread"], review-thread-collapsible, .js-resolvable-timeline-thread-container';
  // the thread's heading for its first comment, the comment itself for a reply
  function target(found: PrrPageShown, all: PrrPageDrawn[] = PRR.block.onPage()) {
    if (found.folded) return found.container;
    const card = found.container.closest<HTMLElement>(CARD);
    const first = card && all.find((p) => card.contains(p.container));
    return card && first && first.container === found.container ? card : found.container;
  }
  function land(node: Element, mine: number) {
    const move = () => {
      const by = node.getBoundingClientRect().top - under(node);
      if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: 'instant' });
    };
    move();
    // GitHub draws more as it scrolls, so look once more, unless the reader has moved
    const hand = watchHand();
    setTimeout(() => {
      hand.stop();
      if (!hand.moved && mine === latest && node.isConnected) move();
    }, 300);
  }

  // ---- the tracker's two sides

  // In page order, as the arrows go. null: not known for certain, so nothing is counted.
  function commentsSide(ctx: PrrPageCtx, data: PrrPageData): PrrTrackerData['comments'] {
    const now = self.PRR_TRACKING.track(data, { wholeDiff: ctx.wholeDiff, files: data.partial ? [] : PRR.trackFiles.order(ctx, data.comments) });
    // read from the page alone, or not to the end, your pending comments are only sure when GitHub counts as many
    const sure = !data.loading && !data.unread && (!data.partial || (now.set === 'pending' && now.items.length === A.unfinished.total()));
    const set = sure ? now.set : null;
    tracked = set ? now.items : [];
    // every comment was read and there is none to track: that is a count too
    // with nothing back on someone else's, or on one that is over, "0/0" would say nothing
    if (!set) return sure && self.PRR_TRACKING.isOwn(data) && !['merged', 'closed'].includes(data.state) ? { set: 'pending', items: [], at: -1 } : null;
    drawnSet = set;
    const on = tracked.findIndex((one) => one.row.node_id === at);
    // its place as the list is now, for when it leaves the list
    if (on >= 0) atIndex = on;
    return { set, at: on,
      items: tracked.map(({ row, status, newReply }) => ({ author: row.author, created: row.created_at, text: words(row.body), path: row.path, line: row.line, status, newReply })) };
  }
  // the first words of a comment, without its markup
  const words = (body: string) => (body || '').slice(0, 600).replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<[^>]+>/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[\s>#*-]+/gm, ' ').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);

  function trackerData(ctx: PrrPageCtx, data: PrrPageData): PrrTrackerData {
    // asked for from the start, so the list is there as soon as the comments are
    const files = PRR.trackFiles.side(ctx), comments = commentsSide(ctx, data);
    if (data.loading || chosen === undefined) return { mode: 'comments', files: null, comments: null };
    if (!opened) {
      const first = comments && tracked.some((one) => one.row.pending || !one.done || one.newReply) ? 'comments' : 'files';
      if (data.unread) return { mode: chosen || first, files, comments };
      opened = first;
    }
    if (files && !data.partial && !data.unread) {
      const on = new Map<string, number>();
      data.comments.forEach((row) => { if (row.path) on.set(row.path, (on.get(row.path) || 0) + 1); });
      files.items = files.items.map((file) => ({ ...file, comments: on.get(file.path) }));
    }
    return { mode: chosen || opened, files, comments };
  }

  function askMode() {
    if (chosen !== undefined || choosing) return;
    choosing = true;
    self.PRR_SETTINGS.track().then((mode) => { if (chosen === undefined) chosen = mode; choosing = false; PRR.block.redrawBar(); });
  }

  // In a host of its own: the copy menu is drawn again far more often, and would take the focus and an open preview with it
  function drawTrack(ctx: PrrPageCtx, data: PrrPageData): boolean {
    const slot = ctx.onFiles && H.stickyBar() ? H.actions() : null;
    if (!slot) { if (track) { track.made.close(); track.host.remove(); } track = null; tracked = []; drawnSet = null; latest++; PRR.trackFiles.rest(); return false; }
    askMode();
    const now = trackerData(ctx, data), held = !!track && document.activeElement === track.host;
    if (!track) {
      const made = UI.tracker.build(now, { go: (index, how) => { if (how.mode === 'files') { latest++; PRR.trackFiles.go(index, how); } else goComment(index, how); }, mode: choose });
      track = { made, host: UI.shadow('div', 'prr-tracker-host', made.root).host, key: '' };
    } else track.made.update(now);
    track.host.hidden = track.made.root.hidden;
    // nothing left in it to hold the focus
    if (held && (track.host.hidden || document.activeElement !== track.host)) P.focus();
    const before = bar && bar.host.isConnected && bar.host.parentNode === slot.parent ? bar.host : slot.before;
    if (track.host.parentNode !== slot.parent || track.host.nextSibling !== before) (slot.parent as Element).insertBefore(track.host, before);
    // only what can change its width
    const key = JSON.stringify([now.mode, now.files && [now.files.items.length, now.files.items.filter((f) => f.state === 'viewed').length], now.comments && [now.comments.set, now.comments.items.length, now.comments.items.filter((c) => c.status && c.status !== 'improve' && c.status !== 'open').length]]);
    const moved = key !== track.key;
    track.key = key;
    return moved;
  }

  function choose(mode: PrrTrackerMode) {
    chosen = mode;
    self.PRR_SETTINGS.setTrack(mode);
    PRR.block.redrawBar();
  }

  // ---- moving

  // on someone else's pull request what is tracked is conversations, unless they are your pending comments
  const conversations = () => {
    const { data } = PRR.block.state();
    return (drawnSet === 'address' && !!data && !self.PRR_TRACKING.isOwn(data));
  };
  async function goComment(index: number, how: PrrTrackerHow) {
    const list = tracked.map((one) => one.row), n = list.length;
    if (!list[index]) return;
    let i = index, wrapped = how.wrapped;
    // the comment you were on has left the list: on from its place, going round at either end and past what is done
    if (how.from === 'arrow' && atIndex >= 0 && !list.some((r) => r.node_id === at)) {
      const left = (one: PrrPageItem) => !one.done || one.newReply, skip = drawnSet !== 'pending' && tracked.some(left);
      i = how.by > 0 ? atIndex : atIndex - 1;
      wrapped = false;
      for (let tries = 0; tries < n; tries += 1, i += how.by) {
        if (i < 0 || i >= n) { i = i < 0 ? n - 1 : 0; wrapped = true; }
        if (!skip || left(tracked[i]!)) break;
      }
    }
    const only = wrapped && list[i].node_id === at, talks = conversations();
    const others = !talks ? 'comments' + (n > 1 ? ' to address' : '') : n > 1 ? 'open conversations' : 'conversations';
    await go(list[i], ++latest, how.from === 'cell', wrapped ? (only ? 'There are no other ' + others + '.' : 'Back to the ' + (how.by < 0 ? 'last' : 'first') + (talks ? ' conversation.' : ' comment.')) : '');
  }

  async function go(row: PrrPageRow, mine: number, focus: boolean, wrapped: string): Promise<void> {
    at = row.node_id;
    atIndex = tracked.findIndex((one) => one.row.node_id === at);
    unsay();
    PRR.block.redrawBar();
    const found = await reach(row, mine);
    if (mine !== latest || found === null) return;
    if (!found) { lost(row, focus); return; }
    // going round the end is shown as well as said
    if (wrapped) say('muted', wrapped);
    const node = target(found);
    land(node, mine);
    // a cell goes to the comment; the arrows keep the focus, to be pressed again
    if (focus) {
      if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
      node.focus({ preventScroll: true });
    }
    const one = tracked.find((o) => o.row.node_id === row.node_id);
    if (!one) return;
    const kind = conversations() ? 'Conversation ' : 'Comment ', line = row.line ? ', line ' + row.line : '';
    heard.say((wrapped ? wrapped + ' ' : '') + kind + (tracked.indexOf(one) + 1) + ' of ' + tracked.length + '.' + (row.path ? ' ' + row.path + line + '.' : '')
      + (one.status ? ' ' + self.PRR_TRACKING.WORDS[one.status] + '.' : '') + (one.newReply ? ' New reply.' : ''));
  }

  function lost(row: PrrPageRow, focus: boolean) {
    const ctx = PRR.block.ctx();
    const file = row.path && !row.outdated ? H.file(row.path) : null;
    const hidden = !!file && !H.expander(file) && !H.loader(file) && H.linesDrawn(file);
    if (row.path && !row.outdated && !hidden) {
      say('muted', 'GitHub has not loaded ' + row.path + ' yet.', { label: 'Try again', onSelect: () => go(row, ++latest, focus, '') });
      return;
    }
    say('muted', hidden ? 'This comment is hidden on this page.' : row.path ? 'This comment is on an older version of the code.' : 'This comment is on the Conversation tab.',
      { label: 'See it on Conversation', onSelect: () => location.assign(PRR.block.linkTo(ctx!, row)) });
  }

  function forget() {
    at = '';
    atIndex = -1;
    latest++;
    unsay();
  }

  const needsWorkRows = (data: PrrPageData) => pendingRows(data).filter((r) => statusOf(data, r) === 'improve');
  // every marked comment and what its status asks for: Needs editing is edited, To address addressed, To reply drafted.
  // Draft, Ready, Addressed and Resolved are left out.
  function planned(data: PrrPageData) {
    const out: { row: PrrPageRow; action: PrrAction }[] = needsWorkRows(data).map((row) => ({ row, action: 'reword' }));
    if (data.state !== 'open') return out;
    const theirs = self.PRR_TRACKING.isOwn(data) ? PRR.block.toAddress(data)
      : PRR.block.waiting(data).filter((r) => !self.PRR_TRACKING.stateOf(data as PrrTrackingData, r as PrrTrackingRow).done);
    const answerable = new Set(PRR.block.toDraft(data).map((r) => r.node_id));
    theirs.forEach((row) => {
      if (statusOf(data, row) !== 'reply') out.push({ row, action: 'address' });
      else if (answerable.has(row.node_id)) out.push({ row, action: 'draft-reply' });
    });
    return out;
  }
  // one row over a bulk run: how many are done, how long it has taken, and Stop. One failure does not stop the others, and
  // the row then says how many failed, as the header button does, until it is dismissed.
  let bulking = false, failures = 0;
  async function bulk(words: string, nodes: string[], busy: (node: string) => boolean, stop: (node: string) => unknown, start: () => unknown, failed: (node: string) => boolean) {
    const slot = H.actions();
    if (!slot) { await start(); return; }
    document.querySelector('[data-prr-bulk]')?.remove();
    bulking = true;
    failures = 0;
    const count = el('span', { role: 'status' }), halt = UI.kit.button('Stop', { 'aria-label': 'Stop ' + (PRR.agentName || 'the agent') }, 'small');
    const began = Date.now(), time = UI.resultBox.timer(began);
    const spinner = el('span', { class: 'prr-spinner', 'aria-hidden': 'true' });
    const drawn = UI.shadow('div', 'prr-page-actions', el('p', {}, spinner, ' ', count, ' ', time, ' ', halt)), row = drawn.host;
    row.dataset.prrBulk = '';
    slot.parent.insertBefore(row, slot.before);
    PRR.block.redrawBar();
    let started = false, stopped = false, said = '', done = 0;
    // until start() is over, a comment it has not reached yet is not busy either: only one seen at work counts
    const seen = new Set<string>();
    const finished = () => {
      nodes.filter(busy).forEach((node) => seen.add(node));
      return nodes.filter((node) => !busy(node) && (started || seen.has(node))).length;
    };
    let stops: Promise<unknown[]> = Promise.resolve([]);
    halt.addEventListener('click', () => {
      if (stopped) return;
      stopped = true; done = finished();
      halt.setAttribute('aria-disabled', 'true');
      PRR.agent?.halt();
      stops = Promise.all(nodes.filter(busy).map(stop));
    });
    Promise.resolve(start()).finally(() => { started = true; });
    for (;;) {
      const ready = finished();
      const now = words + ' \u00b7 ' + ready + ' of ' + nodes.length + ' done';
      if (now !== said) count.textContent = said = now;
      if (stopped || (started && ready === nodes.length)) break;
      await new Promise((next) => setTimeout(next, 500));
    }
    if (stopped) count.textContent = 'Stopping\u2026';
    const still = (await stops).includes(false);
    bulking = false;
    failures = nodes.filter(failed).length;
    const rest = nodes.length - done;
    const summary = still ? 'Couldn\u2019t stop. ' + (PRR.agentName || 'The agent') + ' is still working.'
      : stopped && PRR.agent?.committed(nodes) ? 'Stopped. The commit was kept.'
      : stopped ? 'Stopped. ' + done + ' of ' + nodes.length + ' finished. ' + (rest === 1 ? 'The other one wasn\u2019t changed.' : 'The other ' + rest + ' weren\u2019t changed.')
      : failures ? (nodes.length - failures) + ' done, ' + failures + ' failed.' : UI.kit.plural(nodes.length, 'comment', 'comments') + ' done.';
    const close = UI.kit.button('Dismiss', {}, 'small');
    close.addEventListener('click', () => { row.remove(); failures = 0; PRR.block.redrawBar(); copyButton?.focus(); });
    time.remove();
    spinner.remove();
    const held = drawn.root.activeElement === halt;
    halt.replaceWith(close);
    if (held) close.focus();
    count.textContent = summary;
    PRR.block.redrawBar();
  }
  const points = () => (PRR.reply ? PRR.reply.openPoints() : []);
  function agentRows(ctx: PrrPageCtx, data: PrrPageData, agent: string): { rows: PrrAgentRow[]; ids: unknown[] } {
    const plan = planned(data), found = points();
    const of = (action: PrrAction) => plan.filter((one) => one.action === action).map((one) => one.row.node_id);
    const edit = of('reword'), reply = of('draft-reply'), pointKeys: string[] = PRR.reply ? PRR.reply.openPointKeys() : [], address = of('address').length + pointKeys.length;
    const marked = edit.length + reply.length + address;
    const posted = PRR.reply ? PRR.reply.posted() : [];
    const parts = [address && 'Address ' + address, reply.length && 'Draft reply ' + reply.length, edit.length && 'Edit ' + edit.length].filter(Boolean);
    const flags: { draft?: boolean; check?: boolean } = PRR.reply ? PRR.reply.flags() : {};
    // the agent cannot yet address: with anything to address, the row gives the one prompt instead of running part of it
    const addressable = !address || (!!PRR.agent && !!flags.check && !PRR.agent.addressing());
    const toAddress = of('address').concat(pointKeys);
    // while a bulk run is on, or an Address run it would need, neither row runs
    const taken = !!agent && (bulking || (!!address && !!PRR.agent?.addressing()));
    const runs = addressable && marked && (!edit.length || (PRR.ai && PRR.ai.flags().improve)) && (!reply.length || flags.draft);
    const rows: PrrAgentRow[] = [
      { id: 'marked', label: 'Marked comments', count: data.partial ? null : marked, sub: marked ? parts.join(' \u00b7 ') : 'Nothing is marked for action.',
        tip: 'Address comments', disabled: !marked || taken, why: taken ? agent + ' is already running' : null, copyOff: !marked,
        run: runs ? () => bulk(agent + ' is working on the marked comments', edit.concat(reply, toAddress), (node) => !!PRR.agent?.busy(node), (node) => PRR.agent.stop(node),
          () => Promise.all([edit.length ? PRR.ai.improveAll() : null, reply.length ? PRR.reply.draftAll(reply) : null, toAddress.length ? PRR.agent.address(toAddress) : null]),
          (node) => !!PRR.agent?.failed(node)) : null,
        copy: () => PRR.block.copyMarked(ctx, planned, found) },
      { id: 'check', label: 'Check changes', count: data.partial ? null : posted.length, sub: posted.length ? 'All posted comments' : 'No posted comments to check.',
        tip: 'Check changes', disabled: !posted.length || (!!agent && bulking), why: !!agent && bulking ? agent + ' is already running' : null, copyOff: !posted.length,
        run: flags.check ? () => bulk(agent + ' is checking changes', posted, (node) => PRR.reply.busy(node) || !!PRR.agent?.busy(node), (node) => (PRR.agent?.busy(node) ? PRR.agent.stop(node) : PRR.reply.stop(node)), () => PRR.reply.checkAll(),
          (node) => PRR.reply.failed(node) || !!PRR.agent?.failed(node)) : null,
        copy: () => PRR.block.copy(ctx, 'bulk-check', (fresh) => fresh.comments.filter((r) => posted.includes(r.node_id)), PRR.reply.openPoints(true)) },
    ];
    // the comments the rows act on: the same counts can stand for other comments
    return { rows, ids: [edit, reply, toAddress, posted] };
  }
  const menuOpen = () => !!bar && bar.parts.some((part) => part.querySelector('[aria-expanded="true"]'));

  function drawBar(ctx: PrrPageCtx, data: PrrPageData) {
    const slot = H.actions();
    if (!slot) { if (bar) bar.host.remove(); bar = null; P.problem = 'no place for our buttons'; return; }
    P.problem = '';
    const agent = PRR.agentName || '';
    // GitHub's own count, which holds without the helper; never on the Overview layout
    const unsent = ctx.onConversation && PRR.seen && !(A.layout && A.layout.kind() === 'preview') ? PRR.seen.pending() : 0;
    const colleague = !!data.viewer && data.viewer !== data.author && data.state === 'open';
    // nothing of yours to work on or to check: no button
    const { rows, ids } = agentRows(ctx, data, agent);
    const any = pendingRows(data).length || rows.some((r) => !r.disabled);
    const want = JSON.stringify([ctx.onFiles, agent, any, rows.map((r) => [r.count, r.sub, !!r.run, r.disabled]), ids, failures, review.running, data.state, !!data.loading, !!(data.partial || data.unread), colleague, unsent]);
    // Overview's bar: GitHub fills it after ours are there, and ours stay before its Submit review
    const astray = !!bar && !!slot.before && (!!slot.lead || !!H.overviewBar(slot.parent as Element)) && bar.host.nextSibling !== slot.before;
    if (bar && bar.host.isConnected && bar.host.parentNode === slot.parent && !astray && (signature === want || (menuOpen() && !(bar.early && !data.loading)))) return;
    // a menu opened while the page was loading holds only what was known then: it is drawn again, still open
    const wasOpen = !!bar?.copy?.querySelector('[aria-expanded="true"]');
    // the focus goes back to the same button of the new bar
    const held = bar && bar.root.activeElement;
    if (bar) bar.host.remove();
    const copy = any ? UI.agentMenu.build({ agent, rows, bulk: true, failed: () => say('danger', UI.notice.WORDS.copy),
      setup: () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS, section: 'h-ai' }) }) : null;
    if (copy && failures) {
      copy.button.querySelector('.prr-icon:last-child')?.before(el('span', { class: 'prr-bulk-failed' }, failures + ' failed'));
      copy.button.setAttribute('aria-label', (agent || 'Agent') + ' actions, ' + failures + ' failed');
    }
    let finish: HTMLAnchorElement | null = null;
    if (!ctx.onFiles && unsent) {
      const words = comments(unsent).replace(' ', ' pending ');
      finish = el('a', { class: 'prr-button prr-finish-review', href: H.filesLink(ctx), 'aria-label': 'Finish your review, ' + words,
        title: 'Submit your review to post your ' + words + '.' }, 'Finish your review', el('span', { class: 'prr-count' }, String(unsent)));
    }
    signature = want;
    copyButton = copy && copy.button;
    if (!copy && !finish) { bar = null; return; }
    // a menu that was open while the data changed is drawn again once it shuts
    copy?.list.addEventListener('toggle', (e) => { if ((e as ToggleEvent).newState === 'closed') setTimeout(() => PRR.block.redrawBar()); });
    const drawn = UI.shadow('div', 'prr-page-actions', copy && copy.root, copy && copy.failed, finish);
    bar = { early: !!data.loading, host: drawn.host, root: drawn.root, parts: copy ? [copy.root] : [], extra: finish, copy: copy && copy.root };
    slot.parent.insertBefore(bar.host, slot.before);
    matchGithub(slot, [copy && copy.root, finish].filter(Boolean) as HTMLElement[], bar.host);
    fit(ctx);
    if (held) {
      const same = Array.from(drawn.root.querySelectorAll<HTMLElement>('button, a')).find((node) => node.className === held.className && node.textContent === held.textContent && node.getAttribute('aria-label') === held.getAttribute('aria-label') && node.getClientRects().length);
      const to = same || copyButton;
      if (to) (to as HTMLElement).focus({ preventScroll: true });
    }
    if (wasOpen && copy) copy.button.click();
  }

  // our buttons take the size of the GitHub button they stand beside, and never touch it
  function matchGithub(slot: PrrPlace, parts: HTMLElement[], host: HTMLElement) {
    // the Conversation header has nothing to stand before: ours go last, beside GitHub's last button
    const near = !slot.before ? Array.from((slot.parent as Element).querySelectorAll('button, summary')).filter((node) => node.getClientRects().length).pop()
      : [slot.before as Element, ...(slot.before as Element).querySelectorAll('button, summary')].find((node) => node.matches('button, summary') && node.getClientRects().length);
    // GitHub's buttons in classic Files changed are all small
    const tools = (slot.parent as Element).matches('.pr-review-tools');
    const theirs = near && near.getBoundingClientRect();
    // Overview's bar is empty before you scroll: ours are small there from the start
    const empty = !near && !!H.overviewBar(slot.parent as Element);
    if (!empty && !tools && (!theirs || !theirs.height)) return;
    if (empty || tools || theirs!.height < 30) {
      parts.flatMap((part) => [part, ...part.querySelectorAll('.prr-button:not(.prr-agent-copy)')])
        .filter((node) => node.classList.contains('prr-button')).forEach((node) => node.classList.add('prr-button-small'));
    }
    // tidy-github.css spaces the row of classic Files changed
    if (!theirs || !slot.before || (self.PRR_TIDY && (slot.parent as Element).matches('.pr-review-tools'))) return;
    // classic GitHub floats its review tools: unfloated, ours would be laid out after Review changes
    if (getComputedStyle(slot.before as Element).float === 'left') host.style.float = 'left';
    // from the styles, not from where the boxes are: ours may not have its width yet
    const px = (node: Element, name: 'columnGap' | 'marginRight' | 'marginLeft' | 'paddingLeft') => parseFloat(getComputedStyle(node)[name]) || 0;
    const space = px(host.parentNode as Element, 'columnGap') + px(host, 'marginRight') + px(slot.before as Element, 'marginLeft') + (near === slot.before ? 0 : px(slot.before as Element, 'paddingLeft'));
    if (space < 8) host.style.marginRight = (px(host, 'marginRight') + 8 - space) + 'px';
  }

  // on Files changed, for as long as GitHub's bar is over the files
  function watch(on: boolean) {
    if (on === !!watched) return;
    if (watched) { watched(); watched = null; return; }
    document.addEventListener('focusin', uncover);
    watched = () => document.removeEventListener('focusin', uncover);
  }
  // The browser counts a control behind the bar or a file's header as in view: one reached by keyboard is brought out
  function uncover(e: FocusEvent) {
    const node = e.target as Element, inner = e.composedPath()[0] as Element;
    if (!H.inFile(node) || !inner.matches(':focus-visible')) return;
    requestAnimationFrame(() => {
      const head = H.fileHeader(node), box = inner.getBoundingClientRect(), line = under(node);
      if (!node.matches(':focus, :focus-within') || (head && head.contains(node)) || !box.height || box.height > window.innerHeight - line) return;
      // 16px of the line is air
      if (box.top < line - 16) window.scrollBy({ top: box.top - line, behavior: 'instant' });
    });
  }
  function show() {
    placeSaid();
    // GitHub's file headers stick under the message, so neither covers them
    lower(messageHeight());
  }

  // GitHub's own places for what sticks are read again, then ours are set from them, all before the next paint
  function reseat() {
    lower(0);
    show();
  }

  // How far down the window GitHub's bar reaches while it is stuck. Whole pixels, rounded down, and our toolbar's line is left
  // out: what sticks under the bar starts behind its last pixel, so no seam opens between them at any zoom.
  function foot(sticky: HTMLElement) {
    const height = sticky.getBoundingClientRect().height - (sticky === joined ? 1 : 0);
    return Math.floor((parseFloat(getComputedStyle(sticky).top) || 0) + height);
  }
  // GitHub's toolbar on classic Files changed, or null
  function classicBar(ctx: PrrPageCtx) {
    const sticky = ctx.onFiles ? H.stickyBar() : null;
    return sticky && sticky.matches('.pr-toolbar') && H.firstFile() ? sticky : null;
  }
  // Marks that toolbar, which holds ours. overlay.css keeps it solid and one height, without waiting for GitHub to call it stuck.
  let joined: HTMLElement | null = null;
  function join(toolbar: HTMLElement | null) {
    if (joined && joined !== toolbar) joined.removeAttribute('data-prr-rows');
    joined = toolbar;
    if (joined) joined.setAttribute('data-prr-rows', '');
  }
  // how much of the page the stuck message takes
  const messageHeight = () => (saidHost && saidHost.isConnected && said.childElementCount && H.stickyBar() ? Math.floor(saidHost.getBoundingClientRect().height) : 0);
  // For as long as there is a tracker or a marked toolbar, stuck or not, GitHub's sticky file headers and file tree stick under it.
  const TREE = '.diff-sidebar, [data-target="diff-layout.sidebarContainer"], [role="tree"]';
  function stuck(node: Element | null) {
    while (node && node !== document.body && getComputedStyle(node).position !== 'sticky') node = node.parentElement;
    return node === document.body ? null : node;
  }
  function lower(height: number) {
    const sticky = H.stickyBar();
    // GitHub can draw the file headers or the file tree later, so they are looked for before the rules are kept
    const head = stuck(document.querySelector(H.fileHeads)), tree = stuck(document.querySelector(TREE));
    const key = [height, !!joined, sticky && (track || joined) ? foot(sticky) : 0, !!head].join(' ');
    if (offset && offset.key === key && offset.tree === tree) return;
    if (offset) { offset.style.remove(); if (offset.tree) offset.tree.removeAttribute('data-prr-under'); }
    offset = null;
    if (!height && !joined && !track) return;
    const style = document.createElement('style'), rules: string[] = [];
    // From where our rows really end, not from GitHub's own offset: that is never under 60px and comes a frame late.
    // With neither a tracker nor a marked toolbar, GitHub's offset stands unless its bar has outgrown it.
    const lands = (top: number) => (sticky && (track || joined) ? foot(sticky) : Math.max(top, sticky ? foot(sticky) : 0)) + height;
    const top = head && parseFloat(getComputedStyle(head).top);
    if (head && !Number.isNaN(top)) rules.push(H.fileHeads + ' { top: ' + lands(top!) + 'px !important; }');
    // a stuck header is drawn square and over its file's side lines, or the code behind shows in its round corners and along its edges
    // named twice, so that no later rule of GitHub's for ::before ties with it
    if (head && joined) rules.push(H.fileHeads + ' { container-type: scroll-state; }',
      '@container scroll-state(stuck: top) { ' + H.fileHeads + H.fileHeads + '::before { content: ""; display: block; position: absolute; z-index: -1; box-sizing: border-box; inset: 0 -1px -1px; border: solid var(--borderColor-default, #d1d9e0); border-width: 0 1px 1px; background: inherit; } }');
    const at = tree ? getComputedStyle(tree) : null;
    if (at && !Number.isNaN(parseFloat(at.top))) {
      tree!.setAttribute('data-prr-under', '');
      const most = parseFloat(at.maxHeight), top = parseFloat(at.top), to = lands(top);
      rules.push('[data-prr-under] { top: ' + to + 'px !important;' + (most ? ' max-height: ' + (most - (to - top)) + 'px !important;' : '') + ' }');
    }
    style.setAttribute('data-prr-offset', '');
    style.textContent = rules.join('\n');
    document.head.append(style);
    offset = { key, style, tree };
  }

  // Files changed: tidy-github.ts keeps GitHub's bar one row and says what gives way for it.
  // Elsewhere, where ours would widen GitHub's sticky bar or make it taller, Finish your review goes, then ours
  function fit(ctx: PrrPageCtx | null = PRR.block.ctx()) {
    const sticky = H.stickyBar() || (bar ? H.overviewBar(bar.host) : null);
    if (!sticky) return;
    if (ctx && ctx.onFiles && self.PRR_TIDY) {
      const files = !!track && !track.host.hidden && !!PRR.trackFiles.side(ctx);
      self.PRR_TIDY.fit(sticky, { size: (name) => { if (track) track.made.size(name); if (bar) bar.host.dataset.size = name; }, files });
      return;
    }
    if (!bar) return;
    const { extra, copy } = bar;
    [bar!.host, extra, copy].forEach((node) => { if (node) node.style.display = ''; });
    bar!.host.style.display = 'none';
    const line = sticky.querySelector<HTMLElement>(':scope > .diffbar') || sticky;
    const height = line.offsetHeight, width = Math.max(line.scrollWidth, line.clientWidth);
    bar!.host.style.display = '';
    const over = () => line.scrollWidth > width + 1 || line.offsetHeight > height + 1;
    // Finish your review is shortened before it goes: GitHub's own button is still there
    if (extra && extra.matches('.prr-finish-review')) {
      extra.firstChild!.textContent = 'Finish your review';
      if (over()) extra.firstChild!.textContent = 'Finish';
    }
    if (extra && over()) extra.style.display = 'none';
    if (over()) bar!.host.style.display = 'none';
  }
  // A new width means fitting again. A new height moves where a message sticks, as when GitHub adds the title once the
  // bar sticks; GitHub may move its own sticky parts a frame later.
  function resized() {
    const sticky = H.stickyBar();
    if (sized && sized.bar === sticky) return;
    if (sized) sized.seen.disconnect();
    sized = null;
    if (!sticky) return;
    const tall = () => sticky.getBoundingClientRect().height;
    let width = sticky.clientWidth, height = tall();
    const seen = new ResizeObserver(() => {
      const wider = sticky.clientWidth !== width;
      if (!wider && tall() === height) return;
      width = sticky.clientWidth;
      if (wider) fit();
      reseat();
      height = tall();
      requestAnimationFrame(() => { if (sized && sized.seen === seen) reseat(); });
    });
    seen.observe(sticky);
    sized = { bar: sticky, seen };
  }

  P.problem = '';
  // said once each time a read fails, and taken down when one works
  function warnUnread(data: PrrPageData) {
    if (!data.unread) {
      if (warned && unreadBox && unreadBox.isConnected) unsay();
      warned = false;
      return;
    }
    if (warned) return;
    warned = true;
    unreadBox = say('warning', 'Could not read all comments. Counts may be incomplete.', { label: 'Try again', onSelect: () => { warned = false; unsay(); PRR.block.refresh(); } });
  }

  P.track = function () {
    const ctx = PRR.block.ctx(), { data } = PRR.block.state();
    if (track && ctx && data && !PRR.isOff() && drawTrack(ctx, data)) fit(ctx);
  };
  P.draw = function (ctx: PrrPageCtx | null, data: PrrPageData | null) {
    if (!ctx || !data || PRR.isOff()) return;
    // the room of the last visit is being kept: ours go in once, when all of it is known
    if (ctx.onFiles && self.PRR_TIDY?.holding()) {
      askMode();
      const files = PRR.trackFiles.waiting(ctx);
      if (data.loading || chosen === undefined || files) return;
    }
    const key = keyOf(ctx);
    if (keptFor !== key) { keptFor = key; opened = null; }
    listen();
    const asked = review.key !== key;
    if (asked) { clearTimeout(review.timer); review.key = key; review.running = false; review.watched = false; review.due = null; }
    drawBar(ctx, data);
    // on a first visit whether a review can run is known only later
    if (!review.watched && data.ai === 'on') { review.watched = true; watchReview(ctx); }
    const widened = drawTrack(ctx, data);
    join(classicBar(ctx));
    watch(!!track);
    // tidy-github.ts has laid GitHub's bar out again for a move within Files changed: ours may be as before, so nothing else fits it
    if (widened || (ctx.onFiles && self.PRR_TIDY?.holding())) fit(ctx);
    show();
    warnUnread(data);
    resized();
    // the next load of this page starts from the bar as it is now
    if (ctx.onFiles && !data.loading) self.PRR_TIDY?.settle();
  };
  P.remove = function () {
    // a page starts with a removal, which leaves the room kept for its first draw; tidy-github.ts gives that up itself
    if (!self.PRR_TIDY?.holding()) self.PRR_TIDY?.unfit();
    [bar, track].forEach((part) => { if (part) part.host.remove(); });
    if (track) track.made.close();
    PRR.trackFiles.remove();
    unsay();
    if (earHost) earHost.remove();
    clearTimeout(review.timer);
    review.key = '';
    review.running = false;
    review.due = null;
    copyButton = null;
    bar = track = null;
    warned = false;
    drawnSet = null;
    // Commits and Checks are still this pull request
    if (!onPullRequest()) { keptFor = ''; opened = null; }
    tracked = [];
    forget();
    watch(false);
    join(null);
    lower(0);
    if (sized) sized.seen.disconnect();
    sized = null;
  };
})(self.PRR);
