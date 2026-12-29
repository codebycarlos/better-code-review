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
  const OURS = '[class^="prr-"], [class*=" prr-"], [id^="prr-"], [data-prr-ui], [data-prr-confirm], [data-prr-chip]';
  let said: HTMLElement | null = null;
  function stale(event: Event) {
    if (event.type === 'keydown' && !['Enter', ' '].includes((event as KeyboardEvent).key)) return;
    if (!event.composedPath().some((node) => node instanceof Element && node.matches(OURS)) || !S.gone()) return;
    if (event.type !== 'input') { event.preventDefault(); event.stopImmediatePropagation(); }
    if (said && said.isConnected) return;
    said = updated();
    document.body.appendChild(said);
  }

  // A warning banner built here from plain elements: this older copy can no longer count on the rest of the extension.
  // Nothing in it has a prr- class or id, so pressing it is not seen as using what was left behind.
  const ALERT = 'M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z';
  const CROSS = 'M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z';
  function updated() {
    const style = <T extends HTMLElement | SVGElement>(node: T, css: string) => { node.style.cssText = css; return node; };
    const svg = (d: string, css: string) => {
      const NS = 'http://www.w3.org/2000/svg';
      const node = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
      Object.entries({ viewBox: '0 0 16 16', width: '16', height: '16', fill: 'currentColor', 'aria-hidden': 'true' }).forEach(([k, v]) => node.setAttribute(k, v));
      path.setAttribute('d', d);
      node.appendChild(path);
      return style(node, css);
    };
    const muted = 'var(--bgColor-attention-muted,#fff8c5)';
    const box = style(document.createElement('div'), 'position:fixed;left:16px;bottom:16px;z-index:2147483647;box-sizing:border-box;display:flex;align-items:flex-start;gap:8px;'
      + 'width:440px;max-width:calc(100vw - 32px);padding:8px 8px 8px 12px;border:1px solid var(--borderColor-attention-muted,#d4a72c66);border-radius:6px;'
      + 'background:linear-gradient(' + muted + ',' + muted + ') var(--bgColor-default,#fff);color:var(--fgColor-default,#1f2328);'
      + 'font:14px/20px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif');
    box.setAttribute('role', 'alert');
    box.setAttribute('data-prr-gone', '');
    const words = style(document.createElement('span'), 'flex:1;min-width:0;padding:4px 0');
    words.textContent = 'Better Code Review was updated. Refresh this page to keep using it.';
    const button = 'flex:none;height:28px;margin:0;font:inherit;border-radius:6px;cursor:pointer;';
    const refresh = style(document.createElement('button'), button + 'padding:0 12px;font-size:12px;font-weight:500;color:var(--fgColor-default,#1f2328);'
      + 'background:var(--button-default-bgColor-rest,#f6f8fa);border:1px solid var(--button-default-borderColor-rest,#d1d9e0)');
    refresh.type = 'button';
    refresh.textContent = 'Refresh';
    refresh.addEventListener('click', () => location.reload());
    const close = style(document.createElement('button'), button + 'display:inline-flex;align-items:center;justify-content:center;width:28px;padding:0;color:var(--fgColor-muted,#59636e);background:none;border:0');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss');
    close.appendChild(svg(CROSS, ''));
    close.addEventListener('click', () => box.remove());
    box.addEventListener('keydown', (event) => { if (event.key === 'Escape') box.remove(); });
    box.append(svg(ALERT, 'flex:none;margin-top:6px;color:var(--fgColor-attention,#9a6700)'), words, refresh, close);
    return box;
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
