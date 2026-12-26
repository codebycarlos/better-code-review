// The canary: the structural outline of a pull request page, and the differences between two outlines.
// tests/browser/LIVE-CHECK.md says what an outline lists and how an agent runs the canary on the live page.
// It runs as a pasted script (PRR_CANARY) and as a Node module, and it only reads.
(function (root: any, factory: () => object) {
  const api = factory();
  const inNode = typeof module === 'object' ? Boolean(module.exports) : false;
  if (inNode) module.exports = api;
  else root.PRR_CANARY = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  type Landmark = { up: string[]; tree: string[] };
  type Outline = { only: string[]; landmarks: Record<string, Landmark | null>; prefixes: string[]; state?: string; route?: string };
  type Scope = { whole: boolean; roots: Element[] };

  const SKIP_TAGS = ['script', 'style', 'link', 'meta', 'noscript', 'template', 'iframe', 'object', 'embed', 'canvas', 'video', 'audio', 'source', 'track', 'base', 'title'];
  const ON_GITHUBS = ['data-prr-hid', 'data-prr-addressed'];
  const OWN_NAME = /(^|\s)prr(ui)?-/;
  const FOREIGN_NAME = /(^|\s|-)(claude|grammarly)/i;
  function isOwn(el: Element) {
    const cls = el.getAttribute('class') || '';
    const id = el.id || '';
    const named = [OWN_NAME.test(cls), /^prr-/.test(id), FOREIGN_NAME.test(cls + ' ' + id + ' ' + el.localName)].some(Boolean);
    if (named) return true;
    return Array.from(el.attributes).some((a) => (a.name.startsWith('data-prr') ? !ON_GITHUBS.includes(a.name) : false));
  }
  const skipped = (el: Element): boolean => (SKIP_TAGS.includes(el.localName) ? true : isOwn(el));
  const chain = (el: Element) => { const out: Element[] = []; for (let p: Element | null = el; p; p = p.parentElement) out.push(p); return out.filter((p) => p.localName !== 'html'); };
  const inSkipped = (el: Element) => chain(el).some(skipped);

  const isHashed = (token: string) => /__H$|^prc-.+-H$/.test(token);
  function classToken(token: string): string {
    if (isHashed(token)) return token;
    const mod = /^(.+__)[\w-]{5,8}$/.exec(token);
    if (mod) return mod[1]! + 'H';
    const prc = /^(prc-.+-)[\w-]{5}$/.exec(token);
    if (prc) return prc[1]! + 'H';
    const onlyAHash = /^[a-z]+[A-Z][A-Za-z]*$/.test(token) ? token.length <= 8 : /^sc-[a-z0-9]+-\d+$/i.test(token);
    if (onlyAHash) return '';
    return /^[A-Za-z][\w-]*$/.test(token) ? token : '';
  }
  const classTokens = (value: unknown) => String(value || '').split(/\s+/).map(classToken).filter(Boolean);

  const RID = /(?::[rR][0-9a-z]+:|_[rR]_[0-9a-z]+_)/g;
  const TOKEN = /(?=[\w+/=-]*\d)(?=[\w+/=-]*[a-z])(?=[\w+/=-]*[A-Z])[\w+/=-]{20,}/g;
  const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
  const PATHISH = /\/|\.[A-Za-z0-9]{1,8}$/;
  const idForm = (id: string): string => (PATHISH.test(String(id)) ? 'PATH' : plainId(id));
  const plainId = (id: string) => String(id || '').replace(RID, 'RID').replace(UUID, 'UUID').replace(/[0-9a-f]{64}/g, 'H64').replace(/[0-9a-f]{40}/g, 'H40').replace(TOKEN, 'TOK').replace(/\d+/g, 'N');

  const STATE = /^(selected|focus-visible|hover|open|active|is-(?!pending)[a-z-]+(?:__H)?)$/;
  function sig(el: Element) {
    let out = el.localName;
    const role = el.getAttribute('role') || '';
    const testid = el.getAttribute('data-testid') || '';
    if (/^[a-z]{1,24}$/.test(role)) out += ' role:' + role;
    if (/^[\w:. -]{1,60}$/.test(testid)) out += ' testid:' + idForm(testid);
    if (el.id) out += ' #' + idForm(el.id);
    const classes = Array.from(new Set(classTokens(el.getAttribute('class')))).filter((c) => !STATE.test(c)).sort();
    return classes.length ? out + ' .' + classes.join('.') : out;
  }

  function tree(el: Element, depth: number, indent: string, out: string[]): string[] {
    out.push(indent + sig(el));
    const leaf = depth <= 0 ? true : el.localName === 'svg';
    if (leaf) return out;
    const seen = new Set();
    Array.from(el.children as Iterable<Element>).filter((kid) => !skipped(kid)).forEach((kid) => {
      const line: string = sig(kid);
      if (seen.has(line)) return;
      seen.add(line);
      tree(kid, depth - 1, indent + '  ', out);
    });
    return out;
  }

  const LANDMARKS: [string, string, number][] = [
    ['tabs', 'nav[aria-label="Pull request navigation"], nav[aria-label="Pull request tabs"], nav[aria-label="Pull request"], nav.tabnav-tabs', 3],
    ['submit-button', 'button[class*="ReviewMenuButton"], button[data-testid="submit-review-button"], .js-reviews-toggle', 2],
    ['submit-dialog', '[role="dialog"][aria-labelledby="anchored-review-title"], #review-changes-modal', 4],
    ['file-header', 'div[class*="diffHeaderWrapper"], .file-header', 3],
    ['file-tree', '[role="tree"], file-tree', 3],
    ['hunk', 'td[data-diff-cell="hunk"], td.blob-code-hunk', 2],
    ['diff-thread', 'td [data-testid="review-thread"]', 3],
    ['diff-comment', 'td [data-marker-navigation-comment-id]', 3],
    ['comment-header', 'td [data-testid="comment-header"]', 4],
    ['pending-badge', '[data-testid="pending-badge"]', 2],
    ['kebab', '[data-testid="comment-header-hamburger"]', 1],
    ['comments-panel', '#docked-side-panel-content', 3],
    ['panel-card', '#docked-side-panel-content article', 3],
    ['panel-comment', '#docked-side-panel-content [id^="paneldiscussion_r"]', 3],
    ['panel-comment-header', '#docked-side-panel-content [data-testid="comment-header"]', 4],
    ['conversation-thread', '.js-discussion review-thread-collapsible, .js-discussion .js-resolvable-timeline-thread-container', 2],
    ['conversation-comment', '.js-discussion .js-pending-review-comment, .js-discussion [id^="discussion_r"]', 3],
    ['conversation-comment-header', '.js-discussion [id^="discussion_r"] .timeline-comment-header', 3],
    ['conversation-kebab', '.js-discussion [id^="discussion_r"] details.details-overlay', 2],
    ['description', '.js-discussion [id^="pullrequest-"], [data-testid="issue-body"]', 2],
    ['reviewers', '#partial-discussion-sidebar .discussion-sidebar-item, [data-testid="sidebar-section"]', 2],
    ['checks-list', 'aside[aria-label="Check suites"], .js-check-suites-sidebar', 4],
    ['checks-pane', 'section[aria-label="Check run summary"]', 1]
  ];

  const scopeOf = (doc: Document, only: string[]) => ({ whole: only.length === 0, roots: only.flatMap((selector) => Array.from(doc.querySelectorAll(selector))) });
  const inside = (scope: Scope, el: Element) => (scope.whole ? true : scope.roots.some((r) => r.contains(el)));
  const around = (scope: Scope, el: Element) => (inside(scope, el) ? true : scope.roots.some((r) => el.contains(r)));
  function first(doc: Document, selector: string, scope: Scope) {
    let nodes: Element[] = [];
    try { nodes = Array.from(doc.querySelectorAll(selector)); } catch (e) { nodes = []; }
    return nodes.filter((n) => !inSkipped(n)).find((n) => inside(scope, n)) ?? null;
  }
  const ancestors = (el: Element) => chain(el).slice(1).filter((p) => !skipped(p)).slice(0, 3).map(sig);
  function prefixes(doc: Document, scope: Scope) {
    const found = new Set<string>();
    Array.from(doc.body.querySelectorAll('[class]')).filter((el) => !inSkipped(el)).filter((el) => around(scope, el)).forEach((el) => {
      classTokens(el.getAttribute('class')).filter(isHashed).filter((c) => !STATE.test(c)).forEach((c) => found.add(c));
    });
    return Array.from(found).sort();
  }

  function outline(doc: Document, only?: Iterable<string>) {
    const scope = scopeOf(doc, Array.from(only ?? []));
    const landmarks: Record<string, Landmark | null> = {};
    LANDMARKS.forEach(([name, selector, depth]) => {
      const el = first(doc, selector, scope);
      landmarks[name] = el ? { up: ancestors(el), tree: tree(el, depth, '', []) } : null;
    });
    return { only: Array.from(only ?? []), landmarks, prefixes: prefixes(doc, scope) };
  }

  const linesOf = (o: Landmark) => o.up.map((l: string) => 'up ' + l).concat(o.tree);
  function compareOne(name: string, was: Landmark, now: Landmark | null | undefined) {
    if (!now) return [name + ': not found on the live page'];
    const a = linesOf(was), b = linesOf(now);
    const gone = a.filter((l) => !b.includes(l)).map((l) => name + ': gone  ' + l.trim());
    const added = b.filter((l) => !a.includes(l)).map((l) => name + ': new   ' + l.trim());
    const out = gone.concat(added);
    const reordered = out.length === 0 ? a.join('\n') !== b.join('\n') : false;
    return reordered ? [name + ': same lines in another order'] : out;
  }
  function compare(saved: Outline, live: Outline) {
    const shown = Object.keys(saved.landmarks).filter((name) => saved.landmarks[name]);
    const out = shown.flatMap((name) => compareOne(name, saved.landmarks[name]!, live.landmarks[name]));
    return out.concat(saved.prefixes.filter((p) => !STATE.test(p)).filter((p) => !live.prefixes.includes(p)).map((p) => 'class prefix gone  ' + p));
  }

  const store = {
    read() {
      let held = null;
      try { held = JSON.parse(window.name); } catch (e) { held = null; }
      const ours = held ? held.prr === 1 : false;
      return ours ? held : { prr: 1 };
    },
    patch(change: (held: any) => void) {
      const held = store.read();
      change(held);
      window.name = JSON.stringify(held);
      return held;
    }
  };

  function check(saved: Outline) {
    const differences = compare(saved, outline(document, saved.only));
    const shown = Object.keys(saved.landmarks).filter((n) => saved.landmarks[n]);
    return { same: differences.length === 0, compared: shown.length, differences: differences.slice(0, 90), more: Math.max(0, differences.length - 90) };
  }

  const routeOf = (pathname: string) => String(pathname).replace(/^\/[^/]+\/[^/]+/, '/owner/repo').replace(/\/pull\/\d+/, '/pull/1').replace(/\d{5,}/g, '1');
  const refusal = (why: string) => ({ same: false, compared: 0, differences: [why], more: 0 });
  function checkSaved(name: string) {
    const saved = { ...store.read().outlines }[name];
    if (!saved) return refusal('no saved outline named ' + name + ' came with the tools');
    const here = routeOf(document.location.pathname);
    const elsewhere = 'saved on ' + String(saved.route) + ', this page is ' + here;
    if (saved.route !== here) return refusal(elsewhere);
    return { needs: String(saved.state), ...check(saved) };
  }

  return { checkSaved, routeOf, SKIP_TAGS, ON_GITHUBS, LANDMARKS, RID, UUID, TOKEN, isOwn, skipped, inSkipped, classToken, classTokens, isHashed, idForm, sig, outline, compare, check, store };
});
