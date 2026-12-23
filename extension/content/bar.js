// The review bar above the first diff on Files changed, which reads GitHub's own Viewed controls and never clicks one.
// <html data-prr-bar-state> is shown, no-review, no-anchor, preview, idle, off or message.
(function (PRR) {
  'use strict';
  if (PRR.bar) return;
  const A = PRR.anchors, F = A.files, B = A.bar;
  const M = PRR.contract.message;
  const html = document.documentElement;
  const UI = (self.PRRUI = self.PRRUI || {});
  const HOST = 'prr-bar-host';
  const PREVIEW = 'GitHub\'s preview pull request layout is on. The review bar is drawn on the standard layout only.';
  const COPY_FAILED = 'Could not copy the prompt. Reload the page and try again.';
  const WORDS = ['Blocking', 'Should address', 'Nitpick', 'Question'];
  const SHA = /^[0-9a-f]{40}$/;
  const LINES_MAX = 8;
  const DOT = ' · ';
  const mounted = { key: '', host: null, view: null };
  const state = { key: '', open: false, cursor: '', got: null };
  let running = false, again = false, timer = 0;
  PRR.bar = { host: () => mounted.host };

  const str = (v) => (typeof v === 'string' ? v : '');
  const rowsOf = (v) => (Array.isArray(v) ? v.filter((r) => typeof r === 'object').filter(Boolean) : []);
  const sha = (v) => (SHA.test(str(v)) ? str(v) : '');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const severity = (f) => (PRR.decorate ? PRR.decorate.severity(f) : '');

  function stamp(value, detail) {
    html.dataset.prrBarState = value;
    if (detail) html.dataset.prrBarDetail = String(detail).slice(0, 200);
    else delete html.dataset.prrBarDetail;
    if (value !== 'shown') delete html.dataset.prrBarViewed;
  }

  async function ask(message) {
    const failure = { ok: false, state: 'host-error' };
    try {
      return (await chrome.runtime.sendMessage(Object.assign({ v: PRR.contract.version }, message))) ?? failure;
    } catch (e) { return failure; }
  }

  function mix(findings) {
    const counts = new Map();
    findings.map(severity).filter(Boolean).forEach((word) => counts.set(word, (counts.get(word) ?? 0) + 1));
    return WORDS.filter((word) => counts.has(word)).map((word) => counts.get(word) + ' ' + word).join(', ');
  }

  function pageRows(got) {
    return F.find().elements.map((header) => {
      const path = got.byHash.get(F.shaOf(header)) ?? F.pathOf(header);
      const control = B.viewedOf(header);
      return { header, path, control, viewed: control ? B.isViewed(control) : null };
    });
  }

  const rankIn = (got) => (path) => { const at = got.byPath.get(path); return at ? at.g * 100000 + at.at : Infinity; };
  function inOrder(rows, got) {
    const rank = rankIn(got);
    return rows.map((row, i) => ({ row, i })).sort((a, b) => (rank(a.row.path) - rank(b.row.path)) || a.i - b.i).map((x) => x.row);
  }

  // {done, total} only when every file of the pull request has a header here with a Viewed control in it, else null.
  function viewedOf(rows) {
    const github = B.counts();
    const total = github ? github.total : B.page().files;
    const drawn = rows.length > 0 && rows.every((row) => row.control);
    const whole = drawn && total === rows.length;
    return whole ? { done: rows.filter((row) => row.viewed).length, total } : null;
  }

  function reviewedOf(ctx, got) {
    const seen = sha(got.review.head_sha);
    if (!seen) return null;
    const page = B.page();
    const now = sha(page.head);
    const short = seen.slice(0, 7);
    const moved = now ? now !== seen : false;
    if (!moved) return { text: 'reviewed at ', sha: short, tail: '', compare: '' };
    const compare = '/' + ctx.owner + '/' + ctx.repo + '/compare/' + seen + '..' + now;
    const at = page.commits.indexOf(seen);
    const tracked = at >= 0 && page.commits[page.commits.length - 1] === now;
    if (!tracked) return { text: 'reviewed an earlier version (', sha: short, tail: ')', compare };
    const behind = page.commits.length - 1 - at;
    return { text: 'reviewed at ', sha: short, tail: ', ' + plural(behind, 'commit', 'commits') + ' behind', compare };
  }

  function groupsOf(got, rows, whole) {
    const drawn = new Map(rows.map((row) => [row.path, row]));
    const hash = new Map(got.files.map((f) => [f.path, f.hash]));
    const at = (path) => got.findings.filter((f) => str(f.path) === path);
    return got.groups.map((group, g) => {
      const own = group.paths.map((path) => drawn.get(path));
      const known = whole && own.every(Boolean);
      const done = own.filter((row) => (row ? row.viewed : false)).length;
      const named = (f) => (group.id ? f.group === group.id : false);
      const found = got.findings.filter((f) => (str(f.path) ? group.paths.includes(f.path) : named(f)));
      const meta = [known ? done + ' of ' + own.length + ' viewed' : '', mix(found)].filter(Boolean).join(DOT);
      const files = group.paths.map((path, i) => {
        const row = own[i];
        const seen = row ? row.viewed === true : false;
        const said = [seen ? 'Viewed' : '', mix(at(path))].filter(Boolean).join(DOT);
        return { path, hash: hash.get(path) ?? '', meta: said };
      });
      return { title: (g + 1) + '. ' + group.name, meta, why: group.why, files };
    });
  }

  function capped(lines) {
    const extra = lines.length - LINES_MAX;
    return extra > 0 ? lines.slice(0, LINES_MAX).concat(extra + ' more in the walkthrough on the Conversation tab') : lines;
  }

  function viewData(ctx, got, rows) {
    const viewed = viewedOf(rows);
    const open = rows.filter((row) => row.viewed === false).length;
    const whole = viewed !== null;
    const count = got.findings.length;
    const words = mix(got.findings);
    const changes = rowsOf(got.part.changes).map((c) => [str(c.what), str(c.after) || str(c.before)].filter(Boolean).join(': ')).filter(Boolean);
    const untested = (Array.isArray(got.part.untested) ? got.part.untested : []).map(str).filter(Boolean).map((path) => 'No changed test names `' + path + '`');
    const declined = rowsOf(got.part.declined).map((d) => [str(d.subject), str(d.reason)].filter(Boolean).join(': ')).filter(Boolean);
    if (viewed) html.dataset.prrBarViewed = viewed.done + '/' + viewed.total;
    else delete html.dataset.prrBarViewed;
    const none = open === 0;
    const show = whole || open > 0;
    const next = { show, disabled: none, label: none ? 'All files viewed' : 'Next unviewed file' };
    return {
      comments: count ? plural(count, 'comment', 'comments') : 'No comments',
      words: words ? '(' + words + ')' : '',
      reviewed: reviewedOf(ctx, got),
      viewed: viewed ? viewed.done + ' of ' + plural(viewed.total, 'file', 'files') + ' viewed' : '',
      next,
      groups: groupsOf(got, rows, whole),
      copy: count,
      changes: capped(changes),
      notChecked: capped(untested.concat(declined))
    };
  }

  // GitHub draws the diffs above a file late, which moves the file after the jump, so the bar holds the file in place for a moment unless the reader scrolls.
  const HOLD_MS = 800;
  const INPUTS = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  let holding = 0;
  function restOf(header, box) {
    const margin = parseFloat(getComputedStyle(box).scrollMarginTop);
    if (margin > 0) return margin;
    const style = getComputedStyle(header);
    const stuck = style.position === 'sticky' ? parseFloat(style.top) : 0;
    return Number.isFinite(stuck) ? stuck : 0;
  }
  function focusOn(header) {
    const link = B.linkOf(header);
    if (link) link.focus({ preventScroll: true });
  }
  function settle(path) {
    const mine = ++holding;
    const until = performance.now() + HOLD_MS;
    const letGo = () => { holding += 1; };
    const find = () => (state.got ? pageRows(state.got).find((r) => r.path === path) : null);
    const done = () => INPUTS.forEach((name) => window.removeEventListener(name, letGo, true));
    const hold = () => {
      const row = mine === holding ? find() : null;
      if (!row) { done(); return; }
      const box = B.boxOf(row.header);
      const off = box.getBoundingClientRect().top - restOf(row.header, box);
      if (Math.abs(off) > 1) window.scrollBy({ top: off, behavior: 'instant' });
      if (document.activeElement === document.body) focusOn(row.header);
      if (performance.now() < until) { requestAnimationFrame(hold); return; }
      done();
    };
    INPUTS.forEach((name) => window.addEventListener(name, letGo, { capture: true, passive: true }));
    const first = find();
    if (first) focusOn(first.header);
    hold();
  }
  const later = (row) => requestAnimationFrame(() => requestAnimationFrame(() => settle(row.path)));

  function goTo(row) {
    const box = B.boxOf(row.header);
    const target = box.id ? '#' + box.id : '';
    const elsewhere = target ? location.hash !== target : false;
    if (elsewhere) location.hash = target;
    else box.scrollIntoView();
    state.cursor = row.path;
    later(row);
  }

  function nextUnviewed() {
    if (!state.got) return;
    const rows = inOrder(pageRows(state.got), state.got);
    const open = rows.filter((row) => row.viewed === false);
    const at = rows.findIndex((row) => row.path === state.cursor);
    const after = open.find((row) => rows.indexOf(row) > at);
    const row = after ?? open[0];
    if (row) goTo(row);
  }

  function fileClicked(path) {
    if (!state.got) return;
    const row = pageRows(state.got).find((r) => r.path === path);
    state.cursor = path;
    if (row) later(row);
  }

  // One prompt for every AI comment pending on GitHub now, in file order. A comment the helper sends no text for is built
  // from the saved review, so only a finding whose comment is still there is copied.
  async function promptsNow(got) {
    const now = await PRR.decorate.pendingNow(got.review.id);
    const sets = [{ review: got.review, findings: got.findings }].concat(rowsOf(got.older));
    const known = [];
    now.comments.concat(now.others).forEach((c, i) => {
      const earlier = i >= now.comments.length;
      const match = sets.slice(earlier ? 1 : 0, earlier ? undefined : 1)
        .flatMap((set) => set.findings.map((f) => ({ f, review: set.review })))
        .find((one) => (earlier ? String(one.f.comment_id) === String(c.comment_id) : String(one.f.id) === String(c.finding)));
      const f = match ? match.f : { path: str(c.path), line: c.line };
      if (match || typeof c.body === 'string') known.push({ f, review: match ? match.review : null, body: str(c.body) });
    });
    const rank = rankIn(got);
    known.sort((a, b) => rank(str(a.f.path)) - rank(str(b.f.path)) || 0);
    const texts = [];
    for (const one of known) {
      let saved = '';
      if (one.review) {
        const reply = await ask({ type: M.CONTENT_OP, op: PRR.contract.op.PROMPT_TEXT, fields: { review_id: one.review.id, finding_id: one.f.id } });
        if (!reply.ok) throw new Error(str(reply.state));
        saved = String(reply.text);
      }
      texts.push(PRR.decorate.promptWith(one.f, saved, one.body));
    }
    return texts;
  }

  async function copyAll() {
    const got = state.got;
    if (!got) return COPY_FAILED;
    let count = 0;
    try {
      await PRR.decorate.toClipboard(promptsNow(got).then((texts) => {
        count = texts.length;
        if (!count) throw Object.assign(new Error('none'), { words: 'There are no pending comments to copy' });
        return texts.join('\n\n---\n\n');
      }));
      return 'Prompt for ' + plural(count, 'comment', 'comments') + ' copied';
    } catch (e) { return e.words ?? COPY_FAILED; }
  }

  function remove() {
    if (mounted.view) mounted.view.destroy();
    if (mounted.host) mounted.host.remove();
    mounted.key = '';
    mounted.host = null;
    mounted.view = null;
  }

  function draw(key, before, data) {
    if (key !== mounted.key) {
      remove();
      mounted.key = key;
      mounted.host = PRR.el('div', HOST);
      const shadow = mounted.host.attachShadow({ mode: PRR.config.shadowMode });
      mounted.view = UI.bar.mount(shadow, { open: state.open, onToggle: (open) => { state.open = open; }, onNext: nextUnviewed, onFile: fileClicked, onCopy: copyAll });
    }
    const gap = parseFloat(getComputedStyle(before.parentElement).rowGap);
    const margin = gap > 0 ? '0' : '0 0 16px';
    if (mounted.host.style.margin !== margin) mounted.host.style.margin = margin;
    const placed = mounted.host.nextElementSibling === before;
    if (!placed) before.before(mounted.host);
    mounted.view.update(data);
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      if (PRR.isOff()) { remove(); state.got = null; stamp('off'); return; }
      const ctx = A.pageContext();
      const onFiles = ctx ? ctx.onFiles : false;
      if (!onFiles) { remove(); state.got = null; stamp('idle'); return; }
      if (!UI.bar) { stamp('message', 'The review bar is not loaded.'); return; }
      if (B.preview()) { remove(); stamp('preview', PREVIEW); return; }
      const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
      if (key !== state.key) { state.key = key; state.cursor = ''; state.open = false; state.got = null; }
      const got = await PRR.reading.load(ctx);
      if (key !== state.key) return;
      if (!got.ok) { remove(); state.got = null; stamp(got.state === 'no-review' ? 'no-review' : 'message', got.state); return; }
      state.got = got;
      const found = B.find();
      if (!found.elements.length) { remove(); stamp('no-anchor', found.tried.map((t) => t.count + ' ' + t.by).join('; ')); return; }
      draw(key, found.elements[0], viewData(ctx, got, pageRows(got)));
      stamp('shown', found.by);
    } catch (e) {
      stamp('message', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  function schedule() { clearTimeout(timer); timer = setTimeout(apply, PRR.config.debounceMs); }

  // Everything that asks for a redraw is registered in this one function, where a Viewed toggle changes aria-pressed (React) or fires change (classic).
  function watch(run) {
    const ours = (n) => (n.nodeType === 1 ? n.classList.contains(HOST) : true);
    const gone = (n) => n.nodeType !== 1;
    const quiet = (m) => m.type === 'childList' && Array.from(m.addedNodes).every(ours) && Array.from(m.removedNodes).every(gone);
    new MutationObserver((muts) => { if (!muts.every(quiet)) run(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    document.addEventListener('change', run, true);
    ['turbo:load', 'turbo:render', 'soft-nav:react-done', 'pjax:end', 'popstate'].forEach((name) => document.addEventListener(name, run, true));
  }
  watch(schedule);
  apply();
})(self.PRR);
