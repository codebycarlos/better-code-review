// The live smoke test: reads what the installed extension drew on a pull request page and checks it against the plan's rules.
// tests/browser/LIVE-CHECK.md gives the steps and the clicks an agent must never make. It only reads the page.
(function (root, factory) {
  const inNode = typeof module === 'object' ? Boolean(module.exports) : false;
  const api = factory(inNode ? require('./canary.js') : root.PRR_CANARY);
  if (inNode) module.exports = api;
  else root.PRR_LIVE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CANARY) {
  'use strict';
  const OWN = '[class^="prr-"], [class*=" prr-"], [id^="prr-"]';
  const ROW_MARKS = '.prr-label, .prr-under, .prr-row, .prr-row-host';
  const DIALOG = '[role="dialog"], dialog, #review-changes-modal';
  const BOXES = '[id^="r"], [id^="discussion_r"], [id^="paneldiscussion_r"], [data-marker-navigation-comment-id]';
  const CARD = 'review-thread-collapsible, .js-resolvable-timeline-thread-container';
  const NOT_A_LABEL = '.markdown-body, .comment-body, ' + OWN;
  const ID = /^(?:panel)?(?:discussion_)?r(\d+)$/;
  const LABELS = '[data-testid="pending-badge"], [class*="Label"], [data-testid="comment-header"] :is(span, strong, b, small), .timeline-comment-header :is(span, strong, b, small)';
  const SWITCHED_OFF = /^switched off/;

  const words = (n) => String(n.textContent).replace(/\s+/g, ' ').trim();
  const tidy = (value) => String(value).replace(/[=&?]/g, ' ').replace(/(\d)\.(?=\d)/g, '$1-').slice(0, 200);
  function tidyAll(value) {
    if (typeof value === 'string') return tidy(value);
    if (Array.isArray(value)) return value.slice(0, 40).map(tidyAll);
    const plain = value ? typeof value === 'object' : false;
    return plain ? Object.fromEntries(Object.entries(value).slice(0, 40).map(([k, v]) => [tidy(k), tidyAll(v)])) : value;
  }
  function parsed(raw) {
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function isBox(n) {
    const named = ID.test(n.id) ? true : n.hasAttribute('data-marker-navigation-comment-id');
    return named ? !n.hasAttribute('data-marker-navigation-thread-reply') : false;
  }
  function boxes(doc) {
    const found = [];
    doc.querySelectorAll(BOXES).forEach((n) => {
      const inner = found.some((o) => o.contains(n));
      const fresh = isBox(n) ? !inner : false;
      if (fresh) found.push(n);
    });
    return found;
  }
  function surfaceOf(box) {
    const inPanel = /^panel/.test(box.id) ? true : Boolean(box.closest('#docked-side-panel-content'));
    if (inPanel) return 'panel';
    const inCard = box.closest('tr') ? false : Boolean(box.closest(CARD));
    return inCard ? 'conversation' : 'diff';
  }
  function saysPending(n, box) {
    if (words(n) !== 'Pending') return false;
    if (Array.from(n.children).some((k) => words(k) === 'Pending')) return false;
    const around = n.closest(NOT_A_LABEL);
    return around ? !box.contains(around) : true;
  }
  const isPending = (box) => (box.classList.contains('is-pending') ? true : Array.from(box.querySelectorAll('span, summary, small, strong, b')).some((n) => saysPending(n, box)));
  function marksOf(box) {
    const inside = Array.from(box.querySelectorAll(OWN));
    const next = box.nextElementSibling;
    const under = next ? next.matches(OWN) : false;
    return under ? inside.concat([next]) : inside;
  }
  function repeats(marks) {
    const keys = marks.filter((m) => m.matches(ROW_MARKS)).map((m) => m.className + '|' + words(m));
    return keys.length - new Set(keys).size;
  }

  function layoutOf(doc) {
    const strip = doc.querySelector('nav[aria-label="Pull request"], nav[aria-label="Pull request navigation"], nav[aria-label="Pull request tabs"], nav.tabnav-tabs');
    const underline = strip ? strip.matches('[class*="UnderlineNav-UnderlineWrapper"]') : false;
    const held = doc.querySelector('[class*="constrainedHeader"]') !== null;
    if ([underline, held].some(Boolean)) return 'preview';
    if (doc.querySelector('.file[data-tagsearch-path], table.diff-table')) return 'classic';
    if (doc.querySelector('td[data-diff-cell], [data-testid="review-thread"], [data-marker-navigation-comment-id]')) return 'react';
    return doc.querySelector('.js-discussion, .js-check-suites-sidebar') ? 'classic' : 'unknown';
  }
  function tabOf(pathname) {
    const m = /^\/[^/]+\/[^/]+\/pull\/\d+(?:\/([a-z]+))?/.exec(pathname);
    if (!m) return 'other';
    const names = { files: 'files', changes: 'files', checks: 'checks', commits: 'commits' };
    return m[1] ? String(names[m[1]] ?? 'other') : 'conversation';
  }

  function read(doc) {
    const html = doc.documentElement;
    const attr = (name) => html.getAttribute('data-prr-' + name);
    const own = Array.from(doc.body.querySelectorAll(OWN));
    const all = boxes(doc);
    const stamps = Array.from(html.attributes).filter((a) => /^data-prr-.*state$/.test(a.name)).map((a) => [a.name.slice(9), a.value]);
    const list = doc.querySelector('aside[aria-label="Check suites"], .js-check-suites-sidebar');
    const surfaces = {};
    ['diff', 'panel', 'conversation'].forEach((name) => {
      const here = all.filter((b) => surfaceOf(b) === name);
      const pending = here.filter(isPending);
      const marks = pending.map(marksOf);
      surfaces[name] = { comments: here.length, pending: pending.length, rows: marks.filter((m) => m.length > 0).length, repeats: marks.map(repeats).reduce((a, b) => a + b, 0) };
    });
    const help = Array.from(doc.querySelectorAll('.prr-submit-help'));
    const rowMarks = Array.from(doc.querySelectorAll(ROW_MARKS));
    const panel = doc.querySelector('#docked-side-panel-content');
    return {
      tab: tabOf(doc.location.pathname), layout: layoutOf(doc),
      build: attr('build'), version: attr('version'), state: attr('state'), detail: attr('detail'),
      selfcheck: parsed(attr('selfcheck')), decorated: parsed(attr('decorated')), review: attr('review') ? 'named' : null,
      counts: {
        pendingLabels: Array.from(doc.querySelectorAll(LABELS)).filter((n) => saysPending(n, doc.body)).filter((n) => !n.closest(OWN)).length,
        claudeLabels: own.filter((n) => words(n) === 'AI review').length,
        ownNodes: own.length,
        ownStyles: doc.head.querySelectorAll(OWN).length,
        inChecksList: list ? list.querySelectorAll(OWN).length : 0,
        strays: rowMarks.filter((m) => !all.some((b) => marksOf(b).includes(m))).length,
        submitHelp: help.length,
        submitHelpOutside: help.filter((n) => !n.closest(DIALOG)).length,
        dialogsOpen: Array.from(doc.querySelectorAll(DIALOG)).filter((d) => d.querySelector('input[type="radio"]')).length,
        menusOpen: Array.from(doc.querySelectorAll('[role="menu"]')).filter((m) => m.getClientRects().length > 0).length
      },
      surfaces, stamps: Object.fromEntries(stamps), panelOpen: panel ? panel.children.length > 0 : false
    };
  }

  function rulesFor(f) {
    const off = f.state === 'off' ? SWITCHED_OFF.test(String(f.detail)) : false;
    const quiet = off ? true : f.layout === 'preview';
    const out = [{ rule: 'the page names its build', ok: Boolean(f.build), detail: f.build ? String(f.build) : 'no data-prr-build on the page' }];
    const add = (applies, rule, ok, detail) => { if (applies) out.push({ rule, ok, detail }); };
    Object.keys(f.surfaces).forEach((name) => {
      const s = f.surfaces[name];
      const applies = quiet ? false : s.pending > 0;
      add(applies, 'rows equal pending comments: ' + name, s.rows === s.pending, s.rows + ' rows for ' + s.pending + ' pending');
      add(applies, 'one row for a comment: ' + name, s.repeats === 0, s.repeats + ' repeated');
    });
    const anyPending = Object.values(f.surfaces).some((s) => s.pending > 0);
    const d = { findings: null, matched: null, ...f.decorated };
    const counted = [d.findings, d.matched].every((n) => typeof n === 'number');
    add(quiet ? false : anyPending, 'unmatched findings are counted', counted, counted ? Math.max(0, d.findings - d.matched) + ' unmatched: ' + d.findings + ' findings, ' + d.matched + ' comments matched' : 'the page gives no count of findings');
    const onChecks = quiet ? false : f.tab === 'checks';
    add(onChecks, 'the Checks list holds the review entry', f.counts.inChecksList > 0, f.counts.inChecksList + ' nodes in the list, checks-state ' + String(f.stamps['checks-state']));
    add(!quiet, 'no row away from its comment', f.counts.strays === 0, f.counts.strays + ' stray');
    add(true, 'no submit help outside the Submit dialog', f.counts.submitHelpOutside === 0, f.counts.submitHelpOutside + ' outside, ' + f.counts.submitHelp + ' in all');
    add(f.layout === 'preview', 'nothing drawn on the preview layout', f.counts.ownNodes === 0, f.counts.ownNodes + ' nodes');
    add(off, 'nothing drawn when switched off', f.counts.ownNodes === 0, f.counts.ownNodes + ' nodes');
    const check = { ok: null, ...f.selfcheck };
    add(quiet ? false : f.selfcheck !== null, 'the self-check reads ok', check.ok === true, 'ok ' + String(check.ok));
    return out;
  }

  function roundTrip(history) {
    const last = history[history.length - 1];
    const shown = (h) => Object.values(h.surfaces).reduce((n, s) => n + s.comments, 0);
    const viewOf = (h) => [h.tab, h.panelOpen, h.counts.dialogsOpen, h.counts.menusOpen, shown(h)].join(' ');
    const views = history.map(viewOf);
    const left = views.findLastIndex((v) => v !== viewOf(last));
    const before = history[views.slice(0, Math.max(left, 0)).lastIndexOf(viewOf(last))];
    if (!before) return null;
    const same = before.counts.ownNodes === last.counts.ownNodes;
    return { rule: 'same nodes on coming back to ' + last.tab, ok: same, detail: before.counts.ownNodes + ' before, ' + last.counts.ownNodes + ' now, ' + (history.length - 1) + ' pages earlier in this tab' };
  }

  function run(note) {
    const facts = read(document);
    facts.note = String(note ?? '');
    facts.at = new Date().toISOString().slice(0, 19);
    facts.rules = rulesFor(facts);
    const held = CANARY.store.patch((s) => { s.live = Array.from(s.live ?? []).concat([facts]); });
    const back = roundTrip(held.live);
    if (back) facts.rules.push(back);
    CANARY.store.patch((s) => { s.live[s.live.length - 1] = facts; });
    facts.failed = facts.rules.filter((r) => !r.ok).map((r) => r.rule);
    return tidyAll(facts);
  }

  return { OWN, read, rulesFor, roundTrip, run, tabOf, layoutOf };
});
