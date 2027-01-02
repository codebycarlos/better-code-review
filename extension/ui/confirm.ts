// A native modal <dialog> styled like GitHub's, inside a closed shadow root: the confirmation before a paid review and every
// other modal of the extension.
// Contract: PRRUI.confirm = { ask(options) -> Promise<boolean>, mount(parent, ctx) }; options are { title, lines, warning, steps, footnote, wide, confirmLabel, cancelLabel, danger, opener, run, runningLabel, content, focus, check, mark }.
// content is a node shown under the lines, focus the control in it to start on, check() keeps the dialog open when it returns false,
// and mark is one more attribute for the host.
// With run(), the dialog stays open and cannot be closed until it settles, showing runningLabel beside a spinner.
// With content, a press outside does nothing, so typed words are not lost. Line breaks in a line are kept.
// say(message, tone) shows words in the open dialog, and is false when none is open. ui/banner.ts calls it,
// with `again` to show the words on the page once a running dialog has closed.
// The focus goes back to the opener, or to what took its place when the page drew it again.
interface PrrConfirmOptions {
  title?: unknown;
  lines?: unknown[] | null;
  warning?: unknown;              // why it cannot go ahead yet, drawn above the lines
  steps?: { title: string; items: string[] } | null;     // a numbered list under the lines, in a wider dialog
  footnote?: unknown;
  link?: { href: string; text: string } | null;   // a page with more detail, under the lines, in a new tab
  wide?: boolean;
  plain?: boolean;                // the confirm button is not green
  confirmLabel?: unknown;
  cancelLabel?: unknown;
  danger?: boolean;
  opener?: Element | null;
  run?: (() => unknown) | null;
  runningLabel?: unknown;
  content?: Node | null;
  focus?: HTMLElement | null;
  check?: (() => unknown) | null;
  mark?: string | null;
}
interface PrrConfirmReady { title: string; lines: string[]; warning: string; steps: { title: string; items: string[] } | null; footnote: string; link: { href: string; text: string } | null; wide: boolean; confirmLabel: string; cancelLabel: string; danger: boolean; plain: boolean; run: (() => unknown) | null; runningLabel: string; content: Node | null }
interface PrrConfirm {
  ask(given: PrrConfirmOptions): Promise<boolean>;
  say(message: string, tone?: 'success' | 'error', again?: () => void): boolean;
  mount(parent?: unknown, ctx?: unknown): { update(data?: PrrConfirmOptions | null): void; open(): Promise<boolean>; destroy(): void };
}
interface PrrUi { confirm: PrrConfirm }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const TITLE_ID = 'prr-confirm-title';
  const BODY_ID = 'prr-confirm-body';
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';
  const LIGHT = '--c-warn:#9a6700;--c-warn-bg:#fff8c5;--c-warn-border:#d4a72c66;--c-red:#cf222e;--c-danger:#d1242f;--c-fg:#1f2328;--c-muted:#59636e;--c-bg:#ffffff;--c-border:#d1d9e0;--c-btn:#f6f8fa;--c-btn-hover:#eff2f5;--c-btn-active:#e6eaef;--c-green:#1f883d;--c-green-hover:#1a7f37;--c-green-active:#197935;--c-red-hover:#a40e26;--c-red-active:#8b0820;--c-back:#1b1f2480;--c-focus:#0969da;--c-field:#ffffff;color-scheme:light;';
  const DARK = '--c-warn:#d29922;--c-warn-bg:#bb800926;--c-warn-border:#bb800966;--c-red:#b62324;--c-danger:#f85149;--c-fg:#f0f6fc;--c-muted:#9198a1;--c-bg:#151b23;--c-border:#3d444d;--c-btn:#212830;--c-btn-hover:#262c36;--c-btn-active:#2a313c;--c-green:#238636;--c-green-hover:#1f7a30;--c-green-active:#1c6a2e;--c-red-hover:#da3633;--c-red-active:#8e1519;--c-back:#010409cc;--c-focus:#4493f8;--c-field:#0d1117;color-scheme:dark;';
  const CSS = [
    ':host{all:initial;' + LIGHT + '}',
    ':host-context(html[data-color-mode="dark"]){' + DARK + '}',
    '@media (prefers-color-scheme:dark){:host-context(html[data-color-mode="auto"]),:host-context(html:not([data-color-mode])){' + DARK + '}}',
    'dialog{box-sizing:border-box;width:480px;max-width:calc(100% - 32px);max-height:calc(100% - 32px);margin:auto;padding:0;overflow:hidden;border-radius:var(--borderRadius-large, 12px);background:var(--overlay-bgColor,var(--bgColor-default,var(--c-bg)));color:var(--fgColor-default,var(--c-fg));border:1px solid var(--borderColor-default,var(--c-border));box-shadow:var(--shadow-floating-large,0 24px 48px #1f23283d);font:14px/1.5 ' + FONT + '}',
    'dialog::backdrop{background:var(--overlay-backdrop-bgColor,var(--c-back,#1b1f2480))}',
    'dialog[open]{display:flex;flex-direction:column}',
    '@media (max-width:767px) and (pointer:coarse){dialog{width:100%;max-width:100%;margin:auto 0 0;border-radius:var(--borderRadius-large, 12px) var(--borderRadius-large, 12px) 0 0}}',
    '.head{display:flex;align-items:flex-start;gap:var(--base-size-8, 8px);padding:var(--base-size-8, 8px) var(--base-size-8, 8px) var(--base-size-8, 8px) var(--base-size-16, 16px);border-bottom:1px solid var(--borderColor-muted,var(--c-border))}',
    'h2{flex:1;margin:0;padding:var(--base-size-8, 8px) 0;font-size:14px;font-weight:600;line-height:1.5;text-wrap:balance;overflow-wrap:anywhere}',
    'dialog.wide{width:640px}.body{text-wrap:pretty}.wide .body{display:flex;flex-direction:column;gap:var(--base-size-16, 16px)}.wide .body p{margin:0}',
    'h3{margin:0 0 var(--base-size-8, 8px);font-size:14px;font-weight:600;line-height:1.5}ol{margin:0;padding-left:var(--base-size-24, 24px)}li+li{margin-top:var(--base-size-8, 8px)}.body .footnote{color:var(--fgColor-muted,var(--c-muted));font-size:12px}',
    '.body{min-height:0;overflow:auto;padding:var(--base-size-16, 16px)}.body p{margin:0 0 var(--base-size-8, 8px);overflow-wrap:anywhere;white-space:pre-wrap}.body p:last-child{margin-bottom:0}',
    '.warning{display:flex;gap:var(--base-size-8, 8px);margin:0;padding:var(--base-size-12, 12px);border:1px solid var(--borderColor-attention-muted,var(--c-warn-border));border-radius:var(--borderRadius-medium, 6px);background:var(--bgColor-attention-muted,var(--c-warn-bg))}.warning svg{flex:none;margin-top:3px;fill:var(--fgColor-attention,var(--c-warn))}',
    '.note{margin:0;padding:0 var(--base-size-16, 16px) var(--base-size-16, 16px);overflow-wrap:anywhere}.note:empty{display:none}.note[data-tone="error"]{color:var(--fgColor-danger,var(--c-danger))}',
    'svg{fill:currentColor}',
    '.body a{color:var(--fgColor-accent,var(--c-focus))}.body a:focus-visible{outline:2px solid var(--focus-outlineColor,var(--c-focus));outline-offset:2px}',
    '.body ul.prr-commits{list-style:none;margin:0;padding:0}.prr-commit{display:flex;align-items:flex-start;gap:var(--base-size-12, 12px);padding:var(--base-size-8, 8px);margin-bottom:var(--base-size-8, 8px);border:1px solid var(--borderColor-default,var(--c-border));border-radius:var(--borderRadius-medium, 6px)}',
    '.prr-commit-text{flex:1;min-width:0;overflow-wrap:anywhere}.prr-commit a{color:var(--fgColor-default,var(--c-fg));text-decoration:none}.prr-commit-title{display:block;font-weight:600}.prr-commit-hash code{font-size:12px;color:var(--fgColor-accent,var(--c-focus))}.body p.prr-commit-description{color:var(--fgColor-muted,var(--c-muted))}',
    '.prr-commit-open{display:inline-flex;flex:none;align-items:center;gap:var(--base-size-4, 4px);padding:2px var(--base-size-8, 8px);border:1px solid var(--borderColor-default,var(--c-border));border-radius:var(--borderRadius-medium, 6px);font-size:12px}',
    '.tip{position:relative;display:inline-flex;flex:none}.tip-words{position:absolute;right:100%;top:50%;translate:0 -50%;margin-right:var(--base-size-4, 4px);padding:var(--base-size-4, 4px) var(--base-size-8, 8px);border-radius:var(--borderRadius-medium, 6px);background:var(--bgColor-emphasis,#25292e);color:var(--fgColor-onEmphasis,#fff);font-size:12px;white-space:nowrap;visibility:hidden}',
    '.tip:hover .tip-words,.tip:has(:focus-visible) .tip-words{visibility:visible}@media (forced-colors:active){.tip-words{border:1px solid CanvasText}}',
    '.foot{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:var(--base-size-12, 12px);padding:var(--base-size-16, 16px);border-top:1px solid var(--borderColor-muted,var(--c-border))}',
    '.fields{display:flex;flex-direction:column;gap:var(--base-size-16, 16px)}',
    '.field{display:flex;flex-direction:column;gap:var(--base-size-4, 4px)}.field[hidden]{display:none}',
    'label{display:flex;flex-direction:column;gap:var(--base-size-4, 4px);font-weight:600;overflow-wrap:anywhere}label[hidden]{display:none}',
    'input,select{box-sizing:border-box;width:100%;height:32px;padding:0 var(--base-size-8, 8px);border:1px solid var(--borderColor-default,var(--c-border));border-radius:var(--borderRadius-medium, 6px);background:var(--bgColor-default,var(--c-field));color:var(--fgColor-default,var(--c-fg));font:inherit;font-weight:400}',
    'select{padding-right:var(--base-size-12, 12px)}input[aria-invalid="true"],select[aria-invalid="true"]{border-color:var(--borderColor-danger-emphasis,var(--c-danger))}',
    'input:focus-visible,select:focus-visible{outline:2px solid var(--focus-outlineColor,var(--c-focus));outline-offset:-1px}',
    'small{color:var(--fgColor-muted,var(--c-muted));font-size:12px;font-weight:400}',
    '.error{margin:0;color:var(--fgColor-danger,var(--c-danger))}.error:empty{display:none}',
    'button{appearance:none;min-height:32px;padding:0 var(--base-size-12, 12px);border:1px solid var(--button-default-borderColor-rest,var(--c-border));border-radius:var(--borderRadius-medium, 6px);background:var(--button-default-bgColor-rest,var(--c-btn));color:var(--fgColor-default,var(--c-fg));font:inherit;font-weight:500;cursor:pointer}',
    'button:where(:not([aria-disabled="true"])):hover{background:var(--button-default-bgColor-hover,var(--c-btn-hover))}',
    'button:where(:not([aria-disabled="true"])):active{background:var(--button-default-bgColor-active,var(--c-btn-active))}',
    'button.x{display:inline-flex;align-items:center;justify-content:center;width:32px;padding:0;border-color:transparent;background:transparent;color:var(--fgColor-muted,var(--c-muted))}',
    // the rule above outranks the plain button's hover, so the invisible button has its own
    'button.x:where(:not([aria-disabled="true"])):hover{background:var(--control-transparent-bgColor-hover,#818b981a);color:var(--fgColor-default,var(--c-fg))}',
    'button.x:where(:not([aria-disabled="true"])):active{background:var(--control-transparent-bgColor-active,#818b9833);color:var(--fgColor-default,var(--c-fg))}',
    'button.go{border-color:var(--button-primary-borderColor-rest,transparent);background:var(--button-primary-bgColor-rest,var(--c-green));color:#fff}',
    'button.go:where(:not([aria-disabled="true"])):hover{background:var(--button-primary-bgColor-hover,var(--c-green-hover))}',
    'button.go:where(:not([aria-disabled="true"])):active{background:var(--button-primary-bgColor-active,var(--c-green-active))}',
    'button.go.danger{background:var(--bgColor-danger-emphasis,var(--c-red));color:#fff}',
    'button.go.danger:where(:not([aria-disabled="true"])):hover{background:color-mix(in srgb,var(--bgColor-danger-emphasis,var(--c-red)) 85%,black)}',
    'button.go.danger:where(:not([aria-disabled="true"])):active{background:color-mix(in srgb,var(--bgColor-danger-emphasis,var(--c-red)) 75%,black)}',
    'button[aria-disabled="true"]{opacity:.6;cursor:default}',
    '.spin{display:inline-block;box-sizing:border-box;width:14px;height:14px;margin-right:var(--base-size-8, 8px);vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .8s linear infinite}',
    '@keyframes spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.spin{animation:none}}',
    '.said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
    'button:focus-visible{outline:2px solid var(--focus-outlineColor,var(--c-focus));outline-offset:-2px}',
    'button.go:focus-visible{outline-offset:2px}'
  ].join('');

  function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string | null, text?: string | null) {
    const made = document.createElement(tag);
    if (className) made.className = className;
    if (text != null) made.textContent = text;
    return made;
  }

  function build(options: PrrConfirmReady) {
    const style = node('style', '', CSS);
    const dialog = node('dialog');
    if (!options.content || options.danger) dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-labelledby', TITLE_ID);
    if (options.wide) dialog.classList.add('wide');
    const title = node('h2', '', options.title);
    title.id = TITLE_ID;
    const body = node('div', 'body');
    // the warning and the lines describe the dialog; fields under them name themselves
    const lines = options.lines.map((line) => node('p', '', line));
    if (options.warning) {
      const warning = node('div', 'warning');
      warning.append(UI.kit.icon('alert'), node('span', '', options.warning));
      lines.unshift(warning);
    }
    if (options.steps) {
      const steps = node('div'), list = node('ol');
      list.append(...options.steps.items.map((item) => node('li', '', item)));
      steps.append(node('h3', '', options.steps.title), list);
      lines.push(steps);
    }
    if (options.link) {
      const more = node('p'), anchor = node('a', '', options.link.text);
      anchor.href = options.link.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener';
      more.append(anchor);
      lines.push(more);
    }
    if (options.footnote) lines.push(node('p', 'footnote', options.footnote));
    const described = lines.map((made, at) => { made.id = BODY_ID + '-' + at; body.appendChild(made); return made.id; });
    if (described.length) dialog.setAttribute('aria-describedby', described.join(' '));
    if (options.content) body.appendChild(options.content);
    const { button, icon } = UI.kit;
    const cancel = button(options.cancelLabel, { class: 'no' });
    cancel.autofocus = true;
    const go = button(options.confirmLabel, { class: options.danger ? 'go danger' : options.plain ? '' : 'go' });
    const foot = node('div', 'foot');
    foot.append(cancel, go);
    const said = node('span', 'said');
    said.setAttribute('role', 'status');
    // both are there before they have words, so a screen reader hears the change
    const notes = { success: node('p', 'note'), error: node('p', 'note') };
    notes.success.setAttribute('role', 'status');
    notes.error.setAttribute('role', 'alert');
    notes.error.dataset.tone = 'error';
    const close = button(icon('x'), { class: 'x', 'aria-label': 'Close' });
    const head = node('div', 'head');
    const anchor = node('span', 'tip'), tip = node('span', 'tip-words');
    tip.textContent = 'Close';
    tip.setAttribute('aria-hidden', 'true');
    anchor.append(close, tip);
    head.append(title, anchor);
    dialog.append(head, body, notes.success, notes.error, foot, said);
    return { style, dialog, close, cancel, go, said, notes };
  }

  interface Shown { host: HTMLElement; key: string; say(message: string, tone: 'success' | 'error', again?: () => void): void }
  let open: Shown | null = null;

  // everything around an element, out through shadow roots, closed ones too
  function above(from: Element) {
    const found: Element[] = [];
    for (let at: Element | null = from; at && at !== document.body; at = at.parentElement ?? (at.getRootNode() as ShadowRoot).host ?? null) if (at !== from) found.push(at);
    return found;
  }

  const holds = (target: HTMLElement) => (target.getRootNode() as Document | ShadowRoot).activeElement === target;
  function take(target: HTMLElement | null) {
    if (!target || !target.isConnected) return false;
    UI.kit.returnFocus(target);
    return holds(target);
  }

  // the opener, or its twin where the page drew it again, or the menu that holds it, or the nearest thing around it
  function giveBack(opener: HTMLElement, trail: Element[]) {
    if (take(opener)) return;
    const names = ['id', 'data-act', 'data-at', 'data-prr-action', 'aria-label'].filter((name) => opener.getAttribute(name));
    const twin = names.length ? opener.localName + '[' + names[0] + '="' + root.CSS.escape(opener.getAttribute(names[0]!)!) + '"]' : '';
    for (const around of trail.filter((one) => one.isConnected) as HTMLElement[]) {
      if (twin && take(around.querySelector<HTMLElement>(twin))) return;
      if (take(around.querySelector<HTMLElement>('[aria-haspopup="menu"][aria-controls="' + root.CSS.escape(opener.closest('[role="menu"]')?.id || '-') + '"]'))) return;
    }
    const near = trail.find((one) => one.isConnected && one.getClientRects().length) as HTMLElement | undefined;
    if (!near || take(near) || near.hasAttribute('tabindex')) return;
    near.setAttribute('tabindex', '-1');
    near.addEventListener('blur', () => near.removeAttribute('tabindex'), { once: true });
    near.focus({ preventScroll: true });
  }

  function ask(given: PrrConfirmOptions) {
    const options: PrrConfirmReady = {
      title: String(given.title ?? 'Run an agent review of this pull request?'),
      lines: (given.lines ?? []).map(String),
      warning: given.warning ? String(given.warning) : '',
      steps: given.steps ?? null,
      footnote: given.footnote ? String(given.footnote) : '',
      link: given.link ?? null,
      wide: given.wide === true || !!given.steps,
      confirmLabel: String(given.confirmLabel ?? 'Run agent review'),
      cancelLabel: String(given.cancelLabel ?? 'Cancel'),
      danger: given.danger === true,
      plain: given.plain === true,
      run: typeof given.run === 'function' ? given.run : null,
      runningLabel: given.runningLabel ? String(given.runningLabel) : '',
      content: given.content ?? null
    };
    const opener = (given.opener ?? document.activeElement) as HTMLElement | null;
    const canFocus = opener ? typeof opener.focus === 'function' && opener !== document.body : false;
    const trail = canFocus ? above(opener!) : [];
    // a second press before the first dialog drew asks nothing new
    if (open && open.host.isConnected && open.key === options.title + '\n' + options.lines.join('\n')) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const host = document.createElement('div');
      host.setAttribute('data-prr-confirm', 'open');
      host.setAttribute('data-prr-dialog', [options.title].concat(options.warning || [], options.lines).join(' | '));
      if (given.mark) host.setAttribute(given.mark, '');
      const shadow = host.attachShadow({ mode: 'closed' });
      const parts = build(options);
      shadow.append(parts.style, parts.dialog);
      let finished = false, running = false;
      const later: (() => void)[] = [];
      const shown: Shown = { host, key: options.title + '\n' + options.lines.join('\n'), say(message, tone, again) {
        // a running dialog is about to close, so its words wait for the page
        if (running) { if (again) later.push(again); return; }
        const { success, error } = parts.notes;
        success.textContent = error.textContent = '';
        setTimeout(() => { parts.notes[tone].textContent = message; }, 50);
      } };
      // GitHub changes pages without loading again: a question about the page you left is cancelled
      const where = () => (root.location ? root.location.pathname : '');
      const asked = where();
      const watching = setInterval(() => { if (where() !== asked) dismiss(); }, 200);

      function finish(answer: boolean) {
        if (finished) return;
        finished = true;
        clearInterval(watching);
        if (parts.dialog.open) parts.dialog.close();
        host.remove();
        if (open === shown) open = null;
        if (canFocus) giveBack(opener!, trail);
        later.forEach((again) => again());
        resolve(answer);
      }
      const dismiss = () => { if (!running) finish(false); };

      [parts.cancel, parts.close].forEach((button) => button.addEventListener('click', dismiss));
      async function accept(event: Event) {
        if (!event.isTrusted || running || (given.check && !given.check())) return;
        if (options.run) {
          running = true;
          // aria-disabled, so the focus stays where it is
          [parts.close, parts.cancel, parts.go].forEach((button) => button.setAttribute('aria-disabled', 'true'));
          const label = options.runningLabel || options.confirmLabel;
          parts.go.replaceChildren(node('span', 'spin'), document.createTextNode(label));
          (parts.go.firstChild as Element).setAttribute('aria-hidden', 'true');
          parts.said.textContent = label;
          try { await options.run(); } catch (e) { /* the caller's run() says what failed */ }
        }
        finish(true);
      }
      parts.go.addEventListener('click', accept);
      // Enter in a field does what the main button does
      parts.dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && (event.target as Element).tagName === 'INPUT') { event.preventDefault(); accept(event); } });
      // Escape
      parts.dialog.addEventListener('cancel', (event) => { event.preventDefault(); dismiss(); });
      // a second Escape in a row cannot be cancelled: the browser closes the dialog, so a running one opens again
      parts.dialog.addEventListener('close', () => { if (finished) return; if (running) { parts.dialog.showModal(); parts.go.focus(); } else finish(false); });
      // Enter held down on the opener would go on to press Cancel
      parts.dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.repeat) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
      // a press outside the box lands on the dialog element itself, as its backdrop. The second half of a double click
      // on the opener lands there too, and is not a wish to close
      parts.dialog.addEventListener('mousedown', (event) => {
        const box = parts.dialog.getBoundingClientRect();
        const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
        if (event.target === parts.dialog && outside && !options.content && event.detail < 2) dismiss();
      });
      parts.dialog.addEventListener('keydown', (event) => event.stopPropagation());
      document.body.appendChild(host);
      open = shown;
      parts.dialog.showModal();
      (given.focus ?? parts.cancel).focus();
    });
  }

  UI.confirm = {
    ask,
    say(message, tone = 'success', again) {
      if (!open || !open.host.isConnected) return false;
      open.say(message, tone, again);
      return true;
    },
    mount() {
      let held: PrrConfirmOptions = {};
      return { update(data?: PrrConfirmOptions | null) { held = data ?? {}; }, open() { return ask(held); }, destroy() {} };
    }
  };
})(self);
