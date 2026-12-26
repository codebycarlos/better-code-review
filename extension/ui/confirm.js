// A native modal <dialog> styled like GitHub's, inside a closed shadow root: the confirmation before a paid review and every
// other modal of the extension.
// Contract: PRRUI.confirm = { ask(options) -> Promise<boolean>, mount(parent, ctx) }; options are { title, lines, confirmLabel, cancelLabel, danger, opener, run, runningLabel, content, focus, check, mark }.
// content is a node shown under the lines, focus the control in it to start on, check() keeps the dialog open when it returns false,
// and mark is one more attribute for the host.
// With run(), the dialog stays open and cannot be closed until it settles, showing runningLabel beside a spinner.
// With content, a press outside does nothing, so typed words are not lost.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const TITLE_ID = 'prr-confirm-title';
  const BODY_ID = 'prr-confirm-body';
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';
  const LIGHT = '--c-red:#cf222e;--c-fg:#1f2328;--c-muted:#59636e;--c-bg:#ffffff;--c-border:#d1d9e0;--c-btn:#f6f8fa;--c-btn-hover:#eff2f5;--c-btn-active:#e6eaef;--c-green:#1f883d;--c-green-hover:#1a7f37;--c-green-active:#197935;--c-red-hover:#a40e26;--c-red-active:#8b0820;--c-back:#1b1f2480;--c-focus:#0969da;--c-field:#ffffff;color-scheme:light;';
  const DARK = '--c-red:#b62324;--c-fg:#f0f6fc;--c-muted:#9198a1;--c-bg:#151b23;--c-border:#3d444d;--c-btn:#212830;--c-btn-hover:#262c36;--c-btn-active:#2a313c;--c-green:#238636;--c-green-hover:#2ea043;--c-green-active:#1c6a2e;--c-red-hover:#da3633;--c-red-active:#8e1519;--c-back:#010409cc;--c-focus:#4493f8;--c-field:#0d1117;color-scheme:dark;';
  const CSS = [
    ':host{all:initial;' + LIGHT + '}',
    ':host-context(html[data-color-mode="dark"]){' + DARK + '}',
    '@media (prefers-color-scheme:dark){:host-context(html[data-color-mode="auto"]),:host-context(html:not([data-color-mode])){' + DARK + '}}',
    'dialog{box-sizing:border-box;width:480px;max-width:calc(100% - 32px);max-height:calc(100% - 32px);margin:auto;padding:0;overflow:auto;border-radius:12px;background:var(--overlay-bgColor,var(--bgColor-default,var(--c-bg)));color:var(--fgColor-default,var(--c-fg));border:1px solid var(--borderColor-default,var(--c-border));box-shadow:var(--shadow-floating-large,0 24px 48px #1f23283d);font:14px/1.5 ' + FONT + '}',
    'dialog::backdrop{background:var(--overlay-backdrop-bgColor,var(--c-back,#1b1f2480))}',
    'h2{margin:0;padding:16px;border-bottom:1px solid var(--borderColor-muted,var(--c-border));font-size:14px;font-weight:600;line-height:1.5}',
    '.body{padding:16px}.body p{margin:0 0 8px;overflow-wrap:anywhere}.body p:last-child{margin-bottom:0}',
    '.foot{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:12px;padding:16px;border-top:1px solid var(--borderColor-muted,var(--c-border))}',
    '.fields{display:flex;flex-direction:column;gap:16px}',
    'label{display:flex;flex-direction:column;gap:6px;font-weight:600;overflow-wrap:anywhere}label[hidden]{display:none}',
    'input,select{box-sizing:border-box;width:100%;height:32px;padding:0 8px;border:1px solid var(--borderColor-default,var(--c-border));border-radius:6px;background:var(--bgColor-default,var(--c-field));color:var(--fgColor-default,var(--c-fg));font:inherit;font-weight:400}',
    'input:focus-visible,select:focus-visible{outline:2px solid var(--focus-outlineColor,var(--c-focus));outline-offset:-1px}',
    'small{color:var(--fgColor-muted,var(--c-muted));font-size:12px;font-weight:400}',
    '.error{margin:0;color:var(--fgColor-danger,var(--c-red))}.error:empty{display:none}',
    'button{appearance:none;min-height:32px;padding:0 12px;border:1px solid var(--button-default-borderColor-rest,var(--c-border));border-radius:6px;background:var(--button-default-bgColor-rest,var(--c-btn));color:var(--fgColor-default,var(--c-fg));font:inherit;font-weight:500;cursor:pointer}',
    'button:where(:not([aria-disabled="true"])):hover{background:var(--button-default-bgColor-hover,var(--c-btn-hover))}',
    'button:where(:not([aria-disabled="true"])):active{background:var(--button-default-bgColor-active,var(--c-btn-active))}',
    'button.go{border-color:var(--button-primary-borderColor-rest,transparent);background:var(--button-primary-bgColor-rest,var(--c-green));color:#fff}',
    'button.go:where(:not([aria-disabled="true"])):hover{background:var(--button-primary-bgColor-hover,var(--c-green-hover))}',
    'button.go:where(:not([aria-disabled="true"])):active{background:var(--button-primary-bgColor-active,var(--c-green-active))}',
    'button.go.danger{background:var(--bgColor-danger-emphasis,var(--c-red));color:#fff}',
    'button.go.danger:where(:not([aria-disabled="true"])):hover{background:color-mix(in srgb,var(--bgColor-danger-emphasis,var(--c-red)) 85%,black)}',
    'button.go.danger:where(:not([aria-disabled="true"])):active{background:color-mix(in srgb,var(--bgColor-danger-emphasis,var(--c-red)) 75%,black)}',
    'button[aria-disabled="true"]{opacity:.6;cursor:default}',
    '.spin{display:inline-block;box-sizing:border-box;width:14px;height:14px;margin-right:8px;vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .8s linear infinite}',
    '@keyframes spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.spin{animation:none}}',
    '.said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
    'button:focus-visible{outline:2px solid var(--focus-outlineColor,var(--c-focus));outline-offset:-2px}',
    'button.go:focus-visible{outline-offset:2px}'
  ].join('');

  function node(tag, className, text) {
    const made = document.createElement(tag);
    if (className) made.className = className;
    if (text != null) made.textContent = text;
    return made;
  }

  function build(options) {
    const style = node('style', '', CSS);
    const dialog = node('dialog');
    if (!options.content || options.danger) dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-labelledby', TITLE_ID);
    dialog.setAttribute('aria-describedby', BODY_ID);
    const title = node('h2', '', options.title);
    title.id = TITLE_ID;
    const body = node('div', 'body');
    body.id = BODY_ID;
    options.lines.forEach((line) => body.appendChild(node('p', '', line)));
    if (options.content) body.appendChild(options.content);
    const cancel = node('button', 'no', options.cancelLabel);
    cancel.type = 'button';
    cancel.autofocus = true;
    const go = node('button', options.danger ? 'go danger' : 'go', options.confirmLabel);
    go.type = 'button';
    const foot = node('div', 'foot');
    foot.append(cancel, go);
    const said = node('span', 'said');
    said.setAttribute('role', 'status');
    dialog.append(title, body, foot, said);
    return { style, dialog, cancel, go, said };
  }

  function ask(given) {
    const options = {
      title: String(given.title ?? 'Run an AI review of this pull request?'),
      lines: (given.lines ?? []).map(String),
      confirmLabel: String(given.confirmLabel ?? 'Run AI review'),
      cancelLabel: String(given.cancelLabel ?? 'Cancel'),
      danger: given.danger === true,
      run: typeof given.run === 'function' ? given.run : null,
      runningLabel: given.runningLabel ? String(given.runningLabel) : '',
      content: given.content ?? null
    };
    const opener = given.opener ?? document.activeElement;
    const canFocus = opener ? typeof opener.focus === 'function' : false;
    return new Promise((resolve) => {
      const host = document.createElement('div');
      host.setAttribute('data-prr-confirm', 'open');
      host.setAttribute('data-prr-dialog', options.title + ' | ' + options.lines.join(' | '));
      if (given.mark) host.setAttribute(given.mark, '');
      const shadow = host.attachShadow({ mode: 'closed' });
      const parts = build(options);
      shadow.append(parts.style, parts.dialog);
      let finished = false, running = false;
      // GitHub changes pages without loading again: a question about the page you left is cancelled
      const where = () => (root.location ? root.location.pathname : '');
      const asked = where();
      const watching = setInterval(() => { if (where() !== asked) dismiss(); }, 200);

      function finish(answer) {
        if (finished) return;
        finished = true;
        clearInterval(watching);
        if (parts.dialog.open) parts.dialog.close();
        host.remove();
        if (canFocus && opener.isConnected) opener.focus();
        resolve(answer);
      }
      const dismiss = () => { if (!running) finish(false); };
      // the page changes under us without a load: a question about the last one is answered no
      const asked = location.pathname;
      const moved = setInterval(() => { if (finished) clearInterval(moved); else if (location.pathname !== asked) dismiss(); }, 250);

      parts.cancel.addEventListener('click', dismiss);
      async function accept(event) {
        if (!event.isTrusted || running || (given.check && !given.check())) return;
        if (options.run) {
          running = true;
          // aria-disabled, so the focus stays where it is
          [parts.cancel, parts.go].forEach((button) => button.setAttribute('aria-disabled', 'true'));
          const label = options.runningLabel || options.confirmLabel;
          parts.go.replaceChildren(node('span', 'spin'), document.createTextNode(label));
          parts.go.firstChild.setAttribute('aria-hidden', 'true');
          parts.said.textContent = label;
          try { await options.run(); } catch (e) { /* the caller's run() says what failed */ }
        }
        finish(true);
      }
      parts.go.addEventListener('click', accept);
      // Enter in a field does what the main button does
      parts.dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.tagName === 'INPUT') { event.preventDefault(); accept(event); } });
      // Escape
      parts.dialog.addEventListener('cancel', (event) => { event.preventDefault(); dismiss(); });
      // a second Escape in a row cannot be cancelled: the browser closes the dialog, so a running one opens again
      parts.dialog.addEventListener('close', () => { if (finished) return; if (running) parts.dialog.showModal(); else finish(false); });
      // a press outside the box lands on the dialog element itself, as its backdrop
      parts.dialog.addEventListener('mousedown', (event) => {
        const box = parts.dialog.getBoundingClientRect();
        const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
        if (event.target === parts.dialog && outside && !options.content) dismiss();
      });
      parts.dialog.addEventListener('keydown', (event) => event.stopPropagation());
      document.body.appendChild(host);
      parts.dialog.showModal();
      (given.focus ?? parts.cancel).focus();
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
