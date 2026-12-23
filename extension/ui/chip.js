// The small label on a file header, in GitHub's Label look. PRR.chip({text, tone, title, onClick, kind}) returns one element.
// Waves 4 and 5 reuse it. Every string reaches the page through textContent or setAttribute, never as markup.
// With onClick the chip is a button; without it a span a keyboard can reach, whose reason is read out as its description.
(function (PRR) {
  'use strict';
  if (PRR.chip) return;
  const STYLE = 'prr-chip-style';
  const TONES = ['secondary', 'attention', 'accent', 'success', 'danger'];
  // GitHub's own variables first. The fallbacks only matter on a page that does not define them (the saved test pages).
  const CSS = [
    ':root{--prr-chip-border:#d1d9e0;--prr-chip-fg:#59636e;--prr-chip-attention:#9a6700;--prr-chip-accent:#0969da;--prr-chip-success:#1a7f37;--prr-chip-danger:#d1242f;--prr-chip-focus:#0969da}',
    ':root[data-color-mode="dark"]{--prr-chip-border:#3d444d;--prr-chip-fg:#9198a1;--prr-chip-attention:#d29922;--prr-chip-accent:#4493f8;--prr-chip-success:#3fb950;--prr-chip-danger:#f85149;--prr-chip-focus:#4493f8}',
    '@media (prefers-color-scheme:dark){:root[data-color-mode="auto"]{--prr-chip-border:#3d444d;--prr-chip-fg:#9198a1;--prr-chip-attention:#d29922;--prr-chip-accent:#4493f8;--prr-chip-success:#3fb950;--prr-chip-danger:#f85149;--prr-chip-focus:#4493f8}}',
    '.prr-chip{display:inline-flex;align-items:center;flex:none;margin:0 0 0 8px;padding:0 7px;font:inherit;font-size:12px;font-weight:500;line-height:18px;white-space:nowrap;vertical-align:middle;',
    'background:transparent;border:1px solid var(--borderColor-default,var(--prr-chip-border));border-radius:2em;color:var(--fgColor-muted,var(--prr-chip-fg));cursor:default}',
    'button.prr-chip{cursor:pointer}',
    '.prr-chip:focus-visible{outline:2px solid var(--focus-outlineColor,var(--prr-chip-focus));outline-offset:1px}',
    '.prr-chip[data-tone="attention"]{border-color:var(--borderColor-attention-emphasis,var(--prr-chip-attention));color:var(--fgColor-attention,var(--prr-chip-attention))}',
    '.prr-chip[data-tone="accent"]{border-color:var(--borderColor-accent-emphasis,var(--prr-chip-accent));color:var(--fgColor-accent,var(--prr-chip-accent))}',
    '.prr-chip[data-tone="success"]{border-color:var(--borderColor-success-emphasis,var(--prr-chip-success));color:var(--fgColor-success,var(--prr-chip-success))}',
    '.prr-chip[data-tone="danger"]{border-color:var(--borderColor-danger-emphasis,var(--prr-chip-danger));color:var(--fgColor-danger,var(--prr-chip-danger))}'
  ].join('');

  function addStyle() {
    if (document.getElementById(STYLE)) return;
    const style = document.createElement('style');
    style.id = STYLE;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  // kind goes in data-prr-chip, which tests and the later waves use to find their own chips on a header.
  PRR.chip = function (opts) {
    const o = opts || {};
    addStyle();
    const text = PRR.clean ? PRR.clean(o.text, 60) : String(o.text || '').slice(0, 60);
    const title = PRR.clean ? PRR.clean(o.title, 400) : String(o.title || '').slice(0, 400);
    const clickable = typeof o.onClick === 'function';
    const node = document.createElement(clickable ? 'button' : 'span');
    node.className = 'prr-chip';
    node.textContent = text;
    node.dataset.tone = TONES.includes(o.tone) ? o.tone : 'secondary';
    if (o.kind) node.dataset.prrChip = String(o.kind).slice(0, 40);
    if (title) {
      node.title = title;
      node.setAttribute('aria-description', title);
    }
    if (clickable) { node.type = 'button'; node.addEventListener('click', o.onClick); } else node.tabIndex = 0;
    return node;
  };
})(self.PRR);
