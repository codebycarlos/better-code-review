// "Not reviewed" on the header of each file the review did not read, and "2 of 6 · Logic" on each file the review put in a group. Classic and React Files changed pages.
// The reply to the service worker's LOAD carries `coverage`: one row per changed file, {path, read, reason_not_read}, as the review file saves it.
// A reply without it draws nothing. The chip is added once per header; when GitHub redraws the header the next pass puts it back.
(function (PRR) {
  'use strict';
  if (PRR.files) return;
  const A = PRR.anchors, F = A.files;
  const KIND = 'not-reviewed';
  const SAME = '[data-prr-chip="' + KIND + '"]';
  const GROUP = 'group';
  const GROUPED = '[data-prr-chip="' + GROUP + '"]';
  const RETRY_MS = 20000;   // a failed or empty read is tried again after this long, not on every redraw
  const html = document.documentElement;
  let key = '', skipped = null, byHash = new Map(), loading = null, failedAt = 0, running = false, again = false, timer = 0;
  PRR.files = { chips: () => document.querySelectorAll(SAME).length };

  const sha256 = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).map((b) => b.toString(16).padStart(2, '0')).join('');
  const stamp = (state) => { html.dataset.prrChips = String(document.querySelectorAll(SAME).length); html.dataset.prrChipsState = state; };

  // Map of path -> reason for each file the review did not read, or null when the reply holds no coverage at all.
  function skippedOf(reply) {
    const raw = reply && reply.coverage;
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.files) ? raw.files : null);
    if (!list) return null;
    const out = new Map();
    list.forEach((f) => { if (f && typeof f.path === 'string' && f.read === false) out.set(f.path, PRR.clean(f.reason_not_read || f.reason, 200)); });
    return out;
  }

  async function load(ctx) {
    try {
      const reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: A.head() });
      return reply && reply.ok ? reply : null;
    } catch (e) { return null; }
  }

  function removeAll() { document.querySelectorAll(SAME + ',' + GROUPED).forEach((n) => n.remove()); delete html.dataset.prrGroupChips; }

  function placeGroup(header, got) {
    const have = header.querySelector(GROUPED);
    const path = got.byHash.get(F.shaOf(header)) ?? F.pathOf(header);
    const at = got.byPath.get(path);
    if (!at) { if (have) have.remove(); return; }
    const chip = PRR.chip({ text: (at.at + 1) + ' of ' + at.group.paths.length + ' \u00b7 ' + at.group.name, tone: 'secondary', title: at.group.why, kind: GROUP });
    const same = have ? have.textContent + have.title === chip.textContent + chip.title : false;
    if (same) return;
    if (have) have.remove();
    const host = F.chipHost(header);
    const inside = host.before ? host.before.parentNode === host.parent : false;
    host.parent.insertBefore(chip, inside ? host.before : null);
  }

  async function groupChips(ctx, now) {
    const got = PRR.reading ? await PRR.reading.load(ctx) : null;
    if (key !== now) return;
    const groups = got ? got.ok === true : false;
    if (groups) F.find().elements.forEach((header) => placeGroup(header, got));
    else document.querySelectorAll(GROUPED).forEach((n) => n.remove());
    html.dataset.prrGroupChips = String(document.querySelectorAll(GROUPED).length);
  }

  // The reason for this header's file, or null when the review read it.
  function reasonFor(header) {
    const path = F.pathOf(header);
    if (path && skipped.has(path)) return skipped.get(path);
    const hash = F.shaOf(header);
    return hash && byHash.has(hash) ? skipped.get(byHash.get(hash)) : null;
  }

  const sentence = (reason) => 'The review did not read this file.' + (reason ? ' Reason: ' + reason + '.' : '');

  function place(header, reason) {
    const have = header.querySelector(SAME);
    if (reason === null) { if (have) have.remove(); return; }
    const title = sentence(reason);
    if (have) { if (have.title !== title) { have.title = title; have.setAttribute('aria-description', title); } return; }
    const host = F.chipHost(header);
    host.parent.insertBefore(PRR.chip({ text: 'Not reviewed', tone: 'secondary', title, kind: KIND }), host.before && host.before.parentNode === host.parent ? host.before : null);
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      const ctx = A.pageContext();
      if (!ctx || !ctx.onFiles) { if (key) { key = ''; skipped = null; loading = null; removeAll(); } return; }
      const now = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
      if (now !== key) { key = now; skipped = null; loading = null; failedAt = 0; removeAll(); }
      await groupChips(ctx, now);
      if (key !== now) return;
      if (!skipped) {
        if (Date.now() - failedAt < RETRY_MS && failedAt) return;
        loading = loading || load(ctx);
        const reply = await loading;
        loading = null;
        if (key !== now) return;
        const map = skippedOf(reply);
        if (!map) { failedAt = Date.now(); stamp(reply ? 'no-coverage' : 'no-review'); return; }
        byHash = new Map();
        for (const path of map.keys()) byHash.set(await sha256(path), path);
        if (key !== now) return;
        skipped = map;
      }
      F.find().elements.forEach((header) => place(header, reasonFor(header)));
      stamp(skipped.size ? 'on' : 'none-skipped');
    } catch (e) {
      stamp('error');
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  function schedule() { clearTimeout(timer); timer = setTimeout(apply, PRR.config.debounceMs); }

  // Our own chips being added is ignored. One being removed is not: GitHub may have redrawn the header, and the chip must come back.
  const ours = (n) => n.nodeType !== 1 || (n.dataset && n.dataset.prrChip != null);
  const ignorable = (m) => Array.from(m.addedNodes).every(ours) && Array.from(m.removedNodes).every((n) => n.nodeType !== 1 || n.id === 'prr-chip-style');
  new MutationObserver((muts) => { if (muts.some((m) => !ignorable(m))) schedule(); }).observe(document.body, { childList: true, subtree: true });
  ['turbo:load', 'turbo:render', 'soft-nav:react-done', 'pjax:end', 'popstate'].forEach((name) => document.addEventListener(name, schedule, true));
  apply();
})(self.PRR);
