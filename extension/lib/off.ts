// What the content scripts see of the switch. While it is off, or before its flag is read, no page is a pull request page:
// isOff() is true and the anchors' pageContext() returns null.
// Every loop tests one of the two first, so it draws nothing, asks the helper nothing and removes what it drew.
interface PrrGate { closed: boolean; layout: string; state: string; detail: string }
interface Prr {
  flag: { on: boolean | null };
  gate: PrrGate;
  isOff(): boolean;
  wake(): void;
}
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).isOff) return;
  const S = self.PRR_SWITCH, A = PRR.anchors;
  const flag = (PRR.flag = { on: S.value });          // on: null until the flag is read, then true or false
  const gate = (PRR.gate = { closed: false, layout: 'none', state: '', detail: '' });
  PRR.isOff = () => (flag.on !== true || S.gone() ? true : gate.closed);

  // What an older copy of the extension left on the page looks usable and is not: using it says to refresh.
  const OURS = '[class^="prr-"], [class*=" prr-"], [id^="prr-"], [data-prr-ui], [data-prr-confirm], [data-prr-chip], [data-prr-checks]';
  let said: HTMLElement | null = null;
  function stale(event: Event) {
    if (event.type === 'keydown' && !['Enter', ' '].includes((event as KeyboardEvent).key)) return;
    if (!event.composedPath().some((node) => node instanceof Element && node.matches(OURS)) || !S.gone()) return;
    if (event.type !== 'input') { event.preventDefault(); event.stopImmediatePropagation(); }
    if (said && said.isConnected) return;
    said = document.createElement('div');
    said.setAttribute('role', 'alert');
    said.setAttribute('data-prr-gone', '');
    said.textContent = 'Better Code Review was updated. Refresh this page to keep using it.';
    Object.assign(said.style, { position: 'fixed', left: '16px', bottom: '16px', zIndex: '2147483647', maxWidth: '360px', padding: '12px 16px', borderRadius: '6px',
      border: '1px solid var(--borderColor-attention-emphasis,#9a6700)', background: 'var(--bgColor-default,#fff)', color: 'var(--fgColor-default,#1f2328)', fontSize: '14px' });
    document.body.appendChild(said);
  }
  ['click', 'keydown', 'input'].forEach((type) => window.addEventListener(type, stale, true));

  const pageContext = A.pageContext;
  A.pageContext = () => (PRR.isOff() ? null : pageContext());

  // every loop runs again, after its usual debounce, when an element that is not its own is added to the page:
  // a throwaway element wakes them all
  const wake = (PRR.wake = function () {
    if (!document.body) return;
    const node = PRR.el('span');
    node.hidden = true;
    node.setAttribute('data-prr-switch', '');
    document.body.appendChild(node);
    node.remove();
  });
  function set(on: boolean) {
    if (on === flag.on) return;
    flag.on = on;
    if (PRR.loop) PRR.loop.schedule();
    wake();
  }
  S.watch(set);
  S.ready.then((on) => { if (flag.on === null) set(on); });
})(self.PRR);
