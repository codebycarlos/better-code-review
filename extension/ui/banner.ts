// Banners for what has just happened on the extension's own pages.
// - A banner sits under the section or control that acted, and stays until it is closed.
// - A small success is said by the button that did it instead.
// - A field's problem, or what the helper lacks, is written inline by the page.
// - While a dialog of ours is open the page behind it is inert, so the dialog says the words.
// - The markup is ui/notice.js's, and the styles are in ui/base.css.
type PrrBannerTone = 'success' | 'error' | 'info';
interface PrrBanner {
  show(message: string, tone: PrrBannerTone, place: HTMLElement): void;
  done(button: HTMLElement | null, word: string, place: HTMLElement): void;
  clear(place: HTMLElement): void;
}
interface PrrUi { banner: PrrBanner }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.banner) return;
  const SHOWN = 2000;
  const CONTROL = 'button, select, input, textarea, a[href], summary';
  let live: Record<'status' | 'alert', HTMLElement> | null = null;
  const faces = new WeakMap<HTMLElement, { nodes: Node[]; timer: number }>();
  const froms = new WeakMap<Element, HTMLElement>();

  const seen = (node: Element) => node.isConnected && node.getClientRects().length > 0;

  // Both are in the page before there is anything to say: a screen reader hears only a change to a region it knows.
  function mount() {
    if (live && live.status.isConnected) return live;
    const { el } = UI.kit;
    live = { status: el('div', { class: 'prrui-sr', role: 'status' }), alert: el('div', { class: 'prrui-sr', role: 'alert' }) };
    document.body.append(live.status, live.alert);
    return live;
  }

  // emptied first, as the same words again are not a change
  function announce(words: string, role: 'status' | 'alert') {
    const regions = mount();
    regions.status.textContent = regions.alert.textContent = '';
    setTimeout(() => { regions[role].textContent = words; }, 50);
  }

  function close(box: HTMLElement) {
    // focus on the close button would otherwise fall to the top of the page
    const held = box.contains(document.activeElement);
    const place = box.parentElement!, from = froms.get(box);
    box.remove();
    if (!held) return;
    const near = from && seen(from) ? from : [place, place.parentElement!].flatMap((at) => [...at.querySelectorAll<HTMLElement>(CONTROL)]).find(seen);
    if (near) near.focus();
  }

  const shown = (place: HTMLElement) => place.querySelector<HTMLElement>(':scope > .prr-banner');
  function clear(place: HTMLElement) {
    const box = shown(place);
    if (box) close(box);
  }

  function show(message: string, tone: PrrBannerTone, place: HTMLElement) {
    if (UI.confirm && UI.confirm.say(message, tone === 'error' ? 'error' : 'success', () => show(message, tone, place))) return;
    clear(place);
    const box: HTMLElement = UI.notice.build({ tone, text: message, action: { label: 'Dismiss', onSelect: () => close(box) } }).root;
    // the regions above do the announcing, so the words are not read twice
    box.removeAttribute('role');
    box.classList.add('prr-banner');
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body) froms.set(box, active);
    box.addEventListener('focusin', (event) => { const was = event.relatedTarget as HTMLElement | null; if (was && !box.contains(was)) froms.set(box, was); });
    box.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(box); });
    place.append(box);
    announce(message, tone === 'error' ? 'alert' : 'status');
  }

  // The button says it for a moment, then has its own words back. With no button on screen, a banner says it.
  function done(button: HTMLElement | null, word: string, place: HTMLElement) {
    if (UI.confirm && UI.confirm.say(word + '.', 'success', () => done(button, word, place))) return;
    if (!button || !seen(button)) { show(word + '.', 'success', place); return; }
    // a success also clears the old failure
    if (shown(place)?.classList.contains('prr-error')) clear(place);
    const was = faces.get(button);
    if (was) clearTimeout(was.timer);
    const nodes = was ? was.nodes : [...button.childNodes];
    // the shorter word must not move what is beside the button
    if (!was) button.style.minWidth = button.getBoundingClientRect().width + 'px';
    button.replaceChildren(UI.kit.icon('check'), ' ' + word);
    faces.set(button, { nodes, timer: window.setTimeout(() => { button.replaceChildren(...nodes); button.style.minWidth = ''; faces.delete(button); }, SHOWN) });
    announce(word, 'status');
  }

  UI.banner = { show, done, clear };
  if (UI.kit && typeof document !== 'undefined' && document.body) mount();
})(self);
