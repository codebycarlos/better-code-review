// Marks GitHub's own pending comment for each finding: a "AI review" label beside GitHub's Pending label, and a second label
// for the finding's severity. The actions are in GitHub's own three-dot menu (content/menu.js), and nothing is drawn under the
// comment until one of them opens a panel (content/under.js). No thread is drawn here.
// A label is a copy of GitHub's Pending label, so it takes GitHub's look; when React removes it, the next pass puts it back.
// A comment that an earlier review of the same pull request added is matched to that review, and gets a third label, "Older review".
(function (PRR) {
  'use strict';
  if (PRR.decorate) return;
  const C = PRR.anchors.comments;
  const LABEL = 'prr-label';
  const PREFIX = 40;
  const TIER = { blocks: 'Blocking', fix: 'Should address', question: 'Question', nitpick: 'Nitpick' };
  const LEVEL = { high: 'High', medium: 'Medium', low: 'Low' };
  const VARIANT = { Blocking: 'danger', High: 'attention' };
  const ORIGIN = { text: 'AI review', title: 'Added by an AI review' };
  const OLDER = 'Older review';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const KEYS_MAX = 20;            // most marker keys sent with one load
  const D = (PRR.decorate = { last: { comments: 0, pending: 0, anchored: 0, matched: 0, findings: 0, by: {}, kind: 'none' } });
  let hits = new WeakMap();       // comment container -> its finding, as the last pass matched them
  let owners = new WeakMap();     // finding -> the set it came from: the review shown, or an earlier review of the pull request

  // GitHub's own edit box holds the raw text.
  const boxOf = (comment) => Array.from(comment.container.querySelectorAll('textarea')).find((t) => !t.closest('.prr-under'));
  const rawOf = (comment) => {
    const box = boxOf(comment);
    return box ? box.value : '';
  };
  D.rawOf = rawOf;

  // What the pending comments on the page say about where they came from: the review keys their markers hold, and whether a
  // comment has no edit box, which leaves its marker unread. Each load sends both, and the helper reads only the reviews named.
  D.named = function (pending) {
    const keys = new Set();
    let unmarked = false;
    pending.forEach((comment) => {
      const mark = C.marker(rawOf(comment));
      if (mark) keys.add(mark.review);
      else if (!boxOf(comment)) unmarked = true;
    });
    return { keys: Array.from(keys).slice(0, KEYS_MAX), unmarked };
  };
  D.request = function (ctx, named) {
    const from = named || D.named(D.pending());
    return { v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: PRR.anchors.head(), keys: from.keys, unmarked: from.unmarked };
  };

  const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const prefix = (s) => norm(s).slice(0, PREFIX);

  // The review shown first, then the earlier reviews the service worker loaded with it. Each set holds one review's header and findings.
  function setsOf(review) {
    const one = (reply, older) => {
      const head = reply.review || {};
      const set = { head, key: head.key || '', older, findings: reply.findings, byId: new Map(reply.findings.map((f) => [f.id, f])) };
      reply.findings.forEach((f) => owners.set(f, set));
      return set;
    };
    const earlier = (Array.isArray(review.older) ? review.older : []).filter((r) => r && r.review && Array.isArray(r.findings));
    return [one(review, false)].concat(earlier.map((r) => one(r, true)));
  }

  // The marker names its review. A review shown without a key matches any marker, as before.
  function byMarker(mark, sets) {
    const shown = sets[0];
    const set = !shown.key || mark.review === shown.key ? shown : sets.find((s) => s.older && s.key === mark.review);
    const finding = set ? set.byId.get(mark.finding) : null;
    return finding ? { finding, by: 'marker', set } : null;
  }

  const told = new Set();         // review id + finding id: the found hook runs once for each

  // GitHub's own ids: the database id (r<id>, discussion_r<id> or paneldiscussion_r<id> on the page) or the node id.
  function byCommentId(comment, set) {
    const finding = set.findings.find((f) => (comment.id && f.comment_id != null && String(f.comment_id) === comment.id) ||
      (comment.nodeId && f.comment_node_id && String(f.comment_node_id) === comment.nodeId));
    return finding ? { finding, by: 'id', set } : null;
  }

  function byText(comment, raw, set) {
    const path = C.pathOf(comment), line = C.lineOf(comment);
    const text = prefix(raw || C.drawnText(comment));
    if ([path, line, text].some((part) => !part)) return null;
    const same = (f) => f.path === path && f.line === line;
    const finding = set.findings.find((f) => same(f) && prefix(f.body) === text);
    return finding ? { finding, by: 'text', set } : null;
  }

  const firstIn = (sets, find) => { for (const set of sets) { const hit = find(set); if (hit) return hit; } return null; };

  // Order: GitHub's comment id or node id, then the hidden marker (the new page hides it, so it is read only where a box holds it),
  // then path, line and opening words. Each step tries the review shown first, then the earlier reviews. A marker that names no
  // finding of a loaded review matches nothing, and text is not tried. `loaded` is the reply of a load, or the sets made from one.
  D.match = function (comment, loaded) {
    const sets = Array.isArray(loaded) ? loaded : setsOf(loaded);
    const raw = rawOf(comment);
    const known = firstIn(sets, (set) => byCommentId(comment, set));
    if (known) return known;
    const mark = C.marker(raw);
    if (mark) return byMarker(mark, sets);
    return firstIn(sets, (set) => byText(comment, raw, set));
  };

  // Every file a loaded review names, the earlier reviews' files too: the new page names a file by a hash, learned from these.
  D.paths = (reply) => [reply].concat(Array.isArray(reply.older) ? reply.older : []).flatMap((r) => (r && Array.isArray(r.findings) ? r.findings.map((f) => f.path) : []));

  // The header of the review a finding belongs to: the one shown, or the earlier review its comment came from.
  D.reviewOf = function (f) {
    const set = owners.get(f);
    if (set) return set.head;
    return D.review ? D.review.review : null;
  };

  // The title of the Older review label: which review the comment came from, when it was saved and the commit it read.
  function olderTitle(set, shown) {
    const at = /^(\d{4})-(\d{2})-(\d{2})/.exec(PRR.clean(set.head.created_at, 40));
    const month = at ? MONTHS[Number(at[2]) - 1] : '';
    const day = month ? Number(at[3]) + ' ' + month + ' ' + at[1] : '';
    const short = (sha) => PRR.clean(sha, 40).slice(0, 7);
    const was = short(set.head.head_sha), now = short(shown.head.head_sha);
    const commits = was && now && was !== now ? ' It read commit ' + was + ', and the review shown on this page read ' + now + '.' : '';
    return 'Added by an earlier review of this pull request, ' + PRR.clean(set.head.id, 120) + (day ? ', saved on ' + day : '') + '.' + commits;
  }

  // Puts text on the clipboard. The text may still be on its way: the ClipboardItem keeps the click's permission while it arrives.
  D.toClipboard = function (given) {
    const textPromise = given.then(PRR.marks.strip);
    const plain = () => textPromise.then((t) => navigator.clipboard.writeText(t));
    try {
      if (window.ClipboardItem && navigator.clipboard.write) {
        const blob = textPromise.then((t) => new Blob([t], { type: 'text/plain' }));
        return navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]).catch(plain);
      }
    } catch (e) { /* the plain write below */ }
    return plain();
  };

  // Every pending comment as GitHub holds it now, read without the 20-second keep: {comments, others}. Throws in plain words.
  D.pendingNow = async function (reviewId) {
    const ctx = PRR.anchors.pageContext();
    const fields = { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, review_id: reviewId, fresh: true };
    let reply;
    try { reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.ROW_OP, op: PRR.contract.op.PENDING_COMMENTS, fields }); } catch (e) { reply = null; }
    if (!reply || !reply.ok || reply.unavailable) throw Object.assign(new Error('unread'), { words: 'Could not read your comments from GitHub' });
    return { comments: Array.isArray(reply.comments) ? reply.comments : [], others: Array.isArray(reply.others) ? reply.others : [] };
  };

  // Copy prompt to address's text for a comment as it reads on GitHub. `saved` is the helper's prompt, built from the saved review:
  // it stands while the comment is unchanged, and an edited comment takes the place of the saved words in it.
  D.promptWith = function (f, saved, now) {
    const text = PRR.marks.strip(saved);
    const body = PRR.marks.strip(now).trim();
    const was = PRR.marks.strip(f.body || '').trim();
    if (!body || norm(body) === norm(was)) return text;
    if (was && text.includes(was)) return text.replace(was, () => body);
    const place = f.path ? ' in ' + f.path + (f.line ? ':' + f.line : '') : '';
    return 'Address this review finding' + place + '\n\n' + body + '\n\nDo not change anything else.\n';
  };

  // Blocking, Should fix, Nitpick or Question. A review that names no such tier shows its High, Medium or Low. '' when it has neither.
  const level = (value) => LEVEL[String(value || '').toLowerCase()] || '';
  D.severity = function (f) {
    const tier = TIER[f.tier];
    if (tier) return tier;
    if (f.nitpick) return TIER.nitpick;
    return level(f.severity) || level(f.tier);
  };

  // One label. On the React page it is a copy of GitHub's Pending label without its icon, in Primer's neutral variant; on the
  // classic markup a span with GitHub's Label classes. Only fixed words go in a label, never text of the review.
  function label(comment, badge, text, kind, f) {
    const variant = VARIANT[text] || 'secondary';
    let node;
    if (badge && badge.hasAttribute('data-variant')) {
      node = badge.cloneNode(false);
      ['id', 'data-testid', 'aria-label', 'aria-describedby', 'aria-hidden', 'title'].forEach((name) => node.removeAttribute(name));
      node.setAttribute('data-variant', variant);
      node.style.paddingInline = '6px';            // GitHub's label makes room for its icon on the left, and this one has none
    } else {
      const copied = badge ? Array.from(badge.classList).filter((c) => !/^(Label--|js-)/.test(c)) : ['Label', 'ml-1'];
      node = PRR.el('span', (copied.includes('Label') ? copied : ['Label', 'ml-1']).join(' '));
      node.classList.add('Label--' + variant);
      if (!badge) node.classList.add('prr-label-plain');
    }
    node.classList.add(LABEL);
    node.textContent = text;
    node.dataset.prrLabel = kind;
    node.dataset.prrFinding = f.id;
    node.dataset.prrVersion = PRR.version;
    return node;
  }

  const labelsIn = (comment) => Array.from(comment.container.querySelectorAll('.' + LABEL));
  function drawLabels(comment, f, older) {
    const badge = C.pendingLabel(comment);
    const header = badge ? badge.parentElement : C.header(comment);
    const have = labelsIn(comment);
    if (!header) { have.forEach((n) => n.remove()); return false; }
    const want = [{ text: ORIGIN.text, kind: 'origin', title: ORIGIN.title }, { text: D.severity(f), kind: 'severity', title: '' },
      { text: older ? OLDER : '', kind: 'older', title: older }].filter((w) => w.text);
    const first = badge ? badge.nextElementSibling : header.lastElementChild;
    const same = (n, w) => n.textContent === w.text && n.dataset.prrLabel === w.kind && n.dataset.prrFinding === f.id && n.title === w.title;
    const inPlace = have.length === want.length && have.every((n, i) => same(n, want[i])) &&
      have[0] === (badge ? first : have[0]) && have.every((n) => n.parentElement === header);
    if (inPlace) return true;
    have.forEach((n) => n.remove());
    const made = want.map((w) => { const node = label(comment, badge, w.text, w.kind, f); if (w.title) node.title = w.title; return node; });
    if (badge) badge.after(...made); else header.append(...made);
    return true;
  }

  function clear(comment) {
    hits.delete(comment.container);
    labelsIn(comment).forEach((n) => n.remove());
    PRR.under.drop(comment);
  }

  function render(review) {
    D.review = review;
    const sets = setsOf(review);
    D.sets = sets;
    const used = new Set(), found = new Set(), shown = new Set();
    const every = C.all();
    const last = { comments: 0, pending: 0, anchored: 0, matched: 0, labelled: 0, older: 0, findings: 0, by: {}, kind: C.kinds(every) };
    every.forEach((comment) => {
      last.comments++;
      if (!C.isPending(comment)) { clear(comment); return; }
      last.pending++;
      if (!C.after(comment)) { clear(comment); return; }
      last.anchored++;
      const hit = D.match(comment, sets);
      // One finding marks one comment on each surface: the same comment drawn in the diff and in GitHub's Comments panel is marked in both.
      const once = hit ? hit.set.head.id + '\n' + hit.finding.id : '';
      const slot = C.surface(comment) + '\n' + once;
      if (!hit || used.has(slot)) { clear(comment); return; }
      used.add(slot);
      found.add(once);
      last.matched++;
      if (hit.set.older) last.older++;
      last.by[hit.by] = (last.by[hit.by] || 0) + 1;
      hits.set(comment.container, hit.finding);
      if (drawLabels(comment, hit.finding, hit.set.older ? olderTitle(hit.set, sets[0]) : '')) last.labelled++;
      shown.add(PRR.under.place(comment, hit.finding));
      if (!told.has(once)) { told.add(once); PRR.hooks.found.forEach((fn) => { try { fn(hit.finding); } catch (e) { /* one hook never stops the pass */ } }); }
    });
    PRR.under.sweep(shown);
    last.findings = found.size;
    D.last = last;
    return last;
  }

  // The finding of the comment an element sits in, as {finding, comment}, or null: the menu asks this when GitHub opens it.
  D.hit = function (el) {
    const review = D.review;
    if (!review || PRR.isOff()) return null;
    const box = C.boxOf(el);
    if (!box) return null;
    const comment = C.describe(box);
    let finding = hits.get(box);
    if (!finding && C.isPending(comment)) {
      const match = D.match(comment, D.sets || setsOf(review));
      finding = match ? match.finding : null;
    }
    return finding ? { finding, comment } : null;
  };

  // A newer answer from the tab-focus refresh replaces the loop's copy of the same review, until the loop loads one of its own.
  D.all = function (review) {
    if (review !== D.given) { D.given = review; D.fresh = null; }
    const newer = D.fresh && D.fresh.review.id === review.review.id ? D.fresh : review;
    return render(newer);
  };

  // When the tab is shown again, ask for the review again: GitHub may have deleted or edited a comment while it was hidden.
  let refreshing = false;
  D.refresh = async function () {
    const ctx = PRR.anchors.pageContext();
    const here = ctx ? (ctx.onFiles || ctx.onConversation) : false;
    const ready = [!refreshing, !!D.review, here];
    if (!ready.every(Boolean)) return;
    refreshing = true;
    try {
      const reply = await chrome.runtime.sendMessage(Object.assign(D.request(ctx), { fresh: true }));
      const same = reply && reply.ok && D.review && reply.review.id === D.review.review.id;
      if (!same) return;
      D.fresh = reply;
      await C.learnPaths(D.paths(reply));
      document.documentElement.dataset.prrDecorated = JSON.stringify(render(reply));
      document.documentElement.dataset.prrRefreshed = String(Number(document.documentElement.dataset.prrRefreshed || 0) + 1);
    } catch (e) { /* the labels stay as they are */ } finally { refreshing = false; }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') D.refresh(); });

  D.remove = function () {
    hits = new WeakMap();
    owners = new WeakMap();
    D.review = null;
    D.sets = null;
    document.querySelectorAll('.' + LABEL).forEach((n) => n.remove());
    PRR.under.removeAll();
    PRR.menu.remove();
  };
  D.pending = () => C.all().filter(C.isPending);

  // Fails when a pending comment has no place for a panel.
  PRR.hooks.selfcheck.push(function () {
    const pending = D.pending();
    const anchored = pending.filter((c) => C.after(c)).length;
    return { surface: 'rows', ok: anchored === pending.length, checked: pending.length, pending: pending.length, anchored };
  });
  // Fails when the page has pending comments and the three-dot menu of none of them was found: the actions would have nowhere to go.
  PRR.hooks.selfcheck.push(function () {
    const pending = D.pending();
    const menus = pending.filter((c) => C.kebab(c)).length;
    return { surface: 'menus', ok: !pending.length || menus > 0, checked: pending.length, pending: pending.length, menus };
  });
})(self.PRR);
