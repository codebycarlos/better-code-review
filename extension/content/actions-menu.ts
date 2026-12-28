// The page-level parts: Review tools, Copy prompt for every waiting comment, and on Files changed the progress tracker in GitHub's bar and moving between comments.
// The one write to GitHub here is Delete all AI comments, which the helper carries out on your own pending comments only.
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
interface PrrBlockReply { ids?: string[]; kept?: number; running?: unknown; failed?: string[]; deleted?: number }
type PrrPageItem = PrrTrackingItem<PrrBlockRow>;
interface PrrPageDrawn { nodeId?: string; id?: string; container: HTMLElement }
interface PrrPageShown { container: HTMLElement; folded?: boolean }
interface PrrPageHand { moved: boolean; stop?: () => void }
interface PrrPageBar {
  /** drawn before the comments were read */
  early: boolean;
  host: HTMLElement; root: ShadowRoot; parts: HTMLElement[]; extra: HTMLElement | null;
  copy: HTMLElement | null; menu: PrrMenuHandle | null; tools(icon: boolean): void;
}
interface PrrPageTrack { made: PrrTrackerHandle; host: HTMLElement; key: string }
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).pageActions) return;
  const A = PRR.anchors, H = A.header, F = A.files, UI = self.PRRUI;
  const { el } = UI.kit;
  const P = (PRR.pageActions = {} as PrrPageActions);
  let bar: PrrPageBar | null = null, actionsButton: HTMLButtonElement | null = null, signature = '';
  let track: PrrPageTrack | null = null, watched: (() => void) | null = null, sized: { bar: Element; seen: ResizeObserver } | null = null, offset: { key: string; style: HTMLStyleElement; tree: Element | null } | null = null;
  let at = '', atIndex = -1, latest = 0;
  // what the comments side holds now, the set it is, and what the reader chose to follow: undefined until that has been read
  let tracked: PrrPageItem[] = [], drawnSet: PrrTrackSet | null = null, chosen: PrrTrackerMode | null | undefined;
  // for this pull request: the comments picked in Review tools, and what the bar opened on, so it does not swap as you work
  let prefer: PrrTrackSet | null = null, opened: PrrTrackerMode | null = null, keptFor = '';
  const onPullRequest = () => { const [, owner, repo, kind, pr] = location.pathname.split('/'); return kind === 'pull' && owner + '/' + repo + '#' + pr === keptFor; };
  let choosing = false;
  const said = el('div', { class: 'prr-page-said' });
  const heard = UI.kit.announcer();
  heard.node.classList.add('prr-announce');
  let saidHost: HTMLElement | null = null, earHost: HTMLElement | null = null;
  // the warning that not every comment was read, while it is the message shown
  let unreadBox: HTMLDivElement | null = null, warned = false;
  // the AI review of this pull request, so Review tools and Files changed can say it is running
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
    box.append(close);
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
    const after = sticky || (slot.parent as Element).closest('.gh-header') || (slot.parent as Element).closest('[data-component="PageHeader"]') || slot.parent;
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

  async function deleteAll(ctx: PrrPageCtx): Promise<void> {
    const busy = say('muted', 'Counting the AI comments\u2026');
    const counted = await PRR.block.ask(PRR.contract.op.DELETE_AI, fields(ctx));
    P.unsay(busy);
    if (!PRR.block.on(ctx)) return;
    if (!counted.ok) { say('danger', UI.errors.words(counted), { label: 'Try again', onSelect: () => deleteAll(ctx) }); return; }
    const n = counted.ids!.length;
    if (!n) { say('muted', 'There are no AI comments to delete.'); return; }
    const also = counted.kept ? ', including ' + counted.kept + ' AI ' + (counted.kept === 1 ? 'comment that was edited or whose review is no longer saved' : 'comments that were edited or whose review is no longer saved') : '';
    const gone = (n === 1 ? 'The 1 AI comment' : 'The ' + n + ' AI comments') + ' you have not edited will be deleted.';
    const pressed = await UI.confirm.ask({ title: 'Delete ' + n + ' AI ' + (n === 1 ? 'comment' : 'comments') + '?', lines: [gone, 'Comments you wrote or edited stay' + also + '.', 'You cannot undo this.'], confirmLabel: 'Delete ' + comments(n), danger: true, runningLabel: 'Deleting ' + comments(n) + '\u2026', run: () => remove(ctx, counted.ids!) });
    if (pressed && PRR.block.on(ctx)) focusAfter();
  }
  const UNFINISHED: Record<string, string> = { failed: 'The AI review did not finish.', stopped: 'The AI review stopped.', unreadable: 'The AI review could not be read.',
    no_review: 'The AI review finished, but saved no review.', cancelled: 'AI review cancelled.' };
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
    else if (reply.last && UNFINISHED[reply.last.state]) say(reply.last.state === 'cancelled' ? 'muted' : 'danger', UNFINISHED[reply.last.state] + ' See Reviewers on the Conversation tab.');
    else if (reply.last && reply.last.state === 'partial') say('warning', 'Reviewed, but not every check ran.', { label: 'Reload', onSelect: () => location.reload() });
    else say('success', 'AI review finished.', { label: 'Reload', onSelect: () => location.reload() });
  }
  // Files changed has no Reviewers row, so the message leads to the one that can stop the review
  function sayRunning(ctx: PrrPageCtx, note?: string) {
    say('muted', 'AI review running.' + (note ? ' ' + note : ''), { label: 'See Conversation', onSelect: () => location.assign('/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr) });
  }
  // one progress line while the AI works on several comments
  async function working(words: string, job: () => unknown) {
    const box = say('muted', words);
    try { await job(); } finally { P.unsay(box); }
  }
  P.focus = () => { if (actionsButton && actionsButton.isConnected) actionsButton.focus(); };
  // the dialog's opener was redrawn with the bar
  function focusAfter() {
    if (actionsButton && actionsButton.isConnected) { actionsButton.focus(); return; }
    said.setAttribute('tabindex', '-1');
    said.focus();
  }
  async function remove(ctx: PrrPageCtx, ids: unknown[]): Promise<void> {
    const busy = say('muted', 'Deleting ' + comments(ids.length) + '\u2026');
    const done = await PRR.block.ask(PRR.contract.op.DELETE_AI, fields(ctx, { ids }));
    P.unsay(busy);
    if (!PRR.block.on(ctx)) return;
    if (!done.ok) { say('danger', UI.errors.words(done), { label: 'Try again', onSelect: () => remove(ctx, ids) }); return; }
    await PRR.block.refresh();
    if (!PRR.block.on(ctx)) return;
    if (done.failed!.length) say('danger', done.deleted + ' deleted. ' + done.failed!.length + ' could not be deleted.', { label: 'Try again', onSelect: () => remove(ctx, done.failed!) });
    else say('success', done.deleted + ' deleted. Reload the page to see the change on GitHub.', { label: 'Reload', onSelect: () => location.reload() });
  }
  async function runReview(ctx: PrrPageCtx, more?: { since_review?: boolean }, note?: string) {
    const { data, current } = PRR.block.state();
    const done = await UI.startReview({
      call: () => PRR.block.ask(PRR.contract.op.START_REVIEW, fields(ctx, more)),
      info: { state: data!.state, own: self.PRR_TRACKING.isOwn(data!) },
      view: { key: current && !(PRR.reply && PRR.reply.offers().moved) ? 'reviewed' : '', since: !!(more && more.since_review) },
      opener: actionsButton
    });
    // the review goes on, and its own pull request says so when it is opened again
    if (!done || !PRR.block.on(ctx)) return;
    if (!done.started) {
      const open = () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS });
      say('danger', done.words, UI.errors.inPreferences(done.reason) ? { label: 'Open Preferences', onSelect: open } : null);
      return;
    }
    const row = PRR.reviewers && PRR.reviewers.row();
    if (row) row.update();
    review.running = true;
    if (ctx.onFiles) sayRunning(ctx, note);
    else say('success', 'AI review started.' + (note ? ' ' + note : ''));
    PRR.block.redrawBar();
    waitToWatch(ctx);
  }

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
    const now = self.PRR_TRACKING.track(data, { prefer, wholeDiff: ctx.wholeDiff, files: data.partial ? [] : PRR.trackFiles.order(ctx, data.comments) });
    // read from the page alone, or not to the end, your pending comments are only sure when GitHub counts as many
    const sure = !data.loading && ((!data.partial && !data.unread) || (now.set === 'pending' && now.items.length === A.unfinished.total()));
    const set = sure ? now.set : null;
    tracked = set ? now.items : [];
    // every comment was read and there is none to track: that is a count too
    if (!set) return sure ? { set: 'pending', items: [], at: -1 } : null;
    if (drawnSet && set !== drawnSet) forget();
    drawnSet = set;
    const on = tracked.findIndex((one) => one.row.node_id === at);
    // its place as the list is now, for when it leaves the list
    if (on >= 0) atIndex = on;
    return { set, at: on, everyone: set === 'address' && !self.PRR_TRACKING.isOwn(data),
      items: tracked.map(({ row, status, newReply }) => ({ author: row.author, created: row.created_at, text: words(row.body), path: row.path, line: row.line, status, newReply })) };
  }
  // the first words of a comment, without its markup
  const words = (body: string) => (body || '').slice(0, 600).replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<[^>]+>/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[\s>#*-]+/gm, ' ').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);

  function trackerData(ctx: PrrPageCtx, data: PrrPageData): PrrTrackerData {
    // asked for from the start, so the list is there as soon as the comments are
    const files = PRR.trackFiles.side(ctx), comments = commentsSide(ctx, data);
    if (data.loading || chosen === undefined) return { mode: 'comments', files: null, comments: null, loading: true };
    if (!opened) {
      const first = comments && comments.items.length && (comments.set !== 'address' || comments.items.some((one) => one.newReply || !['addressed', 'resolved'].includes(one.status!))) ? 'comments' : 'files';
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

  // what Review tools offers to track, when there is more than one choice or nothing is tracked
  function setsFor(ctx: PrrPageCtx, data: PrrPageData) {
    if (!ctx.onFiles || data.loading || data.partial || data.unread) return [];
    const { set, counts } = self.PRR_TRACKING.track(data, { prefer, wholeDiff: ctx.wholeDiff }), own = self.PRR_TRACKING.isOwn(data);
    const names: [PrrTrackSet, string][] = [['address', own ? 'Comments to address' : 'All conversations'], ['pending', 'Your pending comments'], ['look', 'Conversations to look at']];
    const sets = (own ? names : names.reverse()).filter(([name]) => counts[name]).map(([name, label]) => ({ set: name, label, count: counts[name], selected: name === set }));
    return sets.some((one) => !one.selected) ? sets : [];
  }
  function pick(set: PrrTrackSet) {
    prefer = set;
    choose('comments');
  }

  // In a host of its own: Review tools is drawn again far more often, and would take the focus and an open preview with it
  function drawTrack(ctx: PrrPageCtx, data: PrrPageData): boolean {
    const slot = ctx.onFiles && H.stickyBar() ? H.actions() : null;
    if (!slot) { if (track) { track.made.close(); track.host.remove(); } track = null; tracked = []; drawnSet = null; latest++; PRR.trackFiles.rest(); return false; }
    if (chosen === undefined && !choosing) {
      choosing = true;
      self.PRR_SETTINGS.track().then((mode) => { if (chosen === undefined) chosen = mode; choosing = false; PRR.block.redrawBar(); });
    }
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
    const key = JSON.stringify([now.mode, now.loading, now.files && [now.files.items.length, now.files.items.filter((f) => f.state === 'viewed').length], now.comments && [now.comments.set, now.comments.items.length, now.comments.items.filter((c) => c.status && c.status !== 'improve' && c.status !== 'open').length]]);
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
    return drawnSet === 'look' || (drawnSet === 'address' && !!data && !self.PRR_TRACKING.isOwn(data));
  };
  async function goComment(index: number, how: PrrTrackerHow) {
    const list = tracked.map((one) => one.row), n = list.length;
    if (!list[index]) return;
    let i = index, wrapped = how.wrapped;
    // the comment you were on has left the list: on from its place, going round at either end and past what is done
    if (how.from === 'arrow' && atIndex >= 0 && !list.some((r) => r.node_id === at)) {
      const left = (one: PrrPageItem) => !one.done || one.newReply, skip = drawnSet === 'address' && tracked.some(left);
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
    const hash = '#' + (row.thread ? 'discussion_r' : 'issuecomment-') + row.id;
    say('muted', hidden ? 'This comment is hidden on this page.' : row.path ? 'This comment is on an older version of the code.' : 'This comment is on the Conversation tab.',
      { label: 'See it on Conversation', onSelect: () => location.assign('/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr + hash) });
  }

  function forget() {
    at = '';
    atIndex = -1;
    latest++;
    unsay();
  }

  const notReadyRows = (data: PrrPageData) => pendingRows(data).filter((r) => statusOf(data, r) !== 'ready');
  const copyFor = (ctx: PrrPageCtx, kind: string) => PRR.block.copy(ctx, kind, kind === 'mine' || kind === 'mine-words' ? notReadyRows : kind === 'address' ? PRR.block.toAddress : PRR.block.toDraft);
  const menuOpen = () => !!bar && bar.parts.some((part) => part.querySelector('[aria-expanded="true"]'));

  function drawBar(ctx: PrrPageCtx, data: PrrPageData) {
    const slot = H.actions();
    if (!slot) { if (bar) bar.host.remove(); bar = null; P.problem = 'no place for the Review tools button'; return; }
    P.problem = '';
    const aiPending = pendingRows(data).filter((r) => r.ai).length;
    const mine = self.PRR_TRACKING.isOwn(data) && data.state === 'open';
    const mineToAnswer = mine ? PRR.block.toDraft(data).length : 0;
    const addressRows = mine ? PRR.block.toAddress(data) : [], toAddress = addressRows.length, general = addressRows.filter((r) => !r.thread).length;
    // null: Improve with AI is off or there is no comment of yours to improve
    const improve = PRR.ai && PRR.ai.flags().improve && pendingRows(data).length ? PRR.ai.marked() : null;
    const colleague = !!data.viewer && data.viewer !== data.author && data.state === 'open';
    const offers: Partial<ReturnType<PrrReplyApi['offers']>> = PRR.reply ? PRR.reply.offers() : {};
    // GitHub's own count, which holds without the helper; never on the Overview layout
    const unsent = ctx.onConversation && PRR.seen && !(A.layout && A.layout.kind() === 'preview') ? PRR.seen.pending() : 0;
    const pending = pendingRows(data).length;
    const notReady = PRR.ai && pending ? PRR.ai.notReady() : '';
    const codespace = !!(self.PRR_TIDY && self.PRR_TIDY.codespace());
    const toWork = notReadyRows(data).length;
    const sets = setsFor(ctx, data);
    const want = JSON.stringify([sets, general, ctx.onFiles, codespace, pending, toWork, notReady, aiPending, mineToAnswer, toAddress, review.running, data.state, data.commands, !!data.loading, !!(data.partial || data.unread), improve, colleague, offers, unsent]);
    if (bar && bar.host.isConnected && bar.host.parentNode === slot.parent && (signature === want || (menuOpen() && !(bar.early && !data.loading)))) return;
    // Review tools opened while the page was loading holds only what was known then: it is drawn again, still open
    const opened = !!bar && !!bar.menu && bar.menu.button.getAttribute('aria-expanded') === 'true';
    // the focus goes back to the same button of the new bar, or to Review tools
    const held = bar && bar.root.activeElement;
    if (bar) bar.host.remove();
    const copy = UI.copyPrompt.forAll({ waiting: mineToAnswer, address: toAddress, general, mine: toWork, partial: !!(data.partial || data.unread) }, { copy: (kind) => copyFor(ctx, kind),
      failed: () => say('danger', UI.notice.WORDS.copy) })!;
    const canRun = data.commands === 'ok';
    const improveAll = () => working('Improving ' + comments(improve!) + ' with AI\u2026', () => PRR.ai.improveAll());
    const checkAll = () => working('Checking ' + UI.kit.plural(checks!, 'change', 'changes') + ' with AI\u2026', () => PRR.reply.checkAll());
    const { drafts, checks, newCommits } = offers;
    const reviewNew = () => runReview(ctx, { since_review: true }, newCommits!.forced ? UI.prActions.FORCED : '');
    // in the row of Files changed it is its icon alone, whatever it says elsewhere
    const inRow = ctx.onFiles && !!H.stickyBar();
    if (copy && inRow) {
      const face = copy.menu.face;
      copy.menu.face = (_label, lead) => face('', lead);
      copy.menu.face('', 'copy');
      copy.menu.button.setAttribute('aria-label', 'Copy prompt');
    }
    // always there: Extension preferences needs nothing else
    const actions = UI.prActions.build({ sets, codespace, notReady, aiPending, running: review.running, state: data.state, improve, drafts, checks, newCommits, canRun, unsent },
      { track: pick, deleteAll: () => deleteAll(ctx), runReview: () => runReview(ctx), improve: improveAll, draftAll: () => PRR.reply.draftAll(), checkAll, reviewNew, finish: () => location.assign(H.filesLink(ctx)), 
        codespace: () => { const theirs = self.PRR_TIDY.codespace(); if (theirs) theirs.click(); }, preferences: () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS }) });
    // one more button beside Review tools: the first that fits. The row of Files changed has no room for it, and Review tools holds it too
    const open = data.state === 'open', own = self.PRR_TRACKING.isOwn(data);
    let next: [string, () => unknown, string] | null = null, finish: HTMLAnchorElement | null = null;
    if (ctx.onFiles) next = null;
    else if (unsent) {
      const words = comments(unsent).replace(' ', ' pending ');
      finish = el('a', { class: 'prr-button prr-finish-review', href: H.filesLink(ctx), 'aria-label': 'Finish your review, ' + words,
        title: 'Submit your review to post your ' + words + '.' }, 'Finish your review', el('span', { class: 'prr-count' }, String(unsent)));
    } else if (open && own && drafts && offers.pushedSinceComments) next = [UI.prActions.draftWords(drafts), () => PRR.reply.draftAll(), 'prr-draft-all'];
    else if (colleague && improve) next = [UI.prActions.improveWords(improve), improveAll, 'prr-improve-all'];
    else if (colleague && offers.moved && checks) next = [UI.prActions.checkWords(checks), checkAll, 'prr-check-all'];
    let all: HTMLElement | null = finish;
    if (next) {
      all = el('button', { type: 'button', class: 'prr-button ' + next[2] }, next[0]);
      all.addEventListener('click', next[1]);
    }
    signature = want;
    actionsButton = actions && actions.menu.button;
    // the tracker says so in the row of Files changed
    const loading = data.loading && !inRow ? loadingStatus() : null;
    if (!copy && !actions && !all && !loading) { bar = null; return; }
    const copyTip = copy && inRow ? tipped(copy.root, 'Copy prompt') : null, toolsTip = actions ? tipped(actions.root, 'Review tools') : null;
    const copyPart = copyTip ? copyTip.root : copy && copy.root;
    const parts = [copyPart, toolsTip && toolsTip.root].filter(Boolean) as HTMLElement[];
    // a menu that was open while the data changed is drawn again once it shuts
    parts.forEach((part) => part.addEventListener('toggle', (e) => { if ((e as ToggleEvent).newState === 'closed') setTimeout(() => PRR.block.redrawBar()); }, true));
    const drawn = UI.shadow('div', 'prr-page-actions', loading, copyPart, copy && copy.failed, all, toolsTip && toolsTip.root);
    drawn.host.toggleAttribute('data-prr-codespace', codespace && !!actions);
    function tools(icon: boolean) {
      if (!actions || !toolsTip) return;
      const { button } = actions.menu;
      if (icon === button.hasAttribute('aria-label')) return;
      actions.menu.face(icon ? '' : 'Review tools', icon ? 'code-review' : null);
      if (icon) button.setAttribute('aria-label', 'Review tools'); else button.removeAttribute('aria-label');
      toolsTip.on(icon);
    }
    tools(false);
    toolsTip?.on(false);
    bar = { early: !!data.loading, host: drawn.host, root: drawn.root, parts, extra: all, copy: copy && copy.root, menu: actions && actions.menu, tools };
    slot.parent.insertBefore(bar.host, slot.before);
    matchGithub(slot, [copy && copy.root, all, actions && actions.root].filter(Boolean) as HTMLElement[], bar.host);
    fit(ctx);
    if (held) {
      const same = Array.from(drawn.root.querySelectorAll<HTMLElement>('button, a')).find((node) => node.className === held.className && node.textContent === held.textContent && node.getAttribute('aria-label') === held.getAttribute('aria-label') && node.getClientRects().length);
      const to = same || actionsButton;
      if (to) (to as HTMLElement).focus({ preventScroll: true });
    }
    if (opened && actions) actions.menu.open(held && held.matches('.prr-menu-item') ? undefined : -1);
  }

  // names a button drawn as its icon alone, on hover and focus; not over its own open menu
  function tipped(part: HTMLElement, name: string) {
    // from the button's own right edge: near the window's, a centred one would make the page scroll sideways
    const tip = el('span', { class: 'prr-tip', 'aria-hidden': 'true', style: 'left: auto; right: 0; translate: none' }, name), box = el('span', { class: 'prr-tip-anchor prr-tip-below' }, part, tip);
    box.addEventListener('toggle', (e) => box.toggleAttribute('data-prr-hushed', (e as ToggleEvent).newState === 'open'), true);
    UI.kit.hushTip(box, () => !!part.querySelector('[aria-expanded="true"]'));
    return { root: box, on(shown: boolean) { tip.style.display = shown ? '' : 'none'; } };
  }

  // our buttons take the size of the GitHub button they stand beside, and never touch it
  function matchGithub(slot: PrrPlace, parts: HTMLElement[], host: HTMLElement) {
    // the Conversation header has nothing to stand before: ours go last, beside GitHub's last button
    const near = !slot.before ? Array.from((slot.parent as Element).querySelectorAll('button, summary')).filter((node) => node.getClientRects().length).pop()
      : (slot.before as Element).matches('button') ? slot.before as Element : (slot.before as Element).querySelector('button, summary');
    const theirs = near && near.getBoundingClientRect();
    if (!theirs || !theirs.height) return;
    if (theirs.height < 30) {
      parts.flatMap((part) => [part, ...part.querySelectorAll('.prr-button')])
        .filter((node) => node.classList.contains('prr-button')).forEach((node) => node.classList.add('prr-button-small'));
    }
    // tidy-github.css spaces the row of classic Files changed
    if (!slot.before || (self.PRR_TIDY && (slot.parent as Element).matches('.pr-review-tools'))) return;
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
    const sticky = H.stickyBar(), key = [height, !!joined, sticky && (track || joined) ? foot(sticky) : 0].join(' ');
    if (offset && offset.key === key) return;
    if (offset) { offset.style.remove(); if (offset.tree) offset.tree.removeAttribute('data-prr-under'); }
    offset = null;
    if (!height && !joined && !track) return;
    const style = document.createElement('style'), rules: string[] = [];
    // From where our rows really end, not from GitHub's own offset: that is never under 60px and comes a frame late.
    // With neither a tracker nor a marked toolbar, GitHub's offset stands unless its bar has outgrown it.
    const lands = (top: number) => (sticky && (track || joined) ? foot(sticky) : Math.max(top, sticky ? foot(sticky) : 0)) + height;
    const head = stuck(document.querySelector(H.fileHeads));
    const top = head && parseFloat(getComputedStyle(head).top);
    if (head && !Number.isNaN(top)) rules.push(H.fileHeads + ' { top: ' + lands(top!) + 'px !important; }');
    // a stuck header is drawn square and over its file's side lines, or the code behind shows in its round corners and along its edges
    // named twice, so that no later rule of GitHub's for ::before ties with it
    if (head && joined) rules.push(H.fileHeads + ' { container-type: scroll-state; }',
      '@container scroll-state(stuck: top) { ' + H.fileHeads + H.fileHeads + '::before { content: ""; display: block; position: absolute; z-index: -1; box-sizing: border-box; inset: 0 -1px -1px; border: solid var(--borderColor-default, #d1d9e0); border-width: 0 1px 1px; background: inherit; } }');
    const tree = stuck(document.querySelector(TREE));
    const at = tree ? getComputedStyle(tree) : null;
    if (at && !Number.isNaN(parseFloat(at.top))) {
      tree!.setAttribute('data-prr-under', '');
      const most = parseFloat(at.maxHeight), top = parseFloat(at.top), to = lands(top);
      rules.push('[data-prr-under] { top: ' + to + 'px !important;' + (most ? ' max-height: ' + (most - (to - top)) + 'px !important;' : '') + ' }');
    }
    style.setAttribute('data-prr-offset', '');
    style.textContent = rules.join('\n');
    document.head.append(style);
    offset = { key, style, tree: at ? tree : null };
  }

  // Files changed: tidy-github.ts keeps GitHub's bar one row and says what gives way for it.
  // Elsewhere, where ours would widen GitHub's sticky bar or make it taller, the extra button goes, then Review tools is an icon
  function fit(ctx: PrrPageCtx | null = PRR.block.ctx()) {
    const sticky = H.stickyBar();
    if (!sticky) return;
    if (ctx && ctx.onFiles && self.PRR_TIDY) {
      const files = !!track && !track.host.hidden && !!PRR.trackFiles.side(ctx);
      self.PRR_TIDY.fit(sticky, { size: (name) => { if (track) track.made.size(name); if (bar) bar.host.dataset.size = name; }, tools: (icon) => { if (bar) bar.tools(icon); }, files });
      return;
    }
    if (!bar) return;
    const { extra, copy, menu, tools } = bar;
    [bar!.host, extra, copy].forEach((node) => { if (node) node.style.display = ''; });
    tools(false);
    bar!.host.style.display = 'none';
    const line = sticky.querySelector<HTMLElement>(':scope > .diffbar') || sticky;
    const height = line.offsetHeight, width = Math.max(line.scrollWidth, line.clientWidth);
    bar!.host.style.display = '';
    const over = () => line.scrollWidth > width + 1 || line.offsetHeight > height + 1;
    // Finish your review is shortened before it goes; every extra button is in Review tools too, and stays where there is no menu
    if (extra && extra.matches('.prr-finish-review')) {
      extra.firstChild!.textContent = 'Finish your review';
      if (over()) extra.firstChild!.textContent = 'Finish';
    }
    if (extra && menu && over()) extra.style.display = 'none';
    if (menu && over()) tools(true);
    if (!menu && over()) bar!.host.style.display = 'none';
    // one Finish your review on screen: the menu's item stands in only while the button is away
    const item = extra && extra.matches('.prr-finish-review') && menu && Array.from(menu.root.querySelectorAll<HTMLElement>('[role^="menuitem"]')).find((n) => n.textContent!.startsWith('Finish your review'));
    if (item) item.hidden = extra!.style.display !== 'none';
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

  // the words go in a moment after the region, so a screen reader hears them
  function loadingStatus() {
    const words = el('span', {});
    setTimeout(() => { words.textContent = 'Loading comments'; }, 50);
    return el('div', { class: 'prr-working prr-loading', role: 'status' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }), words);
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
    if (ctx.onFiles && data.loading && self.PRR_TIDY?.holding()) return;
    const key = keyOf(ctx);
    if (keptFor !== key) { keptFor = key; prefer = opened = null; }
    listen();
    const asked = review.key !== key;
    if (asked) { clearTimeout(review.timer); review.key = key; review.running = false; review.watched = false; review.due = null; }
    drawBar(ctx, data);
    // on a first visit whether a review can run is known only later
    if (!review.watched && data.commands === 'ok') { review.watched = true; watchReview(ctx); }
    const widened = drawTrack(ctx, data);
    join(classicBar(ctx));
    watch(!!track);
    if (widened) fit(ctx);
    show();
    warnUnread(data);
    resized();
    // the next load of this page starts from the bar as it is now
    if (ctx.onFiles && !data.loading) self.PRR_TIDY?.settle();
  };
  P.remove = function () {
    self.PRR_TIDY?.unfit();
    [bar, track].forEach((part) => { if (part) part.host.remove(); });
    if (track) track.made.close();
    PRR.trackFiles.remove();
    unsay();
    if (earHost) earHost.remove();
    clearTimeout(review.timer);
    review.key = '';
    review.running = false;
    review.due = null;
    actionsButton = null;
    bar = track = null;
    warned = false;
    drawnSet = null;
    // Commits and Checks are still this pull request
    if (!onPullRequest()) { keptFor = ''; prefer = opened = null; }
    tracked = [];
    forget();
    watch(false);
    join(null);
    lower(0);
    if (sized) sized.seen.disconnect();
    sized = null;
  };
})(self.PRR);
