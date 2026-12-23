// The summary part: verdict pill, headline, summary text and counts of findings
// API: mount(container, part, opts) and unmount(); text is untrusted, so only textContent is used
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    alert: 'M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
    check: 'M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z',
    comment: 'M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z'
  };
  // GitHub's words for a review's state, changes requested in severe (orange)
  const VERDICTS = {
    'Request changes': { label: 'Changes requested', tone: 'warn', icon: 'alert', phrase: 'Request changes suggested' },
    Approve: { label: 'Approved', tone: 'ok', icon: 'check', phrase: 'Approval suggested' },
    Comment: { label: 'Commented', tone: 'neutral', icon: 'comment', phrase: 'Comment suggested' }
  };
  const TIERS = [['blocks', 'Blocking'], ['fix', 'Should address'], ['nitpick', 'Nitpick'], ['question', 'Question']];
  const LIGHT = '--p-fg:var(--fgColor-default,#1f2328);--p-muted:var(--fgColor-muted,#59636e);--p-bg:var(--bgColor-default,#fff);--p-bg2:var(--bgColor-muted,#f6f8fa);--p-line:var(--borderColor-default,#d1d9e0);--p-ok:var(--fgColor-success,#1a7f37);--p-okbg:var(--bgColor-success-muted,#dafbe1);--p-warn:var(--fgColor-severe,#bc4c00);--p-warnbg:var(--bgColor-severe-muted,#fff1e5);--p-warnline:var(--borderColor-severe-emphasis,#bc4c0066);--p-neutralbg:var(--bgColor-neutral-muted,#818b981f)';
  const DARK = '--p-fg:var(--fgColor-default,#f0f6fc);--p-muted:var(--fgColor-muted,#9198a1);--p-bg:var(--bgColor-default,#0d1117);--p-bg2:var(--bgColor-muted,#151b23);--p-line:var(--borderColor-default,#3d444d);--p-ok:var(--fgColor-success,#3fb950);--p-okbg:var(--bgColor-success-muted,#2ea04326);--p-warn:var(--fgColor-severe,#f0883e);--p-warnbg:var(--bgColor-severe-muted,rgba(219,109,40,.1));--p-warnline:var(--borderColor-severe-muted,#db6d2866);--p-neutralbg:var(--bgColor-neutral-muted,#656c7633)';
  const CSS = '.prr-part{' + LIGHT + ';color:var(--p-fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:anywhere;box-sizing:border-box}'
    + '@media (prefers-color-scheme:dark){.prr-part{' + DARK + '}}'
    + ':is([data-color-mode=dark],[data-theme=dark]) .prr-part{' + DARK + '}'
    + '.prr-part *{box-sizing:border-box}.prr-part h1,.prr-part h2,.prr-part h3,.prr-part h4{margin:0 0 8px;font-weight:600;line-height:1.25}.prr-part h3{font-size:16px}.prr-part p{margin:0 0 8px}'
    + '.prr-part code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--p-neutralbg);padding:.2em .4em;border-radius:6px}.prr-muted{color:var(--p-muted)}'
    + '.prr-pill{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:2px 10px;border:1px solid var(--p-line);border-radius:2em;font-size:12px;font-weight:500;line-height:20px;white-space:nowrap}'
    + '.prr-pill svg{fill:currentColor;flex:none}.prr-pill-warn{color:var(--p-warn);background:var(--p-warnbg);border-color:var(--p-warnline)}.prr-pill-ok{color:var(--p-ok);background:var(--p-okbg);border-color:transparent}.prr-pill-neutral{color:var(--p-muted);background:var(--p-neutralbg);border-color:transparent}'
    + '.prr-head{margin:8px 0}.prr-strong{font-weight:600}.prr-counts{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;padding:0;list-style:none}.prr-count{display:flex;align-items:baseline;gap:6px;padding:4px 10px;border:1px solid var(--p-line);border-radius:6px;background:var(--p-bg2)}.prr-count b{font-size:16px}.prr-count-zero{color:var(--p-muted)}'
    + '.prr-meta{margin:8px 0 0;font-size:12px;color:var(--p-muted)}.prr-empty{padding:12px;border:1px dashed var(--p-line);border-radius:6px;color:var(--p-muted)}';

  let current = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function icon(name) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
  }
  function ensureStyle(container, id) {
    const rootNode = container.getRootNode();
    const host = rootNode === document ? document.head : (rootNode.nodeType === 11 ? rootNode : container);
    if (host.querySelector('style[data-prr-ui="' + id + '"]')) return;
    const style = el('style', '', CSS);
    style.setAttribute('data-prr-ui', id);
    host.appendChild(style);
  }
  // plain text with `code` spans: backtick pairs become code, everything else stays text
  function inline(parent, text) {
    String(text).split(/(`[^`\n]+`)/).forEach((piece) => {
      if (!piece) return;
      const isCode = piece.length > 2 && piece[0] === '`' && piece[piece.length - 1] === '`';
      parent.appendChild(isCode ? el('code', '', piece.slice(1, -1)) : document.createTextNode(piece));
    });
    return parent;
  }
  function paragraphs(parent, text) {
    const whole = String(text || '');
    whole.split(/\n{2,}/).forEach((para) => {
      const line = para.trim();
      if (line) parent.appendChild(inline(el('p'), line));
    });
  }
  function count(value) {
    const isCount = Number.isInteger(value) && value >= 0;
    return isCount ? value : 0;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // the Checks pane's title without its "AI review:" prefix
  function headline(part) {
    const known = part || {};
    const info = VERDICTS[known.decision];
    const total = count(known.total);
    const tiers = known.tiers || {};
    const should = count(tiers.blocks) + count(tiers.fix);
    const found = total ? plural(total, 'finding', 'findings') + (should ? ', ' + should + ' should address' : '') : 'No findings';
    return (info ? info.phrase + '. ' : '') + found;
  }

  function pill(decision) {
    const info = VERDICTS[decision];
    if (!info) return null;
    const node = el('span', 'prr-pill prr-pill-' + info.tone);
    node.appendChild(icon(info.icon));
    node.appendChild(el('span', '', info.label));
    return node;
  }

  function counts(part) {
    const list = el('ul', 'prr-counts');
    list.setAttribute('aria-label', 'Findings');
    const tiers = part.tiers || {};
    TIERS.forEach((tier) => {
      const n = count(tiers[tier[0]]);
      const item = el('li', 'prr-count' + (n ? '' : ' prr-count-zero'));
      item.appendChild(el('b', '', String(n)));
      item.appendChild(el('span', '', tier[1]));
      list.appendChild(item);
    });
    return list;
  }

  function severities(part) {
    const names = Object.keys(part.severities || {}).filter((name) => name !== 'Unrated');
    if (!names.length) return null;
    const order = ['Critical', 'High', 'Medium', 'Low'];
    names.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    const bits = names.map((name) => name + ' ' + count(part.severities[name]));
    if (count(part.severities.Unrated)) bits.push('Not rated ' + count(part.severities.Unrated));
    return el('p', 'prr-meta', 'By severity: ' + bits.join(', '));
  }

  function isEmpty(part) {
    const missing = !part || typeof part !== 'object';
    if (missing) return true;
    const anything = part.decision || part.text || part.total;
    return !anything;
  }

  function headingLevel(opts) {
    const level = Number(opts.level);
    const fine = level >= 1 && level <= 6;
    return fine ? level : 3;
  }

  // opts.heading (default true) shows the title, opts.level (default 3) is its heading level
  function build(part, opts) {
    const wrap = el('section', 'prr-part prr-summary');
    wrap.setAttribute('aria-label', 'Review summary');
    if (isEmpty(part)) {
      wrap.appendChild(el('div', 'prr-empty', 'This review has no summary.'));
      return wrap;
    }
    if (opts.heading !== false) wrap.appendChild(el('h' + headingLevel(opts), '', 'Summary'));
    const verdict = pill(part.decision);
    if (verdict) wrap.appendChild(el('div', 'prr-head')).appendChild(verdict);
    wrap.appendChild(el('p', 'prr-strong', headline(part)));
    paragraphs(wrap, part.text);
    wrap.appendChild(counts(part));
    const bySeverity = severities(part);
    if (bySeverity) wrap.appendChild(bySeverity);
    const meta = el('p', 'prr-meta');
    if (part.title) meta.appendChild(document.createTextNode(part.title + (part.head_sha ? ' · ' : '')));
    if (part.head_sha) {
      meta.appendChild(document.createTextNode('Reviewed at '));
      meta.appendChild(el('code', '', String(part.head_sha).slice(0, 7)));
    }
    if (meta.childNodes.length) wrap.appendChild(meta);
    return wrap;
  }

  function unmount() {
    if (current) current.remove();
    current = null;
  }
  function mount(container, part, opts) {
    unmount();
    ensureStyle(container, 'summary');
    current = build(part, opts || {});
    container.appendChild(current);
  }

  const api = { mount, unmount, headline };
  root.PRR_UI = root.PRR_UI || {};
  root.PRR_UI.summary = api;
  const inNode = typeof module !== 'undefined';
  if (inNode) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
