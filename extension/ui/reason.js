(function () {
  'use strict';
  const UI = (self.PRRUI = self.PRRUI || {});
  if (UI.reason) return;
  const MONO = 'ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace';
  const MUTED = 'var(--fgColor-muted,#59636e)';
  const CSS = [
    '.prr-reason{box-sizing:border-box;container-type:inline-size;color:var(--fgColor-default,#1f2328);font-size:14px;line-height:20px;text-align:left}',
    '.prr-reason-head{display:flex;align-items:flex-start;gap:8px;margin:0 0 4px}',
    '.prr-reason-title{flex:1 1 auto;min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;padding:4px 0}',
    '.prr-reason-basis{min-width:0;margin:0;font-size:14px;line-height:20px;font-weight:600;overflow-wrap:anywhere}',
    '.prr-reason-section{font-size:12px;line-height:20px;color:' + MUTED + '}',
    '.prr-reason-detail{margin:-4px 0 8px;font-size:12px;line-height:18px;color:' + MUTED + ';overflow-wrap:anywhere}',
    '.prr-reason-parts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 16px;margin:0}',
    '.prr-reason-parts dt{margin:0;font-size:12px;line-height:20px;color:' + MUTED + '}',
    '.prr-reason-parts dd{margin:0;min-width:0;overflow-wrap:anywhere}',
    '@container (max-width:440px){.prr-reason-parts{grid-template-columns:minmax(0,1fr);gap:0}.prr-reason-parts dd{margin-bottom:4px}}',
    '.prr-reason-text{margin:0}',
    '.prr-reason-text[data-clamped="true"]{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}',
    '.prr-reason-more{appearance:none;display:inline-flex;align-items:center;min-height:24px;margin:0;padding:0;border:0;background:none;font:inherit;font-size:12px;color:var(--fgColor-accent,#0969da);cursor:pointer}',
    '.prr-reason-more:hover{text-decoration:underline}',
    '.prr-reason-more:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:2px;border-radius:2px}',
    '.prr-reason-more[hidden]{display:none}',
    '.prr-reason-code{margin:0;padding:4px 8px;overflow:auto;border-radius:6px;background:var(--bgColor-muted,#f6f8fa);font:12px/20px ' + MONO + ';white-space:pre;tab-size:2}',
    '.prr-reason code{padding:.2em .4em;border-radius:6px;background:var(--bgColor-neutral-muted,#818b981f);font:85% ' + MONO + '}'
  ].join('');

  const REGION = 'AI review reason';
  const JUDGEMENT = 'Reviewer\'s judgement';
  const NUMBER = /^\d{1,3}(\.\d{1,3}){0,3}[a-z]?$/;
  const NO_RULE = /^general$/i;
  const TICKET_KEY = /\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/;
  const BASIS = { team_rule: 'rule', ticket: 'ticket', reviewer_judgement: 'judgement' };
  const TICKET = {
    missing: 'The ticket asks for this and the change does not do it.',
    partly: 'The change does part of what the ticket asks for.',
    extra: 'The change does this and the ticket does not ask for it.'
  };
  const OUTCOME = { confirmed: 'Confirmed by the Final check', downgraded: 'Lowered by the Final check', not_checked: 'Not checked' };

  const shared = self.PRR || {};
  const plain = (text, max) => String(text == null ? '' : text).slice(0, max).trim();
  const clean = shared.clean || plain;
  const named = (text, max) => { const t = clean(text, max); return NO_RULE.test(t) ? '' : t; };
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const word = (s) => clean(s, 40).toLowerCase().replace(/[\s-]+/g, '_');
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function inline(parent, text) {
    String(text).split(/(`[^`\n]+`)/).forEach((part) => {
      if (!part) return;
      const code = part.length > 2 && part[0] === '`' && part[part.length - 1] === '`';
      parent.appendChild(code ? el('code', '', part.slice(1, -1)) : document.createTextNode(part));
    });
    return parent;
  }

  function basis(f, ctx) {
    const title = named(f.rule_title, 300), convention = named(f.convention, 300);
    const id = clean(f.rule_id, 40), number = NUMBER.test(id) ? id : '';
    const general = NO_RULE.test(clean(f.convention, 300));
    const namesRule = !!(title || convention || number || clean(f.convention_text, 1200));
    const hasRule = namesRule && !general;
    const stated = BASIS[word(f.basis)];
    const fromTicket = word(f.kind) === 'ticket';
    const guessed = fromTicket ? 'ticket' : (hasRule ? 'rule' : 'judgement');
    const kind = stated || guessed;
    if (kind === 'rule') {
      const name = title || convention;
      const both = title && convention && convention !== title;
      return { kind, line: 'Team convention' + (number ? ' ' + number : '') + (name ? ': ' + name : ''), section: named(f.section, 200), detail: both ? convention : '' };
    }
    if (kind === 'ticket') {
      const context = ctx || {};
      const key = (clean(context.title, 300).match(TICKET_KEY) || [''])[0];
      const status = TICKET[word(f.ticket_status)];
      const fallback = key ? '' : 'This comes from the ticket.';
      return { kind, line: key ? 'Ticket: ' + key : 'Ticket', section: '', detail: status || fallback };
    }
    return { kind, line: JUDGEMENT, section: '', detail: '' };
  }

  function secondLook(f, shown) {
    const outcome = OUTCOME[word(f.verifier_outcome)] || '';
    const why = clean(f.verifier_reason, 600);
    const again = why && shown.some((text) => flat(text) === flat(why));
    const rest = again ? '' : why;
    if (!outcome) return rest;
    return rest ? outcome + '. ' + rest : outcome + '.';
  }

  function parts(f, ctx) {
    const out = [];
    const context = ctx || {};
    const add = (key, label, text, more) => { if (text) out.push(Object.assign({ key, label, text }, more)); };
    const rule = clean(f.convention_text, 1200), why = clean(f.convention_why, 600), reason = clean(f.reason, 600);
    add('rule', 'The convention', rule, { clamp: true });
    add('why', 'Why it exists', why);
    add('here', 'In this change', reason);
    const quote = clean(f.quote, 300) || clean(f.evidence, 600);
    const above = quote && flat(context.anchored).includes(flat(quote));
    add('code', 'Flagged code', above ? '' : quote, { code: true });
    add('second', 'Final check', secondLook(f, [reason, why]));
    return out;
  }

  function model(f, ctx) {
    const b = basis(f || {}, ctx);
    const list = parts(f || {}, ctx);
    const show = b.kind !== 'judgement' || list.length > 0;
    return { kind: b.kind, line: b.line, section: b.section, detail: b.detail, parts: list, show };
  }

  function clampedText(dd, part) {
    const text = inline(el('p', 'prr-reason-text'), part.text);
    dd.appendChild(text);
    if (!part.clamp) return;
    text.dataset.clamped = 'true';
    const more = el('button', 'prr-reason-more', 'Show more');
    more.type = 'button';
    more.hidden = true;
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      const open = text.dataset.clamped === 'true';
      text.dataset.clamped = open ? 'false' : 'true';
      more.textContent = open ? 'Show less' : 'Show more';
      more.setAttribute('aria-expanded', String(open));
    });
    dd.appendChild(more);
  }

  function build(m, on) {
    const handlers = on || {};
    const canClose = typeof handlers.close === 'function';
    const root = el('div', 'prr-reason');
    const head = el('div', 'prr-reason-head');
    const title = el('div', 'prr-reason-title');
    title.appendChild(el('h4', 'prr-reason-basis', m.line));
    if (m.section) title.appendChild(el('span', 'prr-reason-section', m.section));
    head.appendChild(title);
    const close = el('button', 'btn quiet icon close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close reason');
    const x = typeof handlers.icon === 'function' ? handlers.icon('x') : null;
    if (x) close.appendChild(x); else close.textContent = 'Close';
    close.addEventListener('click', (e) => {
      const real = e.isTrusted && canClose;
      if (real) handlers.close(e);
    });
    head.appendChild(close);
    root.appendChild(head);
    if (m.detail) root.appendChild(inline(el('p', 'prr-reason-detail'), m.detail));
    if (!m.parts.length) return root;
    const list = el('dl', 'prr-reason-parts');
    m.parts.forEach((part) => {
      const dd = el('dd');
      dd.dataset.part = part.key;
      list.appendChild(el('dt', '', part.label));
      if (part.code) dd.appendChild(el('pre', 'prr-reason-code', part.text)); else clampedText(dd, part);
      list.appendChild(dd);
    });
    root.appendChild(list);
    return root;
  }

  function fit(panel) {
    panel.querySelectorAll('.prr-reason-text[data-clamped]').forEach((text) => {
      const more = text.parentElement.querySelector('.prr-reason-more');
      text.dataset.clamped = 'true';
      if (!more) return;
      more.textContent = 'Show more';
      more.setAttribute('aria-expanded', 'false');
      more.hidden = text.scrollHeight <= text.clientHeight + 1;
    });
  }

  UI.reason = { css: CSS, REGION, JUDGEMENT, basis, parts, model, build, fit };
})();
