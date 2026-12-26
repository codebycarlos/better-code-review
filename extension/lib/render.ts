// The shared namespace, the version stamp, safe text helpers and the extension points.
// Review text is untrusted: it reaches the page only through textContent. Never use innerHTML, insertAdjacentHTML or
// outerHTML in this extension.
interface PrrMark { version: number; review: string | null; finding: string | null; match: string | null }
interface PrrSelfCheck { surface: string; ok: boolean; [key: string]: any }
interface Prr {
  render: boolean;
  version: string;
  contract: typeof PRR_CONTRACT;
  config: { graceMs: number; debounceMs: number; shadowMode: ShadowRootMode };
  hooks: {
    actions: ((finding: any, comment: any) => { key: string; label: string; icon?: any; run(ctx: any): unknown } | null | undefined)[];
    found: ((finding: any) => unknown)[];
    counter: ((info: { findings: any; decorated: any }) => unknown)[];
    selfcheck: (() => PrrSelfCheck)[];
  };
  setState(state: string, detail?: unknown): void;
  marks: { parse(value: unknown): PrrMark[]; strip(value: unknown): string };
  clean(value: unknown, max?: number): string;
  el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string | null, text?: unknown): HTMLElementTagNameMap[K];
  inline<T extends Node>(parent: T, text: unknown): T;
  paragraphs<T extends Node>(parent: T, text: unknown): T;
}
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR && root.PRR.render) return;
  const PRR = (root.PRR = root.PRR || ({} as Prr));
  const html = document.documentElement;
  PRR.render = true;
  PRR.version = chrome.runtime.getManifest().version;
  PRR.contract = root.PRR_CONTRACT;
  // shadowMode: the mode of the shadow roots that hold review text. closed, so a script of the page cannot read unposted text off
  // the screen (it can still see keys as they are typed). The specs load a copy with open roots, to look inside.
  PRR.config = { graceMs: 10000, debounceMs: 150, shadowMode: 'closed' };
  // EXTENSION POINTS. Later tasks push functions here instead of editing this file.
  //   actions(finding, comment): return an item for the three-dot menu of the finding's comment, {key, label, icon, run(ctx)}, or null.
  //   found(finding): a pending comment was matched to this finding for the first time on this page.
  //   counter(info): show a count beside GitHub's Submit review button; info = {findings, decorated}.
  //   selfcheck(): return {surface, ok, ...}; a failing surface switches itself off and nothing else.
  PRR.hooks = { actions: [], found: [], counter: [], selfcheck: [] };

  // The version is stamped in the DOM so a test or a bug report can say which build ran.
  html.dataset.prrVersion = PRR.version;
  html.dataset.prrContract = String(PRR.contract.version);
  // idle (not a pull request's Conversation or Files changed page), loading, on, off (the self-check failed), message (a reason, nothing
  // drawn), menu-miss (a three-dot menu could not take the actions; the detail names it).
  PRR.setState = function (state: string, detail?: unknown) {
    html.dataset.prrState = state;
    if (detail) html.dataset.prrDetail = String(detail).slice(0, 200); else delete html.dataset.prrDetail;
  };
  PRR.setState('idle');

  // Control characters (except newline), bidirectional overrides, zero-width characters, the byte order mark and
  // tag characters, except in the England, Scotland and Wales flags.
  const HIDDEN = /(\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f})|[\u0000-\u0009\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤⁦-⁩﻿\u{e0000}-\u{e007f}]/gu;
  // The hidden mark of an AI comment. Keep this exact shape, the helper's too: a looser one froze on long text that was almost a mark.
  const MARK = /<!--[ \t]*pr-review:(\d+)((?:[ \t]+[a-z_]+=[^\s>]+)+)[ \t]*-->/g;
  function parse(value: unknown) {
    return Array.from(String(value ?? '').matchAll(MARK), (found) => {
      const fields = new Map(found[2].trim().split(/[ \t]+/).map((pair): [string, string] => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]));
      return { version: Number(found[1]), review: fields.get('review') ?? null, finding: fields.get('finding') ?? null, match: fields.get('match') ?? null };
    });
  }
  const strip = (value: unknown) => String(value ?? '').replace(MARK, '');
  PRR.marks = { parse, strip };
  PRR.clean = function (value: unknown, max?: number) {
    let text = typeof value === 'string' ? strip(value) : '';
    text = text.replace(/\r\n?/g, '\n').replace(HIDDEN, '$1');
    if (max && text.length > max) text = text.slice(0, max - 1) + '…';
    return text.trim();
  };
  PRR.el = function <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string | null, text?: unknown) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = strip(text);
    return node;
  };
  // Plain text with `code` spans: backtick pairs become <code>, everything else stays text.
  PRR.inline = function <T extends Node>(parent: T, text: unknown) {
    strip(text).split(/(`[^`\n]+`)/).forEach((part) => {
      if (!part) return;
      if (part.length > 2 && part[0] === '`' && part[part.length - 1] === '`') parent.appendChild(PRR.el('code', 'prr-code', part.slice(1, -1)));
      else parent.appendChild(document.createTextNode(part));
    });
    return parent;
  };
  PRR.paragraphs = function <T extends Node>(parent: T, text: unknown) {
    PRR.clean(text, 4000).split(/\n{2,}/).forEach((para) => { if (para.trim()) parent.appendChild(PRR.inline(PRR.el('p', 'prr-p'), para.trim())); });
    return parent;
  };
})(self);
