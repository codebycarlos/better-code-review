// The confirmation before a paid review, drawn like GitHub's own dialog inside a closed shadow root.
// Contract: PRRUI.confirm = { ask(options) -> Promise<boolean>, mount(parent, ctx) }; options are { title, lines, confirmLabel, cancelLabel, danger, opener }.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const TITLE_ID = 'prr-confirm-title';
  const BODY_ID = 'prr-confirm-body';
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';
  const LIGHT = '--c-red:#cf222e;--c-fg:#1f2328;--c-muted:#59636e;--c-bg:#ffffff;--c-border:#d1d9e0;--c-btn:#f6f8fa;--c-btn-hover:#eff2f5;--c-green:#1f883d;--c-green-hover:#1a7f37;--c-back:#1b1f2480;--c-focus:#0969da;';
  const DARK = '--c-red:#b62324;--c-fg:#f0f6fc;--c-muted:#9198a1;--c-bg:#151b23;--c-border:#3d444d;--c-btn:#212830;--c-btn-hover:#262c36;--c-green:#238636;--c-green-hover:#2ea043;--c-back:#010409cc;--c-focus:#4493f8;';
  const CSS = [
    ':host{all:initial;' + LIGHT + '}',
    ':host-context(html[data-color-mode="dark"]){' + DARK + '}',
    '@media (prefers-color-scheme:dark){:host-context(html[data-color-mode="auto"]),:host-context(html:not([data-color-mode])){' + DARK + '}}',
    '.back{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--overlay-backdrop-bgColor,var(--c-back));font:14px/1.5 ' + FONT + ';color:var(--c-fg)}',
    '.dialog{box-sizing:border-box;width:480px;max-width:100%;max-height:100%;overflow:auto;border-radius:12px;background:var(--overlay-bgColor,var(--bgColor-default,var(--c-bg)));color:var(--fgColor-default,var(--c-fg));border:1px solid var(--borderColor-default,var(--c-border));box-shadow:var(--shadow-floating-large,0 24px 48px #1f23283d)}',
    '.dialog:focus{outline:none}',
    'h2{margin:0;padding:16px 16px 8px;font-size:14px;font-weight:600;line-height:1.5}',
    '.body{padding:0 16px 16px}.body p{margin:0 0 8px;overflow-wrap:anywhere}.body p:last-child{margin-bottom:0}',
    '.foot{display:flex;justify-content:flex-end;gap:8px;padding:16px;border-top:1px solid var(--borderColor-muted,var(--c-border))}',
    'button{appearance:none;min-height:32px;padding:0 12px;border:1px solid var(--button-default-borderColor-rest,var(--c-border));border-radius:6px;background:var(--button-default-bgColor-rest,var(--c-btn));color:var(--fgColor-default,var(--c-fg));font:inherit;font-weight:500;cursor:pointer}',
    'button:hover{background:var(--button-default-bgColor-hover,var(--c-btn-hover))}',
    'button.go{border-color:transparent;background:var(--button-primary-bgColor-rest,var(--c-green));color:#fff}',
    'button.go:hover{background:var(--button-primary-bgColor-hover,var(--c-green-hover))}',
    'button.go.danger,button.go.danger:hover{background:var(--button-danger-bgColor-hover,var(--c-red));color:#fff}',
    'button:focus-visible{outline:2px solid var(--focus-outlineColor,var(--c-focus));outline-offset:2px}'
  ].join('');

  function node(tag, className, text) {
    const made = document.createElement(tag);
    if (className) made.className = className;
    if (text != null) made.textContent = text;
    return made;
  }

  function build(options) {
    const style = node('style', '', CSS);
    const back = node('div', 'back');
    const dialog = node('div', 'dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', TITLE_ID);
    dialog.setAttribute('aria-describedby', BODY_ID);
    dialog.tabIndex = -1;
    const title = node('h2', '', options.title);
    title.id = TITLE_ID;
    const body = node('div', 'body');
    body.id = BODY_ID;
    options.lines.forEach((line) => body.appendChild(node('p', '', line)));
    const cancel = node('button', 'no', options.cancelLabel);
    cancel.type = 'button';
    const go = node('button', options.danger ? 'go danger' : 'go', options.confirmLabel);
    go.type = 'button';
    const foot = node('div', 'foot');
    foot.append(cancel, go);
    dialog.append(title, body, foot);
    back.appendChild(dialog);
    return { style, back, dialog, cancel, go };
  }

  function ask(given) {
    const options = {
      title: String(given.title ?? 'Start an AI review of this pull request?'),
      lines: (given.lines ?? []).map(String),
      confirmLabel: String(given.confirmLabel ?? 'Review'),
      cancelLabel: String(given.cancelLabel ?? 'Cancel'),
      danger: given.danger === true
    };
    const opener = given.opener ?? document.activeElement;
    const canFocus = opener ? typeof opener.focus === 'function' : false;
    return new Promise((resolve) => {
      const host = document.createElement('div');
      host.setAttribute('data-prr-confirm', 'open');
      host.setAttribute('data-prr-dialog', options.title + ' | ' + options.lines.join(' | '));
      const shadow = host.attachShadow({ mode: 'closed' });
      const parts = build(options);
      shadow.append(parts.style, parts.back);
      let finished = false;

      function finish(answer) {
        if (finished) return;
        finished = true;
        document.removeEventListener('keydown', onKey, true);
        host.remove();
        if (canFocus) opener.focus();
        resolve(answer);
      }

      function onKey(event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          finish(false);
          return;
        }
        if (event.key !== 'Tab') return;
        const order = [parts.cancel, parts.go];
        const at = order.indexOf(shadow.activeElement);
        const next = event.shiftKey ? at - 1 : at + 1;
        event.preventDefault();
        order[(next + order.length) % order.length].focus();
      }

      parts.cancel.addEventListener('click', () => finish(false));
      parts.go.addEventListener('click', (event) => { if (event.isTrusted) finish(true); });
      parts.back.addEventListener('mousedown', (event) => { if (event.target === parts.back) finish(false); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(host);
      parts.cancel.focus();
    });
  }

  UI.confirm = {
    ask,
    mount() {
      let held = {};
      return { update(data) { held = data ?? {}; }, open() { return ask(held); }, destroy() {} };
    }
  };
})(self);
