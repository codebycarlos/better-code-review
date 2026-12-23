// The details part: who read the change, which passes ran, and the token and time facts when the review holds them
// API: mount(container, part, opts) and unmount(); text is untrusted, so only textContent is used
(function (root) {
  'use strict';
  const CHECK_WORDS = {
    'conventions-check': 'Conventions check', 'general-check': 'General check', 'ticket-check': 'Ticket check', 'security-check': 'Security check',
    'tests-check': 'Tests check', 'accessibility-check': 'Accessibility check', 'visual-check': 'Visual check', explainer: 'Walkthrough',
    verifier: 'Final check', writer: 'Comment wording'
  };
  const LIGHT = '--p-fg:var(--fgColor-default,#1f2328);--p-muted:var(--fgColor-muted,#59636e);--p-bg:var(--bgColor-default,#fff);--p-bg2:var(--bgColor-muted,#f6f8fa);--p-line:var(--borderColor-default,#d1d9e0);--p-neutralbg:var(--bgColor-neutral-muted,#818b981f)';
  const DARK = '--p-fg:var(--fgColor-default,#f0f6fc);--p-muted:var(--fgColor-muted,#9198a1);--p-bg:var(--bgColor-default,#0d1117);--p-bg2:var(--bgColor-muted,#151b23);--p-line:var(--borderColor-default,#3d444d);--p-neutralbg:var(--bgColor-neutral-muted,#656c7633)';
  const CSS = '.prr-part{' + LIGHT + ';color:var(--p-fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:anywhere;box-sizing:border-box}'
    + '@media (prefers-color-scheme:dark){.prr-part{' + DARK + '}}'
    + ':is([data-color-mode=dark],[data-theme=dark]) .prr-part{' + DARK + '}'
    + '.prr-part *{box-sizing:border-box}.prr-part h1,.prr-part h2,.prr-part h3,.prr-part h4{margin:0 0 8px;font-weight:600;line-height:1.25}.prr-part h3{font-size:16px}.prr-part h4{font-size:14px}.prr-part p{margin:0 0 8px}'
    + '.prr-part code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--p-neutralbg);padding:.2em .4em;border-radius:6px}'
    + '.prr-muted{color:var(--p-muted)}.prr-block{margin:0 0 16px}.prr-box{border:1px solid var(--p-line);border-radius:6px;overflow:hidden;background:var(--p-bg)}'
    + '.prr-rows{margin:0;padding:0;list-style:none}.prr-row{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;padding:6px 12px;border-top:1px solid var(--p-line)}.prr-row:first-child{border-top:0}'
    + '.prr-main{flex:1 1 12em;min-width:0}.prr-tag{font-size:12px;color:var(--p-muted)}.prr-facts{display:grid;grid-template-columns:max-content 1fr;margin:0}.prr-facts dt,.prr-facts dd{margin:0;padding:6px 12px;border-top:1px solid var(--p-line)}'
    + '.prr-facts dt{color:var(--p-muted);background:var(--p-bg2)}.prr-facts dt:first-of-type,.prr-facts dt:first-of-type+dd{border-top:0}'
    + '@media (max-width:420px){.prr-facts{grid-template-columns:1fr}.prr-facts dt{border-top:1px solid var(--p-line)}.prr-facts dd{border-top:0}}'
    + '.prr-empty{padding:12px;border:1px dashed var(--p-line);border-radius:6px;color:var(--p-muted)}';

  let current = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function ensureStyle(container, id) {
    const rootNode = container.getRootNode();
    const host = rootNode === document ? document.head : (rootNode.nodeType === 11 ? rootNode : container);
    if (host.querySelector('style[data-prr-ui="' + id + '"]')) return;
    const style = el('style', '', CSS);
    style.setAttribute('data-prr-ui', id);
    host.appendChild(style);
  }
  function list(value) { return Array.isArray(value) ? value : []; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function whole(value) { return Number.isInteger(value) ? value : null; }
  function checkWord(type) {
    const known = CHECK_WORDS[type];
    if (known) return known;
    const spaced = String(type).replace(/-/g, ' ');
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }
  function block(title) {
    const wrap = el('div', 'prr-block');
    wrap.appendChild(el('h4', '', title));
    const frame = el('div', 'prr-box');
    wrap.appendChild(frame);
    return { wrap, frame };
  }
  function row(mainText, mutedText, tag) {
    const item = el('li', 'prr-row');
    const main = el('div', 'prr-main');
    inline(main, plainChecks(mainText));
    if (mutedText) main.appendChild(inline(el('div', 'prr-muted'), plainChecks(mutedText)));
    item.appendChild(main);
    if (tag) item.appendChild(el('span', 'prr-tag', tag));
    return item;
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
  // the engine's names of passes (rules-check, ticket-check) in plain words
  function plainChecks(text) {
    return String(text).replace(/\b[a-z]+-check\b/g, (name) => checkWord(name));
  }
  function rowsBlock(title, rows) {
    const parts = block(title);
    const rowsList = el('ul', 'prr-rows');
    rows.forEach((item) => rowsList.appendChild(item));
    parts.frame.appendChild(rowsList);
    return parts.wrap;
  }

  function duration(seconds) {
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    if (!minutes) return rest + ' s';
    return minutes + ' min ' + rest + ' s';
  }

  function tokenLine(tokens) {
    const names = [['input', 'in'], ['output', 'out'], ['cached', 'cached']];
    const bits = names.filter((pair) => Number.isInteger(tokens[pair[0]])).map((pair) => tokens[pair[0]].toLocaleString('en') + ' ' + pair[1]);
    const total = Number.isInteger(tokens.total) ? tokens.total.toLocaleString('en') + ' in total' : '';
    return [total].concat(bits).filter(Boolean).join(', ');
  }

  // the facts as a two-column list, a label and its value
  function facts(part) {
    const rows = [];
    const readers = whole(part.readers);
    const agents = whole(part.agents);
    if (readers) rows.push(['Read by', plural(readers, 'reviewer', 'reviewers')]);
    if (agents) rows.push(['Review passes', plural(agents, 'agent ran', 'agents ran')]);
    if (part.pipeline) rows.push(['Pipeline', part.pipeline]);
    if (whole(part.parts) > 1) rows.push(['Split into', plural(part.parts, 'part', 'parts')]);
    if (whole(part.kept) !== null) rows.push(['Findings kept', String(part.kept)]);
    if (part.tokens) rows.push(['Tokens', tokenLine(part.tokens)]);
    if (whole(part.seconds) !== null) rows.push(['Time', duration(part.seconds)]);
    return rows;
  }

  function factsBlock(rows) {
    const parts = block('Who read the change');
    const grid = el('dl', 'prr-facts');
    rows.forEach((pair) => {
      grid.appendChild(el('dt', '', pair[0]));
      grid.appendChild(el('dd', '', pair[1]));
    });
    parts.frame.appendChild(grid);
    return parts.wrap;
  }

  function passRow(pass) {
    const bits = [];
    if (pass.files) bits.push(plural(pass.files, 'file', 'files'));
    if (pass.kept) bits.push(plural(pass.kept, 'finding kept', 'findings kept'));
    if (pass.removed) bits.push(pass.removed + ' removed');
    const times = pass.times > 1 ? plural(pass.times, 'pass', 'passes') : '1 pass';
    const failed = pass.times - pass.usable;
    const note = failed > 0 ? failed + ' gave no usable result' : '';
    return row(checkWord(pass.type), [bits.join(', '), note].filter(Boolean).join('. '), times);
  }

  function isEmpty(part) {
    const missing = !part || typeof part !== 'object';
    if (missing) return true;
    const anything = facts(part).length || list(part.passes).length || list(part.not_run).length;
    return !anything;
  }

  // opts.heading (default true) shows the title "Review details"
  function build(part, opts) {
    const wrap = el('section', 'prr-part prr-details');
    wrap.setAttribute('aria-label', 'Review details');
    if (isEmpty(part)) {
      wrap.appendChild(el('div', 'prr-empty', 'No details were saved with this review.'));
      return wrap;
    }
    if (opts.heading !== false) wrap.appendChild(el('h3', '', 'Review details'));
    const rows = facts(part);
    if (rows.length) wrap.appendChild(factsBlock(rows));
    const passes = list(part.passes);
    if (passes.length) wrap.appendChild(rowsBlock('What ran', passes.map(passRow)));
    const notRun = list(part.not_run);
    if (notRun.length) wrap.appendChild(rowsBlock('Did not run', notRun.map((item) => row(checkWord(item.type), item.reason, ''))));
    const removed = list(part.removed);
    if (removed.length) wrap.appendChild(rowsBlock('Removed by the Final check', removed.map((item) => row(item.item, item.reason, ''))));
    return wrap;
  }

  function unmount() {
    if (current) current.remove();
    current = null;
  }
  function mount(container, part, opts) {
    unmount();
    ensureStyle(container, 'details');
    current = build(part, opts || {});
    container.appendChild(current);
  }

  const api = { mount, unmount };
  root.PRR_UI = root.PRR_UI || {};
  root.PRR_UI.details = api;
  const inNode = typeof module !== 'undefined';
  if (inNode) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
