// What the extension draws on every review comment of the page: the AI review label, the convention, Copy prompt, Set status and
// the private note. The comments come from the page; who wrote each one, whether it is pending or resolved, and what was marked
// on it come from the helper, which reads GitHub. With no helper the page's own comments are still enough for Copy prompt.
// Improve with AI and Ask AI are content/ai.js, which this draws into the block.
(function (PRR) {
  'use strict';
  if (PRR.block) return;
  const A = PRR.anchors, C = A.comments, UI = self.PRRUI;
  const { el } = UI.kit;
  const B = (PRR.block = {});
  const KEEP_MS = 60000, AGAIN_MS = 10000;
  const BOTS = /^(github-actions|vercel|netlify|codecov|codecov-commenter|linear|sonarcloud|dependabot|renovate|changeset-bot)(\[bot\])?$/i;
  const ISSUE = '[id^="issuecomment-"]';

  let held = { key: '', at: 0, data: null }, reading = null, turn = 0, findings = new Map(), reviewKey = '', reviewed = false, editor = 'editor';
  const open = new Map();          // node id -> the private note's box, held so typed text outlives a redraw
  const drafts = new Map();        // node id -> a closed note box whose words were not saved
  const OPENED_MS = 10000;         // how long "Opening in ..." stays
  const saves = new Map();         // node id -> what was last saved on it, and when in the count of saves
  let saved = 0;
  let early = { key: '', data: null };   // what is drawn until the first read lands
  const closed = new Set();     // convention boxes closed by hand
  const drawn = new Map();         // block key -> { node, signature }
  const unmatched = new Set();     // page comments a fresh read did not know either
  const vanished = new Map();      // node id -> when its going from the page last had the comments read again

  const keyOf = (ctx) => ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
  B.ask = async function (op, fields) {
    try {
      const reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.ROW_OP, op, fields });
      return reply || { ok: false, state: 'host-error' };
    } catch (e) { return { ok: false, state: 'host-error', detail: /context invalidated/i.test(String(e)) ? 'The extension was reloaded.' : '' }; }
  };

  // ---- the page's own comments --------------------------------------------------------------------------------------------------

  const login = () => { const m = document.querySelector('meta[name="user-login"]'); return m ? m.getAttribute('content') : ''; };
  function authorOf(node) {
    const link = node.querySelector('.timeline-comment-header a.author, a.author, [data-testid="author-link"], [data-testid="comment-header"] a[data-hovercard-url^="/users/"], [data-testid="comment-header"] a');
    return link ? (link.textContent || '').trim() : '';
  }

  // Every comment GitHub has drawn, in page order: { key, id, nodeId, issue, container, bodyEl, after, comment }.
  B.onPage = function () {
    const found = C.all().filter((c) => C.surface(c) !== 'panel').map((c) => ({ id: String(c.id || ''), nodeId: c.nodeId || '', issue: false, container: c.container, bodyEl: c.bodyEl, comment: c }));
    document.querySelectorAll(ISSUE).forEach((node) => {
      const id = /^issuecomment-(\d+)$/.exec(node.id);
      const bodyEl = id && node.querySelector('.js-comment-body');
      if (bodyEl) found.push({ id: id[1], nodeId: '', issue: true, container: node, bodyEl, comment: { id: id[1], nodeId: '', flavour: 'classic', container: node, bodyEl, insertAfter: bodyEl } });
    });
    found.sort((a, b) => (a.container.compareDocumentPosition(b.container) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    // while the React page's comment is edited its drawn text is gone, and the text box stands for it
    return found.filter((p) => p.bodyEl || C.rawField(p.comment));
  };

  const CARD = 'review-thread-collapsible, .js-resolvable-timeline-thread-container, [data-testid="review-thread"]';
  // What the page alone says, for when the helper cannot be asked.
  function fromPage(pages) {
    const me = login();
    const threads = new Map();
    const comments = pages.map((p, at) => {
      const card = p.issue ? null : p.container.closest(CARD);
      if (card && !threads.has(card)) threads.set(card, 'page-' + at);
      const pending = !p.issue && C.isPending(p.comment);
      const author = pending ? me : authorOf(p.container);
      const line = p.issue ? null : C.lineOf(p.comment);
      return { id: Number(p.id) || p.id, node_id: p.nodeId || p.id, author, mine: pending || (!!me && author === me), pending, body: C.drawnText(p.comment).trim(),
        ai: false, thread: p.issue ? '' : threads.get(card) || 'page-' + at, resolved: false, path: p.issue ? '' : C.pathOf(p.comment) || '', line: typeof line === 'number' ? line : (line && line.line) || null };
    });
    const author = document.querySelector('.gh-header-meta .author, [data-testid="issue-pr-title-metadata"] a');
    return { viewer: me, author: author ? author.textContent.trim() : '', state: 'open', comments, data: {}, commands: 'missing', partial: true };
  }

  async function read(ctx, fresh) {
    const key = keyOf(ctx);
    if (!fresh && held.key === key && Date.now() - held.at < KEEP_MS) return held.data;
    const mine = turn;
    if (reading) {
      if (!fresh) return reading;
      // one already on its way may have been asked before the change this read is for
      const earlier = reading, data = await earlier.catch(() => null);
      if (mine !== turn) return data;
      if (reading === earlier) reading = null;
      return reading || read(ctx, true);
    }
    const before = saved;
    const asked = (async () => {
      const reply = await B.ask(PRR.contract.op.PR_COMMENTS, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr });
      let data = reply.ok && !reply.unavailable ? reply : null;
      // a failed read keeps what was read before: an empty page reading would look like lost marks
      const got = !!data;
      if (!got && held.key === key && !held.data.partial) data = held.data;
      else if (!got) data = Object.assign(fromPage(B.onPage()), { data: reply.data || {}, commands: reply.commands || 'missing' });
      // saved while this was on its way: GitHub's answer may be the older one
      saves.forEach((s, node) => { if (s.at > before) data.data[node] = s.value; });
      // asked before a reset: it is not kept
      if (mine !== turn) return data;
      const first = held.key !== key;
      held = { key, at: Date.now(), data };
      if (last.ctx && keyOf(last.ctx) === key) last.data = data;
      // the comments are drawn now; the saved review adds its convention boxes when it lands
      if (got) {
        if (first) PRR.loop.schedule();
        await loadReview(ctx, data);
        if (first && mine === turn) PRR.loop.schedule();
      }
      return data;
    })();
    reading = asked;
    try { return await asked; } finally { if (reading === asked) reading = null; }
  }

  // Reads without holding up the drawing: the loop draws again when the answer is in.
  function refreshLater(ctx, fresh) {
    const mine = turn;
    read(ctx, fresh).then(() => { if (mine === turn) PRR.loop.schedule(); }, () => {});
  }

  // Before the first read: what the service worker last read, else the page's own comments that name their GitHub id (a note
  // or status saved on any other could not be found again). What you noted comes from the browser's storage either way.
  async function firstDraw(ctx) {
    const reply = await B.ask(PRR.contract.op.PR_COMMENTS, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, cached: true });
    const before = reply.ok && reply.last && reply.last.viewer === login() ? reply.last : null;
    let data = before;
    if (!data) {
      data = fromPage(B.onPage().filter((p) => p.nodeId));
    }
    return Object.assign({}, data, { data: (reply.ok && reply.data) || {}, loading: true });
  }

  // A saved review adds only the convention box.
  async function loadReview(ctx, data) {
    const keys = Array.from(new Set(data.comments.map((r) => r.review).filter(Boolean))).sort();
    const wanted = keyOf(ctx) + ' ' + keys.join(' ');
    if (wanted === reviewKey) return;
    let reply = null;
    try {
      reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: A.head(), keys });
    } catch (e) { reply = null; }
    reviewKey = wanted;
    reviewed = !!(reply && reply.ok);
    findings = new Map();
    if (!reviewed) return;
    [reply].concat(reply.older || []).forEach((set) => (set.findings || []).forEach((f) => findings.set((set.review && set.review.key ? set.review.key : '') + '\n' + f.id, f)));
  }
  function findingOf(row) {
    if (!row.ai) return null;
    const exact = findings.get((row.review || '') + '\n' + row.finding);
    return exact || null;
  }
  function conventionOf(row) {
    const f = findingOf(row);
    const title = f && f.convention;
    if (!title) return null;
    const text = f.convention_text || '';
    return { title, text: text.trim() === title.trim() ? '' : text };
  }

  // ---- what each comment is -----------------------------------------------------------------------------------------------------

  // Node id -> 'pending' | 'waiting' | 'posted' | 'quiet' | 'earlier'. Comments without a line count as one thread.
  B.kinds = function (data) {
    const threads = new Map();
    data.comments.forEach((r) => { const k = r.thread || ''; if (!threads.has(k)) threads.set(k, []); threads.get(k).push(r); });
    const kinds = new Map();
    threads.forEach((rows, thread) => {
      const posted = rows.filter((r) => !r.pending);
      const lastMine = posted.map((r) => r.mine).lastIndexOf(true);
      rows.forEach((r) => {
        if (r.pending) { kinds.set(r.node_id, r.mine ? 'pending' : 'quiet'); return; }
        const at = posted.indexOf(r);
        const waits = !r.mine && !BOTS.test(r.author) && data.state === 'open' && !r.resolved;
        if (!thread) kinds.set(r.node_id, r.mine ? 'posted' : waits && at > lastMine ? 'waiting' : 'quiet');
        else if (at !== posted.length - 1) kinds.set(r.node_id, 'earlier');
        else kinds.set(r.node_id, r.mine ? 'posted' : waits ? 'waiting' : 'quiet');
      });
    });
    return kinds;
  };
  const own = (data) => !!data.viewer && data.viewer === data.author;

  function match(data, p) {
    return data.comments.find((r) => (p.nodeId && r.node_id === p.nodeId) || (String(r.id) === p.id && !r.path === p.issue)) ||
      data.comments.find((r) => String(r.id) === p.id) || null;
  }

  // ---- Copy prompt --------------------------------------------------------------------------------------------------------------

  function entry(data, row, whole) {
    const thread = row.thread ? data.comments.filter((r) => r.thread === row.thread) : [row];
    const first = whole ? thread[0] : row;
    const rest = thread.filter((r) => r !== first && !(r.pending && !r.mine));
    const note = (data.data[row.node_id] || {}).note || (data.data[first.node_id] || {}).note;
    const convention = conventionOf(first);
    return { id: first.id, mine: !!first.mine, path: first.path, line: first.line, old: first.old, author: first.author, body: first.body || '',
      replies: rest.map((r) => ({ author: r.author, body: r.body || '' })), note, convention: convention ? convention.title : '' };
  }
  function promptText(ctx, data, kind, rows) {
    if (!rows.length) throw new Error('nothing to copy');
    const whole = kind === 'address' || kind === 'reply';
    const yours = data.viewer && data.author ? own(data) : null;
    return self.PRR_PROMPTS.build(kind, { repo: ctx.owner + '/' + ctx.repo, pr: ctx.pr, own: yours, comments: rows.map((r) => entry(data, r, whole)) });
  }
  // `pick` names the rows from a fresh read. The write starts inside the click, so the text may still be on its way.
  B.copy = async function (ctx, kind, pick) {
    const text = read(ctx, true).then((data) => promptText(ctx, data, kind, pick(data)));
    const plain = async () => navigator.clipboard.writeText(await text);
    try {
      if (window.ClipboardItem && navigator.clipboard.write) {
        const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
        try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]); } catch (e) { await plain(); }
      } else await plain();
      return true;
    } catch (e) { return false; }
  };
  B.entry = entry;
  // your own pull request: what waits for you, and your AI review's comments that are not resolved, one a thread
  B.toAddress = (data) => {
    const kinds = B.kinds(data), leads = new Set(), taken = new Set();
    return data.comments.filter((r) => {
      const thread = r.thread || r.node_id;
      const lead = !leads.has(thread);
      leads.add(thread);
      const wanted = kinds.get(r.node_id) === 'waiting' || (lead && !!r.ai && !r.resolved && (!r.pending || r.mine));
      if (!wanted || taken.has(thread)) return false;
      taken.add(thread);
      return true;
    });
  };
  B.waiting = (data) => { const kinds = B.kinds(data); return data.comments.filter((r) => kinds.get(r.node_id) === 'waiting'); };

  // ---- the block ----------------------------------------------------------------------------------------------------------------

  async function save(ctx, row, fields) {
    const reply = await B.ask(PRR.contract.op.COMMENT_SAVE, Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, node_id: row.node_id }, fields));
    if (reply.ok && held.data) {
      const value = { status: reply.status || undefined, note: reply.note || undefined, suggestion: reply.suggestion || undefined, asked: reply.asked || undefined, ai: reply.ai || undefined };
      held.data.data[row.node_id] = value;
      saves.set(row.node_id, { at: ++saved, value });
    }
    return reply;
  }
  B.save = async (ctx, row, fields) => (await save(ctx, row, fields)).ok;
  const EDITOR = self.PRR_EDITOR;
  const repoOf = (ctx) => (ctx.owner + '/' + ctx.repo).toLowerCase();
  // The first time, asks for the editor and this repository's folder; after that the link opens at once.
  async function openInEditor(ctx, row, opener, host) {
    try {
      let settings = await self.PRR_SETTINGS.read();
      let folder = settings.folders[repoOf(ctx)] || '';
      if (EDITOR.missing(settings, folder)) {
        const chosen = await UI.editorSetup.ask({ repo: ctx.owner + '/' + ctx.repo, editor: settings.editor, link: settings.link, folder, opener });
        if (!chosen) return;
        folder = chosen.folder;
        await self.PRR_SETTINGS.write({ editor: chosen.editor, link: chosen.link, folders: Object.assign({}, settings.folders, { [repoOf(ctx)]: folder }) });
        settings = await self.PRR_SETTINGS.read();
        editor = EDITOR.nameOf(settings.editor);
        B.redraw();
      }
      const url = EDITOR.build({ editor: settings.editor, link: settings.link, folder, path: row.path, line: row.line });
      const link = el('a', { href: url }, 'Open again');
      host({ tone: 'success', text: 'Opening in ' + EDITOR.nameOf(settings.editor) + '.' }, link);
      link.click();
    } catch (e) { host({ tone: 'danger', text: e.message }); }
  }

  // Opens at once and reads behind: another tab may have saved a note, which build() puts in an untouched box.
  function editNote(node) {
    const opening = !open.has(node);
    if (opening) { open.set(node, drafts.get(node) || null); drafts.delete(node); }
    paint();
    const had = drawn.get(node);
    if (had && !had.node.isConnected) { const p = pageOf(node); if (p) place(p, had.node, had.root); }
    const field = had && had.root.querySelector('.prr-note:not(.prr-ai) textarea');
    if (field) field.focus();
    if (opening) B.refresh();
  }

  function build(ctx, data, p, row, kind) {
    const saved = data.data[row.node_id] || {};
    const view = { kind: kind === 'earlier' ? 'quiet' : kind, aiReview: !!row.ai, convention: conventionOf(row), status: saved.status || null,
      ownPullRequest: own(data), file: !!row.path, editor: editor || 'editor', conventionClosed: closed.has(row.node_id) };
    if (kind === 'earlier') view.aiReview = false;
    if (PRR.reply) Object.assign(view, PRR.reply.footer(row));
    const said = el('div', {});
    const handlers = {
      draft: () => PRR.reply.draft(row.node_id),
      check: () => PRR.reply.check(row.node_id),
      copy: (k) => B.copy(ctx, k, (fresh) => fresh.comments.filter((r) => r.node_id === row.node_id)),
      conventionToggled: (shut) => { if (shut) closed.add(row.node_id); else closed.delete(row.node_id); },
      set: async (status) => {
        const reply = await save(ctx, row, { status });
        if (!reply.ok) { const words = 'Could not save the status. ' + UI.errors.words(reply), box = UI.notice.build({ tone: 'danger', text: words }).root; UI.errors.link(box, words); said.replaceChildren(box); return; }
        B.redraw();
        const again = drawn.get(row.node_id);
        const button = again && again.root.querySelector('.prr-actions > .prr-anchor:last-child button');
        if (button) button.focus();
        if (status === 'improve' && row.pending && row.mine && PRR.ai && PRR.ai.open && PRR.ai.flags().improve) PRR.ai.open(row.node_id, 'improve');
      }
    };
    const parts = [UI.commentBlock.convention(view, handlers), null, said];
    const footer = UI.commentBlock.footer(view, handlers);
    if (footer) parts[1] = footer.root;
    if (open.has(row.node_id)) {
      const shut = () => { open.delete(row.node_id); B.redraw(); };
      let box = open.get(row.node_id);
      if (!box) open.set(row.node_id, box = UI.privateNote.build({ text: saved.note || '', copy: !!(footer && footer.copy) }, {
        save: async (text) => {
          const reply = await save(ctx, row, { note: text });
          if (reply.ok) { shut(); announce(row.node_id, 'Note saved'); B.focusBack(row.node_id, 'note'); return true; }
          const why = reply.state === 'storage-full' || /extension was reloaded/i.test(reply.detail);
          return why ? 'Could not save the note. Copy your text. ' + UI.errors.words(reply) : false;
        },
        close: () => {
          const held = open.get(row.node_id), typed = held.querySelector('textarea');
          if (typed.value !== typed.defaultValue) drafts.set(row.node_id, held);
          shut();
          B.focusBack(row.node_id, 'note');
        }
      }).root);
      // a note saved elsewhere since the box opened replaces untouched words only
      const field = box.querySelector('textarea');
      if (field.value === field.defaultValue && field.value !== (saved.note || '')) field.value = field.defaultValue = saved.note || '';
      parts.push(box);
    } else if (saved.note || drafts.has(row.node_id)) {
      parts.push(UI.privateNote.line({ unsaved: drafts.has(row.node_id) }, { edit: () => editNote(row.node_id) }));
    }
    if (PRR.reply) parts.push(PRR.reply.box(row.node_id));
    if (PRR.ai) parts.push(PRR.ai.box(row.node_id));
    const { host: node, root: shadow } = UI.shadow('div', 'prr-block', ...parts);
    if (p.container.closest('[data-testid="review-thread"]')) node.classList.add('prr-in-thread');
    if (p.issue) node.classList.add('prr-in-comment');
    node.dataset.prrBlock = String(row.node_id);
    return { node, root: shadow, empty: !parts.some((part) => part && (part !== said || said.firstChild)), label: UI.commentBlock.label(view), said };
  }

  // GitHub indents a comment's text and reactions under the author's name. The block goes at the end of the last indented part, so
  // that its edges are the text's edges. A comment with no indent keeps it as its own last part.
  function lastPart(p) {
    const parts = (node) => Array.from(node.children).filter((n) => !n.hasAttribute('data-prr-block'));
    const all = parts(p.container);
    const column = all.find((n) => n.contains(p.bodyEl));
    const indent = (n) => getComputedStyle(n).marginLeft;
    if (!column || !parseFloat(indent(column))) return all.pop();
    const indented = all.filter((n) => indent(n) === indent(column)).pop();
    return parts(indented).pop() || indented;
  }

  // the block is always inside its own comment: its last part when the thread has a reply box, else after the text
  function spot(p) {
    // the classic page draws reactions after the text: once there are some, the block follows them so it can share their line
    const reactions = p.comment.flavour === 'classic' && !p.issue && p.container.querySelector('.comment-reactions');
    if (reactions && reactions.querySelector('button, summary') && reactions.getClientRects().length) return reactions.closest('.edit-comment-hide') || reactions;
    const card = p.issue ? null : p.container.closest('.js-resolvable-timeline-thread-container, .js-inline-comments-container, .js-line-comments');
    if (card && card.querySelector('.inline-comment-form-container')) {
      const last = lastPart(p);
      if (last) return last;
    }
    // a general comment's text is a table cell: the block goes after the table
    let ref = p.issue ? (p.bodyEl.tagName === 'TD' && p.bodyEl.closest('table')) || p.bodyEl : C.after(p.comment);
    while (ref.nextElementSibling && ref.nextElementSibling.hasAttribute('data-prr-points')) ref = ref.nextElementSibling;
    return ref;
  }
  const inPlace = (at, node) => node.previousElementSibling === at;
  function place(p, node, root) {
    spot(p).after(node);
    // where GitHub pads the text's own box, and not a box around it, the block takes the same space at each side
    if (p.comment.flavour === 'classic' && !p.issue) {
      const style = getComputedStyle(p.bodyEl);
      node.style.marginLeft = parseFloat(style.paddingLeft) ? style.paddingLeft : '';
      node.style.marginRight = parseFloat(style.paddingRight) ? style.paddingRight : '';
    }
    watcher.observe(document.body, { subtree: true, attributeFilter: ['aria-hidden'] });
    watcher.observe(root, { subtree: true, childList: true });
    follow(node, root);
    release(node);
    const footer = root.querySelector('.prr-footer');
    fitting.set(node, { comment: p.container, footer, row: null });
    sizes.observe(p.container);
    if (footer) sizes.observe(footer);
    fit(node, root);
  }

  // Our buttons share the line of GitHub's reaction buttons when there is room. Nothing of GitHub's is touched and the block stays
  // where it is in the page: it is pulled up by the measured distance, and the footer starts after the last reaction. With no
  // reaction row, something between it and the block, or too little room, the block keeps its own line.
  const REACTIONS = '[role="toolbar"][aria-label="Reactions"], .comment-reactions';
  const fitting = new WeakMap();   // block -> its comment, and what is watched for it
  let resized = 0;                 // a frame later: a fit inside the observer's own call is reported as a ResizeObserver loop
  const sizes = new ResizeObserver(() => { if (!resized) resized = requestAnimationFrame(() => { resized = 0; refit(); }); });
  function release(node) {
    const had = fitting.get(node);
    if (had) [had.comment, had.footer, had.row].forEach((n) => { if (n) sizes.unobserve(n); });
  }
  function refit() { drawn.forEach((had) => { if (had.node.isConnected) fit(had.node, had.root); }); }
  function lastLine(comment) {
    const row = Array.from(comment.querySelectorAll(REACTIONS)).find((n) => n.getClientRects().length);
    if (!row) return null;
    const all = Array.from(row.querySelectorAll('button, summary')).filter((n) => !n.closest('[popover], details-menu'))
      .map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height);
    if (!all.length) return null;
    const top = Math.max(...all.map((r) => r.top));
    const line = all.filter((r) => r.top > top - r.height / 2);
    return { row, top, above: all.filter((r) => !line.includes(r)), bottom: Math.max(...line.map((r) => r.bottom)), right: Math.max(...line.map((r) => r.right)) };
  }
  // moving a focused button drops the focus
  function reorder(root, move) {
    const active = root.activeElement;
    move();
    if (active && root.activeElement !== active) active.focus({ preventScroll: true });
  }
  function fit(node, root) {
    const held = fitting.get(node), footer = root.querySelector('.prr-footer');
    if (!held || !footer) return;
    const actions = footer.querySelector(':scope > .prr-actions');
    const line = lastLine(held.comment);
    const buttons = actions ? Array.from(actions.children).filter((n) => n.offsetWidth) : [];
    let room = false, box = null;
    if (line && buttons.length && node.previousElementSibling) {
      if (held.row !== line.row) {
        if (held.row) sizes.unobserve(held.row);
        sizes.observe(held.row = line.row);
      }
      box = node.getBoundingClientRect();
      const need = buttons.reduce((sum, n) => sum + Math.ceil(n.getBoundingClientRect().width), 8 * (buttons.length - 1));
      const under = node.previousElementSibling.getBoundingClientRect().bottom - line.bottom;
      // only the padding under the reactions may lie between them and the block, and the actions must be the footer's top
      room = under >= 0 && under <= 16 && box.right - line.right - 8 >= need &&
        // an earlier line of wrapped reactions must not end up right over the buttons
        line.above.every((r) => line.top - r.bottom >= 8 || box.right - need - r.right >= 8) && !Array.from(footer.children).some((n) => n !== actions && n.offsetHeight);
    }
    if (!room) {
      if (!node.classList.contains('prr-beside')) return;
      node.classList.remove('prr-beside');
      node.style.marginTop = '';
      footer.style.marginLeft = '';
      const convention = Array.from(root.children).find((n) => n.querySelector('.prr-convention') || n.classList.contains('prr-convention'));
      if (convention) reorder(root, () => convention.after(footer));
      return;
    }
    if (!node.classList.contains('prr-beside')) {
      node.classList.add('prr-beside');
      const first = Array.from(root.children).find((n) => n.localName !== 'style');
      if (first !== footer) reorder(root, () => first.before(footer));
    }
    const left = Math.max(0, line.right + 8 - box.left) + 'px';
    if (footer.style.marginLeft !== left) footer.style.marginLeft = left;
    const off = line.top - actions.getBoundingClientRect().top;
    if (Math.abs(off) > 0.5) node.style.marginTop = (parseFloat(getComputedStyle(node).marginTop) + off) + 'px';
  }

  // GitHub marks a thread aria-hidden until it is entered, and its own buttons are no Tab stop until then. Ours do the same.
  const stops = new WeakMap();
  function follow(node, root) {
    node.removeAttribute('aria-hidden');
    const hidden = !!(node.parentElement && node.parentElement.closest('[aria-hidden="true"]'));
    root.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex]').forEach((n) => {
      if (hidden) {
        if (!stops.has(n)) stops.set(n, n.getAttribute('tabindex'));
        n.setAttribute('tabindex', '-1');
      } else if (stops.has(n)) {
        const was = stops.get(n);
        if (was === null) n.removeAttribute('tabindex'); else n.setAttribute('tabindex', was);
        stops.delete(n);
      }
    });
  }
  let due = false;
  const watcher = new MutationObserver(() => {
    if (due) return;
    due = true;
    requestAnimationFrame(() => { due = false; drawn.forEach((had) => follow(had.node, had.root)); });
  });

  // what GitHub drew again around an unchanged block: the label put back, the block moved back under its comment
  function tend(p, had) {
    if (had.label && !had.label.isConnected) C.placeLabel(p.comment, had.label);
    if (had.empty) return;
    if (!inPlace(spot(p), had.node)) {
      const active = had.root.activeElement;
      place(p, had.node, had.root);
      if (active) active.focus({ preventScroll: true });
    } else { follow(had.node, had.root); fit(had.node, had.root); }
  }

  let last = { ctx: null, data: null }, away = false;     // away: the blocks are off the page until the next apply
  function paint() {
    const { ctx, data } = last;
    if (!ctx || away || PRR.isOff()) return { comments: 0, blocks: 0 };
    const kinds = B.kinds(data);
    const pages = B.onPage();
    const seen = new Set();
    pages.forEach((p) => {
      const row = match(data, p);
      if (!row) return;
      const key = row.node_id, kind = kinds.get(key);
      const signature = JSON.stringify([kind, row.ai, conventionOf(row), data.data[key] || null, open.has(key), drafts.has(key), own(data), editor, !!(PRR.ai && PRR.ai.box(key)), PRR.reply && PRR.reply.sig(row)]);
      const had = drawn.get(key);
      seen.add(key);
      if (had && (had.node.isConnected || had.empty) && had.signature === signature) { tend(p, had); return; }
      const active = had && had.root.activeElement;     // an AI box moves into the new block and keeps the focus
      if (had) { release(had.node); had.node.remove(); if (had.label) had.label.remove(); }
      p.container.querySelectorAll('[data-prr-block], .prr-label-ai').forEach((n) => n.remove());
      const made = build(ctx, data, p, row, kind);
      // with no convention, footer or note there is nothing to put under the comment
      if (!made.empty) place(p, made.node, made.root);
      if (made.label) C.placeLabel(p.comment, made.label);
      drawn.set(key, { node: made.node, root: made.root, label: made.label, said: made.said, empty: made.empty, signature });
      if (active && active.isConnected && made.node.isConnected && made.root.contains(active)) active.focus({ preventScroll: true });
    });
    drawn.forEach((had, key) => { if (!seen.has(key)) { release(had.node); had.node.remove(); if (had.label) had.label.remove(); drawn.delete(key); gone(data, key); } });
    return { comments: pages.length, blocks: Array.from(drawn.values()).filter((d) => d.node.isConnected).length };
  }
  // A comment deleted on GitHub leaves its file behind; a file GitHub unloads as you scroll takes its comments with it.
  // One comment has this done at most once in AGAIN_MS, so a comment that is only folded away cannot loop.
  function gone(data, key) {
    const row = data.comments.find((r) => r.node_id === key);
    if (!row || !row.path || Date.now() - (vanished.get(key) || 0) < AGAIN_MS) return;
    setTimeout(() => {
      const file = !away && PRR.anchors.header.file(row.path);
      // a closed file takes its comments with it too
      if (!file || PRR.anchors.header.expander(file) || pageOf(key)) return;
      vanished.set(key, Date.now());
      B.refresh();
    }, 300);
  }
  B.redraw = function () {
    if (away) return;
    paint();
    if (PRR.pageActions) PRR.pageActions.draw(last.ctx, last.data);
  };
  // the Actions bar and the strip alone, from the last data read
  B.redrawBar = function () { if (!away && PRR.pageActions) PRR.pageActions.draw(last.ctx, last.data); };
  const pageOf = (id) => (last.data ? B.onPage().find((p) => { const row = match(last.data, p); return !!row && row.node_id === id; }) : null);
  function announce(id, words) {
    const had = drawn.get(id);
    if (!had) return;
    const p = had.node.isConnected ? null : pageOf(id);
    if (p) place(p, had.node, had.root);
    const said = UI.kit.announcer();
    had.said.replaceChildren(said.node);
    said.say(words);
  }
  // after a box closes or the block is redrawn: the block's button of that name, or else the comment's three dots
  B.focusBack = function (commentId, name) {
    const had = drawn.get(commentId);
    let target = had && had.node.isConnected ? had.root.querySelector('[data-act="' + name + '"]:not(:disabled)') : null;
    if (!target) {
      const p = pageOf(commentId);
      const menu = p && p.comment ? C.kebab(p.comment) : null;
      target = menu && menu.button;
    }
    if (target) target.focus({ preventScroll: true });
  };

  B.apply = async function (ctx) {
    if (self.PRR_SETTINGS) {
      try { editor = EDITOR.nameOf((await self.PRR_SETTINGS.read()).editor) || 'editor'; } catch (e) { editor = 'editor'; }
    }
    const mine = turn, key = keyOf(ctx);
    let data;
    // only the first read of a pull request is not waited for: after it there is something on the page
    if (held.key !== key) {
      // asked first, so an answer that is quick is what gets drawn
      refreshLater(ctx, false);
      if (early.key !== key) {
        const first = await firstDraw(ctx);
        if (mine !== turn) return { comments: 0, blocks: 0 };
        early = { key, data: first };
      }
      data = held.key === key ? held.data : early.data;
    } else {
      data = await read(ctx, false);
      const strange = () => (data.partial ? [] : B.onPage().filter((p) => !match(data, p)).map((p) => p.nodeId || p.id));
      if (Date.now() - held.at > AGAIN_MS && strange().some((id) => !unmatched.has(id))) {
        data = await read(ctx, true);
        strange().forEach((id) => unmatched.add(id));
      }
    }
    if (mine !== turn) return { comments: 0, blocks: 0 };
    last = { ctx, data };
    away = false;
    const done = paint();
    if (PRR.pageActions) PRR.pageActions.draw(ctx, data);
    if (PRR.ai) PRR.ai.refresh(ctx);
    if (PRR.reply && !data.loading) PRR.reply.refresh(ctx);
    return data.loading ? Object.assign({ loading: true }, done) : done;
  };
  // A resolved thread must leave the unresolved count at once, so the comments are read again. GitHub's button is only listened to.
  const RESOLVE_MS = [1000, 3000];
  const resolvedNow = () => JSON.stringify(last.data ? last.data.comments.map((r) => r.resolved) : []);
  document.addEventListener('click', (e) => {
    if (away || PRR.isOff() || !last.ctx || !last.ctx.onFiles || !PRR.anchors.header.resolveButton(e.target)) return;
    const before = resolvedNow(), mine = turn;
    setTimeout(async () => {
      if (mine !== turn) return;
      await B.refresh();
      if (resolvedNow() === before) setTimeout(() => { if (mine === turn) B.refresh(); }, RESOLVE_MS[1]);
    }, RESOLVE_MS[0]);
  }, true);
  B.state = () => ({ reviewed, data: last.data });
  B.ctx = () => last.ctx;
  B.refresh = async function () { if (last.ctx) { await read(last.ctx, true); B.redraw(); } return last.data; };
  // a run that added no comment still leaves a new review to read
  B.reviewEnded = function () { reviewKey = ''; return B.refresh(); };
  B.remove = function () {
    away = true;
    drawn.forEach((had) => { release(had.node); had.node.remove(); if (had.label) had.label.remove(); });
    drawn.clear();
    if (PRR.reply) PRR.reply.remove();
    if (PRR.pageActions) PRR.pageActions.remove();
  };
  B.reset = function () { closeUntouched(); turn++; reading = null; early = { key: '', data: null }; B.remove(); held = { key: '', at: 0, data: null }; reviewKey = ''; findings = new Map(); reviewed = false; closed.clear(); drafts.clear(); saves.clear(); unmatched.clear(); vanished.clear(); last = { ctx: null, data: null }; if (PRR.ai) PRR.ai.reset(); if (PRR.reply) PRR.reply.reset(); };

  // A note box with unsaved words is kept. Comment ids are unique, so it shows on its own pull request only.
  function closeUntouched() {
    open.forEach((box, node) => {
      const field = box && box.querySelector('textarea');
      const here = !!held.data && held.data.comments.some((r) => r.node_id === node);
      if (!field || (here && field.value === ((held.data.data[node] || {}).note || ''))) open.delete(node);
    });
  }

  // ---- the three-dot menu ---------------------------------------------------------------------------------------------------------

  // The comment a GitHub menu belongs to, and what the extension adds to that menu.
  B.hit = function (node) {
    if (!last.data) return null;
    const p = B.onPage().find((x) => x.container.contains(node));
    const row = p && match(last.data, p);
    return row ? { comment: p.comment, row, finding: { id: String(row.node_id) } } : null;
  };
  PRR.actions = { items(hit) {
    const ctx = last.ctx, row = hit.row;
    const list = [];
    const flags = PRR.ai ? PRR.ai.flags() : {};
    if (flags.improve && row.pending && row.mine) list.push({ key: 'improve', label: 'Improve with AI', hint: 'Suggests better wording', run: () => PRR.ai.openImprove(row.node_id) });
    if (flags.ask) list.push({ key: 'ask', label: 'Ask AI about this comment', hint: 'Your comment does not change', run: () => PRR.ai.openAsk(row.node_id) });
    const noted = drafts.has(row.node_id) || !!(last.data.data[row.node_id] || {}).note;
    list.push({ key: 'note', label: noted ? 'Edit private note' : 'Add private note', run: () => editNote(row.node_id) });
    if (row.path) list.push({ key: 'editor', label: 'Open in ' + (editor || 'editor'), run: () => {
      openInEditor(ctx, row, document.activeElement, (said, link) => {
        const had = drawn.get(row.node_id);
        if (!had) return;
        if (!had.node.isConnected) { const p = pageOf(row.node_id); if (p) place(p, had.node, had.root); }
        const note = UI.notice.build(said).root;
        if (link) note.append(' ', link);
        had.said.replaceChildren(note);
        if (said.tone === 'success') setTimeout(() => note.remove(), OPENED_MS);
      });
    } });
    return list;
  } };
})(self.PRR);
