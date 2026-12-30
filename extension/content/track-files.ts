// Files mode of the tracker: every changed file with your own Viewed mark, the file you are on, and moving between files.
// The whole list comes from the helper. Without it, the page's own files are used only when GitHub's "3 / 12 viewed" proves that all of them are there.
// side(ctx) -> the tracker's `files`, or null while the whole list is not known. It asks for what it needs and calls PRR.block.redrawBar() when the answer changes.
// go(index, how) takes the tracker's own go(). It never presses Viewed: the reader does, and the cells follow.
interface PrrBlockReply { files?: PrrTrackerFile[] }
interface PrrTrackFiles {
  side(ctx: PrrPageCtx): PrrTrackerData['files'];
  go(index: number, how: PrrTrackerHow): Promise<void>;
  /** The first answer to what it asked is still to come. Asks, as side() does */
  waiting(ctx: PrrPageCtx): boolean;
  /** The paths in the order the page shows them, for the comments in `rows`. Empty while it is not known */
  order(ctx: PrrPageCtx, rows: { path: string; outdated?: boolean }[]): string[];
  /** Files changed is left: the page is no longer followed, and the list is read again on the way back */
  rest(): void;
  remove(): void;
}
interface Prr { trackFiles: PrrTrackFiles }
(function (PRR: Prr) {
  'use strict';
  if (PRR.trackFiles) return;
  const A = PRR.anchors, H = A.header, F = A.files, UI = self.PRRUI;
  // GitHub needs a moment to save a tick before it is read back; a list this old is read again when the tab is looked at
  const SAVED_MS = 1500, OLD_MS = 60000, RETRY_MS = 10000, LOAD_MS = 5000, SEEK_MS = 6000;

  let key = '', files: PrrTrackerFile[] | null = null, askedAt = 0, listAt = 0, turn = 0, failures = 0, owed = false, answered = false, again: ReturnType<typeof setTimeout> | undefined;
  // what each file's Viewed control last said, and the files whose control has changed since, with when
  const onPage = new Map<string, boolean>(), ticked = new Map<string, { on: boolean; at: number }>();
  // the file the reader was taken to, until they scroll away; how often they have touched the page, and that count when taken
  let chosen = '', touched = 0, takenAt = 0, latest = 0, lastAt = -1;
  // where the page was once taken there, null on the way: the window's scrollbar scrolls without a touch
  let landed: number | null = null;
  let stop: (() => void) | null = null, settle: ReturnType<typeof setTimeout> | undefined;
  const heard = UI.kit.announcer();
  let ear: HTMLElement | null = null, told: HTMLElement | null = null;

  // ---- which file is which: GitHub names a file on the page by the hash of its path

  const pathBy = new Map<string, string>(), hashBy = new Map<string, string>(), hashing = new Set<string>();
  const redraw = () => PRR.block.redrawBar();
  let learned = false;
  // one redraw once every name asked for is known, not one a file: a page can hold hundreds
  const known = () => { if (hashing.size || !learned) return; learned = false; redraw(); };
  function learn(paths: string[]) {
    const fresh = paths.filter((path) => path && !hashBy.has(path) && !hashing.has(path));
    if (!fresh.length) return;
    fresh.forEach((path) => hashing.add(path));
    Promise.all(fresh.map(async (path) => {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path));
      const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
      hashBy.set(path, hash);
      pathBy.set(hash, path);
      hashing.delete(path);
      learned = true;
    })).catch(() => fresh.forEach((path) => hashing.delete(path))).then(known);
  }
  // '' while the hash of its name is not known, or is not the one on the page: a shortened name, or a renamed file's two
  function pathOf(file: HTMLElement) {
    const stated = H.statedPath(file);
    if (stated) return stated;
    const hash = file.id.replace(/^diff-/, '');
    if (!pathBy.has(hash)) learn([H.fileName(file)]);
    return pathBy.get(hash) || '';
  }
  const drawn = () => new Map(H.files().map((file) => [pathOf(file), file] as const).filter(([path]) => path));

  // ---- the list

  function ask(ctx: PrrPageCtx) {
    const mine = ++turn, at = Date.now();
    clearTimeout(again);
    owed = false;
    askedAt = at;
    PRR.block.ask(PRR.contract.op.PR_FILES, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }).then((reply) => {
      if (mine !== turn) return;
      const first = !answered;
      answered = true;
      if (!reply.ok || !Array.isArray(reply.files)) {
        // a failed read keeps the list there was, and is tried again, a little later each time. With no helper, or one that
        // does not know the question, there is nothing to ask until the tab is looked at again
        if (reply.state !== 'host-missing' && !self.PRR_CONTRACT.OUTDATED.includes(reply.state!)) askLater(Math.min(OLD_MS, RETRY_MS * (failures += 1)));
        if (first) redraw();
        return;
      }
      failures = 0;
      files = reply.files;
      listAt = at;
      ticked.forEach((tick, path) => { if (tick.at <= at) ticked.delete(path); });
      learn(files.map((file) => file.path));
      redraw();
    });
  }

  function askLater(ms: number) {
    clearTimeout(again);
    again = setTimeout(() => {
      // nobody is looking: asked once when they come back
      if (document.hidden) { owed = true; return; }
      const ctx = A.pageContext();
      if (ctx && ctx.onFiles && ctx.wholeDiff && keyOf(ctx) === key) ask(ctx);
      // one commit is shown by now: asked when every change is again
      else askedAt = 0;
    }, ms);
  }

  // reads the Viewed controls again. true: one has changed since the last look
  function look() {
    let moved = false;
    F.viewed().forEach(({ file, on }) => {
      const path = pathOf(file);
      if (!path) return;
      if (onPage.has(path) && onPage.get(path) !== on) { ticked.set(path, { on, at: Date.now() }); moved = true; }
      onPage.set(path, on);
    });
    if (moved && files) askLater(SAVED_MS);
    return moved;
  }

  function items(): PrrTrackerFile[] | null {
    const here = F.viewed();
    if (!files) {
      const totals = F.viewedTotals();
      if (!totals || here.length !== totals.total || here.filter((one) => one.on).length !== totals.viewed) return null;
      const all = here.map(({ file, on }) => ({ path: pathOf(file), state: on ? 'viewed' as const : 'unviewed' as const }));
      return new Set(all.map((one) => one.path).filter(Boolean)).size === totals.total ? all : null;
    }
    const shown = new Map(here.map(({ file, on }) => [pathOf(file), on]));
    const list = files.map((file): PrrTrackerFile => {
      const tick = ticked.get(file.path), on = shown.get(file.path) ?? (tick && tick.at > listAt ? tick.on : undefined);
      if (on === undefined) return file;
      // the page does not say that a file has changed since; a file just unticked has not
      return { ...file, state: on ? 'viewed' : file.state === 'changed' && !tick ? 'changed' : 'unviewed' };
    });
    return placed(list, Array.from(F.treeLinks().keys())) || list;
  }

  // the files in the order of these hashes, or null when one of them is missing there
  function placed<T extends { path: string }>(list: T[], hashes: string[]): T[] | null {
    const places = new Map(hashes.map((hash, i) => [hash, i]));
    const place = (file: T) => places.get(hashBy.get(file.path) || '');
    return list.every((file) => place(file) !== undefined) ? list.slice().sort((a, b) => place(a)! - place(b)!) : null;
  }

  // The page's order is the file tree's, where the tree holds every file. With no whole list, the tree or the files drawn so
  // far do when every comment's file is there. An outdated comment's file may have left the pull request.
  function order(ctx: PrrPageCtx, rows: { path: string; outdated?: boolean }[]): string[] {
    const tree = Array.from(F.treeLinks().keys());
    if (files && keyOf(ctx) === key) return (placed(files, tree) || files).map((file) => file.path);
    const paths = Array.from(new Set(rows.filter((row) => row.path && !row.outdated).map((row) => row.path)));
    learn(paths);
    const list = paths.map((path) => ({ path }));
    return (placed(list, tree) || placed(list, H.files().map((file) => file.id.replace(/^diff-/, ''))) || []).map((file) => file.path);
  }

  // ---- the file you are on

  // where the files start to show: under GitHub's bar and a message stuck to it
  function line() {
    const bar = H.stickyBar(), said = document.querySelector('.prr-said-host[data-prr-sticks]');
    return [bar, said].reduce((sum, node) => sum + (node ? node.getBoundingClientRect().height : 0), 0);
  }
  function current(list: PrrTrackerFile[]) {
    const held = chosen ? list.findIndex((file) => file.path === chosen) : -1;
    if (held >= 0) return held;
    const from = line() + 2;
    let path = '';
    drawn().forEach((file, name) => { const box = file.getBoundingClientRect(); if (box.height && box.top <= from) path = name; });
    return path ? list.findIndex((file) => file.path === path) : -1;
  }

  const keyOf = (ctx: PrrPageCtx) => ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
  function forget() {
    turn++;
    latest++;
    clearTimeout(again);
    clearTimeout(settle);
    key = chosen = '';
    files = null;
    askedAt = listAt = failures = 0;
    owed = answered = false;
    lastAt = -1;
    onPage.clear();
    ticked.clear();
  }

  function rest() {
    // a move under way ends with the page it was on
    latest++;
    if (!stop) return;
    stop();
    clearTimeout(again);
    clearTimeout(settle);
    chosen = '';
    askedAt = 0;
  }

  // the names too: until they are known the files are not in the page's order
  const waiting = (ctx: PrrPageCtx) => { side(ctx); return !!askedAt && (!answered || hashing.size > 0); };

  function side(ctx: PrrPageCtx): PrrTrackerData['files'] {
    // one commit or a range shows some of the files, and no Viewed marks
    if (!ctx.onFiles || !ctx.wholeDiff) return null;
    if (keyOf(ctx) !== key) { forget(); key = keyOf(ctx); }
    if (!askedAt) ask(ctx);
    watch();
    look();
    const list = items();
    if (!list) return null;
    lastAt = current(list);
    return { items: list, at: lastAt };
  }

  // ---- following the page

  function watch() {
    if (stop) return;
    const here = () => { const ctx = A.pageContext(); return ctx && ctx.onFiles && keyOf(ctx) === key ? ctx : null; };
    const changed = () => { if (here() && look()) redraw(); };
    // the loop does not hear of attributes, and a checkbox changes none
    const marks = new MutationObserver((muts) => { if (muts.some((m) => (m.target as Element).matches(F.VIEWED))) changed(); });
    marks.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    const touch = () => { touched++; };
    const scrolled = () => {
      if (touched !== takenAt || (landed !== null && Math.abs(scrollY - landed) > innerHeight / 2)) chosen = '';
      clearTimeout(settle);
      settle = setTimeout(() => {
        const list = here() && items();
        if (list && current(list) !== lastAt) PRR.pageActions.track();
      }, 100);
    };
    const looked = () => { const ctx = here(); if (ctx && ctx.wholeDiff && !document.hidden && (owed || Date.now() - askedAt > OLD_MS)) ask(ctx); };
    const TOUCHES = ['wheel', 'touchmove', 'pointerdown', 'keydown'];
    TOUCHES.forEach((type) => addEventListener(type, touch, { capture: true, passive: true }));
    addEventListener('scroll', scrolled, { passive: true });
    document.addEventListener('change', changed, true);
    document.addEventListener('visibilitychange', looked);
    stop = () => {
      marks.disconnect();
      TOUCHES.forEach((type) => removeEventListener(type, touch, { capture: true }));
      removeEventListener('scroll', scrolled);
      document.removeEventListener('change', changed, true);
      document.removeEventListener('visibilitychange', looked);
      stop = null;
    };
  }

  // ---- moving

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // The file on the page. One GitHub has not drawn is asked for through its file tree, or scrolled to. null: the reader took over.
  async function reach(path: string, list: PrrTrackerFile[], mine: number): Promise<HTMLElement | false | null> {
    const find = () => drawn().get(path);
    const over = () => mine !== latest || touched !== takenAt || !A.pageContext()?.onFiles;
    if (find()) return find()!;
    const link = F.treeLinks().get(hashBy.get(path) || '');
    if (link) {
      link.click();
      for (let waited = 0; !find() && !over() && waited < LOAD_MS; waited += 100) await pause(100);
      return over() ? null : find() || false;
    }
    const from = scrollY, end = Date.now() + SEEK_MS, order = new Map(list.map((file, i) => [file.path, i]));
    const first = Array.from(drawn().keys(), (name) => order.get(name)).find((i) => i !== undefined);
    const way = first !== undefined && order.get(path)! < first ? -1 : 1;
    for (let still = 0; !find() && still < 6 && Date.now() < end;) {
      const before = scrollY;
      scrollBy({ top: way * innerHeight * 0.8, behavior: 'instant' });
      await pause(150);
      if (over()) return null;
      still = Math.abs(scrollY - before) < 1 ? still + 1 : 0;
    }
    if (!find()) scrollTo({ top: from, behavior: 'instant' });
    return find() || false;
  }

  function land(file: HTMLElement) {
    const by = file.getBoundingClientRect().top - line();
    if (Math.abs(by) > 1) scrollBy({ top: by, behavior: 'instant' });
  }

  const STATES = { viewed: 'Viewed.', unviewed: 'Not viewed.', changed: 'Changed since you viewed it.' };
  async function go(index: number, how: PrrTrackerHow): Promise<void> {
    const ctx = A.pageContext(), now = ctx && side(ctx), file = now && now.items[index];
    if (!file) return;
    const mine = ++latest, was = now.at;
    chosen = file.path;
    takenAt = touched;
    landed = null;
    if (told) PRR.pageActions.unsay(told);
    told = null;
    redraw();
    const found = await reach(file.path, now.items, mine);
    if (mine !== latest || !A.pageContext()?.onFiles) return;
    if (!found) {
      chosen = '';
      if (found === false) told = PRR.pageActions.say('muted', 'GitHub has not loaded ' + file.path + ' yet.', { label: 'Try again', onSelect: () => {
        // the list may have changed since
        const at = ctx && side(ctx)?.items.findIndex((one) => one.path === file.path);
        if (at != null && at >= 0) go(at, how);
      } });
      redraw();
      return;
    }
    // going round the end is shown as well as said
    if (how.wrapped) told = PRR.pageActions.say('muted', index === was ? 'There are no other files to view.' : index < was ? 'Back to the top of the files.' : 'Back to the end of the files.');
    land(found);
    landed = scrollY;
    if (how.from === 'cell') {
      if (!found.hasAttribute('tabindex')) found.setAttribute('tabindex', '-1');
      found.focus({ preventScroll: true });
    }
    if (!ear) ear = UI.shadow('div', 'prr-announce-host', heard.node).host;
    if (!ear.isConnected) document.body.append(ear);
    heard.say('File ' + (index + 1) + ' of ' + now.items.length + '. ' + file.path + '. ' + STATES[file.state]);
    // GitHub draws more as it scrolls, so look once more, unless the reader has moved
    await pause(300);
    if (mine === latest && touched === takenAt && chosen === file.path && found.isConnected) { land(found); landed = scrollY; }
  }

  PRR.trackFiles = { side, waiting, go, order, rest, remove() { if (stop) stop(); forget(); if (ear) ear.remove(); } };
  self.PRR_SWITCH?.onGone(() => { if (stop) stop(); forget(); });
})(self.PRR);
