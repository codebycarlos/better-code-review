// Serialises the page in front of it to a sanitised fixture: GitHub's structure stays and everything private goes.
// tests/browser/fixtures/INDEX.md lists what it made, and tests/browser/LIVE-CHECK.md gives the steps and the rules it follows.
// It runs as a pasted script (PRR_CAPTURE, after canary.js) and as a Node module, and it only reads the page.
(function (root: any, factory: (canary: any) => object) {
  const inNode = typeof module === 'object' ? Boolean(module.exports) : false;
  const api = factory(inNode ? require('./canary.ts') : root.PRR_CANARY);
  if (inNode) module.exports = api;
  else root.PRR_CAPTURE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CANARY: any) {
  'use strict';
  type Count = { kept: number; trimmed: number; own: number };
  type Kind = 'num' | 'sha' | 'tok' | 'rid' | 'uid';
  type Ctx = { maps: Record<Kind, Map<string, string>>; hashes: Map<string, string>; paths: Map<string, string>; files: number; secrets: string[]; problems: string[]; count: Count; roots: Element[]; pull: string };
  type View = { tag: string; type: string };
  type Kid = string | Tree;
  type Tree = { tag: string; attrs: [string, string][]; kids: Kid[]; keep: boolean; held: boolean; few: boolean; unit: boolean; inUnit?: boolean; size?: number; form?: number };
  type Meta = { name: string; captured: string; route: string; layout: string; state: string; only: string[]; paths: number; elements: number; trimmed: number; own: number; sha256: string; tool: string; version: number };
  type Opts = { name?: string; state?: string; secrets?: string[]; only?: string[]; date?: string };
  const VERSION = 1;
  const KEEP = 2;
  const BIG = 30;
  const BIDI = /[‎‏‪-‮⁦-⁩]/g;

  const UI_TEXT = new Set(['Pending', 'Viewed', 'Conversation', 'Commits', 'Checks', 'Files changed', 'Submit review', 'Review', 'Comments', 'Comment',
    'Reviewers', 'Description', 'Overview', 'Open', 'Draft', 'Merged', 'Closed', 'Code', 'More options', 'Collapse file', 'Comment on this file',
    'Collapse comment', 'Comment on line', 'commented', 'More actions', 'Write a reply', 'React', 'Edit', 'Delete', 'Copy link', 'Quote reply', 'Hide',
    'Load more…', 'Resolve conversation', 'Outdated', 'Assignees', 'Labels', 'Finish your review', 'Approve', 'Request changes', 'Cancel',
    'Comment view', 'Show resolved', 'Convert to draft', 'Reply', 'Reply...', 'Add review comment', 'Start a review', 'Review changes',
    'Add single comment', 'Update comment', 'Preview', 'Write', 'Actions', 'Author', 'Owner', 'Member', 'Suggestions', 'Line', 'Lines',
    'All checks have passed', 'Summary', 'Jobs', 'Details', 'Re-run all jobs', 'Successful in', 'Show all checks', 'Hide all checks']);
  const UI_TEXT_RE = [/^\d[\d,.]{0,4}$/, /^\(\d{1,5}\)$/, /^[+\-−()/#]$/, /^Lines? \d+(?: to \d+)?$/, /^\d+ ?\/ ?\d+ viewed$/, /^\d+ (?:hidden )?(?:conversations?|items?|comments?)$/];
  const HUNK = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/;
  const UI_LABEL = new Set(['Reactions', 'Not Viewed', 'Viewed', 'Copy file name to clipboard', 'This review comment is pending', 'Draggable pane splitter',
    'Pull request', 'Pull request navigation', 'Pull request tabs', 'Repository', 'Breadcrumbs', 'Global navigation menu', 'Footer', 'File Tree',
    'File view', 'Filter files…', 'Check suites', 'Check run summary', 'Reviewers', 'Submit review', 'Comments', 'Close', 'Actions', 'Show options',
    'Select reviewers', 'Open comments panel', 'Close comments panel', 'Comment view', 'Finish your review', 'Review changes', 'Loading']);
  const SAME = (text: string) => text;
  const LABEL_RULES: [RegExp, (text: string) => string][] = [[/^Actions for .*$/, () => "Actions for user's comment"], [/^@.*'s profile$/, () => "@user's profile"],
    [/^Expand file (?:up|down) from line \d+$/, SAME], [/^Expand file from line \d+ to line \d+$/, SAME], [/^(?:Open|Close|Show|Hide) [a-z ]{1,30}$/, SAME]];
  const LABEL_PATH = ['Diff for: ', 'Expand all lines: ', 'Collapse file: ', 'Expand file: '];

  const BOOLEAN = new Set(['hidden', 'open', 'disabled', 'checked', 'selected', 'readonly', 'required', 'multiple', 'inert']);
  const NUMERIC = new Set(['tabindex', 'colspan', 'rowspan', 'aria-level', 'aria-setsize', 'aria-posinset', 'aria-rowindex', 'aria-colindex', 'aria-rowcount', 'aria-colcount']);
  const URL_ATTRS = new Set(['href', 'action', 'src', 'formaction', 'data-url', 'data-href', 'data-src']);
  const PATH_ATTRS = new Set(['data-tagsearch-path', 'data-path', 'data-file-path']);
  const IDREFS = new Set(['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage']);
  const MEDIA = new Set(['img', 'picture', 'input', 'image']);
  const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'wbr']);
  const KEPT_DATA = /^data-(?:testid|component|diff-[a-z-]+|line-(?:anchor|number)|grid-cell-id|marker-[a-z-]+|first-marker|inline-markers|hunk-[a-z-]+|selected|row-selected|size|variant|loading|no-visuals|state|position|level|view-component|tree-entry-type|file-(?:type|deleted)|tab-item|targets?|catalyst|overflow-[a-z-]+|has-[a-z-]+|is-[a-z-]+)$/;
  const BODY = '.markdown-body, .comment-body, .js-comment-body';
  const CODE = '[data-diff-text-inner], .blob-code-inner, pre';
  const PROTECT = '[data-marker-navigation-comment-id], [data-testid="review-thread"], [id^="discussion_r"], [id^="paneldiscussion_r"], .js-pending-review-comment, [data-testid="pending-badge"], [aria-current], '
    + 'button[aria-pressed][aria-label="Viewed"], button[aria-pressed][aria-label="Not Viewed"], .js-reviewed-toggle';
  const OPENED = '[role="dialog"], [role="menu"]';
  const UNIT = '[id^="discussion_r"], [id^="paneldiscussion_r"], [data-marker-navigation-comment-id]';
  const HOLD = '[class*="diffHeaderWrapper"], .file-header';
  const FEW = '[data-testid="progressive-diffs-list"], .js-diff-progressive-container, [role="tree"], [role="tree"] [role="group"]';
  const ROUTES: [RegExp, (m: RegExpExecArray, ctx: Ctx) => string][] = [
    [/^\/[^/]+\/[^/]+\/pull\/\d+((?:\/(?:commits|files|changes|checks|conflicts))?)$/, (m) => '/owner/repo/pull/1' + m[1]!],
    [/^\/[^/]+\/[^/]+\/pull\/\d+\/(commits|files|changes)\/([0-9a-f]{40})$/, (m, ctx) => '/owner/repo/pull/1/' + m[1] + '/' + fake(ctx, 'sha', m[2]!)],
    [/^\/[^/]+\/[^/]+\/actions\/runs\/(\d+)$/, (m, ctx) => '/owner/repo/actions/runs/' + fake(ctx, 'num', m[1]!)],
    [/^\/[^/]+\/[^/]+\/actions\/runs\/(\d+)\/job\/(\d+)$/, (m, ctx) => '/owner/repo/actions/runs/' + fake(ctx, 'num', m[1]!) + '/job/' + fake(ctx, 'num', m[2]!)],
    [/^\/[^/]+\/[^/]+\/commit\/([0-9a-f]{40})((?:\/checks)?)$/, (m, ctx) => '/owner/repo/commit/' + fake(ctx, 'sha', m[1]!) + m[2]!],
    [/^\/[^/]+\/[^/]+\/commit\/([0-9a-f]{40})\/checks\/(\d+)$/, (m, ctx) => '/owner/repo/commit/' + fake(ctx, 'sha', m[1]!) + '/checks/' + fake(ctx, 'num', m[2]!)]
  ];

  const LEAKS: [string, RegExp][] = [
    ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/],
    ['github token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
    ['jwt', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
    ['long token', /(?<![\w-])(?=[A-Za-z0-9+/=]*\d)(?=[A-Za-z0-9+/=]*[a-z])(?=[A-Za-z0-9+/=]*[A-Z])[A-Za-z0-9+/=]{32,}(?![\w-])/],
    ['absolute url', /\b(?:https?|wss?|ftp):\/\//i],
    ['asset or avatar host', /githubusercontent|githubassets|gravatar/i],
    ['query string', /\?[\w.%-]+=/],
    ['script element', /<script\b/i],
    ['inline handler', /\son[a-z]+\s*=/i],
    ['javascript url', /javascript:/i],
    ['nonce', /\snonce\s*=/i],
    ['style attribute', /\sstyle\s*=/i],
    ['commit sha', /(?<![0-9a-f])(?!a{32})[0-9a-f]{40}(?![0-9a-f])/]
  ];
  const STOP = new Set(['pulls', 'issues', 'settings', 'notifications', 'explore', 'marketplace', 'codespaces', 'sponsors', 'features', 'topics', 'search',
    'login', 'logout', 'dashboard', 'orgs', 'users', 'about', 'pricing', 'security', 'copilot', 'github', 'home', 'new', 'trending', 'collections',
    'discussions', 'main', 'master', 'text', 'label', 'user', 'viewer', 'owner', 'repo', 'redacted', 'node', 'file', 'actions', 'projects', 'wiki', 'pull']);

  const sha256 = async (text: string) => {
    const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, '0')).join('');
  };
  const pathFor = (k: unknown) => 'src/file-' + k + '.ts';
  const usable = (s: string) => (s.length >= 4 ? !STOP.has(s) : false);
  const context = (secrets?: unknown[]): Ctx => ({
    maps: { num: new Map(), sha: new Map(), tok: new Map(), rid: new Map(), uid: new Map() }, hashes: new Map(), paths: new Map(), files: 0,
    secrets: Array.from(new Set((secrets || []).map((s) => String(s).toLowerCase()).filter(usable))),
    problems: [], count: { kept: 0, trimmed: 0, own: 0 }, roots: [], pull: ''
  });
  const headOf = (real: string) => { const head = /^[A-Z]{2,6}_/.exec(real); return head ? head[0] : ''; };
  const MAKE: Record<Kind, (k: number, real: string) => string> = {
    num: (k, real) => '5' + String(k).padStart(real.length - 1, '0'),
    sha: (k) => 'a'.repeat(32) + String(k).padStart(8, '0'),
    tok: (k, real) => headOf(real) + 'Tk_' + String(k).padStart(real.length - headOf(real).length - 3, '0'),
    rid: (k) => '_r_' + k.toString(36) + '_',
    uid: (k) => '00000000-0000-4000-8000-' + String(k).padStart(12, '0')
  };
  function fake(ctx: Ctx, kind: Kind, real: string): string {
    const map = ctx.maps[kind];
    if (!map.has(real)) map.set(real, MAKE[kind](map.size + 1, real));
    return map.get(real)!;
  }
  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sweep = (value: string, ctx: Ctx) => ctx.secrets.reduce((out, s) => out.replace(new RegExp(escapeRe(s), 'gi'), 'redacted'), value);

  const SPLIT = /([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|:[rR][0-9a-z]+:|_[rR]_[0-9a-z]+_|[0-9a-f]{64}|(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f]))/;
  const TOKEN_OR_NUMBER = new RegExp(CANARY.TOKEN.source + '|\\d{5,}', 'g');
  function hashFor(ctx: Ctx, real: string) {
    if (!ctx.hashes.has(real)) { ctx.problems.push('a hash the first pass did not see'); return '0'.repeat(64); }
    return ctx.hashes.get(real)!;
  }
  function piece(part: string, ctx: Ctx): string {
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(part)) return fake(ctx, 'uid', part);
    if (/^[0-9a-f]{64}$/.test(part)) return hashFor(ctx, part);
    if (/^[0-9a-f]{40}$/.test(part)) return fake(ctx, 'sha', part);
    if (/^(?::[rR][0-9a-z]+:|_[rR]_[0-9a-z]+_)$/.test(part)) return fake(ctx, 'rid', part);
    return part.replace(TOKEN_OR_NUMBER, (found) => fake(ctx, /^\d+$/.test(found) ? 'num' : 'tok', found));
  }
  const ident = (value: unknown, ctx: Ctx) => sweep(String(value).split(SPLIT).map((part) => piece(part, ctx)).join(''), ctx);

  const clean = (raw: unknown) => String(raw).replace(BIDI, '').replace(/\s+/g, ' ').trim();
  function pathish(text: string) {
    const one = /^\S{2,300}$/.test(text) ? /[A-Za-z]/.test(text) : false;
    if (!one) return false;
    const looks = text.includes('/') ? true : /\.[A-Za-z0-9]{1,8}$/.test(text);
    return looks ? !UI_TEXT.has(text) : false;
  }
  function pathOut(value: string, ctx: Ctx): string {
    const text = clean(value);
    if (!ctx.paths.has(text)) { ctx.problems.push('a path the first pass did not see'); return pathFor(0); }
    return ctx.paths.get(text)!;
  }
  const EDGES = /^\s*([‎‏‪-‮⁦-⁩]*)[^]*?([‎‏‪-‮⁦-⁩]*)\s*$/;
  function textOut(raw: unknown, ctx: Ctx) {
    const edges = EDGES.exec(String(raw));
    return edges![1]! + wordsOut(raw, ctx) + edges![2]!;
  }
  function wordsOut(raw: unknown, ctx: Ctx): string {
    const text = clean(raw);
    if (!text) return '';
    if (text === ctx.pull) return '1';
    if (text === '#' + ctx.pull) return '#1';
    const kept = UI_TEXT.has(text) ? true : UI_TEXT_RE.some((re) => re.test(text));
    if (kept) return text;
    const hunk = HUNK.exec(text);
    if (hunk) return hunk[0];
    return ctx.paths.has(text) ? ctx.paths.get(text)! : 'text';
  }
  function labelOut(value: string, ctx: Ctx): string {
    const text = clean(value);
    if (UI_LABEL.has(text)) return text;
    const rule = LABEL_RULES.find(([re]) => re.test(text));
    if (rule) return rule[1](text);
    const prefix = LABEL_PATH.find((p) => text.startsWith(p));
    return prefix ? prefix + pathOut(text.slice(prefix.length), ctx) : 'label';
  }
  function urlOut(value: unknown, ctx: Ctx): string {
    const text = String(value).trim().replace(/^https:\/\/github\.com(?=\/|$)/, '');
    const hashAt = text.indexOf('#');
    const fragment = hashAt < 0 ? '' : text.slice(hashAt + 1);
    const path = (hashAt < 0 ? text : text.slice(0, hashAt)).split('?')[0]!;
    const anchor = /^[\w:.-]{1,120}$/.test(fragment) ? '#' + ident(fragment, ctx) : '';
    const bare = anchor ? anchor : '#';
    if (!path) return bare;
    const route = ROUTES.map(([re, make]) => { const m = re.exec(path); return m ? make(m, ctx) : ''; }).find(Boolean);
    return route ? route + anchor : '#';
  }
  function ariaOut(name: string, value: string, ctx: Ctx) {
    if (name === 'aria-label') return labelOut(value, ctx);
    if (IDREFS.has(name)) return /^[\w:.\- ]{1,300}$/.test(value) ? ident(value, ctx) : null;
    return /^[a-z0-9 -]{0,24}$/.test(value) ? value : 'x';
  }
  function dataOut(name: string, value: string, ctx: Ctx) {
    if (PATH_ATTRS.has(name)) return pathOut(value, ctx);
    if (!KEPT_DATA.test(name)) return value === '' ? '' : 'x';
    const plain = name === 'data-testid' ? true : !pathish(value);
    const safe = plain ? /^[\w:.-]{0,120}$/.test(value) : false;
    return safe ? ident(value, ctx) : 'x';
  }
  function classOut(value: string, ctx: Ctx) {
    const kept = CANARY.classTokens(value).map((c: string) => sweep(c, ctx)).join(' ');
    return kept ? kept : null;
  }
  function valueOut(el: View, value: string) {
    const choice = /^(?:radio|checkbox)$/.test(el.type) ? /^[a-z_ -]{1,24}$/i.test(value) : false;
    return choice ? value : null;
  }
  function attrOut(el: View, name: string, value: string, ctx: Ctx, strict?: boolean): string | null {
    if (name === 'class') return classOut(value, ctx);
    if (strict) return null;
    if (name === 'id') { const id = ident(value, ctx); return /^[\w:.-]{1,200}$/.test(id) ? id : null; }
    if (BOOLEAN.has(name)) return '';
    if (name === 'role') return /^[a-z]{1,24}$/.test(value) ? value : null;
    if (name === 'type') return /^[a-z/+-]{1,30}$/.test(value) ? value : null;
    if (name === 'name') return /^[\w[\].:-]{1,60}$/.test(value) ? ident(value, ctx) : null;
    if (name === 'value') return valueOut(el, value);
    if (NUMERIC.has(name)) return /^-?\d{1,4}$/.test(value) ? value : null;
    if (IDREFS.has(name)) return ariaOut(name, value, ctx);
    if (URL_ATTRS.has(name)) { const media = name === 'src' ? MEDIA.has(el.tag) : false; return media ? null : urlOut(value, ctx); }
    if (name === 'alt') return value.startsWith('@') ? '@user' : '';
    if (name.startsWith('aria-')) return ariaOut(name, value, ctx);
    return name.startsWith('data-') ? dataOut(name, value, ctx) : null;
  }

  const LOGIN_LABEL = /^(?:Actions for ([\w-]+)'s comment|@([\w-]+)'s profile)/;
  function secretsOf(doc: Document) {
    const out: string[] = [];
    const add = (s: string | null | undefined) => { if (s) out.push(String(s).trim().replace(/^@/, '')); };
    doc.querySelectorAll('meta[name="user-login"], meta[name="octolytics-actor-login"]').forEach((m) => add(m.getAttribute('content')));
    doc.querySelectorAll('img[alt^="@"]').forEach((i) => add(i.getAttribute('alt')));
    doc.querySelectorAll('a.author, [data-hovercard-type="user"]').forEach((a) => add(clean(a.textContent).split(/[\s:]+/)[0]));
    doc.querySelectorAll('[aria-label]').forEach((n) => { const m = LOGIN_LABEL.exec(n.getAttribute('aria-label')!); if (m) add(m[1] ?? m[2]); });
    const here = /^\/([^/]+)\/([^/]+)/.exec(doc.location ? doc.location.pathname : '');
    if (here) { add(here[1]); add(here[2]); }
    return out;
  }
  function eachNode(root: Element, visit: (el: Element) => void) {
    const walk = (el: Element) => {
      if (CANARY.skipped(el)) return;
      visit(el);
      Array.from(el.children).forEach(walk);
    };
    walk(root);
  }
  async function learn(root: Element, ctx: Ctx) {
    const hexes = new Set<string>(), found: string[] = [];
    const note = (text: unknown) => { const t = clean(text); if (pathish(t)) found.push(t); };
    eachNode(root, (el) => {
      Array.from(el.attributes).forEach((a) => {
        Array.from(a.value.matchAll(/[0-9a-f]{64}/g)).forEach((m) => hexes.add(m[0]));
        if (PATH_ATTRS.has(a.name)) found.push(clean(a.value));
        const prefix = a.name === 'aria-label' ? LABEL_PATH.find((p) => clean(a.value).startsWith(p)) : '';
        if (prefix) found.push(clean(a.value).slice(prefix.length));
      });
      Array.from(el.childNodes).filter((n) => n.nodeType === 3).forEach((n) => note(n.textContent));
    });
    const index = new Map(Array.from(hexes).map((h, i) => [h, i + 1]));
    ctx.files = hexes.size;
    for (const text of Array.from(new Set(found))) {
      const digest = await sha256(text);
      if (!index.has(digest)) { ctx.files += 1; index.set(digest, ctx.files); }
      ctx.paths.set(text, pathFor(index.get(digest)));
    }
    for (const h of hexes) ctx.hashes.set(h, await sha256(pathFor(index.get(h))));
  }

  function build(el: Element, ctx: Ctx): Tree | null {
    if (CANARY.skipped(el)) { if (CANARY.isOwn(el)) ctx.count.own += 1; return null; }
    const tag = el.localName;
    const wanted = ctx.roots.length === 0 ? true : ctx.roots.some((r) => (r.contains(el) ? true : el.contains(r)));
    const usableTag = wanted ? /^[a-z][a-z0-9-]*$/.test(tag) : false;
    if (!usableTag) return null;
    const inBody = el.matches(BODY);
    const shown = el.hasAttribute('data-prr-hid');
    const view = { tag, type: String(el.getAttribute('type')) };
    const attrs = Array.from(el.attributes)
      .filter((a) => !a.name.startsWith('data-prr')).filter((a) => !(shown ? a.name === 'hidden' : false))
      .map((a) => [a.name, attrOut(view, a.name, a.value, ctx, inBody)]).filter((pair): pair is [string, string] => pair[1] !== null)
      .sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
    const opened = el.matches(OPENED) ? el.getClientRects().length > 0 : false;
    const unit = el.matches(UNIT) ? true : /^r\d+$/.test(el.id);
    const node: Tree = { tag, attrs, kids: [], keep: [el.matches(PROTECT), opened, unit].some(Boolean), held: el.matches(HOLD), few: el.matches(FEW), unit };
    ctx.count.kept += 1;
    const leaf = tag === 'svg' ? true : tag === 'textarea';
    if (leaf) return node;
    if (inBody) { node.kids.push('text'); return node; }
    if (el.matches(CODE)) { if (clean(el.textContent)) node.kids.push('text'); return node; }
    Array.from(el.childNodes).forEach((child) => {
      if (child.nodeType === 3) { const text = textOut(child.textContent, ctx); if (text) node.kids.push(text); return; }
      const kid = child.nodeType === 1 ? build(child as Element, ctx) : null;
      if (kid) { node.kids.push(kid); if (kid.keep) node.keep = true; }
    });
    return node;
  }
  const loose = (value: unknown) => String(value).replace(/[0-9a-f]{64}/g, 'H').replace(/_r_[0-9a-z]+_/g, 'R').replace(/\d+/g, 'N');
  const formOf = (kid: Kid) => (typeof kid === 'string' ? loose(kid) : kid.form);
  function fits(node: Tree, kid: Tree, seen: Map<unknown, number>, big: Map<unknown, number>) {
    const group = node.few ? 'any' : kid.form;
    const n = 1 + Number(seen.get(group) ?? 0);
    seen.set(group, n);
    if (n > KEEP) return false;
    if (node.inUnit) return true;
    if (kid.size! < BIG) return true;
    const m = 1 + Number(big.get(kid.form) ?? 0);
    big.set(kid.form, m);
    return m <= KEEP;
  }
  function trim(node: Tree, ctx: Ctx, ids: Map<string, number>, big: Map<unknown, number>) {
    const seen = new Map();
    let dropped = 0;
    node.size = 1;
    node.kids = node.kids.filter((kid) => {
      if (typeof kid === 'string') return true;
      kid.inUnit = [node.inUnit, kid.unit].some(Boolean);
      trim(kid, ctx, ids, big);
      const stays = [kid.keep, kid.held].some(Boolean) ? true : fits(node, kid, seen, big);
      if (stays) node.size! += kid.size!;
      else dropped += 1;
      return stays;
    });
    if (dropped) { node.attrs.push(['data-capture-trimmed', String(dropped)]); ctx.count.trimmed += dropped; }
    const key = ([node.tag] as (string | number | undefined)[]).concat(node.attrs.map(([k, v]) => k + ':' + loose(v)), node.kids.map(formOf)).join('\u0001');
    if (!ids.has(key)) ids.set(key, ids.size + 1);
    node.form = ids.get(key);
  }
  const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function write(node: Kid): string {
    if (typeof node === 'string') return esc(node);
    const attrs = node.attrs.map(([k, v]) => (v === '' ? ' ' + k : ' ' + k + '="' + esc(v).replace(/"/g, '&quot;') + '"')).join('');
    const open = '<' + node.tag + attrs + '\n>';
    return VOID.has(node.tag) ? open : open + node.kids.map(write).join('') + '</' + node.tag + '>';
  }

  function layoutOf(doc: Document) {
    if (doc.querySelector('nav[aria-label="Pull request"][class*="UnderlineNav"]')) return 'preview';
    if (doc.querySelector('td[data-diff-cell], [data-testid="review-thread"], [data-marker-navigation-comment-id]')) return 'react';
    return doc.querySelector('.js-discussion, .file[data-tagsearch-path], table.diff-table, .js-check-suites-sidebar, nav.tabnav-tabs') ? 'classic' : 'unknown';
  }
  const routeOf = CANARY.routeOf;
  const HEAD = '<head\n><meta charset="utf-8"\n><meta content="viewer" name="user-login"\n><title\n>capture</title></head>';
  const HEADER = /^<!doctype html>\n<!-- prr-capture (\{.*\}) -->\n/;

  function parse(text: string): { meta: Meta; body: string } | null {
    const m = HEADER.exec(text);
    if (!m) return null;
    try { return { meta: JSON.parse(m[1]!), body: text.slice(m[0].length) }; } catch (e) { return null; }
  }
  const mask = (s: string) => s.slice(0, 3) + '…' + s.length;
  const leakOf = (body: string, [name, re]: [string, RegExp]) => { const m = re.exec(body); return m ? name + ': ' + mask(m[0]) : ''; };
  const wordOf = (lower: string, w: unknown) => (lower.includes(String(w).toLowerCase()) ? 'a withheld word: ' + mask(String(w)) : '');
  const scan = (body: string, words?: Iterable<unknown>) => LEAKS.map((leak) => leakOf(body, leak)).concat(Array.from(words ?? []).map((w) => wordOf(body.toLowerCase(), w))).filter(Boolean);
  async function verify(text: string, words?: Iterable<unknown>) {
    const parsed = parse(text);
    if (!parsed) return ['no capture header: the file was not made by tests/browser/capture.ts'];
    const out = scan(parsed.body, words);
    if ((await sha256(parsed.body)) !== parsed.meta.sha256) out.push('the body was edited after the capture (checksum differs)');
    const allowed = new Set();
    for (let k = 0; k <= Number(parsed.meta.paths); k += 1) allowed.add(await sha256(pathFor(k)));
    const strange = Array.from(parsed.body.matchAll(/[0-9a-f]{64}/g)).map((m) => m[0]!).filter((h) => !allowed.has(h));
    if (strange.length) out.push('a hash that is not a placeholder path: ' + mask(strange[0]!));
    return out;
  }

  async function sanitise(doc: Document, opts?: Opts) {
    const o = { name: '', state: '', secrets: [], only: [], date: new Date().toISOString().slice(0, 10), ...opts };
    const ctx = context(secretsOf(doc).concat(o.secrets));
    ctx.roots = o.only.flatMap((selector) => Array.from(doc.querySelectorAll(selector)));
    const pathname = doc.location ? doc.location.pathname : '';
    ctx.pull = String((/\/pull\/(\d+)/.exec(pathname) ?? ['', ''])[1]);
    await learn(doc.body, ctx);
    const body = build(doc.body, ctx)!;
    trim(body, ctx, new Map(), new Map());
    const html = '<html\n>' + HEAD + write(body) + '</html>\n';
    const meta = {
      tool: 'tests/browser/capture.ts', version: VERSION, name: o.name, captured: o.date, route: routeOf(pathname), layout: layoutOf(doc), state: o.state, only: o.only,
      paths: ctx.files, elements: ctx.count.kept, trimmed: ctx.count.trimmed, own: ctx.count.own, sha256: await sha256(html)
    };
    const text = '<!doctype html>\n<!-- prr-capture ' + JSON.stringify(meta) + ' -->\n' + html;
    const leaks = ctx.problems.slice(0, 5).concat(await verify(text, ctx.secrets));
    return { text, meta, leaks };
  }

  const others = (held: any, name: string) => Array.from<{ name: string }>(held.captures ?? []).filter((c) => c.name !== name);
  async function take(opts?: Opts) {
    const o: Opts & { name: string; only: string[] } = { name: '', only: [], ...opts };
    if (!/^capture-[a-z0-9-]{3,60}$/.test(o.name)) return { ok: false, why: 'name it capture-<words-with-dashes>' };
    const outline = CANARY.outline(document, o.only);
    const made = await sanitise(document, o);
    const ok = made.leaks.length === 0;
    if (ok) CANARY.store.patch((s: any) => { s.captures = others(s, o.name).concat([{ name: o.name, html: made.text, outline } as { name: string }]); });
    const shown = Object.keys(outline.landmarks).filter((n) => outline.landmarks[n]);
    return { ok, name: o.name, leaks: made.leaks.slice(0, 20), bytes: made.text.length, layout: made.meta.layout, route: made.meta.route.split('/').join(' '), paths: made.meta.paths,
      elements: made.meta.elements, trimmed: made.meta.trimmed, ownRemoved: made.meta.own, landmarks: shown, waiting: waiting().captures };
  }
  function waiting() {
    const held = CANARY.store.read();
    return { captures: Array.from(held.captures ?? []).map((c: any) => c.name), liveResults: Array.from(held.live ?? []).length, bytes: window.name.length };
  }

  return { VERSION, LEAKS, UI_TEXT, UI_LABEL, context, textOut, labelOut, urlOut, ident, dataOut, attrOut, pathish, scan, parse, verify, sanitise, take, waiting, sha256, pathFor, routeOf };
});
