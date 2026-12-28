// A line in GitHub's Submit review dialog, and only there: the anchor asks for the dialog's review choices, so an inline comment
// (a dialog with a text box too) never gets it. It never presses Submit review and never touches GitHub's controls.
interface Prr { submit: { check(): Promise<void> } }
(function (PRR) {
  'use strict';
  if (PRR.submit) return;
  const A = PRR.anchors, S = A.submit;
  const html = document.documentElement;
  const API = (PRR.submit = {} as Prr['submit']);

  function state(name: string, detail?: object) {
    html.dataset.prrSubmitState = name;
    if (detail) html.dataset.prrSubmitDetail = JSON.stringify(detail); else delete html.dataset.prrSubmitDetail;
  }
  state('idle');

  // the dialog's own summary box, never a text box outside the dialog
  function boxOf(dialog: Element) {
    const box = S.box(dialog);
    return [!!box, box ? dialog.contains(box) : false].every(Boolean) ? box : null;
  }

  // GitHub's dialog gives its children no inset of their own, so a line added between them takes the review choices' inset
  // and keeps 8px (Primer) clear of whatever is drawn above it. Measured, as GitHub's class names change.
  const GAP = 8;
  function space(dialog: Element, host: HTMLElement) {
    const radio = dialog.querySelector('input[type="radio"]')?.getBoundingClientRect(), at = host.getBoundingClientRect();
    if (!radio?.width || !at.width) return;
    const had = (side: 'marginLeft' | 'marginTop') => parseFloat(host.style[side]);
    const left = had('marginLeft') || 0, top = Number.isNaN(had('marginTop')) ? GAP : had('marginTop');
    const above = host.previousElementSibling;
    const bottoms = (above ? [above, ...Array.from(above.querySelectorAll('*'))] : []).map((n) => n.getBoundingClientRect()).filter((r) => r.width > 1 && r.height > 1).map((r) => r.bottom);
    const side = Math.max(0, Math.round(radio.left - at.left + left)) + 'px';
    const down = (bottoms.length ? Math.max(GAP, Math.ceil(Math.max(...bottoms) + GAP - at.top + top)) : GAP) + 'px';
    if (host.style.marginLeft !== side) host.style.marginLeft = host.style.marginRight = side;
    if (host.style.marginTop !== down) host.style.marginTop = down;
    const next = host.nextElementSibling;
    const tops = (next ? [next, ...Array.from(next.querySelectorAll('*'))] : []).map((n) => n.getBoundingClientRect()).filter((r) => r.width > 1 && r.height > 1).map((r) => r.top);
    const foot = parseFloat(host.style.marginBottom);
    const under = (tops.length ? Math.max(GAP, Math.ceil(GAP - (Math.min(...tops) - at.bottom) + (Number.isNaN(foot) ? GAP : foot))) : GAP) + 'px';
    if (host.style.marginBottom !== under) host.style.marginBottom = under;
  }

  // needs no AI review: only your own statuses
  let improveHost: Element | null = null, improveWords: string | null = '';
  function improveLine(dialog: Element) {
    const data = PRR.block ? PRR.block.state().data : null;
    const statuses = data ? data.comments.filter((r) => r.pending && r.mine).map((r) => PRR.block.statusOf(data, r)) : [];
    const count = (status: string) => statuses.filter((s) => s === status).length;
    const made = self.PRRUI.submitCheck.build({ pending: statuses.length, ready: count('ready'), improve: count('improve') });
    const words = made ? made.root.textContent : '';
    const had = dialog.querySelector('.prr-submit-check-host');
    if (had && had === improveHost && improveWords === words) { space(dialog, had as HTMLElement); return; }
    if (had) had.remove();
    const box = made ? boxOf(dialog) : null;
    if (!box) return;
    improveHost = self.PRRUI.shadow('div', 'prr-submit-check-host', made!.root).host;
    improveWords = words;
    S.helpAfter(dialog, box).insertAdjacentElement('afterend', improveHost!);
    space(dialog, improveHost as HTMLElement);
  }

  function check() {
    const ctx = A.pageContext();
    const dialog = ctx ? S.dialog().elements[0] : null;
    if (!dialog) { state('idle'); return; }
    improveLine(dialog);
    state('open');
  }

  async function pass() {
    try { check(); } catch (e) { state('message', { error: String(e).slice(0, 120) }); }
  }
  const schedule = () => PRR.loop.schedule();
  document.addEventListener('toggle', (e) => { if (S.togglesInPlace(e.target as Element)) schedule(); }, true);
  API.check = pass;
  PRR.loop.register('submit', pass, { surfaces: ['submit help'], stamp: 'prrSubmit' });
})(self.PRR);
