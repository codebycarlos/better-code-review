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
  PRR.isOff = () => (flag.on !== true ? true : gate.closed);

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
