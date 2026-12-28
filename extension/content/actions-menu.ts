// The page-level parts: Review tools, Copy prompt for every waiting comment, the progress strip that sticks under GitHub's bar and moving between pending comments.
// The one write to GitHub here is Delete all AI comments, which the helper carries out on your own pending comments only.
interface PrrPageActions {
  say(tone: string, text: string, action?: PrrNoticeData['action'], quiet?: boolean): HTMLDivElement;
  unsay(box: Node | null): void;
  focus(): void;
  problem?: string;
  draw(ctx: PrrPageCtx | null, data: PrrPageData | null): void;
  remove(): void;
}
interface Prr { pageActions: PrrPageActions }
type PrrPageRow = PrrBlockRow;
type PrrPageData = PrrBlockData;
interface PrrBlockRow { outdated?: boolean }
interface PrrBlockReply { ids?: string[]; kept?: number; running?: unknown; failed?: string[]; deleted?: number }
interface PrrPageDrawn { nodeId?: string; id?: string; container: HTMLElement }
interface PrrPageShown { container: HTMLElement; folded?: boolean }
interface PrrPageHand { moved: boolean; stop?: () => void }
interface PrrPageBar {
  host: HTMLElement; root: ShadowRoot; parts: HTMLElement[]; extra: HTMLElement | null;
  copy: HTMLElement | null; menu: PrrMenuHandle | null;
}
interface PrrPageStrip { made: { root: HTMLElement; update(now: PrrStripData): void }; host: HTMLElement }
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).pageActions) return;
  const A = PRR.anchors, H = A.header, UI = self.PRRUI;
  const { el } = UI.kit;
  const P = (PRR.pageActions = {} as PrrPageActions);
  let bar: PrrPageBar | null = null, actionsButton: HTMLButtonElement | null = null, signature = '';
  let strip: PrrPageStrip | null = null, watched: (() => void) | null = null, sized: { bar: Element; seen: ResizeObserver } | null = null, offset: { key: string; style: HTMLStyleElement; tree: Element | null } | null = null;
  let stripHeight = 0;
  let at = '', atIndex = -1, latest = 0, landedY: number | null = null;
  // the set chosen by the swap button or a move ('' before either), the set on the page, and the pull request both belong to
  let set = '', drawnSet = '', setFor = '';
  const said = el('div', { class: 'prr-page-said' });
  const heard = UI.kit.announcer();
  heard.node.classList.add('prr-announce');
  let saidHost: HTMLElement | null = null, earHost: HTMLElement | null = null;
  // the warning that not every comment was read, while it is the message shown
  let unreadBox: HTMLDivElement | null = null, warned = false;
  // the AI review of this pull request, so Review tools and Files changed can say it is running
  const review: { key: string; running: boolean; watched?: boolean; timer: number | ReturnType<typeof setTimeout> } = { key: '', running: false, timer: 0 };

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
    const top = sticky ? foot(sticky) + stripHeight + 'px' : '';
    if (saidHost.style.top !== top) saidHost.style.top = top;
  }
  // a live region has to be on the page before its words are
  function listen() {
    if (!earHost) earHost = UI.shadow('div', 'prr-announce-host', heard.node).host;
    if (!earHost.isConnected) document.body.append(earHost);
  }
  const fields = (ctx: PrrPageCtx, more?: object) => Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }, more);
  const comments = (n: number) => UI.kit.plural(n, 'comment', 'comments');

  async function deleteAll(ctx: PrrPageCtx): Promise<void> {
    const busy = say('muted', 'Counting the AI comments\u2026');
    const counted = await PRR.block.ask(PRR.contract.op.DELETE_AI, fields(ctx));
    P.unsay(busy);
    if (!counted.ok) { say('danger', UI.errors.words(counted), { label: 'Try again', onSelect: () => deleteAll(ctx) }); return; }
    const n = counted.ids!.length;
    if (!n) { say('muted', 'There are no AI comments to delete.'); return; }
    const also = counted.kept ? ', including ' + counted.kept + ' AI ' + (counted.kept === 1 ? 'comment that was edited or whose review is no longer saved' : 'comments that were edited or whose review is no longer saved') : '';
    const gone = (n === 1 ? 'The 1 AI comment' : 'The ' + n + ' AI comments') + ' you have not edited will be deleted.';
    const pressed = await UI.confirm.ask({ title: 'Delete ' + n + ' AI ' + (n === 1 ? 'comment' : 'comments') + '?', lines: [gone, 'Comments you wrote or edited stay' + also + '.', 'You cannot undo this.'], confirmLabel: 'Delete ' + comments(n), danger: true, runningLabel: 'Deleting ' + comments(n) + '\u2026', run: () => remove(ctx, counted.ids!) });
    if (pressed) focusAfter();
  }
  const UNFINISHED: Record<string, string> = { failed: 'The AI review did not finish.', stopped: 'The AI review stopped.', unreadable: 'The AI review could not be read.',
    no_review: 'The AI review finished, but saved no review.', cancelled: 'AI review cancelled.' };
  async function watchReview(ctx: PrrPageCtx): Promise<void> {
    const key = review.key;
    clearTimeout(review.timer);
    const reply = await PRR.block.ask(PRR.contract.op.REVIEW_STATUS, fields(ctx));
    if (key !== review.key) return;
    const was = review.running;
    // an answer that failed says nothing about the review: ask again
    if (reply.ok) review.running = !!reply.running;
    if (review.running) review.timer = setTimeout(() => watchReview(ctx), (PRR.config as Prr['config'] & { rowPollMs?: number }).rowPollMs || 5000);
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
    if (!done.ok) { say('danger', UI.errors.words(done), { label: 'Try again', onSelect: () => remove(ctx, ids) }); return; }
    await PRR.block.refresh();
    if (done.failed!.length) say('danger', done.deleted + ' deleted. ' + done.failed!.length + ' could not be deleted.', { label: 'Try again', onSelect: () => remove(ctx, done.failed!) });
    else say('success', done.deleted + ' deleted. Reload the page to see the change on GitHub.', { label: 'Reload', onSelect: () => location.reload() });
  }
  async function runReview(ctx: PrrPageCtx, more?: { since_review?: boolean }, note?: string) {
    const { data, current } = PRR.block.state();
    const done = await UI.startReview({
      call: () => PRR.block.ask(PRR.contract.op.START_REVIEW, fields(ctx, more)),
      info: { state: data!.state, own: data!.viewer === data!.author },
      view: { key: current && !(PRR.reply && PRR.reply.offers().moved) ? 'reviewed' : '', since: !!(more && more.since_review) },
      opener: actionsButton
    });
    if (!done) return;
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
    clearTimeout(review.timer);
    review.timer = setTimeout(() => watchReview(ctx), (PRR.config as Prr['config'] & { rowPollMs?: number }).rowPollMs || 5000);
  }

  const pendingRows = (data: PrrPageData) => data.comments.filter((r) => r.pending && r.mine);
  // every comment on the page by both its names, read once for a whole list of rows
  function onPage() {
    const found = new Map<string, PrrPageDrawn>();
    PRR.block.onPage().forEach((p: PrrPageDrawn) => [p.nodeId, p.id].forEach((name) => { if (name && !found.has(name)) found.set(name, p); }));
    return found;
  }
  const elementOf = (row: PrrPageRow, found: Map<string, PrrPageDrawn>) => found.get(row.node_id) || found.get(String(row.id));

  // One row per unresolved thread, its first posted comment. None when the count could be wrong.
  function unresolvedRows(data: PrrPageData) {
    const ctx = PRR.block.ctx(), current: PrrPageRow[] = [], outdated: PrrPageRow[] = [];
    if (data.partial || data.state !== 'open' || !ctx || ctx.wholeDiff === false) return { current, outdated };
    const seen = new Set();
    data.comments.forEach((r) => {
      if (r.pending || !r.thread || seen.has(r.thread)) return;
      seen.add(r.thread);
      if (!r.resolved) (r.outdated ? outdated : current).push(r);
    });
    return { current, outdated };
  }
  // Which set the buttons move through: pending first, and the unresolved one only from two threads.
  function view(data: PrrPageData) {
    const pending = pendingRows(data), { current, outdated } = unresolvedRows(data);
    const unresolved = current.length + outdated.length;
    let name = pending.length ? 'pending' : unresolved >= 2 ? 'unresolved' : '';
    if (set === 'unresolved' && unresolved && (unresolved >= 2 || pending.length)) name = set;
    // the switch follows the two counts alone, outdated conversations included
    const counts = { pending: pending.length, unresolved };
    return name === 'unresolved' ? { name, rows: current, outdated, counts } : { name, rows: pending, outdated: [], counts };
  }
  // GitHub's order of files is the file tree's, which names a file by the hash of its path
  const hashes = new Map<string, string>();
  async function hash(path: string) {
    if (!hashes.has(path)) {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path));
      hashes.set(path, Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join(''));
    }
    return hashes.get(path);
  }
  const treeLinks = () => {
    const links = new Map<string, HTMLAnchorElement>();
    document.querySelectorAll<HTMLAnchorElement>('a[href^="#diff-"]').forEach((a) => { const href = a.getAttribute('href')!; if (!links.has(href) && !H.inFile(a)) links.set(href, a); });
    return links;
  };
  const treeLink = (path: string, links = treeLinks()) => (hashes.has(path) ? links.get('#diff-' + hashes.get(path)) : null) || null;

  // the rows in the order of the page: by file, then by place in it
  function ordered(list: PrrPageRow[]) {
    // the page is read once for all rows: a query a row takes seconds on a large pull request
    const links = treeLinks(), places = new Map(Array.from(links.values(), (a, i) => [a, i]));
    const byTree = list.every((r) => treeLink(r.path, links));
    const files = byTree ? [] : H.files(), index = byTree ? null : H.fileIndex();
    const byPage = !byTree && list.every((r) => index!.has(r.path));
    const order = new Map(files.map((n: unknown, i: number) => [n, i]));
    const drawn = onPage();
    const where = (r: PrrPageRow) => (byTree ? places.get(treeLink(r.path, links)!) : byPage ? order.get(index!.get(r.path)) : 0)!;
    return list.map((r) => { const found = elementOf(r, drawn); return { r, file: where(r), node: found && found.container }; }).sort((a, b) => {
      const byFile = a.file - b.file || String(a.r.path).localeCompare(String(b.r.path));
      if (byFile) return byFile;
      if (a.node && b.node) return a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      return (a.r.line || 0) - (b.r.line || 0);
    }).map((x) => x.r);
  }
  const statusOf = (data: PrrPageData, row: PrrPageRow) => PRR.block.statusOf(data, row);
  // what the strip and the row draw
  function progress(data: PrrPageData) {
    const now = view(data), list = ordered(now.rows);
    const pending = now.name === 'pending';
    const ctx = PRR.block.ctx();
    return { set: now.name, counts: now.counts, statuses: list.map((r) => (pending ? statusOf(data, r) : null)), at: list.findIndex((r) => r.node_id === at), partial: !!data.unread,
      outdated: now.outdated.length, copy: copyOffer(data), outdatedHrefs: ctx ? now.outdated.map((r) => '/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr + '#discussion_r' + r.id) : [] };
  }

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
      await hash(row.path);
      const link = treeLink(row.path);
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

  // the height the sticky bar, our strip under it and the file's header take from the top of the window
  function under(node: Element | null) {
    const sticky = H.stickyBar(), head = node && H.fileHeader(node);
    return (sticky ? sticky.getBoundingClientRect().height : 0) + stripHeight + messageHeight() + (head ? head.getBoundingClientRect().height : 0) + 16;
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
      landedY = window.scrollY;
    };
    move();
    // GitHub draws more as it scrolls, so look once more, unless the reader has moved
    const hand = watchHand();
    setTimeout(() => {
      hand.stop();
      if (!hand.moved && mine === latest && node.isConnected) move();
    }, 300);
  }

  // Whether the reader has scrolled away from the comment they were taken to. A page that shifts keeps either the scroll
  // position or the comment where it was; only a scroll changes both.
  function scrolledAway(row: PrrPageRow) {
    if (landedY == null || Math.abs(window.scrollY - landedY) <= 1) return false;
    const found = shown(row);
    if (!found) return true;
    const box = target(found).getBoundingClientRect();
    return box.bottom <= under(null) || box.top >= window.innerHeight;
  }
  // Next takes the first comment from the top of the screen down, Previous the last one from its foot up
  function fromScreen(list: PrrPageRow[], step: number) {
    const comments = onPage(), all = PRR.block.onPage();
    const tops = list.map((r) => { const found = shown(r, comments); return found ? target(found, all).getBoundingClientRect().top : null; });
    if (step > 0) {
      const line = under(null);
      const i = tops.findIndex((t) => t != null && t >= line - 1);
      return i >= 0 ? i : (tops.reduce<number>((last, t, n) => (t != null ? n : last), -1) + 1) % list.length;
    }
    const i = tops.reduce<number>((last, t, n) => (t != null && t < window.innerHeight ? n : last), -1);
    return i >= 0 ? i : (Math.max(0, tops.findIndex((t) => t != null)) + list.length - 1) % list.length;
  }

  // where the first press goes: the first comment, or on from what is on the screen
  function start(list: PrrPageRow[], step: number) {
    // not stuck yet: the reader is still above the files
    const inView = strip && !strip.host.hasAttribute('data-prr-stuck');
    const comments = onPage();
    if (!inView && list.some((r) => shown(r, comments))) return fromScreen(list, step);
    if (step < 0) return list.length - 1;
    return 0;
  }

  const STATUS: Record<string, string> = { improve: 'Needs work.', ready: 'Ready.', addressed: 'Addressed.' };
  async function move(step: number) {
    const mine = ++latest;
    const data = PRR.block.state().data;
    const now = view(data!);
    set = now.name;
    await Promise.all(now.rows.filter((r) => r.path).map((r) => hash(r.path)));
    if (mine !== latest) return;
    const list = ordered(now.rows), n = list.length;
    if (!n) return;
    const from = list.findIndex((r) => r.node_id === at);
    let i, wrapped = '';
    if (from >= 0 && scrolledAway(list[from])) i = fromScreen(list, step);
    else if (from >= 0) {
      i = (from + step + n) % n;
      if (step > 0 && from === n - 1) wrapped = 'Back to the first comment. ';
      if (step < 0 && from === 0) wrapped = 'Back to the last comment. ';
    } else if (atIndex >= 0) {
      // the comment you were on has left the list: the one in its place, going round at either end
      i = step > 0 ? atIndex : atIndex - 1;
      if (i >= n) { i = 0; wrapped = 'Back to the first comment. '; }
      if (i < 0) { i = n - 1; wrapped = 'Back to the last comment. '; }
    } else i = start(list, step);
    await go(list, i, mine, wrapped);
  }

  async function go(list: PrrPageRow[], i: number, mine: number, wrapped: string): Promise<void> {
    const row = list[i], data = PRR.block.state().data;
    at = row.node_id;
    atIndex = i;
    landedY = null;
    unsay();
    update(data!);
    const found = await reach(row, mine);
    if (mine !== latest || found === null) return;
    if (!found) { lost(row, list, i); return; }
    // going round the end is shown as well as said
    if (wrapped) say('muted', wrapped.trim());
    land(target(found), mine);
    const line = row.line ? ', line ' + row.line : '';
    const pending = drawnSet === 'pending';
    heard.say(wrapped + (pending ? 'Comment ' : 'Unresolved conversation ') + (i + 1) + (data!.unread ? '' : ' of ' + list.length) + '.' + (row.path ? ' ' + row.path + line + '.' : '') + (pending ? ' ' + (STATUS[statusOf(data!, row)!] || 'No status.') : ''));
  }

  function lost(row: PrrPageRow, list: PrrPageRow[], i: number) {
    const ctx = PRR.block.ctx();
    const file = row.path && !row.outdated ? H.file(row.path) : null;
    const hidden = !!file && !H.expander(file) && !H.loader(file) && H.linesDrawn(file);
    if (row.path && !row.outdated && !hidden) {
      say('muted', 'GitHub has not loaded ' + row.path + ' yet.', { label: 'Try again', onSelect: () => go(list, i, ++latest, '') });
      return;
    }
    const hash = '#' + (row.thread ? 'discussion_r' : 'issuecomment-') + row.id;
    say('muted', hidden ? 'This comment is hidden on this page.' : row.path ? 'This comment is on an older version of the code.' : 'This comment is on the Conversation tab.',
      { label: 'See it on Conversation', onSelect: () => location.assign('/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr + hash) });
  }

  // back to the comment you are on, or to the first, with the focus on its controls
  async function here() {
    const mine = ++latest;
    const rows = view(PRR.block.state().data!).rows;
    await Promise.all(rows.filter((r) => r.path).map((r) => hash(r.path)));
    if (mine !== latest) return;
    const list = ordered(rows);
    // the comment you were on may have gone: then the first
    const i = Math.max(0, list.findIndex((r) => r.node_id === at));
    if (!list.length) return;
    await go(list, i, mine, '');
    if (mine === latest) PRR.block.focusBack(at, 'status');
  }

  // Next and Previous keep the focus: this takes it to the comment they stopped at
  function focusComment() {
    const row = view(PRR.block.state().data!).rows.find((r) => r.node_id === at);
    const found = row && shown(row);
    if (!found) return;
    const node = target(found);
    if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
    node.focus({ preventScroll: true });
    land(node, latest);
  }

  // the strip's button: to the comment you are on, or to the first
  const goTo = () => (at && view(PRR.block.state().data!).rows.some((r) => r.node_id === at) ? focusComment() : here());

  // to the other set, from where the reader is: nothing scrolls, and the next press starts from the screen
  function swap() {
    set = drawnSet === 'pending' ? 'unresolved' : 'pending';
    PRR.block.redrawBar();
    const now = view(PRR.block.state().data!), n = now.rows.length;
    placeSaid();
    const older = now.outdated.length;
    heard.say('Showing ' + n + ' ' + now.name + ' ' + (now.name === 'unresolved' ? (n === 1 ? 'conversation' : 'conversations') : (n === 1 ? 'comment' : 'comments')) + (older ? ', and ' + older + ' outdated' : '') + '.');
  }
  function forget() {
    at = '';
    atIndex = -1;
    landedY = null;
    latest++;
    unsay();
  }

  const notReadyRows = (data: PrrPageData) => pendingRows(data).filter((r) => statusOf(data, r) !== 'ready');
  // what the two Copy prompt dropdowns offer
  const copyOffer = (data: PrrPageData) => {
    const own = data.viewer === data.author && data.state === 'open';
    return { waiting: own ? PRR.block.waiting(data).length : 0, address: own ? PRR.block.toAddress(data).length : 0, mine: notReadyRows(data).length };
  };
  const copyFor = (ctx: PrrPageCtx, kind: string) => PRR.block.copy(ctx, kind, kind === 'mine' || kind === 'mine-words' ? notReadyRows : kind === 'address' ? PRR.block.toAddress : PRR.block.waiting);
  const walkthrough = () => (PRR.walkthrough && PRR.walkthrough.offer ? PRR.walkthrough.offer() : null);
  const menuOpen = () => !!bar && bar.parts.some((part) => part.querySelector('[aria-expanded="true"]'));

  function drawBar(ctx: PrrPageCtx, data: PrrPageData) {
    const slot = H.actions();
    if (!slot) { if (bar) bar.host.remove(); bar = null; P.problem = 'no place for the Review tools button'; return; }
    P.problem = '';
    const aiPending = pendingRows(data).filter((r) => r.ai).length;
    const mine = data.viewer === data.author && data.state === 'open';
    const mineToAnswer = mine ? PRR.block.waiting(data).length : 0;
    const toAddress = mine ? PRR.block.toAddress(data).length : 0;
    const reviewed = PRR.block.state().reviewed;
    // null: Improve with AI is off or there is no comment of yours to improve
    const improve = PRR.ai && PRR.ai.flags().improve && pendingRows(data).length ? PRR.ai.marked() : null;
    const colleague = !!data.viewer && data.viewer !== data.author && data.state === 'open';
    const offers: Partial<ReturnType<PrrReplyApi['offers']>> = PRR.reply ? PRR.reply.offers() : {};
    // GitHub's own count, which holds without the helper; never on the Overview layout
    const unsent = ctx.onConversation && PRR.seen && !(A.layout && A.layout.kind() === 'preview') ? PRR.seen.pending() : 0;
    const offered = walkthrough();
    const pending = pendingRows(data).length;
    const notReady = PRR.ai && pending ? PRR.ai.notReady() : '';
    const codespace = !!(self.PRR_TIDY && self.PRR_TIDY.codespace());
    const toWork = notReadyRows(data).length;
    const want = JSON.stringify([codespace, pending, toWork, notReady, aiPending, mineToAnswer, toAddress, reviewed, review.running, data.state, data.commands, !!data.loading, improve, colleague, offers, offered, unsent]);
    if (bar && bar.host.isConnected && bar.host.parentNode === slot.parent && (signature === want || menuOpen())) return;
    // the focus goes back to the same button of the new bar, or to Review tools
    const held = bar && bar.root.activeElement;
    if (bar) bar.host.remove();
    const copy = UI.copyPrompt.forAll({ waiting: mineToAnswer, address: toAddress, mine: toWork }, { copy: (kind) => copyFor(ctx, kind),
      failed: () => say('danger', UI.notice.WORDS.copy) })!;
    const canRun = data.commands === 'ok';
    const improveAll = () => working('Improving ' + comments(improve!) + ' with AI\u2026', () => PRR.ai.improveAll());
    const checkAll = () => working('Checking ' + UI.kit.plural(checks!, 'change', 'changes') + ' with AI\u2026', () => PRR.reply.checkAll());
    const { drafts, checks, newCommits } = offers;
    const reviewNew = () => runReview(ctx, { since_review: true }, newCommits!.forced ? UI.prActions.FORCED : '');
    const actions = aiPending || canRun || improve != null || notReady || codespace || drafts || checks || offered ? UI.prActions.build({ codespace, notReady, aiPending, reviewed, running: review.running, state: data.state, improve, drafts, checks, newCommits, canRun, walkthrough: offered as PrrWalkthroughOffer | null, unsent },
      { deleteAll: () => deleteAll(ctx), runReview: () => runReview(ctx), improve: improveAll, draftAll: () => PRR.reply.draftAll(), checkAll, reviewNew, finish: () => location.assign(H.filesLink(ctx)), walkthrough: () => PRR.walkthrough.press(),
        codespace: () => { const theirs = self.PRR_TIDY.codespace(); if (theirs) theirs.click(); }, preferences: () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS }) }) : null;
    // one more button beside Review tools: the first that fits
    const open = data.state === 'open', own = data.viewer === data.author;
    let next: [string, () => unknown, string] | null = null, finish: HTMLAnchorElement | null = null;
    if (unsent) {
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
    const loading = data.loading ? loadingStatus() : null;
    if (!copy && !actions && !all && !loading) { bar = null; return; }
    const parts = [copy && copy.root, actions && actions.root].filter(Boolean) as HTMLElement[];
    // a menu that was open while the data changed is drawn again once it shuts
    parts.forEach((part) => part.addEventListener('toggle', (e) => { if ((e as ToggleEvent).newState === 'closed') setTimeout(() => PRR.block.redrawBar()); }, true));
    const drawn = UI.shadow('div', 'prr-page-actions', loading, copy && copy.root, copy && copy.failed, all, actions && actions.root);
    drawn.host.toggleAttribute('data-prr-codespace', codespace && !!actions);
    bar = { host: drawn.host, root: drawn.root, parts, extra: all, copy: copy && copy.root, menu: actions && actions.menu };
    slot.parent.insertBefore(bar.host, slot.before);
    matchGithub(slot, [copy && copy.root, all, actions && actions.root].filter(Boolean) as HTMLElement[], bar.host);
    fit();
    if (held) {
      const same = Array.from(drawn.root.querySelectorAll<HTMLElement>('button, a')).find((node) => node.className === held.className && node.textContent === held.textContent && node.getClientRects().length);
      const to = same || actionsButton;
      if (to) (to as HTMLElement).focus({ preventScroll: true });
    }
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
    if (!slot.before) return;
    // classic GitHub floats its review tools: unfloated, ours would be laid out after Review changes
    if (getComputedStyle(slot.before as Element).float === 'left') host.style.float = 'left';
    // from the styles, not from where the boxes are: ours may not have its width yet
    const px = (node: Element, name: 'columnGap' | 'marginRight' | 'marginLeft' | 'paddingLeft') => parseFloat(getComputedStyle(node)[name]) || 0;
    const space = px(host.parentNode as Element, 'columnGap') + px(host, 'marginRight') + px(slot.before as Element, 'marginLeft') + (near === slot.before ? 0 : px(slot.before as Element, 'paddingLeft'));
    if (space < 8) host.style.marginRight = (px(host, 'marginRight') + 8 - space) + 'px';
  }

  // Copy prompt is in the strip only where GitHub's bar does not already hold it
  const forStrip = (now: PrrStripData) => {
    const sticky = H.stickyBar();
    return Object.assign({}, now, { copy: !sticky || (bar && bar.copy && sticky.contains(bar.host)) ? undefined : now.copy });
  };
  function update(data: PrrPageData) {
    if (strip) strip.made.update(forStrip(progress(data)));
  }

  // 16px to what is drawn over the strip too, whatever margin GitHub gives that. A large difference is layout, not a margin.
  function level(host: HTMLElement) {
    host.style.marginTop = host.style.paddingTop = '';
    // measured where it lies in the page, not where it may be stuck
    host.style.position = 'static';
    const drawn = (n: Element) => n.getBoundingClientRect().height > 0 && !['absolute', 'fixed', 'sticky'].includes(getComputedStyle(n).position);
    let over: Element | null = null;
    for (let node: HTMLElement | null = host; node && node !== document.body && !over; node = node.parentElement) {
      over = node.previousElementSibling;
      while (over && !drawn(over)) over = over.previousElementSibling;
    }
    if (!over) { host.style.position = ''; return; }
    const off = 16 - (host.getBoundingClientRect().top - over.getBoundingClientRect().bottom);
    // padding adds room, since a margin would collapse into theirs; a negative margin takes it away
    if (Math.abs(off) >= 1 && Math.abs(off) <= 16) host.style[off > 0 ? 'paddingTop' : 'marginTop'] = off + 'px';
    host.style.position = '';
  }

  // Before the helper has answered, a page that shows two comments or more may still get a strip: its room is kept, so the files do not move.
  const waiting = (ctx: PrrPageCtx, data: PrrPageData, now: PrrStripData) => ctx.onFiles && !!data.loading && !!data.partial && !now.statuses.length && !now.outdated && PRR.block.onPage().length > 1;

  function drawStrip(ctx: PrrPageCtx, data: PrrStripData, empty: boolean) {
    const place = ctx.onFiles ? H.stripPlace() : null;
    if (!place || (!data.statuses.length && !data.outdated)) {
      if (strip) strip.host.remove();
      strip = null;
    } else {
      const now = forStrip(data);
      if (strip && strip.host.isConnected && strip.host.parentNode === place.parent) strip.made.update(now);
      else {
        if (strip) strip.host.remove();
        const made = UI.progressStrip.build(now, { move, swap, go: goTo, copy: (kind) => copyFor(ctx, kind), copyFailed: () => say('danger', UI.notice.WORDS.copy), said: (words) => heard.say(words) })!;
        strip = { made, host: UI.shadow('div', 'prr-strip-host', made.root).host };
        place.parent.insertBefore(strip.host, place.before);
        join(classicBar(ctx));
        if (!inBar()) level(strip.host);
        // the row could not be measured before it was on the page
        made.update(now);
      }
      strip.host.toggleAttribute('data-prr-waiting', empty);
    }
    // with or without a row: the bar holds our buttons either way
    join(classicBar(ctx));
    watch();
    show();
  }

  // the stuck look follows the scroll
  function watch() {
    if (!!strip === !!watched) return measure();
    if (watched) { watched(); watched = null; return; }
    addEventListener('scroll', measure, { capture: true, passive: true });
    document.addEventListener('focusin', uncover);
    watched = () => { removeEventListener('scroll', measure, { capture: true }); document.removeEventListener('focusin', uncover); };
    measure();
  }
  // The browser counts a control behind the bar, the row or a file's header as in view: one reached by keyboard is brought out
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
  function measure() {
    if (!strip) return;
    const sticky = H.stickyBar();
    // in the toolbar it never moves against the bar, so stuck means the files have reached the bar
    const file = inBar() ? H.firstFile() : null;
    const reached = file ? file.getBoundingClientRect().top : strip.made.root.getBoundingClientRect().top;
    strip.host.toggleAttribute('data-prr-stuck', !!sticky && reached <= sticky.getBoundingClientRect().bottom + 0.5);
  }

  function show() {
    const sticky = H.stickyBar();
    stripHeight = seat(sticky);
    measure();
    placeSaid();
    // GitHub's file headers stick under the strip and the message, so neither covers them
    lower(stripHeight + messageHeight());
  }

  // GitHub's own places for what sticks are read again, then ours are set from them, all before the next paint
  function reseat() {
    lower(0);
    show();
  }

  // The strip sticks at the foot of GitHub's bar, and only where there is one. Answers the height it takes there.
  function seat(sticky: HTMLElement | null) {
    if (!strip) return 0;
    const host = strip.host;
    if (inBar()) return 0;
    host.style.position = sticky ? '' : 'static';
    if (!sticky) return 0;
    // the room level() added above the row is see-through and goes behind the bar
    const pad = parseFloat(host.style.paddingTop) || 0;
    const top = foot(sticky) - pad + 'px';
    if (host.style.top !== top) host.style.top = top;
    return strip.made.root.offsetHeight;
  }
  // How far down the window GitHub's bar reaches while it is stuck. Whole pixels, rounded down, and our toolbar's line is left
  // out: what sticks under the bar starts behind its last pixel, so no seam opens between them at any zoom.
  function foot(sticky: HTMLElement) {
    const height = sticky.getBoundingClientRect().height - (sticky === joined ? 1 : 0);
    return Math.floor((parseFloat(getComputedStyle(sticky).top) || 0) + height);
  }
  const inBar = () => !!strip && !!strip.host.parentElement && strip.host.parentElement.matches('.pr-toolbar');
  // GitHub's toolbar on classic Files changed, or null
  function classicBar(ctx: PrrPageCtx) {
    const sticky = ctx.onFiles ? H.stickyBar() : null;
    return sticky && sticky.matches('.pr-toolbar') && H.firstFile() ? sticky : null;
  }
  // Marks that toolbar, which then holds the strip as its second row. overlay.css keeps it solid and one height, without waiting for GitHub to call it stuck.
  let joined: HTMLElement | null = null;
  function join(toolbar: HTMLElement | null) {
    if (joined && joined !== toolbar) joined.removeAttribute('data-prr-rows');
    joined = toolbar;
    if (joined) joined.setAttribute('data-prr-rows', '');
    if (strip) strip.host.toggleAttribute('data-prr-in-bar', !!joined);
  }
  // how much of the page the stuck message takes
  const messageHeight = () => (saidHost && saidHost.isConnected && said.childElementCount && H.stickyBar() ? Math.floor(saidHost.getBoundingClientRect().height) : 0);
  // For as long as there is a strip or a marked toolbar, stuck or not, GitHub's sticky file headers and file tree stick under it.
  const TREE = '.diff-sidebar, [data-target="diff-layout.sidebarContainer"], [role="tree"]';
  function stuck(node: Element | null) {
    while (node && node !== document.body && getComputedStyle(node).position !== 'sticky') node = node.parentElement;
    return node === document.body ? null : node;
  }
  function lower(height: number) {
    const sticky = H.stickyBar(), key = [height, !!joined, sticky && (strip || joined) ? foot(sticky) : 0].join(' ');
    if (offset && offset.key === key) return;
    if (offset) { offset.style.remove(); if (offset.tree) offset.tree.removeAttribute('data-prr-under'); }
    offset = null;
    if (!height && !joined) return;
    const style = document.createElement('style'), rules: string[] = [];
    // From where our rows really end, not from GitHub's own offset: that is never under 60px and comes a frame late.
    // With neither a strip nor a marked toolbar, GitHub's offset stands unless its bar has outgrown it.
    const lands = (top: number) => (sticky && (strip || joined) ? foot(sticky) : Math.max(top, sticky ? foot(sticky) : 0)) + height;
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

  // Where ours would widen GitHub's sticky bar or make it taller: the extra button goes, then Review tools is an icon. Copy prompt stays written out
  function fit() {
    const sticky = bar && H.stickyBar();
    if (!sticky) return;
    const { extra, copy, menu } = bar!;
    [bar!.host, extra, copy].forEach((node) => { if (node) node.style.display = ''; });
    if (menu) { menu.face('Review tools'); menu.button.removeAttribute('aria-label'); menu.button.removeAttribute('title'); }
    bar!.host.style.display = 'none';
    // GitHub's row alone: the strip under it fits itself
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
    if (menu && over()) { menu.face('', 'kebab'); menu.button.setAttribute('aria-label', 'Review tools'); menu.button.title = 'Review tools'; }
    if (!menu && over()) bar!.host.style.display = 'none';
    // one Finish your review on screen: the menu's item stands in only while the button is away
    const item = extra && extra.matches('.prr-finish-review') && menu && Array.from(menu.root.querySelectorAll<HTMLElement>('[role^="menuitem"]')).find((n) => n.textContent!.startsWith('Finish your review'));
    if (item) item.hidden = extra!.style.display !== 'none';
  }
  // A new width means fitting again. A new height moves where the strip sticks, as when GitHub adds the title once the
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

  // hands the room ours take to tidy-github.ts, which keeps it on the next load of this page
  function booted() {
    const sticky = H.stickyBar();
    if (!sticky || !self.PRR_TIDY?.settle) return;
    const num = (node: Element, name: 'columnGap' | 'marginLeft' | 'marginRight' | 'marginTop' | 'marginBottom') => parseFloat(getComputedStyle(node)[name]) || 0;
    self.PRR_TIDY.settle(() => {
      const host = bar && bar.host.isConnected ? bar.host : null, next = host?.nextElementSibling;
      const ours = host?.getBoundingClientRect(), theirs = next?.getBoundingClientRect();
      const beside = !!ours && !!theirs && theirs.top < ours.bottom && ours.top < theirs.bottom;
      return {
        view: innerWidth,
        codespace: !!host && host.hasAttribute('data-prr-codespace'),
        width: beside ? ours!.width + num(host!, 'marginLeft') + num(host!, 'marginRight') + num(host!.parentElement!, 'columnGap') : 0,
        // only a layout of more than one row has these; with one row they change nothing
        height: sticky.getBoundingClientRect().height,
        gap: num(sticky, 'marginBottom'),
        rows: sticky.hasAttribute('data-prr-rows'),
        above: !beside && ours && theirs ? Math.max(0, theirs.top - ours.top - num(next!, 'marginTop')) : 0,
        strip: strip && !inBar() ? strip.host.offsetHeight + num(strip.host, 'marginTop') + num(strip.host, 'marginBottom') : 0
      };
    });
  }

  P.draw = function (ctx: PrrPageCtx | null, data: PrrPageData | null) {
    if (!ctx || !data || PRR.isOff()) return;
    // the room of the last visit is being kept: ours go in once, when all of it is known
    if (ctx.onFiles && data.loading && self.PRR_TIDY?.holding()) return;
    // the choice of set lasts as long as this pull request's Files changed
    const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    if (!ctx.onFiles || key !== setFor) set = '';
    setFor = key;
    listen();
    const asked = review.key !== key;
    if (asked) { clearTimeout(review.timer); review.key = key; review.running = false; review.watched = false; }
    drawBar(ctx, data);
    // on a first visit whether a review can run is known only later
    if (!review.watched && data.commands === 'ok') { review.watched = true; watchReview(ctx); }
    const rows = view(data);
    if (drawnSet && rows.name !== drawnSet) forget();
    drawnSet = rows.name;
    const now = progress(data);
    const empty = waiting(ctx, data, now), drawn = empty ? Object.assign({}, now, { set: 'pending', statuses: [null, null] }) : now;
    drawStrip(ctx, drawn, empty);
    warnUnread(data);
    resized();
    if (ctx.onFiles && !data.loading) booted();
    const unknown = ctx.onFiles ? rows.rows.filter((r) => r.path && !hashes.has(r.path)) : [];
    if (unknown.length) Promise.all(unknown.map((r) => hash(r.path))).then(() => PRR.block.redrawBar());
  };
  P.remove = function () {
    [bar, strip].forEach((part) => { if (part) part.host.remove(); });
    unsay();
    if (earHost) earHost.remove();
    clearTimeout(review.timer);
    review.key = '';
    review.running = false;
    actionsButton = null;
    bar = strip = null;
    warned = false;
    set = drawnSet = '';
    forget();
    watch();
    join(null);
    lower(0);
    if (sized) sized.seen.disconnect();
    sized = null;
  };
})(self.PRR);
