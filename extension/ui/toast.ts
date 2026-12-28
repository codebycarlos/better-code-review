// The confirmation of something just done, bottom left on the extension's own pages: the one way they say it.
// Success goes by itself, and waits while the pointer or focus is on it. An error stays until it is closed.
// What stays true (a field's problem, what the helper lacks) is written inline by the page, not here.
// While a dialog of ours is open the page behind it is inert, so the dialog says the words itself.
// Styles are in ui/base.css.
type PrrToastTone = 'success' | 'error';
interface PrrUi { toast: { show(message: string, tone?: PrrToastTone): void } }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.toast) return;
  const SHOWN = 5000, PER_LETTER = 80;
  interface Toast { box: HTMLElement; text: HTMLElement; timer: number; from: HTMLElement | null }
  let host: HTMLElement | null = null;
  let toasts: Record<PrrToastTone, Toast> = null!;

  function close(toast: Toast) {
    clearTimeout(toast.timer);
    // focus on the close button would otherwise fall to the top of the page
    const held = toast.box.contains(document.activeElement);
    delete toast.box.dataset.open;
    toast.text.textContent = '';
    if (held && toast.from && toast.from.isConnected) toast.from.focus();
  }

  function wait(toast: Toast) {
    clearTimeout(toast.timer);
    if (toast.box.dataset.tone === 'error' || !toast.box.dataset.open) return;
    toast.timer = window.setTimeout(() => close(toast), Math.max(SHOWN, toast.text.textContent!.length * PER_LETTER));
  }

  // Both are in the page before there is anything to say: a screen reader hears only a change to a region it knows.
  function make(tone: PrrToastTone): Toast {
    const { el, icon } = UI.kit;
    const text = el('p', { class: 'prrui-toast-text', role: tone === 'error' ? 'alert' : 'status', 'aria-atomic': 'true' });
    const shut = UI.kit.button(icon('x'), { class: 'prrui-toast-close', 'aria-label': 'Dismiss' });
    const mark = el('span', { class: 'prrui-toast-icon' }, icon(tone === 'error' ? 'alert' : 'check'));
    const box = el('div', { class: 'prrui-toast', 'data-tone': tone }, mark, text, UI.kit.tip(shut, 'Dismiss'));
    const toast: Toast = { box, text, timer: 0, from: null };
    let over = false;
    const hold = () => clearTimeout(toast.timer);
    const release = () => { if (!over && !box.contains(document.activeElement)) wait(toast); };
    box.addEventListener('pointerenter', () => { over = true; hold(); });
    box.addEventListener('pointerleave', () => { over = false; release(); });
    box.addEventListener('focusin', (event) => { hold(); if (event.relatedTarget && !box.contains(event.relatedTarget as Node)) toast.from = event.relatedTarget as HTMLElement; });
    box.addEventListener('focusout', (event) => { if (!box.contains(event.relatedTarget as Node)) { if (!over) wait(toast); } });
    box.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(toast); });
    shut.addEventListener('click', () => close(toast));
    return toast;
  }

  function mount() {
    if (host && host.isConnected) return;
    toasts = { error: make('error'), success: make('success') };
    host = UI.kit.el('div', { class: 'prrui-toasts' }, toasts.error.box, toasts.success.box);
    document.body.append(host);
  }

  function show(message: string, tone: PrrToastTone = 'success') {
    if (UI.confirm && UI.confirm.say(message, tone)) return;
    mount();
    // what has now worked takes the old failure with it
    if (tone === 'success') close(toasts.error);
    const toast = toasts[tone];
    const write = () => { toast.box.dataset.open = 'true'; toast.text.textContent = message; wait(toast); };
    // the same words again are not a change, so they are taken out first
    if (toast.text.textContent === message) { toast.text.textContent = ''; setTimeout(write, 50); }
    else write();
  }

  UI.toast = { show };
  if (UI.kit && typeof document !== 'undefined' && document.body) mount();
})(self);
