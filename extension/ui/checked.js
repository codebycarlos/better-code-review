// The checked part: conventions checked, tools that ran or were skipped, and what was not checked and why
// API: mount(container, part, opts) and unmount(); text is untrusted, so only textContent is used
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    check: 'M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z',
    x: 'M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z',
    dash: 'M2 7.75A.75.75 0 0 1 2.75 7h10a.75.75 0 0 1 0 1.5h-10A.75.75 0 0 1 2 7.75Z',
    alert: 'M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z'
  };
  // each rule status: its words, its icon and the group it sits in (broken first)
  const STATUSES = [
    { key: 'broken', label: 'Broken', icon: 'x', tone: 'bad', open: true },
    { key: 'ok', label: 'Ok', icon: 'check', tone: 'ok', open: false },
    { key: 'automatic', label: 'Checked by a tool', icon: 'check', tone: 'ok', open: false },
    { key: 'n/a', label: 'Not applicable', icon: 'dash', tone: 'muted', open: false }
  ];
  const TOOL_WORDS = { ran: ['Ran', 'check', 'ok'], skipped: ['Skipped', 'dash', 'muted'], failed: ['Failed', 'x', 'bad'] };
  const TIER_WORDS = { 'repo-lint': 'Repository lint', 'bundled-lint': 'Bundled lint', pattern: 'Pattern check', 'bundled-betterer': 'Bundled check' };
  const CHECK_WORDS = {
    'conventions-check': 'Conventions check', 'general-check': 'General check', 'ticket-check': 'Ticket check', 'security-check': 'Security check',
    'tests-check': 'Tests check', 'accessibility-check': 'Accessibility check', 'visual-check': 'Visual check', explainer: 'Walkthrough',
    verifier: 'Final check', writer: 'Comment wording'
  };
  const LIGHT = '--p-fg:var(--fgColor-default,#1f2328);--p-muted:var(--fgColor-muted,#59636e);--p-bg:var(--bgColor-default,#fff);--p-bg2:var(--bgColor-muted,#f6f8fa);--p-line:var(--borderColor-default,#d1d9e0);--p-ok:var(--fgColor-success,#1a7f37);--p-bad:var(--fgColor-danger,#d1242f);--p-neutralbg:var(--bgColor-neutral-muted,#818b981f)';
  const DARK = '--p-fg:var(--fgColor-default,#f0f6fc);--p-muted:var(--fgColor-muted,#9198a1);--p-bg:var(--bgColor-default,#0d1117);--p-bg2:var(--bgColor-muted,#151b23);--p-line:var(--borderColor-default,#3d444d);--p-ok:var(--fgColor-success,#3fb950);--p-bad:var(--fgColor-danger,#f85149);--p-neutralbg:var(--bgColor-neutral-muted,#656c7633)';
  const CSS = '.prr-part{' + LIGHT + ';color:var(--p-fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:anywhere;box-sizing:border-box}'
    + '@media (prefers-color-scheme:dark){.prr-part{' + DARK + '}}'
    + ':is([data-color-mode=dark],[data-theme=dark]) .prr-part{' + DARK + '}'
    + '.prr-part *{box-sizing:border-box}.prr-part h1,.prr-part h2,.prr-part h3,.prr-part h4{margin:0 0 8px;font-weight:600;line-height:1.25}.prr-part h3{font-size:16px}.prr-part h4{font-size:14px}.prr-part p{margin:0 0 8px}'
    + '.prr-part code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--p-neutralbg);padding:.2em .4em;border-radius:6px}.prr-muted{color:var(--p-muted)}'
    + '.prr-block{margin:0 0 16px}.prr-box{border:1px solid var(--p-line);border-radius:6px;overflow:hidden;background:var(--p-bg)}'
    + '.prr-rows{margin:0;padding:0;list-style:none}.prr-row{display:flex;gap:8px;align-items:flex-start;padding:6px 12px;border-top:1px solid var(--p-line)}.prr-row:first-child{border-top:0}.prr-row[hidden]{display:none}.prr-row svg{flex:none;margin-top:3px;fill:currentColor}'
    + '.prr-ok{color:var(--p-ok)}.prr-bad{color:var(--p-bad)}.prr-muted-tone{color:var(--p-muted)}.prr-main{flex:1;min-width:0}.prr-tag{flex:none;max-width:40%;font-size:12px;color:var(--p-muted);text-align:right}'
    + '.prr-box details>summary{cursor:pointer;padding:8px 12px;background:var(--p-bg2);border-top:1px solid var(--p-line);font-weight:600}.prr-box details:first-of-type>summary{border-top:0}.prr-box details[hidden]{display:none}'
    + '.prr-filter{width:100%;max-width:100%;padding:5px 12px;border:1px solid var(--p-line);border-radius:6px;background:var(--p-bg);color:var(--p-fg);font:inherit}'
    + '.prr-filter-row{padding:8px 12px;border-bottom:1px solid var(--p-line)}.prr-empty{padding:12px;border:1px dashed var(--p-line);border-radius:6px;color:var(--p-muted)}.prr-none{padding:8px 12px}';

  let current = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function icon(name, tone) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', tone === 'muted' ? 'prr-muted-tone' : 'prr-' + tone);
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
  function list(value) { return Array.isArray(value) ? value : []; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function checkWord(type) {
    const known = CHECK_WORDS[type];
    if (known) return known;
    const spaced = String(type).replace(/-/g, ' ');
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }
  function box(title) {
    const wrap = el('div', 'prr-block');
    wrap.appendChild(el('h4', '', title));
    const frame = el('div', 'prr-box');
    wrap.appendChild(frame);
    return { wrap, frame };
  }
  function none(frame, text) { frame.appendChild(el('div', 'prr-none prr-muted', text)); }

  function row(iconName, tone, mainText, mutedText, tag) {
    const item = el('li', 'prr-row');
    item.appendChild(icon(iconName, tone));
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

  // the filter field stops key events at its edge so GitHub's shortcuts never fire while typing
  function filterField(onInput) {
    const holder = el('div', 'prr-filter-row');
    const input = el('input', 'prr-filter');
    input.type = 'search';
    input.placeholder = 'Filter conventions';
    input.setAttribute('aria-label', 'Filter conventions');
    ['keydown', 'keyup', 'keypress'].forEach((name) => input.addEventListener(name, (event) => event.stopPropagation()));
    input.addEventListener('input', () => onInput(input.value.trim().toLowerCase()));
    holder.appendChild(input);
    return holder;
  }

  // a rule's summary often starts with its title, so only what follows the title is shown
  function afterTitle(summary, title) {
    const text = String(summary || '');
    if (!text.startsWith(title)) return text;
    return text.slice(title.length).replace(/^[\s:;,.-]+/, '');
  }

  function ruleRow(rule, status) {
    const title = rule.title || 'Untitled convention';
    const muted = rule.status === 'broken' ? afterTitle(rule.summary, title) : '';
    const label = rule.number ? rule.number + ' ' + title : title;
    const item = row(status.icon, status.tone, label, muted, rule.section);
    item.dataset.text = [rule.number, rule.title, rule.section, rule.summary].join(' ').toLowerCase();
    return item;
  }

  function factsLine(info) {
    const facts = [];
    if (Number.isInteger(info.rules)) facts.push(plural(info.rules, 'convention', 'conventions'));
    if (Number.isInteger(info.ok)) facts.push(info.ok + ' ok');
    if (Number.isInteger(info.broken)) facts.push(info.broken + ' broken');
    if (Number.isInteger(info.not_applicable)) facts.push(info.not_applicable + ' not applicable');
    return facts.join(', ');
  }

  function ruleGroup(status, mine) {
    const details = el('details');
    details.open = status.open;
    const head = el('summary');
    head.appendChild(document.createTextNode(status.label + ' ('));
    const count = el('span', '', String(mine.length));
    head.appendChild(count);
    head.appendChild(document.createTextNode(')'));
    details.appendChild(head);
    const rowsList = el('ul', 'prr-rows');
    const rows = mine.map((rule) => ruleRow(rule, status));
    rows.forEach((item) => rowsList.appendChild(item));
    details.appendChild(rowsList);
    return { details, count, rows, status };
  }

  function conventions(part) {
    const info = part.conventions;
    const parts = box('Conventions checked');
    if (part.conventions_state === 'none') return el('p', 'prr-muted', 'No conventions are set up, so none were checked.');
    if (!info) {
      none(parts.frame, 'No convention-by-convention check was recorded for this review.');
      return parts.wrap;
    }
    parts.wrap.insertBefore(el('p', 'prr-muted', factsLine(info)), parts.frame);
    const rules = list(part.rules);
    if (!rules.length) {
      none(parts.frame, 'The convention table is not part of this review.');
      return parts.wrap;
    }
    const groups = [];
    const refresh = (query) => {
      groups.forEach((group) => {
        let shown = 0;
        group.rows.forEach((item) => {
          const match = !query || item.dataset.text.includes(query);
          item.hidden = !match;
          shown += match ? 1 : 0;
        });
        group.count.textContent = String(shown);
        group.details.hidden = shown === 0;
        group.details.open = query ? shown > 0 : group.status.open;
      });
    };
    parts.frame.appendChild(filterField(refresh));
    STATUSES.forEach((status) => {
      const mine = rules.filter((rule) => rule.status === status.key);
      if (!mine.length) return;
      const group = ruleGroup(status, mine);
      parts.frame.appendChild(group.details);
      groups.push(group);
    });
    return parts.wrap;
  }

  function toolRow(tool) {
    const words = TOOL_WORDS[tool.status] || TOOL_WORDS.ran;
    const name = tool.name || 'Unnamed tool';
    const label = TIER_WORDS[tool.tier];
    const tag = label ? words[0] + ' · ' + label : words[0];
    return row(words[1], words[2], name, tool.reason, tag);
  }

  function tools(part) {
    const parts = box('Tools and lint');
    const found = list(part.tools);
    if (!found.length) {
      none(parts.frame, 'No tool or lint result was recorded for this review.');
      return parts.wrap;
    }
    const rowsList = el('ul', 'prr-rows');
    found.forEach((tool) => rowsList.appendChild(toolRow(tool)));
    parts.frame.appendChild(rowsList);
    return parts.wrap;
  }

  function notChecked(part) {
    const parts = box('Not checked');
    const rowsList = el('ul', 'prr-rows');
    list(part.files_not_read).forEach((file) => rowsList.appendChild(row('dash', 'muted', file.path, file.reason || 'Not read', 'File')));
    list(part.checks_not_run).forEach((check) => rowsList.appendChild(row('dash', 'muted', checkWord(check.type), check.reason || 'Did not run', 'Check')));
    list(part.left_out).forEach((item) => rowsList.appendChild(row('dash', 'muted', item.subject, item.reason, 'Left out')));
    if (rowsList.children.length) {
      parts.frame.appendChild(rowsList);
    } else {
      none(parts.frame, 'Nothing was left out.');
    }
    if (part.files_total) {
      const line = plural(part.files_read, 'file', 'files') + ' of ' + part.files_total + ' changed were read.';
      parts.wrap.insertBefore(el('p', 'prr-muted', line), parts.frame);
    }
    return parts.wrap;
  }

  function notes(part) {
    const found = list(part.notes);
    if (!found.length) return null;
    const parts = box('Notes');
    const rowsList = el('ul', 'prr-rows');
    found.forEach((text) => rowsList.appendChild(row('alert', 'muted', text, '', '')));
    parts.frame.appendChild(rowsList);
    return parts.wrap;
  }

  function isEmpty(part) {
    const missing = !part || typeof part !== 'object';
    if (missing) return true;
    const first = part.conventions_state === 'none' || part.conventions || list(part.tools).length || list(part.rules).length || list(part.files_not_read).length;
    const second = list(part.checks_not_run).length || list(part.left_out).length || list(part.notes).length;
    return !(first || second);
  }

  // opts.heading (default true) shows the title "What was checked"
  function build(part, opts) {
    const wrap = el('section', 'prr-part prr-checked');
    wrap.setAttribute('aria-label', 'What was checked');
    if (isEmpty(part)) {
      wrap.appendChild(el('div', 'prr-empty', 'Nothing about what was checked was saved with this review.'));
      return wrap;
    }
    if (opts.heading !== false) wrap.appendChild(el('h3', '', 'What was checked'));
    wrap.appendChild(conventions(part));
    wrap.appendChild(tools(part));
    wrap.appendChild(notChecked(part));
    const extra = notes(part);
    if (extra) wrap.appendChild(extra);
    return wrap;
  }

  function unmount() {
    if (current) current.remove();
    current = null;
  }
  function mount(container, part, opts) {
    unmount();
    ensureStyle(container, 'checked');
    current = build(part, opts || {});
    container.appendChild(current);
  }

  const api = { mount, unmount };
  root.PRR_UI = root.PRR_UI || {};
  root.PRR_UI.checked = api;
  const inNode = typeof module !== 'undefined';
  if (inNode) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
