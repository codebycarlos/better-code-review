// Help in GitHub's Submit review dialog, and only there: the anchor asks for the dialog's review choices, so an inline comment
// (a dialog with a text box too) never gets it, and each pass removes any help found outside the open dialog.
// It never presses Submit review and never touches a review type: the only thing it does to GitHub's controls is fill the empty
// summary box, and only when the reviewer presses "Insert AI summary". It then reads the box back and says so only when the
// text is there; when the page put the box back, it offers "Copy summary". data-prr-submit-state on <html> says what happened.
interface PrrLoadReply { ok?: boolean; summary?: unknown; review?: { summary?: unknown } | null }
interface Prr { submit: { check(): Promise<void> } }
(function (PRR) {
  'use strict';
  if (PRR.submit) return;
  const A = PRR.anchors, S = A.submit;
  const html = document.documentElement;
  const HELP = 'prr-submit-help';
  const SETTLE_MS = 300;
  const READ_BACK_MS = 150;
  const CACHE_MS = 60000;
  const info = new WeakMap<Element, { verified: boolean | null }>();
  // per help element: the box it fills and its parts, and what pressing its button came to ('filled' or 'insert-failed')
  const drawn = new WeakMap<Element, { box: HTMLTextAreaElement; press: HTMLElement }>(), outcome = new WeakMap<Element, string>();
  const API = (PRR.submit = {} as Prr['submit']);
  let cache: { key: string; at: number; reply: PrrLoadReply | null } = { key: '', at: 0, reply: null }, running = false, again = false;

  function state(name: string, detail?: object) {
    html.dataset.prrSubmitState = name;
    if (detail) html.dataset.prrSubmitDetail = JSON.stringify(detail); else delete html.dataset.prrSubmitDetail;
  }
  state('idle');

  async function reviewFor(ctx: PrrPageCtx) {
    const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    const fresh = [cache.key === key, Date.now() - cache.at < CACHE_MS].every(Boolean);
    if (fresh) return cache.reply;
    let reply = null;
    try {
      reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: A.head() });
    } catch (e) { reply = null; }
    const good = reply ? reply.ok === true : false;
    cache = { key, at: Date.now(), reply: good ? reply : null };
    return cache.reply;
  }

  const owned = new Map<string, boolean>();
  let early = '';

  // asked before the dialog opens, so the help is there with it. A failed read is not kept: the dialog asks again.
  async function loadEarly(ctx: PrrPageCtx) {
    const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    if (early === key) return;
    early = key;
    if (!(await reviewFor(ctx))) { if (cache.key === key && !cache.reply) cache.key = ''; return; }
    await ownPull(ctx);
  }

  async function ownPull(ctx: PrrPageCtx) {
    const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    if (owned.has(key)) return owned.get(key);
    let reply = null;
    try {
      reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.ROW_OP ?? 'row.op', op: PRR.contract.op.GITHUB_INFO, fields: { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr } });
    } catch (e) { reply = null; }
    if (!reply || reply.ok !== true) return false;
    owned.set(key, reply.own === true);
    return reply.own === true;
  }

  function summaryOf(reply: PrrLoadReply) {
    const own = reply.review ? reply.review.summary : '';
    const given = typeof own === 'string' ? own : '';
    const text = given ? given : reply.summary;
    return PRR.clean(typeof text === 'string' ? text : '', 6000);
  }

  // the dialog's own summary box, never a text box outside the dialog
  function boxOf(dialog: Element) {
    const box = S.box(dialog);
    return [!!box, box ? dialog.contains(box) : false].every(Boolean) ? box : null;
  }

  // the throwaway element: does GitHub's own redraw leave an addition at the help's place alone (U2)
  async function survives(before: Element) {
    const probe = document.createElement('span');
    probe.hidden = true;
    probe.setAttribute('data-prr-probe', '1');
    const parent = before.parentNode;
    before.insertAdjacentElement('beforebegin', probe);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    const kept = [probe.isConnected, probe.parentNode === parent].every(Boolean);
    probe.remove();
    return kept;
  }

  function fill(box: HTMLTextAreaElement, text: string) {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const lines = (text: string) => String(text).replace(/\r\n?/g, '\n');
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  function build(dialog: Element, box: HTMLTextAreaElement, summary: string, own: boolean) {
    const made = self.PRRUI.submitCheck.help({ own });
    const { press, hint, copy, status } = made;
    const wrap = self.PRRUI.shadow('div', HELP, made.root).host;
    const empty = () => box.value.trim() === '';
    const refresh = () => {
      press.hidden = ![!!summary, empty()].every(Boolean);
      hint.hidden = press.hidden;
      wrap.hidden = [press.hidden, copy.hidden, !made.note, !status.textContent].every(Boolean);
    };
    refresh();
    box.addEventListener('input', refresh);
    const say = (text: string, name: string) => { status.textContent = text; outcome.set(wrap, name); state(name); refresh(); };
    press.addEventListener('click', async (e) => {
      if (![e.isTrusted, empty()].every(Boolean)) return;
      // the box the help was built for has left the dialog: the next pass draws the help again for the one that is there
      if (![box.isConnected, dialog.contains(box), dialog.contains(wrap)].every(Boolean)) { schedule(); return; }
      fill(box, summary);
      box.focus();
      // a box the page controls can show the text and put its own back a moment later, so the box is read once it has settled
      await wait(READ_BACK_MS);
      if (lines(box.value) === lines(summary)) { copy.hidden = true; say('Inserted. Nothing was submitted.', 'filled'); return; }
      copy.hidden = false;
      say('Could not insert the summary. Use Copy summary.', 'insert-failed');
    });
    copy.addEventListener('click', async (e) => {
      if (!e.isTrusted) return;
      let done = true;
      try { await navigator.clipboard.writeText(summary); } catch (err) { done = false; }
      status.textContent = done ? 'Copied. Paste it into the box below.' : 'Could not copy the summary.';
    });
    drawn.set(wrap, { box, press });
    return wrap;
  }

  // Help anywhere but in the open Submit review dialog is removed: none is drawn there, and a dialog GitHub closed or drew again leaves none behind.
  function sweep(dialog: Element | null | undefined) {
    document.querySelectorAll('.' + HELP).forEach((node) => { if (!(dialog ? dialog.contains(node) : false)) node.remove(); });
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
    const statuses = data ? data.comments.filter((r) => r.pending && r.mine).map((r) => (data.data[r.node_id] || {}).status) : [];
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

  async function check() {
    const ctx = A.pageContext();
    const dialog = ctx ? S.dialog().elements[0] : null;
    sweep(dialog);
    if (!dialog) { state('idle'); if (ctx) loadEarly(ctx); return; }
    if (!info.has(dialog)) info.set(dialog, { verified: null });
    const mine = info.get(dialog)!;
    improveLine(dialog);
    const reply = await reviewFor(ctx!);
    if (!reply) { state('no-review'); return; }
    const own = await ownPull(ctx!);
    const box = dialog.isConnected ? boxOf(dialog) : null;
    if (!box) { state('no-box'); return; }
    if (mine.verified === null) mine.verified = await survives(S.helpAfter(dialog, box));
    if (!mine.verified) { state('unverified', { reason: 'GitHub removed the throwaway element' }); return; }
    // the page moved on while this waited: the dialog closed, or is no longer the Submit review dialog, or its box was drawn again
    const still = [dialog.isConnected, box.isConnected, dialog.contains(box), S.dialog().elements[0] === dialog].every(Boolean);
    if (!still) { schedule(); return; }
    const summary = summaryOf(reply);
    let wrap = dialog.querySelector('.' + HELP);
    // help built for a box GitHub has since replaced fills nothing: it is drawn again for the box that is there
    if (wrap && drawn.get(wrap)?.box !== box) { wrap.remove(); wrap = null; }
    if (!wrap) {
      const before = S.helpAfter(dialog, box);
      if (![before !== dialog, dialog.contains(before)].every(Boolean)) { state('no-box'); return; }
      wrap = build(dialog, box, summary, own!);
      // never above a box being typed in: it would move under the reviewer
      before.insertAdjacentElement((box.getRootNode() as Document | ShadowRoot).activeElement === box ? 'afterend' : 'beforebegin', wrap);
    }
    space(dialog, wrap as HTMLElement);
    const detail = { summary: !!summary };
    const came = outcome.get(wrap);
    if (came) { state(came, detail); return; }
    const shown = !drawn.get(wrap!)!.press.hidden;
    state(shown ? 'offered' : (summary ? 'box-has-text' : 'no-summary'), detail);
  }

  async function pass() {
    if (running) { again = true; return; }
    running = true;
    try { await check(); } catch (e) { state('message', { error: String(e).slice(0, 120) }); } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }
  const schedule = () => PRR.loop.schedule();
  document.addEventListener('toggle', (e) => { if (S.togglesInPlace(e.target as Element)) schedule(); }, true);
  API.check = pass;
  PRR.loop.register('submit', pass, { surfaces: ['submit help'], stamp: 'prrSubmit' });
})(self.PRR);
